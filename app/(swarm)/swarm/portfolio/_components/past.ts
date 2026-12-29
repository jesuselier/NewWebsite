"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BAG_RANGES, holdingsOf, nextReads, type BagRange, type Reading } from "@/lib/hub/bags";
import { ARCHIVE_HTTP, KEY, rpcBody, uintLE } from "@/lib/hub/burnsLive";
import { bytesOf, freeTao, signedOf, stakesOf, walletAsks } from "@/lib/hub/myWallet";
import { readWallet } from "../../terminal/_components/wallet";

// What the member's wallets hold now and held before (Dec 28, 2026), read by their own browser from Bittensor's public
// nodes: the addresses go nowhere else. The past never changes, so a moment read once is kept in the browser.
const NOW_KEY = "swarm-bags-now";
const PAST_KEY = "swarm-bags-past";
const EVERY_MS = 120_000;
const BLOCK_MS = 12_000;
/** The most moments read for one range, and how many at a time. */
const MOST = 40;
const AT_ONCE = 3;
const KEEP_MS = 100 * 86_400_000;

type ByWallet = Readonly<Record<string, readonly Reading[]>>;
const isReading = (x: unknown): x is Reading => typeof x === "object" && x !== null && Number.isFinite((x as Reading).t) && Number.isFinite((x as Reading).x) && Array.isArray((x as Reading).h) && (x as Reading).h.every((y) => Array.isArray(y) && y.length === 2 && y.every(Number.isFinite));
function kept(key: string): Record<string, Reading[]> {
  try {
    const got: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return Object.fromEntries(Object.entries(got as object).flatMap(([w, list]) => (Array.isArray(list) && list.every(isReading) ? [[w, list]] : [])));
  } catch {
    return {};
  }
}
function keep(key: string, all: ByWallet): void {
  try {
    localStorage.setItem(key, JSON.stringify(all));
  } catch {
    // private mode, or no room left: read again next time
  }
}
const short = (r: Reading): Reading => ({ t: Math.round(r.t), x: r.x, h: r.h.map(([n, x]) => [n, Number(x.toPrecision(9))]) });

type HeldNow = { now: ReadonlyMap<string, Reading>; failed: boolean };
const NOTHING: HeldNow = { now: new Map(), failed: false };
let held: HeldNow | null = null;
const hearing = new Set<() => void>();
const heldNow = (): HeldNow => (held ??= { now: new Map(Object.entries(kept(NOW_KEY)).flatMap(([w, l]) => (l[0] ? [[w, l[0]] as const] : []))), failed: false });
const say = (next: Partial<HeldNow>) => {
  held = { ...heldNow(), ...next };
  for (const l of hearing) l();
};
const hear = (l: () => void) => {
  hearing.add(l);
  return () => void hearing.delete(l);
};
const asks = new Map<string, { by: number; stop: () => void }>();
/** Asks for these wallets for as long as somebody wants them: one asking for the page, however many tiles show them (Dec 29, 2026). */
function follow(key: string): () => void {
  if (!key) return () => {};
  let mine = asks.get(key);
  if (!mine) {
    const names = key.split(",").filter(Boolean);
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      for (const w of names)
        readWallet(w).then(
          (got) => {
            const r = short({ t: Date.now(), x: got.signed, h: holdingsOf(got.free, got.stakes) });
            keep(NOW_KEY, { ...Object.fromEntries(Object.entries(kept(NOW_KEY)).filter(([x]) => names.includes(x))), [w]: [r] });
            say({ now: new Map(heldNow().now).set(w, r), failed: false });
          },
          () => say({ failed: true }),
        );
    };
    ask();
    const t = setInterval(ask, EVERY_MS);
    document.addEventListener("visibilitychange", ask);
    asks.set(key, (mine = { by: 0, stop: () => { clearInterval(t); document.removeEventListener("visibilitychange", ask); } }));
  }
  mine.by++;
  return () => {
    if (--mine.by) return;
    mine.stop();
    asks.delete(key);
  };
}
/** Every wallet's holdings now, again every two minutes; the last ones known until then. */
export function useHeldNow(wallets: readonly string[]): HeldNow {
  const key = wallets.join();
  useEffect(() => follow(key), [key]);
  return useSyncExternalStore(hear, heldNow, () => NOTHING);
}

