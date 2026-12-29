// The hub's two heatmaps (the crypto heatmap in Market sentiment, the subnet heatmap in Bittensor): a squarified
// treemap (lib/hub/viz/treemap.ts) whose tile areas are a size (24h volume or open interest, market cap) and whose
// fill is a change on a 7-step diverging scale, with the scale's legend under the tiles. Pure layout (BUILD-SPEC
// section 5): tiles and a width in, a ChartModel out (lib/hub/viz/model.ts) plus where the subnet logos go (the figure
// draws them as HTML over the svg: the model has no images; the crypto heatmap has none, only Hyperliquid's names).
// No React, no DOM; run-time imports only from the hub's pure modules by .ts path.
//
// The scale: seven steps from the screener's coral (down) and teal (up) families with a grey middle,
// as CSS classes hm-s0 (largest fall) to hm-s6 (largest rise), hm-s3 the middle (charts-heatmap.css holds the hexes and
// the validator's numbers). Direction first: a change, at the one decimal its tile shows, is grey only when it reads
// 0.0%; any other change takes its own side's colour, the smallest shade under the first edge, the next from it, the
// largest from the second edge (HeatSteps). The legend under the tiles puts the edges at the joins of the swatches.
import { changeCell, sortItems, type ScreenerItem } from "../bittensorScreener.ts";
import { compact, compactUsd, direction, num, price, signedPct, usdPrice } from "../format.ts";
import { priceTau } from "../screener.ts";
import { squarify, type Box } from "../viz/treemap.ts";
import { perThousand, type MarketCoin } from "../market.ts";
import type { ChartModel, ClipDef, Hit, SvgNode, Tip } from "../viz/model";

/** One tile as the layout gets it, in the order keyboard focus visits the tiles (rank order). */
export type HeatTile = {
  /** Unique and stable ("BTC", "sn51"): the hit's key, the logo's key. */
  key: string;
  /** The tile's first line: a perp's name, "SN51". */
  label: string;
  /** A second, smaller line on big tiles (a subnet's name), optional. */
  name?: string;
  /** The tile's area value (USD volume or open interest, market cap); a tile without a positive size is not drawn. */
  size: number;
  /** The change the fill shows, a fraction (0.0123 = +1.23%), or null (n/a: the neutral "no reading" fill). */
  change: number | null;
  /** The change line's text when it is not the change itself ("new": a subnet registered after the anchor). */
  text?: string;
  /**
   * Big tiles show a logo: true when there may be an image to show (else the monogram is drawn at once). Read only
   * with HeatOptions.logos on (the subnet heatmap).
   */
  logo: boolean;
  tip: Tip;
};

/**
 * The scale's two edges each side of zero (fractions, small to large): a change that does not read 0.0% takes the
 * smallest shade of its side under `mid`, the middle shade from `mid`, the largest shade from `large` (no upper end).
 */
export type HeatSteps = readonly [mid: number, large: number];

/**
 * The crypto heatmap's 24h change: the middle shades from 3%, the largest from 8%. On the read of Dec 4, 2026, 15:25
 * UTC (179 perps, 169 down) that put 23, 102 and 54 perps in the smallest, middle and largest shades, none grey and
 * no swatch empty (the halfway points of the old nearest-step scale, 5.5% and 10.5%, left the middle teal empty).
 */
export const MARKET_STEPS: HeatSteps = [0.03, 0.08];

/**
 * The subnet heatmap's edges per window, the step values picked from the Dec 4, 2026 read (block 9,645,845, 132
 * subnets), where absolute change at the 75th and 90th percentile was 0.06% and 0.63% over 1H, 3.0% and 7.1% over 1D,
 * 11.9% and 22.8% over 1W. On the page of Dec 4, 2026, 15:26 UTC (133 subnets) the smallest, middle and largest
 * shades held 17, 13 and 12 of the 42 coloured subnets over 1H (91 read 0.0%), 97, 13 and 13 of 123 over 1D, 75, 36
 * and 17 of 128 over 1W; the halfway points of the old nearest-step scale (5.5% and 11.5% over 1D, 14% and 30% over
 * 1W) would have put 107 of 123 and 102 of 128 in the smallest shade.
 */
export const SUBNET_STEPS = {
  "1h": [0.004, 0.01],
  "1d": [0.03, 0.08],
  "1w": [0.08, 0.2],
} as const satisfies Record<string, HeatSteps>;
export type SubnetWindow = keyof typeof SUBNET_STEPS;

/**
 * A change as a tile's label shows it (one decimal of a percent, signedPct(x, 1)), so a tile's fill is the step of the
 * number on it: HYPE's +1.455% reads "+1.5%" and is teal; a +0.04% hour reads "0.0%" and is grey. null for a missing
 * change.
 */
export function shownChange(x: number | null | undefined): number | null {
  if (typeof x !== "number" || !Number.isFinite(x)) return null;
  const v = Number((Math.abs(x) * 100).toFixed(1)) / 100;
  return x < 0 ? -v : v;
}

/**
 * Which of the 7 steps a change takes (0 largest fall, 3 grey, 6 largest rise), at the one decimal its tile shows
 * (shownChange): direction first, so the grey middle is only a change that reads 0.0%; any other change takes its own
 * side's smallest shade under `mid` (a +0.1% is teal), the middle shade from `mid`, the largest from `large` (a change
 * that reads exactly an edge takes the shade that starts there; the 1e-12 absorbs float error). null for a missing
 * change.
 */
export function heatStep(x: number | null | undefined, steps: HeatSteps): number | null {
  const v = shownChange(x);
  if (v === null) return null;
  if (v === 0) return 3;
  const [mid, large] = steps;
  const a = Math.abs(v);
  const k = a < mid - 1e-12 ? 1 : a < large - 1e-12 ? 2 : 3;
  return v < 0 ? 3 - k : 3 + k;
}

/** An edge's legend label: "-8%", "+3%", "+0.4%" (at most one decimal, no trailing zero); "0%" for zero. */
export function stepLabel(x: number): string {
  if (x === 0) return "0%";
  const v = Math.round(Math.abs(x) * 1000) / 10;
  return `${x < 0 ? "-" : "+"}${Number.isInteger(v) ? v.toFixed(0) : v.toFixed(1)}%`;
}

/** The edges in words, for How to read this: "3% and 8%", "0.4% and 1%". */
export function edgeWords(steps: HeatSteps): string {
  return `${stepLabel(steps[0]).slice(1)} and ${stepLabel(steps[1]).slice(1)}`;
}

