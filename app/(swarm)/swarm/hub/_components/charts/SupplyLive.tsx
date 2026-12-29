"use client";

import { useCallback, useMemo, useState } from "react";
import {
  SUPPLY_KEYS,
  burnKey,
  layoutSupply,
  layoutSupplyUsd,
  supplyAnswer,
  supplyCap,
  supplyHow,
  supplyTable,
  supplyTiles,
  supplyUsdAnswer,
  supplyUsdHow,
  supplyUsdTable,
  supplyUsdTiles,
  type BurnKey as BurnKeyLine,
  type SupplyTile,
  type SupplyUsd,
  type SupplyView,
} from "@/lib/hub/charts/supply";
import type { ScreenerUnit } from "@/lib/hub/bittensorScreener";
import { usdPrice } from "@/lib/hub/format";
import { liveTaoUsd } from "@/lib/hub/live";
import { useLiveMids } from "../liveData";
import ChartFigure from "./ChartFigure";
import HowTo, { ChartMore } from "./HowTo";
import Legend from "./Legend";
import Seg from "./Seg";
import StatTiles, { TileUnit } from "./StatTiles";
import TableView from "./TableView";

// Supply and halving, the client part (Dec 14, 2026; τ or $ since Dec 15, 2026): the tiles with the τ or $ switch on
// their row, the key, the chart, How to read this and the table, in the order and with the classes of ChartPanel. The
// switch is the Bittensor section's one τ or $ choice (unitStore.ts, the screener's): without JavaScript, and until
// hydration, τ (the $ button is hidden then, charts-bittensor.css). $ is offered only with a TAO price and the dollar
// history (the server's, lib/hub/charts/supply.ts supplyUsd). Hyperliquid's live TAO mid (lib/hub/live.ts liveTaoUsd,
// six significant digits, once newer than the server's price; `at` is when the server's was read, 0 for the chain's
// oracle) moves Market cap, and in $ the schedule, the inflation tile and its How line. Every other number is the
// snapshot's, the seed's or the archive's and never moves between refreshes.

/** A live value's room: the served text's width, its digits as 0s. */
function room(text: string): string {
  return text.replace(/\d/g, "0");
}

/**
 * A text with its phone form: the full text, and under `compact.under` px of panel body (charts-bittensor.css) the
 * compact one instead ("+103K", "3,600 τ a day"), the full one kept for screen readers.
 */
function phoneText(full: string, compact: { text: string; under: 520 | 440 | 300 } | undefined) {
  return compact ? (
    <span className={`bt-v bt-v${compact.under}`}>
      <span className="bt-vf">{full}</span>
      <span className="bt-vs" aria-hidden="true">
        {compact.text}
      </span>
    </span>
  ) : (
    full
  );
}

/** A tile's value: the full text, or on phones its compact form (phoneText); then the unit. */
function tileValue(t: SupplyTile) {
  if (t.value === null) return null;
  const v = phoneText(t.value, t.compact);
  return t.unit ? (
    <>
      {v} <TileUnit>{t.unit}</TileUnit>
    </>
  ) : (
    v
  );
}

/**
 * The pool tax burn's line of the key (Dec 17, 2026, lib/hub/charts/supply.ts burnKey): its lead, then label and value
 * pairs in the legend's type, no mark (nothing of it is drawn on the chart), and last a link to the burns page, "Burn
 * tracker" (Dec 18, 2026: the words people search; its arrow drawn by charts-bittensor.css).
 */
function BurnKey({ line, href }: { line: BurnKeyLine; href: string }) {
  return (
    <ul className="legend bt-burn" aria-label={line.lead}>
      <li className="bt-burn-h" aria-hidden="true">
        {line.lead}
      </li>
      {line.items.map((it) => (
        <li key={it.label}>
          <span>{it.label}</span>
          <b className="num">{it.value}</b>
        </li>
      ))}
      <li className="bt-burn-go">
        <a href={href}>Burn tracker</a>
      </li>
    </ul>
  );
}

export type SupplyChartProps = {
  /** The τ view (the server's, lib/hub/charts/supply.ts supplyView). */
  view: SupplyView;
  /** The dollar history (supplyUsd), null without the closes back to genesis. */
  usd: SupplyUsd | null;
  /** The section's TAO price and when it was read (0: the chain's oracle), null without one. */
  taoUsd: { px: number; at: number } | null;
  title: string;
  /** The burns page (lib/hub/links.ts hubLinks burns), linked from the pool tax burn's line of the key. */
  burnsHref: string;
};

