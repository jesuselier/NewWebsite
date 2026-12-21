"use client";

import { useMemo, useState, type MouseEvent } from "react";
import { moneyText, type ScreenerItem } from "@/lib/hub/bittensorScreener";
import type { RecentKey } from "@/lib/hub/bittensorRecent";
import { utcTime } from "@/lib/hub/format";
import { liveScreenerItems, type LiveChain } from "@/lib/hub/live";
import { TREND_ROWS, TREND_ROWS_PHONE, TREND_SPANS, mergeTrend, moveAge, stepTrend, trendFits, type TrendKey, type TrendMove, type TrendMoves } from "@/lib/hub/trending";
import { useNow } from "../clock";
import { useLiveChain } from "../liveData";
import { quickGo } from "../quickFindStore";
import ScreenerLogo from "../ScreenerLogo";
import HowTo, { ChartMore } from "./HowTo";
import Seg from "./Seg";
import { SubnetChange } from "./SubnetText";

export type TrendingViewProps = {
  /** Both windows' moves from the server's readings (lib/hub/trending.ts trendMoves), newest first. */
  moves: TrendMoves;
  /** The screener's own items (screenerData.ts: the same array, so the page sends them once): names, logos, prices, and
   * the prices an hour and four hours ago that a live price is measured from. */
  items: ScreenerItem[];
  /** The chain snapshot's block: a live price counts once it is from a later one. */
  block: number;
  /** The server's newest reading's time (the snapshot's or the screener's archive read's): the moves up to here are the
   * server's, a later one was seen live. */
  readAt: number;
  /** When the 1H and 4H prices were read (bittensorRecent.ts anchorTimes). */
  anchorTs: Partial<Record<RecentKey, number>>;
  /** The oldest reading's time: the list looks back to here, at most a day. */
  since: number;
  renderedAt: number;
};

const SPAN_MS = Object.fromEntries(TREND_SPANS.map((s) => [s.key, s.ms])) as Record<TrendKey, number>;
const SPAN_OPTIONS = TREND_SPANS.map((s) => ({ value: s.key, label: s.label }));

/** A row past the first TREND_ROWS (TREND_ROWS_PHONE on a phone) waits behind Show all; a move seen live lights up. */
function rowClass(i: number, isNew: boolean): string | undefined {
  const c = [i >= TREND_ROWS ? "trd-more" : i >= TREND_ROWS_PHONE ? "trd-more9" : "", isNew ? "trd-new" : ""].filter(Boolean).join(" ");
  return c || undefined;
}

/** `t`: the newest reading's time so far, the server's or a live one. */
type Seen = { served: TrendMoves; bt: LiveChain | null; t: number; now: TrendMoves };

/** The windows' moves after a step each; the same object when neither changed. */
function each(moves: TrendMoves, step: (moves: TrendMove[], key: TrendKey) => TrendMove[]): TrendMoves {
  const h1 = step(moves.h1, "h1");
  const h4 = step(moves.h4, "h4");
  return h1 === moves.h1 && h4 === moves.h4 ? moves : { h1, h4 };
}

/**
 * Trending (Dec 21, 2026), the first view of the hub's second panel: the subnets that moved more than 5% within 1H or
 * 4H over the last day, one row each, the newest move on top. The server renders its readings' moves; each live chain
 * price then goes through the same rule (stepTrend), so a subnet that passes 5% while the page is open goes to the top
 * at once, its row lit for a moment; one that started between the server's newest reading and the page's opening says
 * "<12 min ago" and is not lit. The page's next copy replaces the server's part (mergeTrend). The first ten rows
 * show (eight on a phone, about as tall as the Perps view), the rest behind Show all (all of them without JavaScript). A
 * subnet's name opens its row in the screener.
 */
