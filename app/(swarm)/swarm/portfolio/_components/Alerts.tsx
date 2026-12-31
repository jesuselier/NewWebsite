"use client";

import { newsOf } from "@/lib/hub/bags";
import { usdAmount } from "@/lib/hub/format";
import type { TermView } from "@/lib/hub/terminal";
import type { TrendPage } from "@/lib/hub/trendPage";
import { MOVE_USD, type WhaleView } from "@/lib/hub/whales";
import { useNows } from "../../terminal/_components/live";
import { useTrend } from "../../trending/_components/useTrend";
import type { Look } from "../../whales/_components/Sheet";
import News from "./News";

const NO_TREND: TrendPage = { at: 0, taoUsd: null, taoHour: [], readAt: 0, rows: [], moves: [], fresh: [], shut: [] };
type Props = { page: TrendPage | null; view: TermView; whales: WhaleView; ns: readonly number[]; now: number; bare?: boolean; off?: boolean; onLook: (look: Look) => void };
/** What happened lately to the coins in `ns`. It starts over when the moves come, which have an answer of their own. `bare`: the list alone, for a tile. */
export default function Alerts({ page, ...rest }: Props) {
  return <Of key={page ? "on" : "off"} page={page ?? NO_TREND} {...rest} />;
}
function Of({ page, view, whales, ns, now, bare, off, onLook }: Props & { page: TrendPage }) {
  const { moves } = useTrend(page);
  const { live, usd } = useNows(view);
  const news = newsOf({
    ns: new Set(ns),
    rows: view.rows.map((r) => { const p = live(r).px; return { r, usd: p === null || usd === null ? null : p * usd }; }),
    moves,
    whales: (whales.moves["1d"] ?? []).map((move) => ({ move, usd: move[2] * (whales.price[move[1]] ?? 0) * (whales.taoUsd ?? 0) })).filter((x) => Math.abs(x.usd) >= MOVE_USD),
    who: whales.who,
    tao: { now: usd, was: view.taoWas[0] },
    now,
  });
  return <News bare={bare} off={off} news={news} rows={view.rows} view={whales} now={now} amount={(x) => usdAmount(x)} onLook={onLook} />;
}