/**
 * The legend's labels, each at a place counted in swatch widths from the first swatch's left edge (swatch i spans i to
 * i + 1): an edge at the join of the two shades it separates (-8% between hm-s0 and hm-s1), and "0%" under the grey
 * swatch's middle (grey is a reading, not a band: a tile is grey when its change reads 0.0%). "0%" like the edges'
 * whole numbers since Dec 14, 2026 (it read "0.0%"). Largest fall to largest rise.
 */
export function heatLegend(steps: HeatSteps): { s: string; at: number }[] {
  const [mid, large] = steps;
  return [
    { s: stepLabel(-large), at: 1 },
    { s: stepLabel(-mid), at: 2 },
    { s: stepLabel(0), at: 3.5 },
    { s: stepLabel(mid), at: 5 },
    { s: stepLabel(large), at: 6 },
  ];
}

/** The tiles' height (CSS px) at a plot width: about 420 px in all on a desktop and 520 px on a phone (under 600). */
export function heatHeights(width: number): { tiles: number; legend: number } {
  return width < 600 ? { tiles: 472, legend: 48 } : { tiles: 384, legend: 36 };
}

/**
 * Phones (plots under 600 px): a tile keeps its own place while its short side is at least PHONE_SIDE px (a coloured
 * tile that can be seen and touched; the tooltip names what a touch landed on, and the table view holds every tile);
 * the ones smaller than that merge into one "Other N" tile, laid out last (the bottom right corner) and at least
 * OTHER_SIDE px on each side, so it can be tapped to open the table.
 */
export const PHONE_SIDE = 12;
export const OTHER_SIDE = 32;

export type HeatOptions = {
  steps: HeatSteps;
  /** The legend's caption, 1 or 2 words ("24H change"). */
  caption: string;
  /** Merge the tiles too small to see into one "Other N" tile (phones; the figure passes width < 600). */
  merge?: boolean;
  /** The tile whose detail is open (an outline). */
  selected?: string | null;
  /**
   * false: no tile has a logo slot, so text takes the room (the crypto heatmap: Hyperliquid's names only, no coin
   * logos). Default true (the subnet heatmap's chain logos).
   */
  logos?: boolean;
  /**
   * The Other tile's tooltip: what its tiles are called ("coins", "subnets"), their summed size as text, and the label
   * of their size weighted change ("24H, vol weighted").
   */
  otherWords?: { many: string; size: (sum: number) => string; sizeLabel: string; changeLabel: string };
  /**
   * The Other tile's second line: its tiles' summed size (otherWords.size) where its change would be, as each of its
   * tiles shows its size (the shorts heatmap, Dec 17, 2026: a tile's TAO). Default: its weighted change.
   */
  otherSized?: boolean;
  /**
   * Where the tiles go, kept between layouts (heatGeometryCache): the places are a function of the sizes, the width
   * and `merge` alone, so a layout whose tiles only changed their change and tooltip (a live price) reuses them and
   * only fills, labels (fitted again: a change's text can widen) and tooltips are made again. Without it, each layout
   * places the tiles itself.
   */
  geometry?: HeatGeometryCache;
};

/** A logo's place in model units: its tile's key, top-left corner and side. */
export type HeatLogo = { key: string; x: number; y: number; s: number };

export type HeatModel = ChartModel & {
  /** Logos to draw over the svg (the tiles with room for one; none without HeatOptions.logos). */
  logos: HeatLogo[];
  /** The hit key of each hit, in hits order (rank order, then Other). */
  keys: string[];
  /** The merged tile ("Other N", phones only): its hit index, how many tiles it holds, their size weighted change. */
  other: { index: number; count: number; change: number | null } | null;
};

export const OTHER_KEY = "other";

const FONTS = [28, 22, 18, 15, 13, 11, 10] as const;
/** The change line's size under a first line of each size. */
export const SMALL: Record<number, number> = { 28: 15, 22: 15, 18: 13, 15: 13, 13: 11, 11: 11, 10: 10 };
/** A logo's side over a first line of each size: big tiles (15 px text and up), then the small logo of a mid tile. */
export const LOGO: Record<number, number> = { 28: 34, 22: 28, 18: 24, 15: 20 };
const SMALL_LOGO: Record<number, number> = { 13: 18, 11: 16, 10: 14 };
/** A tile with room for nothing else shows its logo alone, at most this big. */
const LOGO_ALONE = 24;
export const GAP = 3;
/** The legend's "No data" swatch: NA_GAP further from the scale (no reading is not a step), NA_W wide with its 2 px gap; its words end where it ends. */
const NA_GAP = 6;
const NA_W = 24;

/** A tile's inner padding: 6 px on a big tile, down to 2 px on a small one. */
function padOf(w: number, h: number): number {
  return Math.max(2, Math.min(6, Math.floor(Math.min(w, h) / 8)));
}

/**
 * Estimated advance of a label in px (Host Grotesk, semibold and bold): wide glyphs (CJK, emoji) 1 em, M, W and %
 * 0.86 em, other capitals 0.68 em, digits (tabular) and $ 0.65 em, + 0.6 em, a minus 0.34 em, a dot or comma 0.24 em, a space 0.31 em,
 * anything else 0.56 em. Rounded up; on the generous side, so a label that fits here fits on screen (labels are also
 * clipped to their tile).
 */
export function labelWidth(s: string, size: number): number {
  let em = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0) as number;
    if (cp >= 0x1100 && (cp <= 0x115f || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) || cp >= 0x1f300)) em += 1;
    else if (/[A-Z%]/.test(ch)) em += ch === "M" || ch === "W" || ch === "%" ? 0.86 : 0.68;
    else if (/[0-9$]/.test(ch)) em += 0.65;
    else if (ch === "+") em += 0.6;
    else if (/[.,:']/.test(ch)) em += 0.24;
    else if (/[ |]/.test(ch)) em += 0.31;
    else if (ch === "-") em += 0.34;
    else em += 0.56;
  }
  return Math.ceil(em * size);
}

/** Shortens a label to fit `max` px at `size`, with an ellipsis; "" when not even one character fits. */
export function fitLabel(s: string, max: number, size: number): string {
  if (labelWidth(s, size) <= max) return s;
  const chars = Array.from(s);
  while (chars.length > 1 && labelWidth(`${chars.join("").trimEnd()}…`, size) > max) chars.pop();
  const out = `${chars.join("").trimEnd()}…`;
  return labelWidth(out, size) <= max ? out : "";
}

/** The change as a tile shows it: one decimal ("-11.9%"), "n/a" when missing. */
export function tileChange(x: number | null): string {
  return x === null || !Number.isFinite(x) ? "n/a" : signedPct(x, 1);
}

/**
 * A tile's change line, at one decimal and then, for a tile too narrow for that, at none, but only when the whole
 * number names the shade the fill shows (heatStep at one decimal): never "0%" on a teal +0.3%, never "+3%" on a +2.6%
 * in the shade under 3% (the legend puts +3% where the next shade starts), so such a tile shows its first line alone.
 * Without the edges (`steps`), only the side is checked.
 */