export default function TrendingView({ moves, items, block, readAt, anchorTs, since, renderedAt }: TrendingViewProps) {
  const [key, setKey] = useState<TrendKey>("h1");
  const [all, setAll] = useState(false);
  const bt = useLiveChain();
  const now = useNow() ?? renderedAt;
  const live = useMemo(() => liveScreenerItems(items, block, bt, anchorTs), [items, block, bt, anchorTs]);

  // the moves so far: the server's, then every newer live price's, kept across renders (each price counts once)
  const [seen, setSeen] = useState<Seen>({ served: moves, bt: null, t: readAt, now: moves });
  let cur = seen;
  if (cur.served !== moves) cur = { served: moves, bt: null, t: Math.max(cur.t, readAt), now: each(cur.now, (m, k) => mergeTrend(moves[k], readAt, m)) };
  if (bt && bt !== cur.bt && bt.block > block && bt.t > readAt) {
    const prev = cur.t;
    cur = {
      ...cur,
      bt,
      t: Math.max(prev, bt.t),
      now: each(cur.now, (m, k) =>
        stepTrend(
          m,
          (trendFits(SPAN_MS[k], anchorTs[k], bt.t) ? live : []).flatMap((it) => {
            const ch = it[k];
            return typeof ch === "number" ? [[it.netuid, ch] as const] : [];
          }),
          bt.t,
          prev,
        ),
      ),
    };
  }
  if (cur !== seen) setSeen(cur);

  const byNetuid = useMemo(() => new Map(live.map((it) => [it.netuid, it])), [live]);
  const rows = cur.now[key].flatMap((m) => {
    const it = byNetuid.get(m.netuid);
    return it ? [{ m, it }] : [];
  });
  const span = TREND_SPANS.find((s) => s.key === key) ?? TREND_SPANS[0];
  const go = (e: MouseEvent, netuid: number) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (quickGo({ netuid, text: "", pointer: e.detail > 0 })) e.preventDefault();
  };
  return (
    <>
      <div className="c-bar trd-bar">
        <Seg label="Time frame" options={SPAN_OPTIONS} value={key} onChange={setKey} />
        <p className="c-unit snt-cap">Moves over 5%, newest first</p>
      </div>
      {rows.length ? (
        <>
          <table className="trd" id="trd" data-all={all ? "" : undefined} aria-label={`Subnets that moved over 5% in ${span.words}, newest first`}>
            <thead>
              <tr>
                <th scope="col">Subnet</th>
                <th scope="col" className="n">
                  Move
                </th>
                <th scope="col" className="n trd-w">
                  Price τ
                </th>
                <th scope="col" className="n trd-x">
                  MCap τ
                </th>
                <th scope="col" className="n trd-x">
                  Vol 24h τ
                </th>
                <th scope="col" className="n">
                  Moved
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ m, it }, i) => (
                // a new move is a new row, so it lights up again
                <tr key={`${m.netuid}:${m.at}`} className={rowClass(i, m.at > readAt && m.from === undefined)}>
                  <th scope="row">
                    <a className="trd-sub" href="#screener" onClick={(e) => go(e, m.netuid)}>
                      <ScreenerLogo netuid={m.netuid} name={it.name} logo={it.logo} />
                      <span className="trd-nm">
                        <span className="scr-name">{it.name}</span> <span className="scr-sn">SN{m.netuid}</span>
                      </span>
                    </a>
                  </th>
                  <td className="n trd-ch">
                    <SubnetChange value={m.ch} />
                  </td>
                  <td className="n trd-w num">{it.priceTao === null ? "" : moneyText("priceTao", it.priceTao, null)}</td>
                  <td className="n trd-x num">{it.marketCapTao === null ? "" : moneyText("marketCapTao", it.marketCapTao, null)}</td>
                  <td className="n trd-x num">{it.vol24h === null ? "" : moneyText("vol24h", it.vol24h, null)}</td>
                  <td className="n">
                    <time dateTime={new Date(m.at).toISOString()} title={m.from === undefined ? utcTime(m.at) : `${utcTime(m.from)} to ${utcTime(m.at)}`}>
                      {moveAge(m.at, now, m.from)}
                    </time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > TREND_ROWS_PHONE ? (
            <button type="button" className={`btn-out snt-all${rows.length > TREND_ROWS ? "" : " trd-few"}`} aria-expanded={all} aria-controls="trd" onClick={() => setAll(!all)}>
              {all ? "Show fewer" : `Show all ${rows.length}`}
            </button>
          ) : null}
        </>
      ) : (
        <div className="snt-down">{`No move over 5% in ${span.label}`}</div>
      )}
      <ChartMore
        how={
          <HowTo
            items={[
              { term: "Trending", text: "subnets whose price moved over 5% within the time frame, up or down, in the last day" },
              { term: "Order", text: "the newest move on top, one row a subnet" },
              { term: "Move", text: "the largest change while the move lasts; it ends back under 3%" },
              { term: "Moved", text: "the first reading past 5%; <12 min ago: some time since then" },
              { term: "Price", text: "each subnet's alpha price in TAO; MCap and Vol 24h as in the Subnet screener" },
              { term: "Readings since", text: utcTime(since) },
              { term: "Macro", text: "Fed and BLS schedules, Eastern times in UTC" },
            ]}
          />
        }
      />
    </>
  );
}
