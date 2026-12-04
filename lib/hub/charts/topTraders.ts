// Top traders, 30 days: the ranked list's props, the two charts in a row's detail (the PnL line and the positions it
// held, on one time axis), the trades table, the table view and the info disclosure's lines (BUILD-SPEC 7.3). Pure
// (BUILD-SPEC section 5): data and a width in, plain numbers and strings out (a ChartModel for the charts,
// lib/hub/viz/model.ts). No React, no DOM; run-time imports only from the hub's pure modules by .ts path.
import { compactUsd, num, share, shortAddress, signedCompactUsd, signedPct, utcDay, utcTime } from "../format.ts";
import { HOUR_MS, LANE_STEP_H, type CoinLane, type Run } from "../positions.ts";
import { HOLDS_MIN_USD, MIN_MONTH_VOLUME, STYLE, coinName, edgeOf, explainedOf, holdsSigned, madeMostOn, peakLeverage, sideSplit, traderStyle, viaSubAccounts, winOf, type PnlPoint, type TraderStyle, type TraderView } from "../topTraders.ts";
import type { Holding } from "../types";
import type { ChartModel, Hit, SvgNode } from "../viz/model";
import { areaPath, fitText, linePath, r1 } from "../viz/marks.ts";
import { linTicks, linear } from "../viz/scale.ts";

// ------------------------------------------------------------------------------------------------------------------
// The list: one row per account, and what its detail shows. Props travel twice (HTML and RSC payload), so amounts are
// rounded to whole dollars and every word is built here.

/** A position in a row's detail (Holding["top"], rounded). */
export type HeldRow = { coin: string; side: "long" | "short"; notionalUsd: number; entryPx: number; unrealizedPnlUsd: number; leverage: number };

/** One label and value in a row's detail ("Explained", "97%"). */
export type Fact = { label: string; value: string; tone?: "long" | "short" | "up" | "down" };

/** The lanes a detail draws: the coins it held with the largest PnL, their price lines and runs (lib/hub/positions.ts). */
export type LanesProps = { from: number; to: number; lanes: CoinLane[] };

/** Everything a row's detail draws: null parts were not read (they show n/a). */
export type TraderDetailProps = {
  /** The portfolio's month PnL line (this address only). */
  line: PnlPoint[] | null;
  /** The time axis both charts share: [first, last] ms. */
  span: [number, number] | null;
  lanes: LanesProps | null;
  /** The biggest positions by PnL, open to flat. */
  best: Run[] | null;
  /** Open positions now (largest first); null when the minute read has none for this account. */
  positions: HeldRow[] | null;
  /** How many positions are open (the list keeps at most 10). */
  positionsOpen: number | null;
  facts: Fact[];
  /** The sub-account count when it trades through them (viaSubAccounts): the detail then shows no charts or tables. */
  via: number | null;
};

/** One ranked row (props of TopTraders.tsx). */
export type TraderRowProps = {
  rank: number;
  address: string;
  /** Hyperliquid's explorer page for the address, or null when it is not a plain address. */
  href: string | null;
  /** Leaderboard 30-day PnL, USD. */
  pnl: number;
  /** The coin its positions made the most on (coinName), or null. */
  topCoin: string | null;
  /** Long and short shares of its positions PnL (sideSplit), or null. */
  split: { long: number; short: number } | null;
  /** The positions were read (a null split then means neither side made money). */
  read: boolean;
  win: number | null;
  trades: string | null;
  style: TraderStyle | null;
  detail: TraderDetailProps;
};

const round = (x: number) => Math.round(x);

/** The positions a detail lists: the kept ones, rounded; null when the account did not answer the minute read. */
function heldRows(h: Holding | undefined): HeldRow[] | null {
  if (!h) return null;
  if (h.n === 0) return [];
  if (!h.top) return null;
  return h.top.map((p) => ({ ...p, notionalUsd: round(p.notionalUsd), unrealizedPnlUsd: round(p.unrealizedPnlUsd), entryPx: Number(p.entryPx.toPrecision(8)) }));
}

/** "12.9d", "5h": a hold. */
export function holdText(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "n/a";
  const h = ms / HOUR_MS;
  return h < 48 ? `${Math.round(h)}h` : `${(h / 24).toFixed(1)}d`;
}

/** "3.0x": a leverage. */
const lev = (x: number | null) => (x === null ? "n/a" : `${x.toFixed(1)}x`);

