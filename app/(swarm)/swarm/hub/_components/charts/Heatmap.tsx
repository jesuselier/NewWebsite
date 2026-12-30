"use client";

import { Component, Suspense, lazy, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { AnchorTimes } from "@/lib/hub/bittensorRecent";
import { hiddenCols, logoSrc, monogram, monogramSlot, type ColKey, type ScreenerItem } from "@/lib/hub/bittensorScreener";
import type { FlowWindow } from "@/lib/hub/subnetFlows";
import { BUBBLE_AD_HOW, COIN_AD_HOW, COIN_DOWN_HOW, COIN_MOVER_WORDS, HEAT_VIEWS, bubbleHow, coinBubbleHow, coinHow, type HeatView } from "@/lib/hub/charts/bubbleView";
import {
  MARKET_SIZES,
  MARKET_STEPS,
  MOVER_FLOOR,
  MOVER_ROWS,
  OTHER_KEY,
  SUBNET_DEFAULT_WINDOW,
  SUBNET_STEPS,
  SUBNET_WINDOWS,
  edgeWords,
  heatGeometryCache,
  layoutHeatmap,
  marketAnswer,
  marketOtherWords,
  marketStats,
  marketTable,
  marketTiles,
  moverLists,
  moverPool,
  moverRows,
  weightedLabel,
  subnetMoverFloor,
  subnetAnswer,
  subnetMoverLists,
  subnetMoverRows,
  subnetOtherWords,
  subnetStats,
  subnetTable,
  subnetTiles,
  type HeatModel,
  type HeatTile,
  type MarketSize,
  type MoverRow,
  type SubnetWindow,
} from "@/lib/hub/charts/heatmap";
import { direction, num, signedPct, utcClock, utcTime } from "@/lib/hub/format";
import { inDollars, liveHour, liveMarketCoins, liveScreenerItems, liveTaoUsd, type TaoThen } from "@/lib/hub/live";
import { thousandPerps, type MarketCoin } from "@/lib/hub/market";
import { pickHit } from "@/lib/hub/viz/model";
import { useCoinGecko } from "../coinStore";
import { useUnit } from "../../../subnets/_components/unit";
import { useLiveChain, useLiveMids, useStill } from "../liveData";
import { dropHeatView, setHeatView, useMarketView, useSubnetView } from "../viewStore";
import SubnetDetail, { type Daily, type TaoUsd } from "../SubnetDetail";
import ChartFigure, { DESIGN } from "./ChartFigure";
import HowTo, { ChartMore, type HowItem } from "./HowTo";
import Seg from "./Seg";
import StatTiles, { TileUnit } from "./StatTiles";
import TableView from "./TableView";
import { useChartWidth } from "./useChartWidth";
import type { BubbleFieldProps } from "./BubbleField";

/** What a big subnet tile shows in its logo slot: our own cached logo route (or none), over a monogram disc. */
/** alt: the subnet's name (Dec 20, 2026: Bing counts alt="" as missing; the layer is aria-hidden, so screen readers still skip it). */
export type Mark = { src: string | null; letter: string; slot: number; alt: string };

/** Plots under 600 px are phones: the tiles too small to see merge into one "Other N" tile. */
export const PHONE_W = 600;

const pct = (x: number) => `${Math.round(x * 100000) / 1000}%`;

/**
 * The Bubbles view (charts/BubbleField.tsx and its engine) is a chunk of its own, never in the page's first load.
 * `warm` fetches it on intent (Dec 20, 2026, speed audit): a mouse entering a heatmap's switch, a press or a touch
 * starting on it, or focus reaching it; and at once when a heatmap opens on Bubbles (ViewSwitch), which the crypto one
 * does unless this browser stored Tiles (Dec 21, 2026: viewStore.ts). A finger's
 * press comes before its click, so the fetch starts with the tap, and until it lands the tiles stay, in the height the
 * field will take (HeatFigure's Suspense). Before, it was fetched a second after the load once a switch was within a
 * screen of the view (Dec 16, 2026). Never rendered on the server (the server's view is Tiles), so
 * nothing is preloaded. A failed fetch (a dropped connection, or a deploy since the page loaded: old chunk names are gone) costs the panel nothing:
 * FieldBoundary shows the tiles and the heatmap's switch goes back to Tiles for this page (Dec 16, 2026 review: one
 * failed fetch replaced the whole hub with "This page couldn't load"). The stored choice stays, so a reload or the next
 * visit tries Bubbles again. A press on Bubbles now asks again too, but Turbopack's runtime keeps a failed chunk for the
 * page's life (checked on the 16.2.4 build), so in practice it falls back to Tiles at once.
 */
let fieldLoad: Promise<typeof import("./BubbleField")> | null = null;
const loadField = () => {
  if (!fieldLoad) {
    fieldLoad = import("./BubbleField").catch((e: unknown) => {
      fieldLoad = null;
      throw e;
    });
  }
  return fieldLoad;
};
const field = { View: lazy(loadField) };
/** After a failure: a fresh lazy view, so the next press asks again (React keeps a lazy's failure for good). */
const resetField = () => {
  field.View = lazy(loadField);
};
const warm = () => {
  loadField().catch(() => {
    // a failed warm-up is tried again when Bubbles is picked
  });
};

/** The Bubbles view's error boundary: on any failure (its chunk, or the field itself) the tiles, and Tiles again. */
class FieldBoundary extends Component<{ fallback: ReactNode; onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    resetField();
    this.props.onFail();
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** A tile that can be a bubble: a size and a reading (or a "new" subnet's text). */
const bubbleable = (t: HeatTile) => Number.isFinite(t.size) && t.size > 0 && (!!t.text || (typeof t.change === "number" && Number.isFinite(t.change)));

/**
 * The View switch (Tiles | Bubbles), first in a heatmap's controls; hidden without JavaScript (charts-heatmap.css). It
 * fetches the Bubbles chunk on intent (`warm`): a mouse entering it, a press or a touch starting on it, focus reaching
 * it; and at once when the heatmap opens on Bubbles (viewStore.ts: `view` is "bubbles" from the render after hydration:
 * the crypto heatmap's default, or a stored choice), so the chunk loads beside the rest of the page instead of after the
 * field asks.
 */
function ViewSwitch({ view, onChange }: { view: HeatView; onChange: (v: HeatView) => void }) {
  useEffect(() => {
    if (view === "bubbles") warm();
  }, [view]);
  return (
    <div className="hm-view" onMouseEnter={warm} onPointerDown={warm} onTouchStart={warm} onFocus={warm}>
      <Seg label="View" options={HEAT_VIEWS} value={view} onChange={onChange} />
    </div>
  );
}

/**
 * A tile's logo: our own route's 64 px WebP on a light backing, which fades in once loaded. Nothing shows while it
 * loads (no placeholder letter that a logo then replaces); a tile whose logo is missing (no image, the route's 1 px "no
 * logo" answer, or an error) shows its monogram disc instead. Lazy since Dec 20, 2026 (speed audit): the subnet and
 * shorts heatmaps sit far below the first screen on a phone, and an eager image also put a preload tag in the head;
 * the hydration check below skips a deferred lazy image (no currentSrc yet). Its alt is the subnet's name; the layer
 * is aria-hidden, and the tile's tooltip and the table name it.
 */
function HeatLogo({ mark, size, style, on }: { mark: Mark; size: number; style: CSSProperties; on: boolean }) {
  const [state, setState] = useState<"wait" | "on" | "none">(mark.src ? "wait" : "none");
  const ref = useRef<HTMLImageElement>(null);
  // an image that loaded or failed before hydration fired its event before React listened
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.currentSrc) setState(img.naturalWidth > 1 ? "on" : "none");
  }, []);
  return (
    <span className={`hm-lg${on ? " on" : ""}`} style={style}>
      {state === "none" ? (
        <span className="hm-mono" data-s={mark.slot} style={{ fontSize: `${Math.max(8, Math.round(size * 0.48))}px` }}>
          {mark.letter}
        </span>
      ) : null}
      {mark.src && state !== "none" ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small icon from our own cached route; next/image adds nothing here
        <img
          ref={ref}
          className={`hm-img${state === "on" ? " on" : ""}`}
          src={mark.src}
          loading="lazy"
          fetchPriority="low"
          decoding="async"
          width={64}
          height={64}
          alt={mark.alt}
          onError={() => setState("none")}
          onLoad={(e) => setState(e.currentTarget.naturalWidth > 1 ? "on" : "none")}
        />
      ) : null}
    </span>
  );
}