export function changeTexts(x: number, steps?: HeatSteps): string[] {
  const one = signedPct(x, 1);
  const none = signedPct(x, 0);
  const whole = Number(none.replace(/[%,]/g, "")) / 100;
  const same = steps ? heatStep(whole, steps) === heatStep(x, steps) : Math.sign(whole) === Math.sign(shownChange(x) as number);
  return same ? [one, none] : [one];
}

/**
 * What a tile shows: `label` the first line as drawn ("" is none: a logo alone); `change` "" is no change line; `logo`
 * 0 is no logo; `pad` its inner padding. Sizes in px.
 */
export type Lines = { f: number; fc: number; fn: number; logo: number; name: string; label: string; change: string; pad: number };

/**
 * What a tile of w by h px shows, the first that fits. With logos (the subnet heatmap): (1) a big tile its logo (or
 * monogram), first line, name (when it has one and it fits) and change; (2) a small logo over a 13 or 11 px first line
 * and its change; (3) the first line and change, down to 10 px (the change at no decimals when one decimal does not
 * fit); (4) a small logo and the first line; (5) the first line alone; (6) the logo alone (12 to 24 px); else nothing
 * (null). Without logos (the crypto heatmap): (3), then (5) with the padding down to 3 px, then the first line
 * shortened with an ellipsis at 11 or 10 px, at least two characters kept (a long name, "FARTCOIN", in a small tile;
 * the tooltip and the table give it whole), so every tile of 32 px or more on its short side shows at least its name;
 * else nothing. Each text size is capped by the tile's size, so a long thin tile does not get a giant label; the same
 * rule in every window and at every width. `steps`: the scale's edges, so a whole number change line never names
 * another shade than the fill's (changeTexts).
 */
export function tileLines(t: Pick<HeatTile, "label" | "name" | "change" | "text">, w: number, h: number, logos = true, steps?: HeatSteps): Lines | null {
  const pad = padOf(w, h);
  const iw = w - 2 * pad;
  const ih = h - 2 * pad;
  if (iw < 10 || ih < 10) return null;
  const changes = t.text ? [t.text] : t.change === null || !Number.isFinite(t.change) ? ["n/a"] : changeTexts(t.change, steps);
  const cap = Math.min(h / 2.4, Math.sqrt(w * h) / 4.2);
  const fits = (s: string, f: number) => labelWidth(s, f) <= iw;
  const changeAt = (fc: number) => changes.find((c) => fits(c, fc));
  const small = (f: number) => f <= cap || f <= 11;
  const line = (f: number, fc: number, label: string, change: string, logo = 0, name = ""): Lines => ({ f, fc, fn: fc, logo, name, label, change, pad });
  // (1) big: logo, first line, name, change
  for (const f of logos ? FONTS : []) {
    const logo = LOGO[f];
    if (!logo || f > cap) continue;
    const fc = SMALL[f];
    const change = changeAt(fc);
    const base = logo + GAP + f + GAP + fc;
    if (!fits(t.label, f) || !change || base > ih || logo > iw) continue;
    let name = "";
    if (t.name && base + GAP + fc <= ih) {
      const fitted = fitLabel(t.name, iw, fc);
      if (fitted && Array.from(fitted).length >= Math.min(4, Array.from(t.name).length)) name = fitted;
    }
    return line(f, fc, t.label, change, logo, name);
  }
  // (2) a small logo, first line, change
  for (const f of logos ? ([13, 11] as const) : []) {
    const logo = SMALL_LOGO[f];
    const fc = SMALL[f];
    const change = changeAt(fc);
    if (small(f) && change && fits(t.label, f) && logo + GAP + f + GAP + fc <= ih && logo <= iw) return line(f, fc, t.label, change, logo);
  }
  // (3) first line and change
  for (const f of FONTS) {
    if (!small(f)) continue;
    const fc = SMALL[f];
    const change = changeAt(fc);
    if (change && fits(t.label, f) && f + GAP + fc <= ih) return line(f, fc, t.label, change);
  }
  // (4) a small logo and the first line
  for (const f of logos ? ([13, 11, 10] as const) : []) {
    const logo = SMALL_LOGO[f];
    if (small(f) && fits(t.label, f) && logo + GAP + f <= ih && logo <= iw) return line(f, 0, t.label, "", logo);
  }
  // (5) the first line alone; without logos a small tile's padding goes down to 3 px for it (the tile's own 1 px inset
  // and the generous width estimate keep it off the edge)
  const pl = logos ? pad : Math.min(pad, 3);
  const alone = (s: string, f: number) => labelWidth(s, f) <= w - 2 * pl && f <= h - 2 * pl;
  for (const f of [15, 13, 11, 10] as const) {
    if (small(f) && alone(t.label, f)) return { ...line(f, 0, t.label, ""), pad: pl };
  }
  if (!logos) {
    // (5b) the first line shortened, keeping at least two characters ("ST…"; one letter and an ellipsis names nothing)
    for (const f of [11, 10] as const) {
      const short = fitLabel(t.label, w - 2 * pl, f);
      if (short && Array.from(short).length >= 3 && alone(short, f)) return { ...line(f, 0, short, ""), pad: pl };
    }
    return null;
  }
  // (6) the logo alone
  const s = Math.floor(Math.min(iw, ih, LOGO_ALONE));
  return s >= 12 ? { f: 0, fc: 0, fn: 0, logo: s, name: "", label: "", change: "", pad } : null;
}

const fitsPhone = (r: Box) => r.w >= PHONE_SIDE && r.h >= PHONE_SIDE;
const fitsOther = (r: Box) => r.w >= OTHER_SIDE && r.h >= OTHER_SIDE;

/** The phone layout of the largest `k` sizes (sorted, largest first) and the rest merged into a tile laid out last. */
function phoneRects(sorted: number[], k: number, box: Box) {
  const rest = sorted.slice(k).reduce((s, v) => s + v, 0);
  const vals = rest > 0 ? [...sorted.slice(0, k), rest] : sorted.slice(0, k);
  return squarify(vals, box, rest > 0 ? k : undefined);
}

/**
 * Phones: how many of the tiles (largest first) keep a tile of their own so that every kept tile is at least
 * PHONE_SIDE px on its short side and the merged tile, laid out last, at least OTHER_SIDE. All of them when they
 * already are; at least 1.
 */
export function keepCount(sizes: number[], box: Box): number {
  const sorted = sizes.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => b - a);
  for (let k = sorted.length; k >= 1; k--) {
    const rects = phoneRects(sorted, k, box);
    if (rects.every((r) => (r.i === k ? fitsOther(r) : fitsPhone(r)))) return k;
  }
  return 1;
}