/**
 * The detail's facts: how much of the PnL the positions explain, the peak size and the leverage at it, the median
 * hold, the funding paid to it, PnL / volume, the volume, and the sub-accounts when read.
 */
export function traderFacts(v: TraderView): Fact[] {
  const out: Fact[] = [];
  if (viaSubAccounts(v.row, v.how)) {
    // its own account does not explain its PnL: only what covers the sub-accounts too
    const edge = edgeOf(v.row);
    if (v.how && v.how.subAccounts !== null) out.push({ label: "Sub-accounts", value: num(v.how.subAccounts) });
    out.push({ label: "Volume 30D", value: compactUsd(v.row.vlm) });
    out.push({ label: "PnL / volume", value: edge === null ? "n/a" : signedPct(edge, 1) });
    return out;
  }
  const ex = explainedOf(v);
  out.push({ label: "Explained", value: ex === null ? "n/a" : share(ex) });
  out.push({ label: "Peak size", value: v.pos && v.pos.peak !== null ? compactUsd(v.pos.peak) : "n/a" });
  out.push({ label: "Leverage", value: lev(peakLeverage(v)) });
  out.push({ label: "Median hold", value: v.pos ? holdText(v.pos.holdMs) : "n/a" });
  const f = v.pos ? v.pos.funding : null;
  out.push(f === null ? { label: "Funding", value: "n/a" } : { label: "Funding", value: Math.abs(f) < 0.5 ? "$0" : signedCompactUsd(f), tone: f >= 0.5 ? "up" : f <= -0.5 ? "down" : undefined });
  const edge = edgeOf(v.row);
  out.push({ label: "PnL / volume", value: edge === null ? "n/a" : signedPct(edge, 1) });
  out.push({ label: "Volume 30D", value: compactUsd(v.row.vlm) });
  if (v.how && v.how.subAccounts !== null) out.push({ label: "Sub-accounts", value: num(v.how.subAccounts) });
  return out;
}

/** The time axis a detail's two charts share: from the earlier start to the later end of the PnL line and the lanes. */
function spanOf(line: PnlPoint[] | null, lanes: LanesProps | null): [number, number] | null {
  const ts: number[] = [];
  if (line && line.length > 1) ts.push(line[0][0], line[line.length - 1][0]);
  if (lanes && lanes.lanes.length) ts.push(lanes.from, lanes.to);
  return ts.length ? [Math.min(...ts), Math.max(...ts)] : null;
}

/** A ranked account as the list shows it. */
export function traderRow(v: TraderView, href: string | null): TraderRowProps {
  const pos = v.pos;
  const split = pos ? sideSplit(pos) : null;
  const top = madeMostOn(pos);
  const via = viaSubAccounts(v.row, v.how);
  const line = !via && v.how && v.how.pnl.length > 1 ? v.how.pnl : null;
  const lanes = pos ? { from: pos.from, to: pos.to, lanes: pos.lanes } : null;
  return {
    rank: v.rank,
    address: v.row.address,
    href,
    pnl: round(v.row.pnl),
    topCoin: top && coinName(top),
    split: split && { long: Math.round(split.long * 1000) / 1000, short: Math.round(split.short * 1000) / 1000 },
    read: !!pos,
    win: winOf(pos),
    trades: pos ? num(pos.trades) : null,
    style: v.how ? traderStyle(v.row, v.how) : null,
    detail: {
      line,
      span: spanOf(line, lanes),
      lanes,
      best: pos ? pos.best : null,
      positions: via ? null : heldRows(v.holding),
      positionsOpen: via || !v.holding ? null : v.holding.n,
      facts: traderFacts(v),
      via: via ? (v.how?.subAccounts ?? 0) : null,
    },
  };
}

/** A row's words for a screen reader (the button's name): rank, account, PnL, made most on, split, win, trades, style. */
export function rowLabel(r: TraderRowProps): string {
  const parts = [`Rank ${r.rank}`, shortAddress(r.address), `30-day PnL ${signedCompactUsd(r.pnl)}`];
  parts.push(`made most on ${r.topCoin ?? "n/a"}`);
  parts.push(r.split ? `long ${share(r.split.long)}, short ${share(r.split.short)}` : r.read ? "no side made money" : "long and short n/a");
  parts.push(`win ${r.win === null ? "n/a" : share(r.win)}`);
  parts.push(`trades ${r.trades ?? "n/a"}`);
  parts.push(`style ${r.style ?? "n/a"}`);
  return parts.join(", ");
}