/** The logos over one model's svg, placed in percent of the figure (so they scale with a server variant). */
function LogoLayer({ model, marks, active, className }: { model: HeatModel; marks: Map<string, Mark>; active: string | null; className: string }) {
  return (
    <div className={`hm-logos${active ? " is-hover" : ""}${className}`} aria-hidden="true">
      {model.logos.map((l) => {
        const mark = marks.get(l.key);
        if (!mark) return null;
        return (
          <HeatLogo
            key={l.key}
            mark={mark}
            size={l.s}
            on={l.key === active}
            style={{ left: pct(l.x / model.w), top: pct(l.y / model.h), width: pct(l.s / model.w) }}
          />
        );
      })}
    </div>
  );
}

/**
 * The heatmap's figure: ChartFigure (the svg, hover, the arrow keys in rank order, the tooltip) with the logos (the
 * subnet heatmap's and the shorts heatmap's, charts/ShortsHeatmap.tsx; the crypto heatmap passes none) drawn over it
 * as HTML, and activation: a click, a tap or Enter on a
 * tile calls `onActivate` with its key ("other" for the phones' merged tile). Laid out again at the plot's exact width
 * after mount and on every resize; before that, the server's three design widths (ChartFigure DESIGN.full), the logos
 * with them.
 */
export function HeatFigure({
  id,
  title,
  answer,
  label,
  layout,
  marks,
  onActivate,
  view = "tiles",
  bubbles,
  bubblesWait = false,
}: {
  id: string;
  title: string;
  answer: string;
  label: string;
  layout: (width: number) => HeatModel;
  marks?: Map<string, Mark>;
  onActivate?: (key: string) => void;
  /** Tiles (the treemap) or Bubbles (the same tiles as a field of bubbles, once the plot's width is known) */
  view?: HeatView;
  bubbles?: Omit<BubbleFieldProps, "width" | "title" | "marks" | "onActivate">;
  /**
   * the field's data is on its way (the crypto heatmap's CoinGecko coins, Dec 17, 2026): the tiles stay, in the height
   * the field will take, as while the Bubbles code loads
   */
  bubblesWait?: boolean;
}) {
  const [ref, width] = useChartWidth<HTMLDivElement>();
  // the switch's tap commits the pressed button at once; the figure follows in a render React can interrupt (the
  // view comes from a store, whose updates are never transitions; Dec 16, 2026: the switch was one long task)
  const figView = useDeferredValue(view);
  // the field mounts only with a tile it can draw (a reading); data-hk below follows the same test
  const fieldable = !!bubbles && bubbles.tiles.some(bubbleable);
  const asBubbles = figView === "bubbles" && width !== null && fieldable && !bubblesWait;
  const model = useMemo(() => (width === null ? null : layout(width)), [layout, width]);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const index = model && activeKey !== null ? model.keys.indexOf(activeKey) : -1;
  const active = index >= 0 ? index : null;
  const activate = (i: number | null) => {
    if (i === null || !model || !onActivate) return;
    const key = model.keys[i];
    if (key !== undefined) onActivate(key);
  };
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (asBubbles || !model || !onActivate) return;
    const svg = e.currentTarget.querySelector<SVGSVGElement>(".c-plot > svg");
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    if (!r.width || !r.height) return;
    activate(pickHit(model, ((e.clientX - r.left) * model.w) / r.width, ((e.clientY - r.top) * model.h) / r.height));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (asBubbles || (e.key !== "Enter" && e.key !== " ") || !onActivate || active === null) return;
    if (!(e.target instanceof HTMLElement) || !e.target.classList.contains("c-plot")) return;
    e.preventDefault();
    activate(active);
  };
  const layers = !marks ? [] : model ? [{ m: model, cls: "" }] : DESIGN.full.map((w, i) => ({ m: layout(w), cls: ` cv-${i + 1}` }));
  const tilesFigure = (
    <>
      <ChartFigure
        id={id}
        question={title}
        answer={answer}
        label={label}
        layout={layout}
        design="full"
        className="hm-plot"
        active={active}
        onActive={(i) => setActiveKey(i === null || !model ? null : (model.keys[i] ?? null))}
      />
      {marks
        ? layers.map((l) => <LogoLayer key={l.cls || "x"} model={l.m} marks={marks} active={l.cls ? null : activeKey} className={l.cls} />)
        : null}
    </>
  );
  return (
    // the plot inside is the focusable, labelled control (role group, arrow keys); this wrapper only adds click and Enter.
    // data-hk names the heatmap for charts-heatmap.css: while html[data-hv] says its stored view is Bubbles (the page's
    // inline script, then viewStore.ts), a desktop-wide figure holds the taller field's height from the first paint. Only
    // when the field will mount (a tile with a reading): Bubbles with none keeps the tiles at their own height
    <div className="hm-fig" ref={ref} onClick={onClick} onKeyDown={onKeyDown} data-hk={bubbles && fieldable ? bubbles.kind : undefined}>
      {asBubbles && bubbles && width !== null ? (
        // the tiles stay while the Bubbles chunk loads (in the height the field will take, so nothing moves when it
        // swaps in), and come back if it fails
        <FieldBoundary fallback={tilesFigure} onFail={() => dropHeatView(bubbles.kind)}>
          <Suspense fallback={tilesFigure}>
            <field.View {...bubbles} width={width} title={title} marks={marks} onActivate={onActivate} />
          </Suspense>
        </FieldBoundary>
      ) : (
        tilesFigure
      )}
    </div>
  );
}

