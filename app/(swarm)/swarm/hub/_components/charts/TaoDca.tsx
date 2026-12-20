"use client";

import { useCallback, useId, useMemo, useRef, useState, type ChangeEvent } from "react";
import { DAY_MS } from "@/lib/hub/candles";
import { DCA_EVERY, dcaFromDays, dcaRangeOptions, parseAmount, pickRange, runDca, utcDayOf, type DcaChoice, type DcaNow, type DcaResult, type DcaWire } from "@/lib/hub/dca";
import { EVERY_LABEL, amountInput, amountText, dcaAnswer, dcaHow, dcaSource, dcaTable, dcaTiles, layoutDca, roomOf, widest } from "@/lib/hub/charts/dca";
import { livePrice } from "@/lib/hub/live";
import { emptyModel } from "@/lib/hub/viz/model";
import { setDca, useDca } from "../dcaStore";
import { useLiveMids } from "../liveData";
import ChartFigure from "./ChartFigure";
import HowTo, { ChartMore } from "./HowTo";
import Legend from "./Legend";
import Seg from "./Seg";
import StatTiles, { TileUnit, type StatTile } from "./StatTiles";
import TableView from "./TableView";
import type { TaoDay } from "./TaoPrice";

const EVERY_OPTIONS = DCA_EVERY.map((e) => ({ value: e, label: EVERY_LABEL[e] }));
/** The live price's band the tiles keep room for: a tick inside it never widens a tile or moves a chip. */
const ROOM_BAND = [0.9, 1, 1.1];

export type TaoDcaProps = {
  /** The TAO price panel's daily closes, as day numbers and closes (lib/hub/dca.ts dcaSeries), with the seed's MEXC spot
   * closes before Hyperliquid's first candle put in front (withEarly; h0 is Hyperliquid's first day). Sent as dcaWire
   * has it (Dec 20, 2026): its first day and length alone when the closes are the TAO price panel's `days`. */
  series: DcaWire;
  /** The TAO price panel's rows and their first candle's time (TaoPrice's `t0` and `days`, the same array): the closes
   * dcaFromDays takes when `series` has none. */
  t0: number;
  days: TaoDay[];
  /** The server's current TAO price and its read time (dcaNow: the marks' mid, else the latest close); the live TAO
   * mid replaces it once newer (lib/hub/live.ts livePrice), as it does the TAO price panel's Now. */
  now: DcaNow;
  /** The panel's title: the svg's <title>. */
  title: string;
};

/**
 * TAO DCA (Jesus, Dec 14, 2026: "TAO DCA calculator, how much would you have if you had dca'd would be nice"): the
 * amount per buy, how often and over what range on one row (kept in this browser, dcaStore.ts; without JavaScript the
 * row shows the default as text), then five tiles (Invested with its buys, TAO held with its average cost, Value now,
 * Profit with its percent, and the same total as a lump sum on the first day), the key and source, and the value of
 * the holdings against the amount invested, a point a day. The method is lib/hub/dca.ts, the words and the chart
 * lib/hub/charts/dca.ts. Today's buy and every value follow Hyperliquid's live TAO mid; each live figure keeps room for
 * its text across a 10% move of the price (StatTile.room), so a tick never moves the panel. Never gold.
 */