/** The side words of a position ("Long", "Short"). */
export const sideWord = (s: "long" | "short") => (s === "long" ? "Long" : "Short");

/** The biggest trades as table rows: coin, side, from (and "open" when still held), held, peak, price move, PnL. */
export const BEST_HEAD = ["Coin", "Side", "From", "Held", "Peak", "Move", "PnL"];
export function bestRows(best: Run[]): string[][] {
  return best.map((r) => [
    coinName(r.coin),
    sideWord(r.side),
    utcDay(r.start),
    r.open ? `${holdText(r.end - r.start)}, open` : holdText(r.end - r.start),
    compactUsd(r.peak),
    r.move === null ? "n/a" : signedPct(r.move, 1),
    signedCompactUsd(r.pnl),
  ]);
}

/** The positions table's head (heldTableRows). */
export const HELD_HEAD = ["Coin", "Side", "Size", "uPnL"];

/** Positions as table rows: coin, side, notional, uPnL. */
export function heldTableRows(rows: HeldRow[]): string[][] {
  return rows.map((p) => [coinName(p.coin), sideWord(p.side), compactUsd(p.notionalUsd), signedCompactUsd(p.unrealizedPnlUsd)]);
}

// ------------------------------------------------------------------------------------------------------------------
// The two charts share a left column (the PnL line's labels, the lanes' coin and PnL) and a time axis, so a run in a
// lane sits under the stretch of the PnL line it made.

/** The left column both charts keep (labels), and the right margin. */
export const LEFT_W = 86;
const RIGHT_W = 8;

/** The line's height (the same at every width). */
export const PNL_H = 150;

/** "+$50M", "-$10M", "$0": a gridline's label (whole numbers as they are: "$100M" next to "$50M", never "$50.0M"). */
function usdTick(v: number): string {
  if (v === 0) return "$0";
  const a = Math.abs(v);
  const [d, u] = a >= 1e9 ? [1e9, "B"] : a >= 1e6 ? [1e6, "M"] : a >= 1e3 ? [1e3, "K"] : [1, ""];
  const x = a / d;
  const body = Number.isInteger(Math.round(x * 100) / 100) ? String(Math.round(x)) : String(Number(x.toPrecision(3)));
  return `${v < 0 ? "-" : "+"}$${body}${u}`;
}

/** The first, middle and last day under a time axis. */
function dayTicks(t0: number, t1: number, X: (t: number) => number, y: number, W: number): SvgNode[] {
  const mid = t0 + (t1 - t0) / 2;
  const out: SvgNode[] = [
    { t: "text", x: r1(X(t0)), y, s: utcDay(t0), c: "t-tick" },
    { t: "text", x: W - RIGHT_W, y, s: utcDay(t1), c: "t-tick", a: "end" },
  ];
  if (W >= 420) out.push({ t: "text", x: r1(X(mid)), y, s: utcDay(mid), c: "t-tick", a: "middle" });
  return out;
}