/** The size weighted change of some tiles (null without a reading). */
function weightedChange(tiles: Pick<HeatTile, "size" | "change">[]): number | null {
  let w = 0;
  let sum = 0;
  for (const t of tiles) {
    if (typeof t.change !== "number" || !Number.isFinite(t.change) || !(t.size > 0)) continue;
    w += t.size;
    sum += t.size * t.change;
  }
  return w > 0 ? sum / w : null;
}

/**
 * Where a heatmap's tiles go at a width: which of the drawn tiles keep a place of their own (`own`, their indexes in
 * the input order) and which merge into the Other tile (`merged`, phones), and the places (`rects`: index i is own[i],
 * own.length the Other tile). A function of the drawn tiles' sizes, the width and `merge` only.
 */
export type HeatGeometry = { own: number[]; merged: number[]; otherSize: number; rects: Map<number, Box> };

/** Places kept between layouts (HeatOptions.geometry): the last few, by sizes, width and merge. */
export type HeatGeometryCache = Map<string, HeatGeometry>;
/** The resized and the server's design widths of one figure fit (a tick only asks again for the one on screen). */
const GEOMETRY_KEEP = 6;

/** A cache for HeatOptions.geometry (one per heatmap). */
export function heatGeometryCache(): HeatGeometryCache {
  return new Map();
}

/** The tiles' places for these sizes (in the input order) in `box`; with `merge`, the phone rule (keepCount). */
export function heatGeometry(sizes: number[], box: Box, merge: boolean): HeatGeometry {
  // the tiles that keep their own place: all of them, or on phones the largest that can be seen
  let own = sizes.map((_, i) => i);
  let merged: number[] = [];
  if (merge && sizes.length > 1) {
    const k = keepCount(sizes, box);
    if (k < sizes.length) {
      const bySize = [...own].sort((a, b) => sizes[b] - sizes[a] || a - b);
      const keep = new Set(bySize.slice(0, k));
      merged = own.filter((i) => !keep.has(i));
      own = own.filter((i) => keep.has(i));
    }
  }
  const otherSize = merged.reduce((s, i) => s + sizes[i], 0);
  const values = [...own.map((i) => sizes[i]), ...(merged.length ? [otherSize] : [])];
  const rects = new Map<number, Box>();
  for (const r of squarify(values, box, merged.length ? own.length : undefined)) rects.set(r.i, r);
  return { own, merged, otherSize, rects };
}

/** heatGeometry, through `cache` when there is one. */
function placesOf(sizes: number[], box: Box, merge: boolean, cache: HeatGeometryCache | undefined): HeatGeometry {
  if (!cache) return heatGeometry(sizes, box, merge);
  const key = `${box.w}x${box.h}${merge ? "m" : ""}:${sizes.join(",")}`;
  const kept = cache.get(key);
  if (kept) {
    // the newest last, so the oldest goes first
    cache.delete(key);
    cache.set(key, kept);
    return kept;
  }
  const made = heatGeometry(sizes, box, merge);
  cache.set(key, made);
  if (cache.size > GEOMETRY_KEEP) cache.delete(cache.keys().next().value as string);
  return made;
}

/**
 * The heatmap at a width: tiles (fill by step, the label lines that fit, clipped to the tile), the selected tile's
 * outline, the legend strip under the tiles, one hit per drawn tile in the input order (rank order; then Other), and
 * the logos' places. With `merge`, the tiles too small to see become one "Other N" tile in the bottom right corner,
 * filled by their size weighted change and given a thin inner edge (never mistaken for a flat tile). The places come
 * from heatGeometry (kept in `opts.geometry` between layouts when given); everything drawn on them is made each time.
 */