/** Opens the panel's table view (the phones' "Other N" tile) and moves focus into it. */
export function openTable(from: HTMLElement | null) {
  const body = from ? from.closest(".c-body") : null;
  const details = body ? body.querySelector<HTMLDetailsElement>("details.tv") : null;
  if (!details) return;
  // by its button, as a reader does: the table is made by that press (TableView.tsx), and is there at the next frame
  if (!details.open) details.querySelector<HTMLElement>("summary")?.click();
  requestAnimationFrame(() => {
    details.querySelector<HTMLElement>(".tv-wrap")?.focus();
    details.scrollIntoView({ block: "nearest" });
  });
}

/** A Top mover's chip; it updates live, so its number keeps the width of "+000.0%" (StatDelta.room). */
function chipOf(x: number) {
  const d = direction(x, 1);
  return { text: signedPct(x, 1), dir: d, room: "+000.0%" };
}

// ---------- the crypto heatmap (Market sentiment)

export type MarketHeatmapProps = {
  /** The perps in the heatmap (lib/hub/market.ts marketCoins), largest volume first. */
  coins: MarketCoin[];
  /** How many perps the marks read listed, delisted ones left out (the heatmap shows those with a mark and 24H volume). */
  listed: number;
  /** When the marks were read (ms): live mids read after it move the prices, changes and colours. */
  asOf: number;
  title: string;
  /** What shares the lists' row under the figure: the macro calendar (MacroTable), made once by the server's panel. */
  macro?: ReactNode;
};

/**
 * One of the Gainers and Losers 24H lists under the treemap: a head (its name, the floor) and a three-column table,
 * Coin, 24H %, Vol 24H $ (phones: Coin and 24H %); the subnet heatmap's lists pass their own floor and heads (Subnet,
 * the window's %, MCap τ) and a name after each SN. Its rows are the list's members still on its side at their live
 * prices (moverRows); its box keeps the height of MOVER_ROWS rows and its columns a fixed width (charts-heatmap.css
 * .mv), so a live change, or a row that leaves, never moves anything. Whether the list shows is decided by its members,
 * fixed at the refresh (`members`), never by the live rows: when every member crosses zero between refreshes the head
 * and the empty box stay (Dec 14, 2026: the whole list left, moving the page up by 231 px on a phone). A list with no
 * member at the refresh is left out.
 */