export function layoutTraderPnl(line: PnlPoint[], width: number, span: [number, number] | null = null): ChartModel {
  const W = Math.max(Math.round(width), 240);
  const H = PNL_H;
  const vals = line.map((p) => p[1]);
  const ticks = linTicks(Math.min(0, ...vals), Math.max(0, ...vals), 4);
  const m = { l: LEFT_W, r: RIGHT_W, t: 8, b: 20 };
  const t0 = span ? span[0] : line[0][0];
  const t1 = span ? span[1] : line[line.length - 1][0];
  const X = linear(t0, Math.max(t1, t0 + 1), m.l, W - m.r);
  const Y = linear(ticks.lo, ticks.hi, H - m.b, m.t);
  const z = r1(Y(0));
  const nodes: SvgNode[] = [];
  for (const g of ticks.ticks) {
    const gy = r1(Y(g));
    if (g !== 0) nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: gy, y2: gy, c: "viz-grid" });
    nodes.push({ t: "text", x: m.l - 6, y: r1(gy + 4), s: usdTick(g), c: "t-tick", a: "end" });
  }
  const pts: [number, number][] = line.map(([t, v]) => [X(t), Y(v)]);
  const area = areaPath(pts, z);
  const path = linePath(pts);
  nodes.push({ t: "g", clip: "up", kids: [{ t: "path", d: area, c: "w-long", k: "s" }] });
  nodes.push({ t: "g", clip: "dn", kids: [{ t: "path", d: area, c: "w-short", k: "s" }] });
  nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: z, y2: z, c: "viz-axis" });
  nodes.push({ t: "g", clip: "up", kids: [{ t: "path", d: path, c: "viz-line s-up", k: "s" }] });
  nodes.push({ t: "g", clip: "dn", kids: [{ t: "path", d: path, c: "viz-line s-down", k: "s" }] });
  const lastT = line[line.length - 1][0];
  const last = line[line.length - 1][1];
  nodes.push({ t: "circle", cx: r1(X(lastT)), cy: r1(Y(last)), r: 4, c: `${last >= 0 ? "m-up" : "m-down"} ring2`, k: "s" });
  nodes.push(...dayTicks(t0, t1, X, H - 4, W));
  const xs = line.map(([t]) => X(t));
  const hits: Hit[] = line.map(([t, v], i) => {
    const left = i > 0 ? (xs[i - 1] + xs[i]) / 2 : m.l;
    const right = i < line.length - 1 ? (xs[i] + xs[i + 1]) / 2 : W - m.r;
    return {
      key: `p${i}`,
      x: r1(left),
      y: m.t,
      w: r1(Math.max(1, right - left)),
      h: H - m.b - m.t,
      cx: r1(xs[i]),
      cy: r1(Y(v)),
      dots: [{ x: r1(xs[i]), y: r1(Y(v)) }],
      tip: { value: signedCompactUsd(v), name: utcTime(t) },
    };
  });
  return {
    w: W,
    h: H,
    nodes,
    clips: [
      { id: "up", x: 0, y: 0, w: W, h: z },
      { id: "dn", x: 0, y: z, w: W, h: H - z },
    ],
    hits,
    hitMode: "x",
    crosshair: { y0: m.t, y1: H - m.b },
  };
}

/** The line's svg summary: where it started and ended. */
export function traderPnlAnswer(line: PnlPoint[]): string {
  const a = line[0];
  const b = line[line.length - 1];
  return `30-day PnL of this address, from ${signedCompactUsd(a[1])} on ${utcDay(a[0])} to ${signedCompactUsd(b[1])} on ${utcDay(b[0])}.`;
}

// ------------------------------------------------------------------------------------------------------------------
// Positions held: one lane per coin (the largest PnL first). The coin's price over the 30 days is a muted line scaled
// to its lane; where the account held it, a band in its side's wash and the line in its side's colour, an open ring
// where the position started and a dot where it went flat (none while it is still open). The coin and its PnL from
// the moves (in its sign's colour) sit in the left column. One hit per lane ("y" mode).

const LANE_H = 46;
const AXIS_B = 20;

/** The lanes' height for `n` coins. */
export function lanesHeight(n: number): number {
  return n * LANE_H + AXIS_B;
}

/** "Short, Nov 4 to Nov 16, peak $216M": a run in a tooltip. */
function runWords(r: CoinLane["runs"][number], to: number): string {
  const end = r.e >= to ? "now" : utcDay(r.e - 1);
  return `${utcDay(r.s)} to ${end}, peak ${compactUsd(r.peak)}`;
}