export default function SupplyChart({ view, usd, taoUsd, title, burnsHref }: SupplyChartProps) {
  const hl = useLiveMids();
  const px = useMemo(() => (taoUsd ? liveTaoUsd(taoUsd.px, taoUsd.at, hl) : null), [taoUsd, hl]);
  // its own switch, from TAO: the supply is a count of TAO, and dollars are the other way to look at it
  const [chosen, setChosen] = useState<ScreenerUnit>("tao");
  const dollars = useMemo(() => (usd !== null && px !== null && px > 0 ? { usd, px } : null), [usd, px]);
  const unit: ScreenerUnit = chosen === "usd" && dollars ? "usd" : "tao";
  const tiles = unit === "usd" && dollars ? supplyUsdTiles(view, dollars.usd, dollars.px) : supplyTiles(view);
  // the server's own texts: the room a live value keeps, so a tick never widens its tile
  const served = unit === "usd" && dollars && taoUsd ? supplyUsdTiles(view, dollars.usd, taoUsd.px) : null;
  const cap = supplyCap(view.now.issuedTao, px);
  const servedCap = taoUsd ? supplyCap(view.now.issuedTao, taoUsd.px) : null;
  const layout = useCallback((w: number) => (unit === "usd" && dollars ? layoutSupplyUsd(view, dollars.usd, dollars.px, w) : layoutSupply(view, w)), [unit, dollars, view]);
  const how = unit === "usd" && dollars ? supplyUsdHow(view, dollars.usd, dollars.px) : supplyHow(view);
  const table = unit === "usd" && dollars ? supplyUsdTable(view, dollars.usd, dollars.px) : supplyTable(view);
  const answer = unit === "usd" && dollars ? supplyUsdAnswer(dollars.usd, dollars.px) : supplyAnswer(view);
  // the pool tax burn in each unit's key (the $ one at the live TAO price), null without it
  const burnTao = burnKey(view);
  const burnUsd = dollars ? burnKey(view, dollars.px) : null;
  return (
    <>
      <div className="c-top">
        <StatTiles
          items={[
            ...tiles.map((t, i) => {
              const s = served && t.live ? served[i] : null;
              return {
                label: t.label,
                short: t.short,
                value: tileValue(t),
                room: s && s.value ? [room(s.value)] : undefined,
                sub: t.sub === undefined ? undefined : phoneText(t.sub, t.subCompact),
              };
            }),
            // without a TAO price the tile is left out, never n/a
            ...(cap ? [{ label: "Market cap", short: "Mkt cap", value: cap.cap, room: servedCap ? [room(servedCap.cap)] : undefined, sub: `FDV ${cap.fdv}` }] : []),
          ]}
        />
        <div className="ctrls" title={dollars ? `1 τ = ${usdPrice(dollars.px)}` : undefined}>
          <Seg
            label="Amounts in"
            options={[
              { value: "tao", label: "τ" },
              { value: "usd", label: "$", disabled: !dollars },
            ]}
            value={unit}
            onChange={(u: ScreenerUnit) => setChosen(u)}
          />
        </div>
      </div>
      <div className="c-bar">
        {/* both units' keys in one grid cell, the other one hidden, so the row is as tall in τ as in $ and the switch
            never moves the chart (review, Dec 15, 2026: at 390 px the $ key took two lines, the τ key one) */}
        <div className="bt-sup-keys">
          <div className={unit === "usd" ? "bt-sup-off" : undefined} aria-hidden={unit === "usd" ? true : undefined}>
            <Legend
              label="Key"
              items={[
                { label: SUPPLY_KEYS.line, key: "price", shape: "line" },
                { label: SUPPLY_KEYS.schedule, key: "price", shape: "line", faint: true },
                { label: SUPPLY_KEYS.ref, key: "ref", shape: "line" },
              ]}
            />
            {burnTao ? <BurnKey line={burnTao} href={burnsHref} /> : null}
          </div>
          <div className={unit === "usd" ? undefined : "bt-sup-off"} aria-hidden={unit === "usd" ? undefined : true}>
            <Legend
              label="Key"
              items={[
                { label: SUPPLY_KEYS.usdLine, key: "price", shape: "line" },
                { label: SUPPLY_KEYS.usdSchedule, key: "price", shape: "line", faint: true },
              ]}
            />
            {burnUsd ? <BurnKey line={burnUsd} href={burnsHref} /> : burnTao ? <BurnKey line={burnTao} href={burnsHref} /> : null}
          </div>
        </div>
      </div>
      <ChartFigure id="sup-f" question={title} answer={answer} layout={layout} design="full" className="bt-ts bt-sup" />
      <ChartMore how={<HowTo items={how} />} table={<TableView caption={table.caption} columns={table.columns} rows={table.rows} />} />
    </>
  );
}