export function layoutHeatmap(tiles: HeatTile[], width: number, opts: HeatOptions): HeatModel {
  const w = Math.max(240, Math.round(width));
  const { tiles: th, legend: lh } = heatHeights(w);
  const box: Box = { x: 0, y: 0, w, h: th };
  const drawn = tiles.filter((t) => Number.isFinite(t.size) && t.size > 0);
  const places = placesOf(
    drawn.map((t) => t.size),
    box,
    !!opts.merge,
    opts.geometry,
  );
  const own = places.own.map((i) => drawn[i]);
  const merged = places.merged.map((i) => drawn[i]);
  const { otherSize, rects } = places;

  const nodes: SvgNode[] = [];
  const clips: ClipDef[] = [];
  const logos: HeatLogo[] = [];
  const hits: Hit[] = [];
  const keys: string[] = [];
  const r1 = (v: number) => Math.round(v * 10) / 10;

  const tileNode = (key: string, r: Box, fill: string, kids: SvgNode[], clip: boolean, extra: SvgNode[] = []): SvgNode => {
    // a 2 px surface gap between tiles (1 px inset each side), less on slivers so they never vanish
    const inset = Math.min(1, r.w / 4, r.h / 4);
    const rect: SvgNode = { t: "rect", x: r1(r.x + inset), y: r1(r.y + inset), w: r1(Math.max(0.5, r.w - 2 * inset)), h: r1(Math.max(0.5, r.h - 2 * inset)), rx: r.w > 12 && r.h > 12 ? 3 : 0, c: `hm-t ${fill}` };
    if (!kids.length) return { t: "g", k: key, kids: [rect, ...extra] };
    const id = `c${clips.length}`;
    if (clip) clips.push({ id, x: r1(r.x), y: r1(r.y), w: r1(r.w), h: r1(r.h) });
    return { t: "g", k: key, clip: clip ? id : undefined, kids: [rect, ...extra, ...kids] };
  };

  const withLogos = opts.logos !== false;
  const labels = (t: Pick<HeatTile, "key" | "label" | "name" | "change" | "text">, r: Box, lines: Lines | null = tileLines(t, r.w, r.h, withLogos, opts.steps)): SvgNode[] => {
    if (!lines) return [];
    const { f, fc, fn, logo, name, label, change } = lines;
    const stack = (logo ? logo + (label ? GAP : 0) : 0) + (label ? f : 0) + (name ? GAP + fn : 0) + (change ? GAP + fc : 0);
    const cx = r.x + r.w / 2;
    let y = r.y + (r.h - stack) / 2;
    const out: SvgNode[] = [];
    if (logo) {
      logos.push({ key: t.key, x: r1(cx - logo / 2), y: r1(y), s: logo });
      y += logo + (label ? GAP : 0);
    }
    if (label) {
      out.push({ t: "text", x: r1(cx), y: r1(y + f * 0.8), s: label, c: `hm-l hm-f${f}`, a: "middle" });
      y += f;
    }
    if (name) {
      out.push({ t: "text", x: r1(cx), y: r1(y + GAP + fn * 0.8), s: name, c: `hm-n hm-f${fn}`, a: "middle" });
      y += GAP + fn;
    }
    if (change) out.push({ t: "text", x: r1(cx), y: r1(y + GAP + fc * 0.8), s: change, c: `hm-c hm-f${fc}`, a: "middle" });
    return out;
  };

  // tiles in the input order (rank), so the hits (keyboard order) follow it
  const anyNa = drawn.some((t) => heatStep(t.change, opts.steps) === null);
  own.forEach((t, i) => {
    const r = rects.get(i);
    if (!r) return;
    const step = heatStep(t.change, opts.steps);
    const kids = labels(t, r);
    nodes.push(tileNode(t.key, r, step === null ? "hm-na" : `hm-s${step}`, kids, kids.length > 0));
    hits.push({ key: t.key, x: r1(r.x), y: r1(r.y), w: r1(r.w), h: r1(r.h), cx: r1(r.x + r.w / 2), cy: r1(r.y + r.h / 2), tip: t.tip });
    keys.push(t.key);
  });
  let other: HeatModel["other"] = null;
  if (merged.length) {
    const r = rects.get(own.length);
    if (r) {
      const label = `Other ${merged.length}`;
      const words = opts.otherWords;
      const change = weightedChange(merged);
      const step = heatStep(change, opts.steps);
      // the logo-less label lines: "Other N" and its change, else "Other" alone (never a logo: it is many tiles), never
      // shortened ("Oth…" would name nothing)
      const base = { key: OTHER_KEY, name: undefined, change, text: opts.otherSized && words ? words.size(otherSize) : undefined };
      const lineOf = (s: string) => {
        const l = tileLines({ ...base, label: s }, r.w, r.h, false, opts.steps);
        return l && l.label === s ? l : null;
      };
      const full = lineOf(label);
      const lines = full ?? lineOf("Other");
      const kids = lines ? labels({ ...base, label: full ? label : "Other" }, r, lines) : [];
      const edge: SvgNode = { t: "rect", x: r1(r.x + 2.5), y: r1(r.y + 2.5), w: r1(Math.max(0.5, r.w - 5)), h: r1(Math.max(0.5, r.h - 5)), rx: 2, c: "hm-ob" };
      nodes.push(tileNode(OTHER_KEY, r, `${step === null ? "hm-na" : `hm-s${step}`} hm-o`, kids, kids.length > 0, [edge]));
      const tip: Tip = {
        value: label,
        name: words ? `The smallest ${words.many}, in the table` : "In the table",
        rows: words ? [{ a: words.sizeLabel, b: words.size(otherSize) }, { a: words.changeLabel, b: change === null ? "n/a" : signedPct(change, 2) }] : [],
      };
      other = { index: hits.length, count: merged.length, change };
      hits.push({ key: OTHER_KEY, x: r1(r.x), y: r1(r.y), w: r1(r.w), h: r1(r.h), cx: r1(r.x + r.w / 2), cy: r1(r.y + r.h / 2), tip });
      keys.push(OTHER_KEY);
    }
  }
  if (opts.selected) {
    const at = hits.find((h) => h.key === opts.selected);
    if (at) nodes.push({ t: "rect", x: r1(at.x + 1), y: r1(at.y + 1), w: r1(Math.max(0.5, at.w - 2)), h: r1(Math.max(0.5, at.h - 2)), rx: 3, c: "hm-sel" });
  }

  nodes.push(...heatLegendNodes({ w, th, lh, caption: opts.caption, steps: opts.steps, anyNa }));

  return { w, h: th + lh, nodes, clips, hits, hitMode: "box", reach: 2, logos, keys, other };
}

/**
 * The legend under the tiles (and under the Bubbles view's field, lib/hub/charts/bubbles.ts): the caption, then the 7
 * swatches with the edges under their joins and "0%" under the grey (heatLegend), and, set apart, a small "n/a" swatch
 * when a tile has no reading (so the scale keeps 30 px swatches at 240 px). In model units of a figure `w` wide whose
 * tiles (or field) are `th` tall, the legend strip `lh` under them. `swatch` names swatch i's classes (default
 * "hm-k hm-s{i}", the tiles' fills; the bubbles pass their rim colours). `note`: the field's own source when it is not
 * the panel's (the crypto Bubbles' "CoinGecko, 16:43 UTC", Dec 17, 2026), right-aligned on the caption's line, the
 * first of the texts given that fits (longest first); on the wider legend the swatches narrow to make room (never under
 * 30 px). None fits: no note.
 */
export function heatLegendNodes(o: {
  w: number;
  th: number;
  lh: number;
  caption: string;
  steps: HeatSteps;
  anyNa: boolean;
  swatch?: (i: number) => string;
  note?: readonly string[];
}): SvgNode[] {
  const { w, th, lh, caption, steps, anyNa } = o;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const nodes: SvgNode[] = [];
  const ly = th + (lh === 48 ? 22 : 10);
  const capW = Math.ceil(labelWidth(caption, 12));
  let x0 = 0;
  if (lh === 48) {
    nodes.push({ t: "text", x: 0, y: th + 15, s: caption, c: "t-cap" });
  } else {
    nodes.push({ t: "text", x: 0, y: ly + 9, s: caption, c: "t-cap" });
    x0 = capW + 16;
  }
  const naRoom = anyNa ? NA_GAP + NA_W : 0;
  // the note's room on the swatches' line (the wider legend); on phones it shares the caption's line above them
  let noteRoom = 0;
  for (const s of o.note ?? []) {
    const nw = labelWidth(s, 12);
    const fits = lh === 48 ? capW + 16 + nw <= w : x0 + 7 * 30 + naRoom + 16 + nw <= w;
    if (!fits) continue;
    nodes.push({ t: "text", x: w, y: lh === 48 ? th + 15 : ly + 9, s, c: "t-cap", a: "end" });
    if (lh !== 48) noteRoom = 16 + nw;
    break;
  }
  const sw = Math.max(30, Math.min(56, Math.floor((w - x0 - naRoom - noteRoom) / 7)));
  for (let i = 0; i < 7; i++) nodes.push({ t: "rect", x: x0 + i * sw, y: ly, w: sw - 2, h: 10, rx: 2, c: o.swatch ? o.swatch(i) : `hm-k hm-s${i}` });
  // a place `at` swatch widths in: a join falls in the middle of the 2 px gap, a swatch's middle in the middle of its rect
  for (const l of heatLegend(steps)) nodes.push({ t: "text", x: r1(x0 + l.at * sw - 1), y: ly + 24, s: l.s, c: "t-tick", a: "middle" });
  if (anyNa) {
    const x = x0 + 7 * sw + NA_GAP;
    nodes.push({ t: "rect", x, y: ly, w: NA_W - 2, h: 10, rx: 2, c: "hm-k hm-na" });
    nodes.push({ t: "text", x: r1(x + NA_W - 2), y: ly + 24, s: "No data", c: "t-tick", a: "end" });
  }
  return nodes;
}

