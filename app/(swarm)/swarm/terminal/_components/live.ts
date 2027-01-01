"use client";

import { useEffect, useState } from "react";
import { ask, chartUrl } from "@/lib/hub/deskAsk";
import type { ChartData, Live, TermRow, TermView } from "@/lib/hub/terminal";
import { useLiveChain, useLiveTao, useStillNow } from "../../hub/_components/liveData";
import { whileSeen } from "../../_member/whileSeen";
import { useUnit } from "../../subnets/_components/unit";

const MINUTE = 60_000;
/** Every price now: the page's own until the live feed brings newer ones. `at` is that price's time to the minute: it
 * chooses the hour's reading and the candle, and a row whose own numbers stand still is not drawn again for it. */
export function useNows(view: Pick<TermView, "at" | "taoUsd">): { usd: number | null; unit: "usd" | "tao"; at: number; live: (r: Pick<TermRow, "n" | "px">) => Live } {
  const chain = useLiveChain();
  const fresh = chain && chain.t > view.at ? chain : null;
  const usd = useLiveTao(view.at) ?? view.taoUsd;
  const unit = useUnit(usd !== null);
  const at = fresh ? Math.max(view.at, Math.floor(fresh.t / MINUTE) * MINUTE) : view.at;
  // while the chain stands still its last prices are the prices now: measured from their own time, "1H" was the hour before it stopped
  const now = useStillNow() ?? at;
  return { usd, unit, at, live: (r) => ({ px: r.px === null ? null : (fresh?.prices.get(r.n) ?? r.px), usd, unit, at: now }) };
}

const KEEP_MS = 300_000;
const got = new Map<number, { at: number; read: Promise<ChartData>; /** Once it is there: shown at once, not a moment later. */ data?: ChartData }>();
/** One chart's candles, asked once in five minutes whichever tiles show them. */
function chart(n: number): Promise<ChartData> {
  const was = got.get(n);
  if (was && Date.now() - was.at < KEEP_MS) return was.read;
  const read = ask(chartUrl(n)).then((r) => (r.ok ? (r.json() as Promise<ChartData>) : Promise.reject(new Error(String(r.status)))));
  const now = { at: Date.now(), read, data: was?.data };
  got.set(n, now);
  // one that fails is asked again the next time, and what was there before it stays
  read.then((data) => (now.data = data), () => (was?.data ? got.set(n, { ...was, at: 0 }) : got.delete(n)));
  return read;
}
/** On its way before it is needed. */
export const warmChart = (n: number): void => void chart(n).catch(() => undefined);
/** Several of them at once, those that have come so far. */
export function useCharts(ns: readonly number[]): ReadonlyMap<number, ChartData> {
  const [have, setHave] = useState<ReadonlyMap<number, ChartData>>(() => new Map());
  const key = ns.join();
  useEffect(() => {
    let on = true;
    const stop = whileSeen(() => {
      for (const n of key ? key.split(",").map(Number) : []) chart(n).then((data) => on && setHave((was) => (was.get(n) === data ? was : new Map(was).set(n, data))), () => undefined);
    }, 60_000);
    return () => {
      on = false;
      stop();
    };
  }, [key]);
  return have;
}
export function useChart(n: number): ChartData | "wait" | "failed" {
  const [state, setState] = useState<{ n: number; data: ChartData | "failed" } | null>(null);
  useEffect(() => {
    let on = true;
    const stop = whileSeen(() => {
      chart(n).then(
        (data) => on && setState({ n, data }),
        () => on && setState((was) => (was?.n === n && was.data !== "failed" ? was : { n, data: "failed" })),
      );
    }, 60_000);
    return () => {
      on = false;
      stop();
    };
  }, [n]);
  return state?.n === n ? state.data : (got.get(n)?.data ?? "wait");
}
