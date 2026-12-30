"use client";

import { useLayoutEffect, useRef } from "react";
import { VERDICTS } from "@/lib/hub/holdScore";
import { placePeek, whaleSides } from "@/lib/hub/peek";
import { packShape, withLive } from "@/lib/hub/subnetCandles";
import { priceText } from "@/lib/hub/subnetView";
import { BACKS, MARKS, changeOf, colOf, noChange, type ChartData, type TermRow } from "@/lib/hub/terminal";
import { ScoreChip } from "../subnets/_components/Score";
import Shape from "../subnets/_components/Shape";
import { Mark, Pct } from "../terminal/_components/bits";
import { useChart, useNows } from "../terminal/_components/live";
import { usePrices } from "../whales/_components/bits";
import type { At, PeekDesk } from "./Peek";
import { useDesk } from "./useDesk";
import "./peek.css";

export default function PeekCard({ at, desk }: { at: At | null; desk?: PeekDesk }) {
  const { data } = useDesk<PeekDesk>(desk ? null : "terminal");
  const d = desk ?? data;
  const row = at ? d?.view.rows.find((r) => r.n === at.n) : undefined;
  return d && at && row ? <Look key={at.id} at={at} r={row} desk={d} /> : null;
}

/** The week in candles of four hours, the last one at the price now; of a subnet too young for it, what it has. */
function week(data: ChartData | "wait" | "failed", unit: "usd" | "tao", at: number, px: number | null): string {
  if (typeof data !== "object") return "";
  const range = data.ranges.find((r) => r.key === "7d") ?? data.ranges[0];
  const candles = range ? withLive((unit === "usd" ? data.usd : data.tao)?.[range.key] ?? null, range.step, at, px) : null;
  return candles?.length ? packShape(candles, range.step, Math.min(42, candles.length), candles[candles.length - 1][0]) : "";
}

function Look({ at, r, desk: { view, whales } }: { at: At; r: TermRow; desk: PeekDesk }) {
  const box = useRef<HTMLDivElement>(null);
  const { live, usd, unit, at: t } = useNows(view);
  const { amount } = usePrices(whales);
  const now = live(r);
  const px = now.px === null ? null : unit === "usd" ? now.px * usd! : now.px;
  const shape = week(useChart(r.n), unit, t, px);
  // the four shortest there is something to say of: no 1H while the chain stands still
  const backs = BACKS.map((b) => ({ ...b, by: changeOf(r, b.key, now, view), none: noChange(r, b.key) })).filter((b) => b.by !== null || b.none).slice(0, 4);
  const sides = whaleSides(whales.moves["7d"], r.n);
  const all = sides ? sides[0] + sides[1] : 0;
  // over everything else on the page, whatever its tile cuts off (the browser's own top layer)
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.showPopover?.();
    const to = placePeek(at, { w: innerWidth, h: innerHeight }, { w: el.offsetWidth, h: el.offsetHeight });
    if (to) Object.assign(el.style, { left: `${to.x}px`, top: `${to.y}px` });
    else el.hidden = true;
  }, [at]);
  return (
    <div ref={box} className="sn qk" popover="manual" aria-hidden="true">
      <p className="qk-top"><Mark row={r} size={40} /><span><b>{r.name}</b><i>{r.tag ?? `SN${r.n}`}</i></span><strong>{px === null ? "" : priceText(px, unit)}</strong></p>
      <div className="qk-c">{shape ? <Shape shape={shape} label="" /> : null}</div>
      <dl className="qk-by">{backs.map((b) => <div key={b.key}><dt>{b.short}</dt><dd><Pct by={b.by} none={b.none} /></dd></div>)}</dl>
      {sides && now.px !== null ? (
        <div className="qk-w">
          <p><i>Whales, 7D</i>{all ? <span>{sides[0] ? <b className="up">+{amount(sides[0] * now.px)}</b> : null}{sides[1] ? <b className="dn">-{amount(sides[1] * now.px)}</b> : null}</span> : <i>No big moves</i>}</p>
          {all ? <div className="qk-bar">{sides[0] ? <i className="qk-up" style={{ flexGrow: sides[0] / all }} /> : null}{sides[1] ? <i className="qk-dn" style={{ flexGrow: sides[1] / all }} /> : null}</div> : null}
        </div>
      ) : null}
      {r.score !== null && r.verdict ? (
        <div className="qk-s">
          <p><ScoreChip score={r.score} verdict={r.verdict} /><b>{r.why ?? VERDICTS[r.verdict]}</b></p>
          {r.marks ? <ul>{MARKS.map((k, i) => <li key={k} data-tone={r.marks![i].tone}>{colOf(k).short}</li>)}</ul> : null}
        </div>
      ) : null}
    </div>
  );
}