function MoverList({
  id,
  title,
  rows,
  members,
  floor = `${MOVER_FLOOR}+ vol`,
  heads = ["Coin", "24H %", "Vol 24H $"],
}: {
  id: string;
  title: string;
  rows: MoverRow[];
  members: number;
  /** The floor's words in the head (the subnet lists: "10K τ+ cap"). */
  floor?: string;
  /** The three column heads (the subnet lists: Subnet, the window's %, MCap τ). */
  heads?: [string, string, string];
}) {
  if (!members) return null;
  return (
    <div className="mv-l">
      <div className="mv-head">
        <h4 className="mv-t" id={id}>
          {title}
        </h4>
        <p className="c-src mv-f">{floor}</p>
      </div>
      <div className="mv-box">
        <table className="mv-tb" aria-labelledby={id}>
          <colgroup>
            <col />
            <col className="mv-cc" />
            <col className="mv-cv" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{heads[0]}</th>
              <th scope="col" className="n">
                {heads[1]}
              </th>
              <th scope="col" className="n">
                {heads[2]}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.coin}>
                <th scope="row" title={r.name ? `${r.coin} ${r.name}` : r.coin}>
                  {r.coin}
                  {r.name ? <span className="mv-n">{` ${r.name}`}</span> : null}
                </th>
                <td className="n">
                  <span className={`chg ${r.dir}`}>{r.change}</span>
                </td>
                <td className="n">{r.vol}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * The crypto heatmap (Market sentiment): every perp listed on Hyperliquid's main market with 24H volume, by
 * Hyperliquid's own names, no logos. Three tiles (perps up in 24h of all shown, the 24h change weighted by the tiles'
 * size, the largest move of a perp with MOVER_MIN_VOL_USD or more of 24h volume) with the size toggle on their row (it
 * names the size, so no unit line), the figure, then the Gainers and Losers 24H lists (the same floor) with the macro
 * calendar beside them, under them in a narrower body (`macro`, Dec 21, 2026); How to read this and the table under it,
 * from the icons in the header. Tile area: 24h volume by default, or open interest (the
 * server's, until the next refresh); colour: the 24h change on the 7-step scale, of the live mid once one is newer than
 * the marks (lib/hub/live.ts liveMarketCoins: the same formula and steps as the server's marks). The lists' members
 * and order are fixed when the coins arrive (the first render, then each page refresh) from the prices shown then;
 * between refreshes only their numbers move.
 */
export function MarketHeatmapBody({ coins: served, listed, asOf, title, macro }: MarketHeatmapProps) {
  const hl = useLiveMids();
  const coins = useMemo(() => liveMarketCoins(served, asOf, hl), [served, asOf, hl]);
  const readAt = hl && hl.t > asOf ? hl.t : asOf;
  const view = useMarketView();
  // the Bubbles view's coins (Jesus, Dec 17, 2026: "put top 100 coins by market cap only on crypto bubblemaps"):
  // CoinGecko's largest real coins, asked only while Bubbles is shown (coinStore.ts, lib/hub/coingecko.ts); until the
  // first answer the tiles stay, and while none can be used the field shows the perps as before. The field's data never
  // follows the switch's urgent `view`, only the answer: on a tap of Tiles the figure still shows the field until its
  // deferred render (HeatFigure figView), and a field handed the perps in that render placed 100 new bodies before the
  // tap could paint (Dec 17, 2026 review: a 370 ms click on desktop). How to read this and the size switch follow `view`
  const cg = useCoinGecko(view === "bubbles");
  const coinField = cg.status === "ok" ? cg.field : null;
  const coinsOn = view === "bubbles" && cg.status !== "down";
  // the field's source under it, on the legend's line, while it shows the coins (the panel's source line and stamp stay
  // Hyperliquid's perps, as the tiles, Up 24H, the weighted change, Top mover and the lists are)
  const coinNote = useMemo(() => (coinField ? [`CoinGecko, ${utcClock(coinField.asOf)}`, "CoinGecko"] : undefined), [coinField]);
  const [by, setBy] = useState<MarketSize>("vol");
  const wrap = useRef<HTMLDivElement>(null);
  const tiles = useMemo(() => marketTiles(coins, by), [coins, by]);
  // the tiles' places, kept between the live mids' prices (they move a tile's change and colour, never its volume or
  // open interest, so never its area: heatmap.ts heatGeometry); each layout fills and labels them again
  const [geometry] = useState(heatGeometryCache);
  const layout = useCallback(
    (w: number) => layoutHeatmap(tiles, w, { steps: MARKET_STEPS, caption: "24H change", merge: w < PHONE_W, logos: false, otherWords: marketOtherWords(by), geometry }),
    [tiles, by, geometry],
  );
  const stats = useMemo(() => marketStats(coins, by), [coins, by]);
  const answer = useMemo(() => marketAnswer(coins, by), [coins, by]);
  // the lists' members and order: from the prices on screen when the served coins arrive (the server's at hydration, so
  // the server HTML and the first render agree), fixed until the next refresh brings new served coins
  const [lists, setLists] = useState(() => ({ served, order: moverLists(coins) }));
  if (lists.served !== served) setLists({ served, order: moverLists(coins) });
  const gainers = useMemo(() => moverRows(lists.order.up, coins, "up"), [lists, coins]);
  const losers = useMemo(() => moverRows(lists.order.down, coins, "down"), [lists, coins]);
  // the Top mover's name keeps the width of the widest it can take until the refresh: the perps at the floor (their
  // volume is the last read's, so the pool is fixed until then)
  const topRoom = useMemo(() => moverPool(served).map((c) => c.coin), [served]);
  const onActivate = useCallback((key: string) => {
    if (key === OTHER_KEY) openTable(wrap.current);
  }, []);
  // the Bubbles field always holds the perps the panel names: the Top mover and the Gainers and Losers lists' members
  const topCoin = stats.top ? stats.top.coin : null;
  const must = useMemo(() => [...(topCoin ? [topCoin] : []), ...lists.order.up, ...lists.order.down], [topCoin, lists]);
  const thousands = thousandPerps(coins);
  // the table: the same element until the coins change, so a switch of the view or the size never renders it again
  const table = useMemo(
    () => (
      <TableView
        caption={`The ${num(coins.length)} Hyperliquid perps in the heatmap, largest 24H volume first, amounts and prices in US dollars`}
        columns={[{ label: "Coin" }, { label: "24H", numeric: true }, { label: "Vol 24H $", numeric: true }, { label: "OI $", numeric: true }, { label: "Price $", numeric: true }]}
        rows={marketTable(coins)}
      />
    ),
    [coins],
  );
  const how: HowItem[] = [
    { term: "Size", text: by === "vol" ? "24H trading volume, USD" : "Open interest times the mark price, USD" },
    { term: "Colour", text: `24H change of the price as the tile shows it: grey at 0.0%, coral down, teal up; lighter from ${edgeWords(MARKET_STEPS)}` },
    { term: "Price", text: "Hyperliquid's mid, live; the 24H change is measured from the mark 24 hours ago" },
    { term: "Up 24H", text: "perps whose 24H change reads +0.01% or more" },
    { term: "Weighted", text: `the 24H change weighted by ${by === "vol" ? "24H volume" : "open interest"}, the tiles' size` },
    {
      term: "Top mover",
      text: `the largest 24H move, up or down, of the ${num(stats.pool)} perps with ${MOVER_FLOOR} or more of 24H volume, in either size view`,
    },
    {
      term: "Gainers",
      text: `the ${MOVER_ROWS} largest 24H rises of those perps, Losers the ${MOVER_ROWS} largest falls; ordered at each page refresh, prices live, a row whose change crosses zero leaves until the next one`,
    },
    { term: "Perps", text: `${num(coins.length)} of the ${num(listed)} listed on Hyperliquid's main market: each one with a mark and 24H volume, largest volume first` },
    {
      term: "Names",
      text: `Hyperliquid's own${thousands.length ? `; ${thousands.join(", ")} each trade 1,000 of the token, so their price is per 1,000` : ""}`,
    },
    { term: "Source", text: `Hyperliquid's public API: volume and open interest as of the page's last refresh, prices live, last at ${utcTime(readAt)}` },
    { term: "Phones", text: "tiles too small to see join Other, outlined, coloured by their weighted change; it opens the table" },
    { term: "US macro", text: "Fed and BLS schedules, in US Eastern time" },
    // the Bubbles view's lines, while it is shown (the server's Tiles HTML stays as it was): CoinGecko's coins, or the
    // perps until CoinGecko's list arrives or while it cannot be read
    ...(view === "bubbles"
      ? coinField
        ? [{ term: "Bubbles", text: coinBubbleHow(coinField.up, coinField.down, coinField.n) }, ...coinHow(coinField.asOf, coinField.n), { term: "Ad", text: COIN_AD_HOW }]
        : [{ term: "Bubbles", text: bubbleHow("mkt") }, ...(cg.status === "down" ? [{ term: "CoinGecko", text: COIN_DOWN_HOW }] : []), { term: "Ad", text: BUBBLE_AD_HOW }]
      : []),
  ];
  return (
    <div className="hm-body" ref={wrap}>
      <div className="c-top">
        <StatTiles
          items={[
            {
              label: "Up 24H",
              value: (
                <>
                  {num(stats.up)} <TileUnit>of {num(stats.known)}</TileUnit>
                </>
              ),
            },
            {
              label: weightedLabel(by),
              value: stats.weighted === null ? null : signedPct(stats.weighted, 2),
              tone: stats.weighted === null || direction(stats.weighted, 2) === "flat" ? undefined : (direction(stats.weighted, 2) as "up" | "down"),
            },
            // MOVER_FLOOR's words (tests/hub-heatmap-movers checks); no-break spaces: on a phone the label breaks only
            // after "mover," ("$10M+ vol" never alone or split)
            {
              label: "Top\u00a0mover, $10M+\u00a0vol",
              value: stats.top ? stats.top.coin : null,
              room: stats.top ? topRoom : undefined,
              delta: stats.top ? chipOf(stats.top.change) : undefined,
            },
          ]}
        />
        <div className="ctrls">
          <ViewSwitch view={view} onChange={(v) => setHeatView("mkt", v)} />
          {/* the tiles' size. The Bubbles show CoinGecko's coins by market cap, so it has no part there: while they are
              shown or on their way it is hidden and inert, its box kept so the View switch and the stat tiles never
              move on a tap (Dec 17, 2026 review: removed, it moved the switch 190 px from under the pointer on
              desktop). While CoinGecko's list cannot be read the field shows the perps and the size picks which (the
              largest by volume or open interest), as before */}
          <div className="ctrl-hold" style={coinsOn ? { display: "contents", visibility: "hidden" } : { display: "contents" }} inert={coinsOn} aria-hidden={coinsOn || undefined}>
            <Seg label={view === "bubbles" ? "Bubbles: largest by" : "Tile size"} options={MARKET_SIZES} value={by} onChange={setBy} />
          </div>
        </div>
      </div>
      <HeatFigure
        id="hm-mkt-f"
        title={title}
        answer={answer}
        label={`${title}, ${num(coins.length)} perps.`}
        layout={layout}
        onActivate={onActivate}
        view={view}
        bubbles={{
          kind: "mkt",
          steps: MARKET_STEPS,
          caption: "24H change, size by move",
          win: "24H",
          // CoinGecko's 100 coins (the biggest gainers and losers always in, then the largest by market cap), else the
          // perps (the panel's movers, then the largest by the size switch)
          ...(coinField
            ? { tiles: coinField.tiles, many: "coins", by: "market cap", scaleKey: "mkt|cg", must: coinField.must, moverWords: COIN_MOVER_WORDS, note: coinNote }
            : { tiles, many: "perps", by: by === "vol" ? "24H volume" : "open interest", scaleKey: `mkt|${by}`, must }),
          ad: true,
        }}
        bubblesWait={!coinField && cg.status !== "down"}
      />
      <div className="hm-under">
        {lists.order.up.length || lists.order.down.length ? (
          <div className="mv">
            <MoverList id="mv-up-t" title="Gainers 24H" rows={gainers} members={lists.order.up.length} />
            <MoverList id="mv-down-t" title="Losers 24H" rows={losers} members={lists.order.down.length} />
          </div>
        ) : null}
        {macro ? <div className="hm-mac">{macro}</div> : null}
      </div>
      <ChartMore how={<HowTo items={how} />} table={table} />
    </div>
  );
}

// ---------- the subnet heatmap (Bittensor)

export type SubnetHeatmapProps = {
  /** The screener's rows (the same numbers as the screener). */
  items: ScreenerItem[];
  /** The snapshot's block: live prices from a newer block move the rows' prices, changes and market caps. */
  block: number;
  /** When the 1H and 1D changes were read (the 5-minute archive read), and the 30-day history (1W). */
  recentAsOf: number | null;
  /** The 1H, 4H and 1D anchors' times (lib/hub/bittensorRecent.ts anchorTimes): live prices too far past one read n/a. */
  recentAnchors: AnchorTimes;
  histAsOf: number | null;
  /** TAO paid to all subnets a day and the Emission share panel's TAO price, for the detail's TAO a day. */
  daily: Daily | null;
  /** The page's TAO price for the dollars (null or absent: τ only). */
  taoUsd?: TaoUsd | null;
  /** TAO's dollar price where each change began (null: the changes stay in TAO). */
  then?: TaoThen | null;
  /** The subnet pages' address on this host, for the open subnet's links. */
  base: string;
  /** The screener's hidden columns (screenerData.ts): a hidden 1H hides the 1H window too. */
  hide?: ColKey[];
  /** The flow windows the detail shows. */
  flowOn?: Record<FlowWindow, boolean>;
  title: string;
};

/**
 * The subnet heatmap (Bittensor): every subnet, area its market cap in TAO, colour its change over 1H, 1D or 1W (the
 * window toggle; each window has its own shade edges). A click, a tap or Enter on a tile opens that subnet's detail (the
 * screener's SubnetDetail) under the heatmap, one at a time; its Close button or Escape closes it and focus returns to
 * the plot; it opens on the heatmap's window (1H opens 1D). Three tiles: subnets up over the window, the change
 * weighted by market cap, the largest move of a subnet of TOP_MOVER_MIN_TAO or more. Under the treemap (B4, Dec 15,
 * 2026), after the open subnet's detail, the window's Gainers and Losers lists, the crypto heatmap's MoverList on the
 * same floor as the Top mover: the screener sorted by that window, its first five rows each way (lib/hub/charts/
 * heatmap.ts subnetMoverLists).
 */
export function SubnetHeatmapBody({
  items: taken,
  block,
  recentAsOf,
  recentAnchors,
  histAsOf,
  daily,
  taoUsd = null,
  then = null,
  base,
  hide = [],
  flowOn,
  title,
}: SubnetHeatmapProps) {
  // the rows at the chain's live prices (lib/hub/live.ts, the screener's own derivation); the tiles' areas and order
  // stay the server's market caps until the next refresh, so no tile moves
  const bt = useLiveChain();
  // in the screener's own money: every change and amount in dollars unless the reader chose TAO there
  const mids = useLiveMids();
  const px = liveTaoUsd(taoUsd ? taoUsd.px : null, taoUsd ? taoUsd.at : 0, mids);
  const usd = useUnit(px !== null && px > 0) === "usd" ? px : null;
  const servedPx = usd !== null && taoUsd ? taoUsd.px : null;
  const served = useMemo(() => (servedPx === null ? taken : inDollars(taken, servedPx, then)), [taken, servedPx, then]);
  const items = useMemo(() => {
    const at = liveScreenerItems(taken, block, bt, recentAnchors);
    return usd === null ? at : inDollars(at, usd, then, liveHour(block, bt, recentAnchors));
  }, [taken, block, bt, recentAnchors, usd, then]);
  const area = useMemo(() => new Map(taken.map((it) => [it.netuid, it.marketCapTao])), [taken]);
  // a window is disabled only when its read is missing altogether (an old read still colours the tiles)
  const recentGone = recentAsOf === null;
  const monthGone = histAsOf === null;
  const gone = useMemo<SubnetWindow[]>(() => [...(recentGone ? (["1h", "1d"] as const) : []), ...(monthGone ? (["1w"] as const) : [])], [recentGone, monthGone]);
  // a 1H with no number on any subnet (the server's check, or the live prices') is not shown at all: no button, no
  // tooltip row (E1, the screener hides its column the same way)
  const h1Off = hide.includes("h1") || hiddenCols(items).includes("h1");
  const still = useStill() !== null;
  const hidden = useMemo<SubnetWindow[]>(() => (h1Off || still ? ["1h"] : []), [h1Off, still]);
  const windows = useMemo(() => SUBNET_WINDOWS.filter((w) => !hidden.includes(w.value)), [hidden]);
  const [picked, setPicked] = useState<SubnetWindow>(SUBNET_DEFAULT_WINDOW);
  const view = useSubnetView();
  // a window whose source is gone falls back to one that is not (its button is disabled); a hidden one to the default
  const want: SubnetWindow = hidden.includes(picked) ? SUBNET_DEFAULT_WINDOW : picked;
  const shown: SubnetWindow = gone.includes(want) ? (windows.find((w) => !gone.includes(w.value))?.value ?? want) : want;
  const win = SUBNET_WINDOWS.find((w) => w.value === shown)!;
  const [open, setOpen] = useState<number | null>(null);
  const [live, setLive] = useState("");
  const wrap = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);
  const openItem = open === null ? undefined : items.find((it) => it.netuid === open);
  const tiles = useMemo(() => subnetTiles(items, shown, gone, area, hidden, usd), [items, shown, gone, area, hidden, usd]);
  // the tiles' places, kept between the chain's live prices (the areas are the served market caps: heatmap.ts
  // heatGeometry); each layout fills and labels them again
  const [geometry] = useState(heatGeometryCache);
  const layout = useCallback(
    (w: number) =>
      layoutHeatmap(tiles, w, {
        steps: SUBNET_STEPS[shown],
        caption: `${win.label} change`,
        merge: w < PHONE_W,
        selected: openItem ? `sn${openItem.netuid}` : null,
        otherWords: subnetOtherWords(shown, usd),
        geometry,
      }),
    [tiles, shown, win.label, openItem, geometry, usd],
  );
  const stats = useMemo(() => subnetStats(items, shown, gone), [items, shown, gone]);
  // the Gainers and Losers lists (B4, Dec 15, 2026): members and order from the server's rows, as the screener sorts
  // them by the window (the page's last refresh), the numbers live; a member whose live change leaves its side leaves
  // its row until the refresh
  const lists = useMemo(() => subnetMoverLists(served, shown, gone), [served, shown, gone]);
  const gainers = useMemo(() => subnetMoverRows(lists.up, items, shown, "up", usd), [lists, items, shown, usd]);
  const losers = useMemo(() => subnetMoverRows(lists.down, items, shown, "down", usd), [lists, items, shown, usd]);
  // the Top mover's name ("SN120") keeps the width of the longest netuid's, digits as 0s (tabular figures)
  const snRoom = useMemo(() => [`SN${"0".repeat(String(Math.max(0, ...served.map((it) => it.netuid))).length)}`], [served]);
  const answer = useMemo(() => subnetAnswer(items, shown, gone, usd), [items, shown, gone, usd]);
  // the Bubbles field always holds the subnets the panel names: the Top mover and the window's Gainers and Losers
  const topSn = stats.top ? `sn${stats.top.label.slice(2)}` : null;
  const must = useMemo(() => [...(topSn ? [topSn] : []), ...lists.up.map((n) => `sn${n}`), ...lists.down.map((n) => `sn${n}`)], [topSn, lists]);
  const marks = useMemo(
    () =>
      new Map<string, Mark>(
        items.map((it) => [`sn${it.netuid}`, { src: it.logo ? logoSrc(it.netuid, it.logo) : null, letter: monogram(it.name), slot: monogramSlot(it.netuid), alt: it.name }]),
      ),
    [items],
  );
  const focusPlot = () => {
    const plot = wrap.current ? wrap.current.querySelector<HTMLElement>(".hm-fig .c-plot") : null;
    if (plot) plot.focus();
  };
  const close = () => {
    setOpen(null);
    setLive("");
    focusPlot();
  };
  const onActivate = useCallback(
    (key: string) => {
      if (key === OTHER_KEY) {
        openTable(wrap.current);
        return;
      }
      const netuid = Number(key.slice(2));
      const it = items.find((x) => x.netuid === netuid);
      if (!it) return;
      setOpen(netuid);
      setLive(`SN${netuid} ${it.name} detail open below the heatmap`);
    },
    [items],
  );
  // a detail that opens below the plot is brought into view (only as far as needed)
  useEffect(() => {
    const el = detail.current;
    if (open !== null && el && typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "nearest" });
  }, [open]);
  // the table: the same element until its rows change, so a switch of the view or the size never renders it again
  const table = useMemo(
    () => (
      <TableView
        caption={`Every subnet's market cap and ${win.label} change in ${usd === null ? "TAO" : "dollars"}, largest first`}
        columns={[{ label: "SN" }, { label: "Name" }, { label: `Market cap ${usd === null ? "τ" : "$"}`, numeric: true }, { label: win.label, numeric: true }]}
        rows={subnetTable(items, shown, gone, area, usd)}
      />
    ),
    [items, shown, gone, area, win.label, usd],
  );
  const how: HowItem[] = [
    { term: "Size", text: "Market cap, the screener's, as of the page's last refresh" },
    { term: "Colour", text: `${win.label} change as the tile shows it: grey at 0.0%, coral down, teal up; lighter from ${edgeWords(SUBNET_STEPS[shown])}` },
    {
      term: "Shades",
      text: `${windows.map((w) => `${w.label} ${edgeWords(SUBNET_STEPS[w.value])}`).join(", ")}: each window's own, set from the moves of Dec 4, 2026`,
    },
    { term: `Up ${win.label}`, text: `subnets whose ${win.label} change reads +0.01% or more` },
    { term: "Weighted", text: `the ${win.label} change weighted by market cap` },
    { term: "Top mover", text: `the largest ${win.label} move of a subnet with ${subnetMoverFloor(usd)} market cap or more` },
    // a label and number line (final review fixes, Dec 15, 2026); the footer's Subnet gainers, losers says the rest
    { term: "Gainers, Losers", text: `${MOVER_ROWS} each by ${win.label}, ${subnetMoverFloor(usd)} market cap or more` },
    { term: "Subnets", text: num(items.length) },
    { term: "Price", text: "every subnet's alpha price at the newest block, live" },
    { term: h1Off ? "1D" : "1H 1D", text: "against recent archive blocks" },
    { term: "1W", text: "against the daily archive history" },
    { term: "Open", text: "a tile opens its detail below, on the same window; Escape closes it" },
    { term: "Phones", text: "tiles too small to see join Other, outlined, coloured by their weighted change; it opens the table" },
    ...(view === "bubbles" ? [{ term: "Bubbles", text: bubbleHow("sn", win.label) }] : []),
  ];
  return (
    // Escape (when the plot's tooltip is already closed) closes the detail and returns focus to the plot
    <div
      className="hm-body"
      ref={wrap}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open !== null && !e.defaultPrevented) {
          e.preventDefault();
          close();
        }
      }}
    >
      <div className="c-top">
        <StatTiles
          items={[
            {
              label: `Up ${win.label}`,
              value: stats.known ? (
                <>
                  {/* "of 138" never splits (final review fixes, Dec 15, 2026: at 320 px a three digit count left "138"
                      alone on a line) */}
                  {num(stats.up)} <TileUnit>{`of\u00a0${num(stats.known)}`}</TileUnit>
                </>
              ) : null,
            },
            {
              label: "Cap weighted",
              value: stats.weighted === null ? null : signedPct(stats.weighted, 2),
              tone: stats.weighted === null || direction(stats.weighted, 2) === "flat" ? undefined : (direction(stats.weighted, 2) as "up" | "down"),
            },
            { label: "Top mover", value: stats.top ? stats.top.label : null, room: stats.top ? snRoom : undefined, delta: stats.top ? chipOf(stats.top.change) : undefined },
          ]}
        />
        <div className="ctrls">
          <ViewSwitch view={view} onChange={(v) => setHeatView("sn", v)} />
          <Seg
            label="Change window"
            options={windows.map((w) => ({ value: w.value, label: w.label, disabled: gone.includes(w.value) }))}
            value={shown}
            onChange={setPicked}
          />
        </div>
      </div>
      <div className="c-bar">
        {view === "bubbles" ? <p className="c-unit">{`Size: ${win.label} move`}</p> : <p className="c-unit">Area: market cap</p>}
      </div>
      <HeatFigure
        id="hm-sn-f"
        title={title}
        answer={answer}
        label={`${title}, ${num(items.length)} subnets. Enter opens a subnet.`}
        layout={layout}
        marks={marks}
        onActivate={onActivate}
        view={view}
        bubbles={{
          kind: "sn",
          tiles,
          steps: SUBNET_STEPS[shown],
          caption: `${win.label} change`,
          many: "subnets",
          by: "market cap",
          win: win.label,
          scaleKey: `sn|${shown}`,
          must,
          selected: openItem ? `sn${openItem.netuid}` : null,
        }}
      />
      <p className="sr-only" aria-live="polite">
        {live}
      </p>
      {openItem ? (
        <div className="hm-d" ref={detail}>
          <div className="hm-dh">
            <h4 className="hm-dt">
              {`SN${openItem.netuid}`} <span>{openItem.name}</span>
            </h4>
            <button type="button" className="btn-out hm-x" onClick={close} aria-label={`Close SN${openItem.netuid} detail`}>
              Close
            </button>
          </div>
          <SubnetDetail
            key={openItem.netuid}
            item={openItem}
            recentGone={recentGone}
            initial={shown === "1w" ? "7d" : "1d"}
            base={base}
            daily={daily}
            taoUsd={taoUsd}
            flowOn={flowOn}
          />
        </div>
      ) : null}
      {/* the lists under the open subnet's detail, so a tapped tile's detail opens right under the treemap (Dec 15, 2026
          review: under the lists it opened 478 px below the treemap on a 390 px phone) */}
      {lists.up.length || lists.down.length ? (
        <div className="mv mv-sn">
          <MoverList
            id="mv-sn-up-t"
            title={`Gainers ${win.label}`}
            rows={gainers}
            members={lists.up.length}
            floor={`${subnetMoverFloor(usd)}+ cap`}
            heads={["Subnet", `${win.label} %`, usd === null ? "MCap τ" : "MCap $"]}
          />
          <MoverList
            id="mv-sn-down-t"
            title={`Losers ${win.label}`}
            rows={losers}
            members={lists.down.length}
            floor={`${subnetMoverFloor(usd)}+ cap`}
            heads={["Subnet", `${win.label} %`, usd === null ? "MCap τ" : "MCap $"]}
          />
        </div>
      ) : null}
      <ChartMore how={<HowTo items={how} />} table={table} />
    </div>
  );
}