export default function TaoDca({ series: wire, t0, days, now: served, title }: TaoDcaProps) {
  const series = useMemo(() => dcaFromDays(wire, t0, days), [wire, t0, days]);
  const hl = useLiveMids();
  const now = useMemo(() => livePrice("TAO", served, hl) ?? served, [served, hl]);
  const stored = useDca();
  const today = utcDayOf(now.at);
  const ranges = useMemo(() => dcaRangeOptions(series, today), [series, today]);
  const range = pickRange(ranges, stored.range);
  const { amount, every } = stored;
  const choice = useMemo<DcaChoice>(() => ({ amount, every, range }), [amount, every, range]);
  const r = useMemo(() => runDca(series, now, choice), [series, now, choice]);
  // the same scenario at the served price and 10% either side of it: the widest text each live figure can take until
  // the next refresh (today's schedule; it changes only with the choice, the day or the page's refresh)
  const band = useMemo(
    () =>
      ROOM_BAND.map((f) => runDca(series, { px: served.px * f, at: today * DAY_MS }, choice))
        .filter((x): x is DcaResult => x !== null)
        .map(dcaTiles),
    [series, served.px, today, choice],
  );
  const t = r ? dcaTiles(r) : null;
  // TAO held moves with the price only when today is a buy day
  const liveBuy = r ? r.buys[r.buys.length - 1].live : false;

  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const bad = draft !== null && parseAmount(draft) === null;
  // the amount when the box gained focus: leaving the box with something invalid in it puts this back (and keeps it),
  // never the last valid prefix of what was being typed ("1" of "1e9")
  const before = useRef(amount);
  const onAmount = (e: ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    setDraft(v);
    const a = parseAmount(v);
    if (a !== null && a !== amount) setDca({ ...stored, amount: a });
  };
  const onBlur = () => {
    if (bad && before.current !== amount) setDca({ ...stored, amount: before.current });
    setDraft(null);
  };

  const items: StatTile[] = [
    { label: "Invested", value: t ? t.invested : null, sub: t ? t.buys : undefined },
    {
      label: "TAO held",
      value: t ? (
        <>
          {t.tao} <TileUnit>τ</TileUnit>
        </>
      ) : null,
      room: t && liveBuy ? roomOf(band.map((x) => `${x.tao} τ`)) : undefined,
      sub: t ? t.avg : undefined,
    },
    { label: "Value now", value: t ? t.value : null, room: t ? roomOf(band.map((x) => x.value)) : undefined },
    {
      label: "Profit",
      value: t ? t.profit : null,
      tone: t ? t.profitTone : undefined,
      room: t ? roomOf(band.map((x) => x.profit)) : undefined,
      delta: t ? { text: t.pct, dir: t.pctDir, room: widest(band.map((x) => x.pct)) } : undefined,
    },
    {
      label: "Lump sum",
      value: t ? t.lump : null,
      room: t ? roomOf(band.map((x) => x.lump)) : undefined,
      delta: t ? { text: t.lumpPct, dir: t.lumpDir, room: widest(band.map((x) => x.lumpPct)) } : undefined,
      sub: t ? t.lumpSub : undefined,
    },
  ];
  const layout = useCallback((w: number) => (r ? layoutDca(r, w) : emptyModel(Math.max(240, Math.round(w)), w < 480 ? 220 : 300, "No buys")), [r]);
  const table = r ? dcaTable(r) : null;
  return (
    <>
      <div className="dca-in">
        <div className="dca-f">
          <label className="dca-k" htmlFor={id}>
            <span className={bad ? "sr-only" : undefined}>Amount per buy</span>
            {bad ? (
              <span className="dca-bad" aria-hidden="true">
                1 to 1,000,000
              </span>
            ) : null}
          </label>
          <span className="dca-amt dca-ctl">
            <span aria-hidden="true">$</span>
            <input
              id={id}
              type="text"
              inputMode="decimal"
              enterKeyHint="done"
              autoComplete="off"
              spellCheck={false}
              maxLength={10}
              value={draft ?? amountInput(amount)}
              aria-invalid={bad || undefined}
              aria-describedby={`${id}-h`}
              onChange={onAmount}
              onFocus={() => {
                before.current = amount;
              }}
              onBlur={onBlur}
            />
          </span>
          {/* hidden: read as the box's description only, never in the reading flow or on the page without JavaScript
              (sr-only as well, so the hub's no-sentence guard counts it as unseen text) */}
          <span className="sr-only" hidden id={`${id}-h`}>
            US dollars, 1 to 1,000,000
          </span>
          <span className="dca-fix">{amountText(amount)}</span>
        </div>
        <div className="dca-f">
          <span className="dca-k">Every</span>
          <div className="dca-ctl">
            <Seg label="Buy every" options={EVERY_OPTIONS} value={every} onChange={(e) => setDca({ ...stored, every: e })} />
          </div>
          <span className="dca-fix">{EVERY_LABEL[every]}</span>
        </div>
        <div className="dca-f">
          <span className="dca-k">Over</span>
          <div className="dca-ctl">
            <Seg label="Over" options={ranges} value={range} onChange={(v) => setDca({ ...stored, range: v })} />
          </div>
          <span className="dca-fix">{range}</span>
        </div>
      </div>
      <div className="c-top">
        <StatTiles items={items} />
      </div>
      <div className="c-bar">
        <Legend
          label="Key"
          items={[
            { label: "Value", key: "price", shape: "line" },
            { label: "Invested", key: "tick", shape: "step" },
          ]}
        />
        {/* ALL reaches back before Hyperliquid listed TAO: "MEXC spot, then Hyperliquid perp" (charts/dca.ts dcaSource) */}
        <p className="c-src">{dcaSource(r)}</p>
      </div>
      <ChartFigure id="dca-f" question={title} answer={r ? dcaAnswer(r) : "No buys in this range."} layout={layout} design="full" className="bt-ts" focusStart="last" />
      <ChartMore
        how={r ? <HowTo items={dcaHow(r)} /> : undefined}
        table={table ? <TableView caption={table.caption} columns={table.columns} rows={table.rows} /> : undefined}
      />
    </>
  );
}
