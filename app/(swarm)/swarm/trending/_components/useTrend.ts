"use client";

import { useEffect, useMemo, useState } from "react";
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

// what this browser saw after the page's newest reading (they are ten minutes apart), for the next page that shows
// Trending: the Terminal's list and the page's own had the same moves only once the next reading was in (Jan 2, 2027)
const KEY = "swarm-moves";
type Kept = Pick<Seen, "t" | "moves">;
const isMove = (m: unknown): m is TrendMove => {
  const x = m as TrendMove | null;
  return typeof x === "object" && x !== null && Number.isInteger(x.netuid) && Number.isFinite(x.at) && Number.isFinite(x.ch) && typeof x.on === "boolean";
};
function kept(): Kept | null {
  try {
    const got = JSON.parse(localStorage.getItem(KEY) ?? "null") as Kept | null;
    return got && Number.isFinite(got.t) && got.t <= Date.now() && Array.isArray(got.moves) ? { t: got.t, moves: got.moves.filter(isMove) } : null;
  } catch {
    return null;
  }
}
/** A page's moves, and those seen since its newest reading: here, or by this browser on the page before. */
function onPage(page: TrendPage, was: Seen | null): Seen {
  const before = was?.page.readAt || !page.readAt ? null : kept();
  const seen = before ? (before.t > page.readAt ? before : null) : was;
  return seen ? { page, t: Math.max(seen.t, page.readAt), moves: mergeTrend(page.moves, page.readAt, seen.moves) } : { page, t: page.readAt, moves: page.moves };
}

/** The page's moves and those that began since, by the one rule (stepTrend); each price counts once. */
function useMoves(page: TrendPage, t: number, hour: Map<number, number>): TrendMove[] {
  const [seen, setSeen] = useState<Seen>(() => onPage(page, null));
  let cur = seen;
  if (cur.page !== page) cur = onPage(page, cur);
  if (t > cur.t) {
    const rows = new Map(page.rows.map((r) => [r.n, r]));
    cur = { ...cur, t, moves: stepTrend(cur.moves, hour, t, cur.t, (n, ch) => hourMoved(rows.get(n)!, ch, t, page)) };
  }
  if (cur !== seen) setSeen(cur);
  const { readAt } = page;
  useEffect(() => {
    if (!readAt || seen.t <= readAt) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ t: seen.t, moves: seen.moves.filter((m) => (m.by ?? m.at) > readAt) } satisfies Kept));
    } catch {
      // private mode: the next page has the readings' moves
    }
  }, [seen, readAt]);
  return cur.moves;
}

/** The moves up to the newest price, and every subnet's change over the past hour. */
export function useTrend(page: TrendPage): { t: number; hour: Map<number, number>; moves: TrendMove[] } {
  const { t, hour } = useHour(page);
  return { t, hour, moves: useMoves(page, t, hour) };
}