export function layoutTraderLanes(p: LanesProps, width: number, span: [number, number] | null = null): ChartModel {
  const W = Math.max(Math.round(width), 240);
  const H = lanesHeight(p.lanes.length);
  const t0 = span ? span[0] : p.from;
  const t1 = span ? span[1] : p.to;
  const X = linear(t0, Math.max(t1, t0 + 1), LEFT_W, W - RIGHT_W);
  const nodes: SvgNode[] = [];
  const hits: Hit[] = [];
  const stepMs = LANE_STEP_H * HOUR_MS;
  p.lanes.forEach((lane, li) => {
    const y0 = li * LANE_H;
    const key = `l${li}`;
    const top = y0 + 6;
    const bot = y0 + LANE_H - 8;
    if (li > 0) nodes.push({ t: "line", x1: 0, x2: W - RIGHT_W, y1: y0, y2: y0, c: "viz-grid" });
    const vals = lane.px.filter((v): v is number => v !== null);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const Y = linear(lo, hi > lo ? hi : lo + 1, bot, top);
    const pt = (i: number): [number, number] | null => (lane.px[i] === null ? null : [X(p.from + i * stepMs), Y(lane.px[i] as number)]);
    // the runs' bands under the line
    for (const r of lane.runs) {
      const a = r1(X(Math.max(r.s, t0)));
      const b = r1(X(Math.min(r.e, t1)));
      nodes.push({ t: "rect", x: a, y: y0 + 3, w: Math.max(1, r1(b - a)), h: LANE_H - 8, c: r.side === "long" ? "w-long" : "w-short", k: key });
    }
    // the whole price line, muted, then each run's stretch in its side's colour
    const all = lane.px.map((_, i) => pt(i)).filter((q): q is [number, number] => q !== null);
    if (all.length > 1) nodes.push({ t: "path", d: linePath(all), c: "viz-line s-other", k: key });
    for (const r of lane.runs) {
      const i0 = Math.max(0, Math.floor((r.s - p.from) / stepMs));
      const i1 = Math.min(lane.px.length - 1, Math.ceil((r.e - p.from) / stepMs));
      const seg = [];
      for (let i = i0; i <= i1; i++) {
        const q = pt(i);
        if (q) seg.push(q);
      }
      if (seg.length > 1) nodes.push({ t: "path", d: linePath(seg), c: `viz-line ${r.side === "long" ? "s-up" : "s-down"}`, k: key });
      const first = seg[0];
      const last = seg[seg.length - 1];
      if (first) nodes.push({ t: "circle", cx: r1(first[0]), cy: r1(first[1]), r: 3.5, c: r.side === "long" ? "m-ring-long" : "m-ring-short", k: key });
      if (last && r.e < p.to && seg.length > 1) nodes.push({ t: "circle", cx: r1(last[0]), cy: r1(last[1]), r: 3.5, c: `${r.side === "long" ? "m-long" : "m-short"} ring2`, k: key });
    }
    // the left column: the coin (a HIP-3 market's dex under it), its PnL
    const m = /^([a-z0-9]{1,8}):(.+)$/.exec(lane.coin);
    nodes.push({ t: "text", x: 0, y: y0 + 18, s: fitText(m ? m[2] : lane.coin, LEFT_W - 10, 12), c: "t-lab" });
    const net = lane.pnl;
    nodes.push({ t: "text", x: 0, y: y0 + 35, s: Math.abs(net) < 0.5 ? "$0" : signedCompactUsd(net), c: net > 0 ? "t-pos" : net < 0 ? "t-neg" : "t-tick" });
    if (m) nodes.push({ t: "text", x: LEFT_W - 10, y: y0 + 18, s: m[1], c: "t-tick", a: "end" });
    hits.push({
      key,
      x: 0,
      y: y0,
      w: W,
      h: LANE_H,
      cx: LEFT_W,
      cy: y0 + LANE_H / 2,
      tip: {
        value: Math.abs(net) < 0.5 ? "$0" : signedCompactUsd(net),
        name: coinName(lane.coin),
        rows: lane.runs.length ? lane.runs.map((r) => ({ key: r.side, a: r.side === "long" ? "Long" : "Short", b: runWords(r, p.to) })) : [{ a: "None", b: "No position held" }],
      },
    });
  });
  nodes.push(...dayTicks(t0, t1, X, H - 4, W));
  return { w: W, h: H, nodes, hits, hitMode: "y" };
}

/** The lanes' svg summary: the coin with the largest PnL and how it was held. */
export function traderLanesAnswer(p: LanesProps): string {
  const l = p.lanes[0];
  if (!l) return "No positions were held.";
  const sides = [...new Set(l.runs.map((r) => (r.side === "long" ? "long" : "short")))].join(" and ");
  return `Largest PnL from ${coinName(l.coin)}, ${signedCompactUsd(l.pnl)}, held ${sides || "n/a"}.`;
}