/**
 * How many rose of how many with a reading, the share of the size that rose, the size weighted change, and the largest
 * move among the tiles at least `minSize` big (so the top mover is never a tile too small to trade). A tile "rose" when
 * its change shows as up at the table's 2 decimals (a +0.004% hour reads 0.00% there, so it is not counted as up).
 */
export function heatSummary(tiles: Pick<HeatTile, "key" | "size" | "change">[], minSize = 0): {
  up: number;
  known: number;
  upSizeShare: number | null;
  weighted: number | null;
  top: { key: string; change: number } | null;
} {
  let up = 0;
  let known = 0;
  let sizeKnown = 0;
  let sizeUp = 0;
  let wsum = 0;
  let top: { key: string; change: number } | null = null;
  for (const t of tiles) {
    if (typeof t.change !== "number" || !Number.isFinite(t.change)) continue;
    known++;
    const s = Number.isFinite(t.size) && t.size > 0 ? t.size : 0;
    sizeKnown += s;
    wsum += s * t.change;
    if (direction(t.change, 2) === "up") {
      up++;
      sizeUp += s;
    }
    if (s >= minSize && (!top || Math.abs(t.change) > Math.abs(top.change))) top = { key: t.key, change: t.change };
  }
  return { up, known, upSizeShare: sizeKnown > 0 ? sizeUp / sizeKnown : null, weighted: sizeKnown > 0 ? wsum / sizeKnown : null, top };
}

// ---------- the crypto heatmap (Market sentiment): Hyperliquid's perps (lib/hub/market.ts marketCoins)

export type MarketSize = "vol" | "oi";
/** The size switch; `short` is its phones' label (under a 440 px panel body, where the View switch shares its row). */
export const MARKET_SIZES: { value: MarketSize; label: string; short: string }[] = [
  { value: "vol", label: "Volume", short: "Vol" },
  { value: "oi", label: "Open interest", short: "OI" },
];

const sizeOf = (c: MarketCoin, by: MarketSize) => (by === "vol" ? c.vol : c.oi);

/**
 * The perps as tiles, largest volume first (the hits' and the table's order in both sizes): area the 24h volume or the
 * open interest in USD, fill the 24h change. Names only: no logos (the Bubbles view adds them: bubbles.ts coinMark). A k perp's tooltip says its price is per 1,000 of
 * the token ("Per 1,000 PEPE").
 */
export function marketTiles(coins: MarketCoin[], by: MarketSize): HeatTile[] {
  return coins.map((c) => ({
    key: c.coin,
    label: c.coin,
    size: sizeOf(c, by),
    change: c.ch24h,
    logo: false,
    tip: {
      value: `${c.coin} ${usdPrice(c.price)}`,
      ...(perThousand(c.coin) ? { name: `Per 1,000 ${perThousand(c.coin)}` } : {}),
      rows: [
        { a: "24H", b: signedPct(c.ch24h, 2) },
        { a: "Volume 24H", b: compactUsd(c.vol) },
        { a: "Open interest", b: compactUsd(c.oi) },
      ],
    },
  }));
}

/** The weighted tile's label for a size: "Vol weighted", "OI weighted". */
export function weightedLabel(by: MarketSize): string {
  return by === "vol" ? "Vol weighted" : "OI weighted";
}

/** The Other tile's tooltip (phones) for the market: the merged perps' summed size and their weighted 24h change. */
export function marketOtherWords(by: MarketSize): NonNullable<HeatOptions["otherWords"]> {
  return { many: "perps", sizeLabel: by === "vol" ? "Volume 24H" : "Open interest", size: compactUsd, changeLabel: `24H, ${weightedLabel(by).replace("Vol", "vol")}` };
}

/** The table view, largest volume first (the heatmap's order): the perp, its 24h change, 24h volume, open interest and price (USD). */
export function marketTable(coins: MarketCoin[]): [string, string, string, string, string][] {
  return coins.map((c) => [c.coin, signedPct(c.ch24h, 2), compact(c.vol), compact(c.oi), price(c.price)]);
}

/**
 * The crypto heatmap's Top mover and its Gainers and Losers 24H lists count only perps with at least this much 24 hour
 * volume (USD), whatever size the tiles show (volume or open interest). Without a floor thin perps took the tile: on the
 * read of Dec 4, 2026, 05:28 UTC, STABLE's +32.9% on $1.9M of volume (STRK's +30.8% on $109M at the floor), on Dec 7
 * ZETA's +56.9% on $5.7M, on Dec 14, 01:12 UTC TNSR's -26.3% on $1.1M (HYPE's +3.2% on $158M at the floor). $5M would
 * still have let ZETA through. 24, 12 and 8 of 179 perps qualified on those three reads; 130 of 179 traded under $1M on
 * Dec 14. Next to TOP_MOVER_MIN_TAO, the subnet heatmap's floor.
 */
export const MOVER_MIN_VOL_USD = 10_000_000;

/** The floor in words: "$10M". */
export const MOVER_FLOOR = `$${MOVER_MIN_VOL_USD / 1_000_000}M`;

/** Rows in each of the Gainers and Losers 24H lists. */
export const MOVER_ROWS = 5;

/** The perps at or above the floor (MOVER_MIN_VOL_USD of 24 hour volume) with a 24 hour change. */
export function moverPool<T extends Pick<MarketCoin, "vol" | "ch24h">>(coins: T[]): T[] {
  return coins.filter((c) => Number.isFinite(c.vol) && c.vol >= MOVER_MIN_VOL_USD && Number.isFinite(c.ch24h));
}

/**
 * The stat tiles: perps up in 24h of all shown, the 24h change weighted by the tiles' size (volume or OI), and the top
 * mover: the largest move among the perps with MOVER_MIN_VOL_USD or more of 24h volume, in both size views (the floor
 * is on volume, never on the tiles' size: heatSummary's minSize would make it an open interest floor in the OI view).
 * Ties go to the larger volume (the coins come largest volume first).
 */
export function marketStats(coins: MarketCoin[], by: MarketSize = "vol") {
  const s = heatSummary(coins.map((c) => ({ key: c.coin, size: sizeOf(c, by), change: c.ch24h })));
  const t = heatSummary(
    coins.map((c) => ({ key: c.coin, size: c.vol, change: c.ch24h })),
    MOVER_MIN_VOL_USD,
  ).top;
  return { up: s.up, known: s.known, weighted: s.weighted, top: t ? { coin: t.key, change: t.change } : null, pool: moverPool(coins).length };
}