type Answer = { id: number; result?: unknown; error?: unknown };
async function ask(calls: readonly (readonly [method: string, params: readonly unknown[]])[]): Promise<unknown[]> {
  const res = await fetch(ARCHIVE_HTTP, { method: "POST", headers: { "content-type": "application/json" }, body: `[${calls.map(([m, p], i) => rpcBody(i, m, [...p])).join(",")}]`, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`past: HTTP ${res.status}`);
  const all = (await res.json()) as Answer[];
  return calls.map((_, i) => {
    const a = all.find((x) => x.id === i);
    if (!a || a.error) throw new Error("past: no answer");
    return a.result ?? null;
  });
}
const timeOf = (raw: unknown): number => Number(uintLE(raw as string) ?? 0);

/** The chain's last block and its time: every other block's number follows from it. */
async function head(): Promise<{ block: number; t: number }> {
  const [h, t] = await ask([["chain_getHeader", []], ["state_getStorage", [KEY.now]]]);
  return { block: parseInt((h as { number: string }).number, 16), t: timeOf(t) };
}
async function readAt(at: { block: number; t: number }, jobs: readonly { w: string; t: number }[]): Promise<({ w: string; r: Reading } | null)[]> {
  const hashes = await ask(jobs.map((j) => ["chain_getBlockHash", [Math.max(1, Math.round(at.block - (at.t - j.t) / BLOCK_MS))]] as const));
  return Promise.all(
    jobs.map(async ({ w }, i) => {
      try {
        const raw = bytesOf(w)!;
        const [t, acc, st] = await ask([["state_getStorage", [KEY.now, hashes[i]]], ...walletAsks(raw).map(([m, p]) => [m, [...p, hashes[i]]] as const)]);
        return { w, r: short({ t: timeOf(t), x: signedOf(acc), h: holdingsOf(freeTao(acc), stakesOf(st)) }) };
      } catch {
        return null;
      }
    }),
  );
}

/** Any wallet now, and as it was so many days ago (null: that day was not read): the wallet window's (whales/_components/useLook.ts). */
export async function readNow(w: string): Promise<Reading> {
  const got = await readWallet(w);
  return { t: Date.now(), x: got.signed, h: holdingsOf(got.free, got.stakes) };
}
export async function readWas(w: string, days: readonly number[]): Promise<(Reading | null)[]> {
  const at = await head();
  return (await readAt(at, days.map((d) => ({ w, t: at.t - d * 86_400_000 })))).map((x) => x?.r ?? null);
}

export type Past = { by: ByWallet; /** Still reading: the part that is done, 0 to 1. */ busy: number | null; failed: boolean };
/** What the wallets held over a range. `px`: each token's price in TAO, to know a big change from a small one. */
export function usePast(wallets: readonly string[], now: ReadonlyMap<string, Reading>, range: BagRange, px: (n: number) => number): Past {
  const [by, setBy] = useState<ByWallet>(() => kept(PAST_KEY));
  const [state, setState] = useState<{ of: string; busy: number | null; failed: boolean }>({ of: "", busy: 0, failed: false });
  const last = useRef({ by, now, px });
  useEffect(() => {
    last.current = { by, now, px };
  });
  const key = wallets.join();
  const of = `${key} ${range}`;
  const ready = wallets.length > 0 && wallets.every((w) => now.has(w));
  useEffect(() => {
    if (!ready) return;
    let on = true;
    const names = key.split(",");
    const spec = BAG_RANGES.find((r) => r.key === range)!;
    const run = async () => {
      let mine: Record<string, readonly Reading[]> = { ...last.current.by };
      let at: Awaited<ReturnType<typeof head>> | null = null;
      let done = 0;
      let missed = 0;
      while (on) {
        const jobs = names.flatMap((w) => {
          const is = last.current.now.get(w);
          if (!is) return [];
          return nextReads([...(mine[w] ?? []).filter((r) => r.t < is.t), is], is.t - spec.span, is.t, spec.step, last.current.px).map((t) => ({ w, t }));
        });
        if (!jobs.length || done >= MOST || missed >= 3) return setState({ of, busy: null, failed: missed >= 3 });
        setState({ of, busy: done / Math.min(MOST, done + jobs.length), failed: false });
        // every wallet's most telling moment first
        const next = jobs.slice(0, AT_ONCE);
        let got: Awaited<ReturnType<typeof readAt>> = [];
        try {
          at ??= await head();
          got = await readAt(at, next);
        } catch {
          // asked again below
        }
        const read = got.flatMap((x) => (x ? [x] : []));
        done += next.length;
        if (!read.length) {
          missed++;
          await new Promise((r) => setTimeout(r, 1_500 * missed));
          continue;
        }
        const old = Date.now() - KEEP_MS;
        for (const { w, r } of read) mine = { ...mine, [w]: [...(mine[w] ?? []).filter((x) => x.t !== r.t && x.t > old), r].sort((a, b) => a.t - b.t) };
        keep(PAST_KEY, Object.fromEntries(names.map((w) => [w, mine[w] ?? []])));
        if (on) setBy(mine);
      }
    };
    void run();
    return () => {
      on = false;
    };
  }, [key, range, ready, of]);
  return { by, busy: !wallets.length ? null : state.of === of ? state.busy : 0, failed: state.of === of && state.failed };
}
