"use client";

import { useEffect, useMemo, useState } from "react";
import { LIVE_PATH, parseLiveWire } from "@/lib/hub/live";
import {
  BASE_ANY,
  BASE_NEW,
  ask,
  burnsCall,
  burnsOf,
  count,
  daysSince,
  liveBars,
  readDay,
  readMonthly,
  salesCall,
  units,
  zeroCall,
  type Burn,
  type Call,
  type VeniceBar,
  type VeniceDay,
  type VeniceView,
} from "@/lib/hub/venice";

/** Between two looks at the chain, and at the price, while the tab is in view. */
const LOOK_MS = 6_000;
const PRICE_MS = 60_000;
/** The burns listed, and how many blocks back the first look goes for them (0.2 s each). */
const LISTED = 8;
const FIRST_BLOCKS = 1_200;
/** Away for longer than this many blocks, the page starts over instead of playing every burn it missed. */
const GAP_BLOCKS = 2_000;

export type VeniceNow = {
  /** Whether the browser has heard from the chain. */
  on: boolean;
  block: number;
  zero: number;
  sales: number;
  price: number;
  /** Dollars burned since the count began. */
  usd: number;
  /** The newest burns, newest first. */
  feed: readonly Burn[];
  /** The last burn that came in while the page was open, and how many have. */
  drop: Burn | null;
  drops: number;
  bars: readonly VeniceBar[];
};

type Chain = { on: boolean; block: number; zero: number; sales: number; feed: readonly Burn[]; drop: Burn | null; drops: number };

/**
 * The page's numbers, moved by the chain: the server's at first, then the browser asks a public Base node itself (nothing
 * goes through our server). Burns that came in between two looks are played one after another, each with its own drop, so
 * the total never jumps past what is shown. A second node answers for the totals alone when the first does not. The first
 * look only brings the page up to now: it plays nothing.
 */
export function useVenice(view: VeniceView): VeniceNow {
  const [chain, setChain] = useState<Chain>(() => ({ on: false, block: view.head.block, zero: view.head.zero, sales: view.head.sales, feed: [], drop: null, drops: 0 }));
  const [price, setPrice] = useState(view.price);
  const [mids, setMids] = useState<readonly VeniceDay[]>([]);
  const [monthly, setMonthly] = useState<readonly Burn[]>([]);

  useEffect(() => {
    const ctl = new AbortController();
    const seen = new Set<string>();
    const plays = new Set<ReturnType<typeof setTimeout>>();
    const later = (go: () => void, ms: number) => {
      const t = setTimeout(() => {
        plays.delete(t);
        go();
      }, ms);
      plays.add(t);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    let at = 0;
    let busy = false;
    let errors = 0;
    let next = 0;
    let priceAt = 0;
    let day = view.mid;
    let dayBusy = false;
    const seenIn = (): boolean => document.visibilityState === "visible" && !ctl.signal.aborted;
    /** Eight seconds, or until the page is left. (AbortSignal.any says it in one line, but no iPhone before iOS 17.4 has it.) */
    const limit = (): AbortSignal => {
      const own = new AbortController();
      const end = () => {
        clearTimeout(t);
        ctl.signal.removeEventListener("abort", end);
        own.abort();
      };
      const t = setTimeout(end, 8_000);
      if (ctl.signal.aborted) end();
      else ctl.signal.addEventListener("abort", end);
      return own.signal;
    };

    /** The first blocks of the days begun since the page was made. */
    const midnights = async () => {
      if (dayBusy) return;
      dayBusy = true;
      try {
        for (const d of daysSince(day.d, Date.now()).slice(0, 3)) {
          const got = await readDay(d, day, limit());
          if (ctl.signal.aborted) return;
          day = got;
          setMids((m) => [...m, got]);
        }
      } catch {
        // asked again with a later look
      }
      dayBusy = false;
    };

    const look = async () => {
      busy = true;
      const start = performance.now();
      try {
        const base: Call[] = [["eth_blockNumber", []], zeroCall("latest"), salesCall("latest")];
        let block: number;
        let zero: number;
        let sales: number;
        let came: Burn[] = [];
        let first = !at;
        try {
          const [b, z, s, logs] = await ask(BASE_NEW, at ? [...base, burnsCall(at - 20, "latest")] : base, limit());
          block = count(b);
          zero = units(z);
          sales = count(s);
          if (at && block - at > GAP_BLOCKS) first = true;
          came = burnsOf(first ? (await ask(BASE_NEW, [burnsCall(block - FIRST_BLOCKS, "latest")], limit()))[0] : logs).filter((x) => !seen.has(x.tx));
        } catch {
          const [b, z, s] = await ask(BASE_ANY, base, limit());
          block = count(b);
          zero = units(z);
          sales = count(s);
          first ||= !at;
        }
        if (ctl.signal.aborted) return;
        errors = 0;
        for (const x of came) seen.add(x.tx);
        if (first && !at) {
          // the month's burn, if it came after the page was made
          readMonthly(Math.max(view.head.block + 1, block - 400_000), block, limit())
            .then((b) => !ctl.signal.aborted && setMonthly(b))
            .catch(() => undefined);
        }
        at = Math.max(at, block);
        if (first || !came.length) {
          setChain((c) => ({ ...c, on: true, block: Math.max(c.block, block), zero: Math.max(c.zero, zero), sales: Math.max(c.sales, sales), feed: came.length ? [...came].reverse().slice(0, LISTED) : c.feed }));
        } else {
          if (came.some((x) => x.month)) setMonthly((m) => [...m, ...came.filter((x) => x.month && !m.some((y) => y.tx === x.tx))]);
          came.forEach((x, i) => {
            const end = i === came.length - 1;
            later(() => setChain((c) => ({ on: true, block: Math.max(c.block, end ? block : x.block), zero: end ? Math.max(c.zero, zero) : Math.min(c.zero + x.vvv, Math.max(zero, c.zero)), sales: end ? Math.max(c.sales, sales) : c.sales, feed: [x, ...c.feed].slice(0, LISTED), drop: x, drops: c.drops + 1 })), ((i + 0.3) * LOOK_MS) / came.length);
          });
        }
      } catch {
        errors++;
      }
      busy = false;
      void midnights();
      next = start + LOOK_MS * Math.min(8, 1 + errors);
      plan();
    };

    const ticker = async () => {
      priceAt = performance.now() + PRICE_MS;
      try {
        const res = await fetch(LIVE_PATH, { signal: limit(), credentials: "omit" });
        const px = res.ok ? parseLiveWire(await res.json())?.hl?.mids.get("VVV") : undefined;
        if (px && !ctl.signal.aborted) setPrice(px);
      } catch {
        // the price shown stays
      }
    };

    function plan() {
      clearTimeout(timer);
      if (!seenIn() || busy) return;
      timer = setTimeout(() => {
        if (performance.now() >= priceAt) void ticker();
        void look();
      }, Math.max(0, next - performance.now()));
    }
    document.addEventListener("visibilitychange", plan);
    plan();
    return () => {
      ctl.abort();
      clearTimeout(timer);
      for (const t of plays) clearTimeout(t);
      document.removeEventListener("visibilitychange", plan);
    };
  }, [view]);

  const { zero, sales } = chain;
  const bars = useMemo(() => (chain.on ? liveBars(view, mids, { zero, sales }, monthly, price) : view.bars), [chain.on, view, mids, zero, sales, monthly, price]);
  return { ...chain, price, usd: view.usd + (zero - view.head.zero) * price, bars };
}