/**
 * The Gainers and Losers 24H lists' members, in order: the MOVER_ROWS perps at or above the floor with the largest rise
 * (largest first) and the largest fall (largest first), each counted only on its own side as the table shows it at 2
 * decimals (a change that reads 0.00% is on neither), so a short side gives a short list, never a faller among the
 * gainers. Ties by the larger volume. The browser fixes them at each page refresh (charts/Heatmap.tsx), so live
 * prices move the numbers but never the order.
 */
export function moverLists(coins: MarketCoin[], rows = MOVER_ROWS): { up: string[]; down: string[] } {
  const pool = moverPool(coins);
  const side = (dir: "up" | "down") =>
    pool
      .filter((c) => direction(c.ch24h, 2) === dir)
      .sort((a, b) => (dir === "up" ? b.ch24h - a.ch24h : a.ch24h - b.ch24h) || b.vol - a.vol || (a.coin < b.coin ? -1 : a.coin > b.coin ? 1 : 0))
      .slice(0, rows)
      .map((c) => c.coin);
  return { up: side("up"), down: side("down") };
}

/** A list row as the table shows it: the perp, its 24h change (2 decimals, signed) and its 24h volume (compact). The
 * subnet lists (subnetMoverRows): "SN64" with the subnet's `name`, the window's change, and its market cap in `vol`. */
export type MoverRow = { coin: string; name?: string; change: string; dir: "up" | "down"; vol: string };

/**
 * One list's rows at the coins' current (live) prices, in the fixed order: each member still on its list's side at 2
 * decimals, so a gainer whose live change reads 0.00% or turns down leaves its row (the list's box keeps its height, so
 * nothing moves) until the next refresh orders the lists again. A member missing from the coins is left out.
 */
export function moverRows(order: string[], coins: MarketCoin[], dir: "up" | "down"): MoverRow[] {
  const by = new Map(coins.map((c) => [c.coin, c]));
  const out: MoverRow[] = [];
  for (const coin of order) {
    const c = by.get(coin);
    if (!c || direction(c.ch24h, 2) !== dir) continue;
    out.push({ coin, change: signedPct(c.ch24h, 2), dir, vol: compact(c.vol) });
  }
  return out;
}

/** The svg's summary sentence (its <desc>, never shown). */
export function marketAnswer(coins: MarketCoin[], by: MarketSize): string {
  const st = marketStats(coins, by);
  const size = by === "vol" ? "24 hour volume" : "open interest";
  return `${coins.length} Hyperliquid perps with 24 hour volume, sized by ${size} and coloured by 24 hour change: ${st.up} of ${st.known} rose${
    st.weighted === null ? "" : `, ${size} weighted change ${signedPct(st.weighted, 2)}`
  }${st.top ? `, largest move of a perp with ${MOVER_FLOOR} or more 24 hour volume ${st.top.coin} ${signedPct(st.top.change, 2)}` : ""}.`;
}

// ---------- the subnet heatmap (Bittensor): the screener's rows

export const SUBNET_WINDOWS: { value: SubnetWindow; label: string; key: "h1" | "d1" | "w1" }[] = [
  { value: "1h", label: "1H", key: "h1" },
  { value: "1d", label: "1D", key: "d1" },
  { value: "1w", label: "1W", key: "w1" },
];
export const SUBNET_DEFAULT_WINDOW: SubnetWindow = "1d";

/** What the subnet heatmap needs of a screener row. */
export type SubnetHeatItem = Pick<ScreenerItem, "netuid" | "name" | "rank" | "priceTao" | "marketCapTao" | "h1" | "d1" | "w1" | "logo">;

const windowKey = (win: SubnetWindow) => SUBNET_WINDOWS.find((w) => w.value === win)!.key;
const numOrNull = (x: ScreenerItem["d1"]) => (typeof x === "number" && Number.isFinite(x) ? x : null);

/**
 * A tile's area by netuid: the server's market caps, which the browser keeps between the page's minute refreshes while
 * the live prices (lib/hub/live.ts) move the caps the tooltips and the table show, so no tile moves or changes size in
 * front of the reader. Without it, each item's own market cap.
 */
export type SubnetArea = ReadonlyMap<number, number | null>;

const capOf = (x: Pick<ScreenerItem, "netuid" | "marketCapTao">, area?: SubnetArea): number => {
  const v = area ? area.get(x.netuid) : x.marketCapTao;
  return typeof v === "number" && Number.isFinite(v) ? v : -1;
};

/** A market cap in words: "125K τ", or "$22.1M" at TAO's price. */
const subnetCap = (tao: number, usd: number | null): string => (usd === null ? `${compact(tao)} τ` : compactUsd(tao * usd));

/** Subnets by market cap (largest first, ties by netuid), the order of the tiles' hits and of the table (by `area`
 * when given). */
export function bySubnetCap<T extends Pick<ScreenerItem, "netuid" | "marketCapTao">>(items: T[], area?: SubnetArea): T[] {
  return [...items].sort((a, b) => capOf(b, area) - capOf(a, area) || a.netuid - b.netuid);
}

/**
 * The subnets as tiles, largest market cap first: area the market cap in TAO (the `area` map's when given), fill the
 * window's change. `gone` lists the windows whose source is missing (their changes read n/a); `hidden` the windows
 * not shown at all (a 1H with no number on any subnet, bittensorScreener.ts hiddenCols), left out of the tooltips;
 * `usd` TAO's price, for the tooltips in dollars.
 */
export function subnetTiles(items: SubnetHeatItem[], win: SubnetWindow, gone: SubnetWindow[] = [], area?: SubnetArea, hidden: SubnetWindow[] = [], usd: number | null = null): HeatTile[] {
  const off = (w: SubnetWindow) => gone.includes(w);
  const cell = (it: SubnetHeatItem, w: SubnetWindow) => changeCell(off(w) ? null : it[windowKey(w)]);
  return bySubnetCap(items, area).map((it) => {
    const raw = off(win) ? null : it[windowKey(win)];
    const c = cell(it, win);
    return {
      key: `sn${it.netuid}`,
      label: `SN${it.netuid}`,
      name: it.name,
      size: Math.max(0, capOf(it, area)),
      change: numOrNull(raw),
      text: c.dir === "new" ? "new" : undefined,
      logo: !!it.logo,
      tip: {
        value: `SN${it.netuid}`,
        name: it.name,
        rows: [
          ...SUBNET_WINDOWS.filter((w) => !hidden.includes(w.value)).map((w) => ({ a: w.label, b: cell(it, w.value).text })),
          { a: "Market cap", b: it.marketCapTao === null ? "n/a" : subnetCap(it.marketCapTao, usd) },
          { a: "Price", b: it.priceTao === null ? "n/a" : usd === null ? `${priceTau(it.priceTao)} τ` : usdPrice(it.priceTao * usd) },
        ],
      },
    };
  });
}

