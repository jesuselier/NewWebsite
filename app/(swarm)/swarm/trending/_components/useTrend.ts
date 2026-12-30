"use client";

import { useMemo, useState } from "react";
import { changeOf, hourMoved } from "@/lib/hub/terminal";
import { mergeTrend, stepTrend, type TrendMove } from "@/lib/hub/trending";
import type { TrendPage } from "@/lib/hub/trendPage";
import { useLiveChain } from "../../hub/_components/liveData";

/** Every subnet's change over the past hour in TAO, up to the newest price. */
function useHour(page: TrendPage): { t: number; hour: Map<number, number> } {
  const chain = useLiveChain();
  return useMemo(() => {
    const now = chain && chain.t > page.at ? chain : null;
    const t = now?.t ?? page.at;
    const hour = new Map<number, number>();
    for (const r of page.rows) {
      const px = r.px === null ? null : (now?.prices.get(r.n) ?? r.px);
      const ch = changeOf(r, "h1", { px, usd: null, unit: "tao", at: t }, page);
      if (ch !== null) hour.set(r.n, ch);
    }
    return { t, hour };
  }, [chain, page]);
}

type Seen = { page: TrendPage; t: number; moves: TrendMove[] };
/** The page's moves and those that began since, by the one rule (stepTrend); each price counts once. */
function useMoves(page: TrendPage, t: number, hour: Map<number, number>): TrendMove[] {
  const [seen, setSeen] = useState<Seen>({ page, t: page.readAt, moves: page.moves });
  let cur = seen;
  if (cur.page !== page) cur = { page, t: Math.max(cur.t, page.readAt), moves: mergeTrend(page.moves, page.readAt, cur.moves) };
  if (t > cur.t) {
    const rows = new Map(page.rows.map((r) => [r.n, r]));
    cur = { ...cur, t, moves: stepTrend(cur.moves, hour, t, cur.t, (n, ch) => hourMoved(rows.get(n)!, ch, t, page)) };
  }
  if (cur !== seen) setSeen(cur);
  return cur.moves;
}

/** The moves up to the newest price, and every subnet's change over the past hour. */
export function useTrend(page: TrendPage): { t: number; hour: Map<number, number>; moves: TrendMove[] } {
  const { t, hour } = useHour(page);
  return { t, hour, moves: useMoves(page, t, hour) };
}