/** The lanes as text (a screen reader's table next to them): coin, side, from, to, peak, PnL. */
export const LANE_HEAD = ["Coin", "Side", "From", "To", "Peak", "Coin PnL"];
export function laneTableRows(p: LanesProps): string[][] {
  const out: string[][] = [];
  for (const l of p.lanes) {
    if (!l.runs.length) out.push([coinName(l.coin), "None", "n/a", "n/a", "n/a", signedCompactUsd(l.pnl)]);
    for (const r of l.runs) out.push([coinName(l.coin), sideWord(r.side), utcDay(r.s), r.e >= p.to ? "now" : utcDay(r.e - 1), compactUsd(r.peak), signedCompactUsd(l.pnl)]);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------------------------
// The table view and the info disclosure.

export const TOP_TRADERS_TABLE_COLUMNS = [
  { label: "#" },
  { label: "Account" },
  { label: "30D PnL", numeric: true },
  { label: "Style" },
  { label: "Made most on" },
  { label: "Long", numeric: true },
  { label: "Short", numeric: true },
  { label: "Funding", numeric: true },
  { label: "Explained", numeric: true },
  { label: "Win", numeric: true },
  { label: "Trades", numeric: true },
  { label: "Peak size", numeric: true },
  { label: "Holds now", numeric: true },
];

/**
 * Table rows: rank, address, PnL, style, made most on, the positions PnL by side, funding, explained, win, trades,
 * peak size, holds now. The address cell is a string here; the server adds the explorer link.
 */
export function topTradersTable(views: TraderView[], rows: TraderRowProps[]): string[][] {
  return views.map((v, i) => {
    const r = rows[i];
    const facts = Object.fromEntries(r.detail.facts.map((f) => [f.label, f.value]));
    return [
      num(v.rank),
      shortAddress(v.row.address),
      signedCompactUsd(v.row.pnl),
      r.style ?? "n/a",
      r.topCoin ?? "n/a",
      v.pos ? signedCompactUsd(v.pos.long) : "n/a",
      v.pos ? signedCompactUsd(v.pos.short) : "n/a",
      facts.Funding ?? "n/a",
      facts.Explained ?? "n/a",
      r.win === null ? "n/a" : share(r.win),
      r.trades ?? "n/a",
      facts["Peak size"] ?? "n/a",
      holdsSigned(v.holding).s,
    ];
  });
}

/** "#1, #2, #5 to #9": ranks as runs. */
export function rankList(ranks: number[]): string {
  const out: string[] = [];
  const s = [...ranks].sort((a, b) => a - b);
  for (let i = 0; i < s.length; ) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(j - i >= 2 ? `#${s[i]} to #${s[j]}` : j > i ? `#${s[i]}, #${s[j]}` : `#${s[i]}`);
    i = j + 1;
  }
  return out.join(", ");
}

/**
 * "How to read this" (the info icon): data lines only. The read times, which accounts were not read, and every
 * definition the list and the detail use, the style read in the order it is checked (its thresholds from STYLE).
 */
export function topTradersHow(o: { leaderboardAt: string; positionsAt: string; heldAt: string | null; views: TraderView[] }): { dt: string; dd: string }[] {
  const unread = o.views.filter((v) => !v.pos).map((v) => v.rank);
  const out = [
    { dt: "Leaderboard", dd: o.leaderboardAt },
    { dt: "Held read", dd: o.heldAt ?? "n/a" },
    { dt: "Positions now", dd: o.positionsAt },
    { dt: "Window", dd: "30 days, each address only" },
    { dt: "From", dd: "first hour held in the window" },
  ];
  if (unread.length) out.push({ dt: "Not read", dd: rankList(unread) });
  const edge = share(STYLE.edge);
  out.push(
    { dt: "Held", dd: "hourly position size, funding history" },
    { dt: "Coin PnL", dd: "size x hourly price change" },
    { dt: "Explained", dd: "(coins + funding) / 30D PnL" },
    { dt: "Made most on", dd: "largest coin PnL" },
    { dt: "Trades", dd: "positions, open to flat" },
    { dt: "Win", dd: "trades with PnL above $0" },
    { dt: "Peak size", dd: "largest open notional" },
    { dt: "Leverage", dd: "peak size / account value" },
    { dt: "Not seen", dd: "under 1 hour, spot, sub-accounts" },
    { dt: "Sub-accounts", dd: `own volume under ${share(STYLE.ownShare)}` },
    { dt: "Directional", dd: `PnL / volume ${edge} or more` },
    { dt: "Market maker", dd: `under ${edge}, ${share(STYLE.maker)}+ maker fills` },
    { dt: "High frequency", dd: `under ${edge}, mostly taker` },
    { dt: "Holds now", dd: `net notional, none under ${compactUsd(HOLDS_MIN_USD)}` },
    { dt: "Min volume", dd: `$${MIN_MONTH_VOLUME / 1e6}M, 30 days` },
    { dt: "Excluded", dd: "HLP and its vaults" },
  );
  return out;
}