export function subnetOtherWords(win: SubnetWindow, usd: number | null = null): NonNullable<HeatOptions["otherWords"]> {
  const label = SUBNET_WINDOWS.find((w) => w.value === win)!.label;
  return { many: "subnets", sizeLabel: "Market cap", size: (x) => subnetCap(x, usd), changeLabel: `${label}, cap weighted` };
}

/** The table view: SN, name, market cap (whole TAO, or dollars at `usd`), the window's change; largest market cap first (the tiles' order). */
export function subnetTable(items: SubnetHeatItem[], win: SubnetWindow, gone: SubnetWindow[] = [], area?: SubnetArea, usd: number | null = null): string[][] {
  return bySubnetCap(items, area).map((it) => [
    `SN${it.netuid}`,
    it.name,
    it.marketCapTao === null ? "n/a" : num(it.marketCapTao * (usd ?? 1), 0),
    changeCell(gone.includes(win) ? null : it[windowKey(win)]).text,
  ]);
}

/**
 * The subnet heatmap's top mover is the largest move among subnets with at least this market cap in TAO: on Dec 4, 2026
 * that left 88 of 132 (the smallest had 320 τ, a size nobody can trade, and moved 116% in a day).
 */
export const TOP_MOVER_MIN_TAO = 10_000;

/**
 * The stat tiles: subnets up over the window, the window's change weighted by market cap (the crypto heatmap's
 * weighted change, by cap), the largest move among subnets of TOP_MOVER_MIN_TAO or more.
 */
export function subnetStats(items: SubnetHeatItem[], win: SubnetWindow, gone: SubnetWindow[] = []) {
  const s = heatSummary(
    items.map((it) => ({ key: `SN${it.netuid}`, size: it.marketCapTao ?? 0, change: gone.includes(win) ? null : numOrNull(it[windowKey(win)]) })),
    TOP_MOVER_MIN_TAO,
  );
  return { up: s.up, known: s.known, capShare: s.upSizeShare, weighted: s.weighted, top: s.top ? { label: s.top.key, change: s.top.change } : null };
}

/** The subnet lists' floor in words: "10K τ" (TOP_MOVER_MIN_TAO, as MOVER_FLOOR is the crypto lists'), or what that
 * comes to in dollars. */
export const subnetMoverFloor = (usd: number | null = null): string => (usd === null ? `${TOP_MOVER_MIN_TAO / 1_000}K τ` : compactUsd(TOP_MOVER_MIN_TAO * usd));

/** A subnet on the lists' floor: a market cap of TOP_MOVER_MIN_TAO or more (the members at the refresh, the rows live). */
const aboveFloor = (it: { marketCapTao: number | null }): boolean =>
  typeof it.marketCapTao === "number" && Number.isFinite(it.marketCapTao) && it.marketCapTao >= TOP_MOVER_MIN_TAO;

/**
 * The subnet heatmap's Gainers and Losers lists' members, in order (TAO hub B4, Dec 15, 2026): the subnets of
 * TOP_MOVER_MIN_TAO market cap or more, sorted by the window's change as the screener sorts that column
 * (bittensorScreener.ts sortItems: largest rise first for Gainers, largest fall first for Losers, ties by netuid low
 * first), each counted only on its own side as the table shows it at 2 decimals (a 0.00% is on neither list, "new" and
 * n/a on none), the first MOVER_ROWS of each. So a list is the screener sorted by that window with the same floor, its
 * first rows. Called with the server's rows (the page's last refresh, the screener's own order); a window whose source
 * is gone has no lists.
 */
export function subnetMoverLists(
  items: ScreenerItem[],
  win: SubnetWindow,
  gone: SubnetWindow[] = [],
  rows = MOVER_ROWS,
): { up: number[]; down: number[] } {
  if (gone.includes(win)) return { up: [], down: [] };
  const key = windowKey(win);
  const pool = items.filter(aboveFloor);
  const side = (dir: "up" | "down") =>
    sortItems(pool, key, dir === "up" ? "desc" : "asc")
      .filter((it) => numOrNull(it[key]) !== null && direction(numOrNull(it[key]), 2) === dir)
      .slice(0, rows)
      .map((it) => it.netuid);
  return { up: side("up"), down: side("down") };
}

/**
 * One subnet list's rows at the live prices (`items`, lib/hub/live.ts), in the fixed order of its members: each still
 * on its side at 2 decimals and still at TOP_MOVER_MIN_TAO market cap or more (a gainer whose live change reads 0.00% or
 * turns down, or whose live cap falls under the list's "10K τ+ cap", leaves its row until the next refresh, as the
 * crypto lists' moverRows; Dec 15, 2026 review: SN118 at 10,623 τ read 9.77K under the head at a 0.92x tick while the
 * Top mover tile had already dropped it), with its window change and its market cap in TAO (compact, live).
 */
export function subnetMoverRows(order: number[], items: Pick<ScreenerItem, "netuid" | "name" | "marketCapTao" | "h1" | "d1" | "w1">[], win: SubnetWindow, dir: "up" | "down", usd: number | null = null): MoverRow[] {
  const key = windowKey(win);
  const by = new Map(items.map((it) => [it.netuid, it]));
  const out: MoverRow[] = [];
  for (const netuid of order) {
    const it = by.get(netuid);
    const x = it ? numOrNull(it[key]) : null;
    if (!it || x === null || direction(x, 2) !== dir || !aboveFloor(it)) continue;
    out.push({ coin: `SN${netuid}`, name: it.name, change: signedPct(x, 2), dir, vol: usd === null ? compact(it.marketCapTao) : compactUsd((it.marketCapTao as number) * usd) });
  }
  return out;
}

export function subnetAnswer(items: SubnetHeatItem[], win: SubnetWindow, gone: SubnetWindow[] = [], usd: number | null = null): string {
  const st = subnetStats(items, win, gone);
  const label = SUBNET_WINDOWS.find((w) => w.value === win)!.label;
  return `${items.length} subnets sized by market cap and coloured by their ${label} change in ${usd === null ? "TAO" : "dollars"}: ${st.up} of ${st.known} rose${
    st.weighted === null ? "" : `, market cap weighted change ${signedPct(st.weighted, 2)}`
  }${st.top ? `, largest move of a subnet with ${usd === null ? `${compact(TOP_MOVER_MIN_TAO)} TAO` : subnetMoverFloor(usd)} or more ${st.top.label} ${signedPct(st.top.change, 2)}` : ""}.`;
}
