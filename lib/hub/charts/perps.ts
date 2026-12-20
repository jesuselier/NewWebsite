// Perps (Dec 15, 2026): the Fear & Greed panel's second view, Hyperliquid's main dex at the marks read (every 10
// minutes; hub-marks-v5: every listed perp's mark, 24 hour volume and open interest, and since Dec 15 its funding rate
// for the hour, lib/hub/hyperliquid.ts perpRates), no request of its own, TAO's perp left out. Five tiles (open
// interest and 24 hour volume over every listed perp, the funding rate weighted by open interest, BTC's funding with
// ETH's under it, how many perps' shorts pay), a chart of the funding rate a year of the largest perps by open
// interest, its table (every perp) and How to read this. Funding is Hyperliquid's own hourly rate for the hour being
// accrued, shown a year (x 8,760), the way the hub has always written it: positive when longs pay shorts.
// Pure: data and a width in, plain values and a ChartModel out; run-time imports only from the hub's pure modules, by
// .ts path.
import { compactUsd, num, sig6, utcTime } from "../format.ts";
import { barPath, r1, textWidth } from "../viz/marks.ts";
import { linear } from "../viz/scale.ts";
import { emptyModel, type ChartModel, type Hit, type SvgNode } from "../viz/model.ts";
import type { PerpRate } from "../hyperliquid";
import type { CoinMark } from "../types";

/** Hours in a year: an hourly rate times this is the rate a year (simple, not compounded). */
export const HOURS_A_YEAR = 8_760;
/** Hyperliquid's interest rate, the hourly funding when a perp trades at its oracle price: 0.01% every 8 hours, so
 * 0.00125% an hour (10.95% a year). The chart's reference line. */
export const RESTING_RATE = 0.0000125;
/** The unit over the chart. */
export const PERPS_UNIT = "Funding, % a year";
/** The legend keys (2 words at most): bars in the long token when longs pay, the short token when shorts pay. */
export const PERPS_KEYS = { longs: "Longs pay", shorts: "Shorts pay", rest: "Resting rate" } as const;
/** Below this plot width the chart is the phone variant: fewer, shorter rows, the open interest in the tooltip. */
export const PERPS_PHONE_W = 600;
/** How many perps the chart draws, largest open interest first: 12 on a wide plot, 10 on a phone (the table lists all). */
export const PERPS_TOP = { wide: 12, phone: 10 } as const;
/** "a year" with a no-break space, as a tile's unit. */
export const YEAR_UNIT = "a year";

/** One listed perp: its name, open interest and 24 hour volume in USD, and its funding rate for the hour (a fraction an
 * hour); each null when it cannot be read. */
export type PerpRow = { coin: string; oi: number | null; vol: number | null; rate: number | null };

/** The rate a year from an hourly rate. */
export function yearly(rate: number): number {
  return rate * HOURS_A_YEAR;
}

/**
 * A signed percent with `decimals` decimals, from a fraction: "+" when longs pay, "-" when shorts pay, no sign for zero.
 * A rate that is not zero but rounds to zero keeps two significant digits instead, so a small rate never reads as zero
 * or loses its sign ("+0.004%"). n/a when unknown.
 */
function signedRate(x: number | null | undefined, decimals: number): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "n/a";
  if (x === 0) return `${(0).toFixed(decimals)}%`;
  const p = Math.abs(x) * 100;
  let body = p.toFixed(decimals);
  if (Number(body) === 0) body = p.toFixed(Math.min(20, 1 - Math.floor(Math.log10(p)))).replace(/(\.\d*?[1-9])0+$/, "$1");
  return `${x < 0 ? "-" : "+"}${body}%`;
}

/** A rate a year, from a fraction: two decimals, signed ("+10.95%", "-16.60%"). */
export function yearPct(x: number | null | undefined): string {
  return signedRate(x, 2);
}

/** An hourly rate, five decimals of a percent, signed ("+0.00125%", "-0.00190%"). */
export function hourPct(x: number | null | undefined): string {
  return signedRate(x, 5);
}

/**
 * A funding rate's colour on a tile, the same as its bar's: "long" (teal) when longs pay, "short" (coral) when shorts
 * pay, none at exactly zero or when unknown. Judged on the rate a year the tile shows (yearPct signs every rate that is
 * not zero), never on the hourly fraction: at two decimals of a percent any usual hourly rate reads 0.00 (+10.95% a
 * year is +0.00125% an hour), so the tiles stayed uncoloured below 43.8% a year (review, Dec 15, 2026).
 */
export function fundingTone(rate: number | null | undefined): "long" | "short" | undefined {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return undefined;
  const y = yearly(rate);
  return y > 0 ? "long" : y < 0 ? "short" : undefined;
}

/**
 * Perps this view leaves out, in its totals, chart and table alike: TAO's. Jesus removed the TAO perp panel on Dec 15,
 * 2026 ("tao perp isn't useful"), and the hub's TAO numbers live in its Bittensor section.
 */
export const PERPS_LEFT_OUT: readonly string[] = ["TAO"];

/**
 * The marks' perps with their funding rates: every listed perp the marks read could use but PERPS_LEFT_OUT, open
 * interest in USD (openInterest, in units of the perp, times its mark, as the crypto heatmap sizes it), largest open
 * interest first (a
 * perp without one last; ties by name). A rate is paired by the perp's name, never by position.
 */
export function perpRows(coins: CoinMark[], rates: PerpRate[]): PerpRow[] {
  const byCoin = new Map<string, number>();
  for (const [coin, rate] of rates) if (Number.isFinite(rate)) byCoin.set(coin, rate);
  const rows = coins.filter((c) => !PERPS_LEFT_OUT.includes(c.coin)).map((c): PerpRow => {
    const oi = c.openInterest !== null && Number.isFinite(c.openInterest) && c.markPx > 0 ? c.openInterest * c.markPx : null;
    const vol = c.dayNtlVlm !== null && Number.isFinite(c.dayNtlVlm) ? c.dayNtlVlm : null;
    return { coin: c.coin, oi, vol, rate: byCoin.get(c.coin) ?? null };
  });
  return rows.sort((a, b) => (b.oi ?? -1) - (a.oi ?? -1) || (a.coin < b.coin ? -1 : a.coin > b.coin ? 1 : 0));
}

export type PerpsSummary = {
  /** Perps in the read (every listed perp the marks could use, but PERPS_LEFT_OUT). */
  n: number;
  /** Open interest and 24 hour volume summed over the perps that have one, USD, and how many have one. */
  oi: number;
  nOi: number;
  vol: number;
  nVol: number;
  /** Perps with a funding rate, and the hourly rate weighted by open interest over those that also have open interest. */
  nRate: number;
  weighted: number | null;
  /** Perps whose shorts pay (a negative rate), and whose longs pay. */
  negative: number;
  positive: number;
  /** BTC's and ETH's hourly rates. */
  btc: number | null;
  eth: number | null;
};

/** Every tile's and How line's number, from the rows. */
export function perpsSummary(rows: PerpRow[]): PerpsSummary {
  let oi = 0;
  let nOi = 0;
  let vol = 0;
  let nVol = 0;
  let nRate = 0;
  let wSum = 0;
  let wOi = 0;
  let negative = 0;
  let positive = 0;
  for (const r of rows) {
    if (r.oi !== null) {
      oi += r.oi;
      nOi++;
    }
    if (r.vol !== null) {
      vol += r.vol;
      nVol++;
    }
    if (r.rate !== null) {
      nRate++;
      if (r.rate < 0) negative++;
      else if (r.rate > 0) positive++;
      if (r.oi !== null && r.oi > 0) {
        wSum += r.rate * r.oi;
        wOi += r.oi;
      }
    }
  }
  const rateOf = (coin: string) => rows.find((r) => r.coin === coin)?.rate ?? null;
  return { n: rows.length, oi, nOi, vol, nVol, nRate, weighted: wOi > 0 ? wSum / wOi : null, negative, positive, btc: rateOf("BTC"), eth: rateOf("ETH") };
}

/**
 * Everything the view shows from its rows, as one string: the tiles' texts (PerpsView), How to read this, the table and
 * the chart with its summary at a phone's width and a wide one. The chart's geometry depends on open interest only
 * through its texts (the bars are funding rates), so these two widths stand for every width.
 */
function perpsShown(rows: PerpRow[]): string {
  const s = perpsSummary(rows);
  const ratio = s.oi > 0 ? num(s.vol / s.oi, 2) : null;
  const at = (w: number) => [layoutPerps(rows, w), perpsAnswer(rows, s, w)];
  return JSON.stringify([perpsHow(s, 0), ratio, fundingTone(s.weighted), perpsTable(rows, 0).rows, at(324), at(1000)]);
}

/**
 * The rows as the page sends them (Dec 20, 2026): open interest and 24 hour volume to six significant digits (sig6,
 * "2158017982.833895" was 17 digits for a figure shown as "$2.16B"). A value whose own cell would read another way
 * at six digits (26950.004 is "$27.0K", 26950 is "$26.9K" in binary) keeps every digit; then, if any text, tile or
 * chart the view draws still reads differently from the full values (perpsShown), the rows as they are. Order and
 * rates unchanged.
 */
export function perpRowsForPage(rows: PerpRow[]): PerpRow[] {
  const keep = (x: number | null) => {
    const short = sig6(x);
    return compactUsd(short) === compactUsd(x) ? short : x;
  };
  const short = rows.map((r) => ({ ...r, oi: keep(r.oi), vol: keep(r.vol) }));
  return perpsShown(short) === perpsShown(rows) ? short : rows;
}

/** The perps the chart draws at a width: the largest by open interest that have a rate. */
export function chartRows(rows: PerpRow[], width: number): PerpRow[] {
  const n = width < PERPS_PHONE_W ? PERPS_TOP.phone : PERPS_TOP.wide;
  return rows.filter((r) => r.rate !== null && r.oi !== null && r.oi > 0).slice(0, n);
}

/** Who pays at a rate: longs (positive), shorts (negative), or nobody (zero). */
function payer(rate: number): string {
  return rate > 0 ? "Longs pay shorts" : rate < 0 ? "Shorts pay longs" : "Nobody pays";
}

/**
 * The chart at a width (398 px tall, 278 on a phone, the Fear & Greed chart's own heights, so a switch of view keeps
 * the panel's height): one row per perp, largest open interest first, its name (and its open interest on a wide plot)
 * at the left, a bar from zero to its funding rate a year, in the long token when longs pay and the short token when
 * shorts pay, its rate at the bar's end, and the resting rate (10.95% a year) as a thin neutral line across the rows.
 * One hit per row ("y" mode): the rate a year and an hour, who pays, open interest and 24 hour volume.
 */
export function layoutPerps(rows: PerpRow[], width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const phone = W < PERPS_PHONE_W;
  const H = phone ? 278 : 398;
  const shown = chartRows(rows, W);
  if (!shown.length) return emptyModel(W, H, "No funding rates");
  const m = { t: 12, b: 26 };
  const rowH = (H - m.t - m.b) / (phone ? PERPS_TOP.phone : PERPS_TOP.wide);
  const thick = phone ? 12 : 16;
  const yearRates = shown.map((r) => yearly(r.rate as number));
  const rest = yearly(RESTING_RATE);
  const labels = yearRates.map((v) => yearPct(v));
  // the left column: the name, and on a wide plot the open interest right-aligned in its own column
  const nameW = Math.max(...shown.map((r) => textWidth(r.coin, 13, "body")));
  const oiTexts = shown.map((r) => compactUsd(r.oi));
  const oiW = phone ? 0 : Math.max(...oiTexts.map((s) => textWidth(s, 11)));
  const LW = Math.ceil(nameW + (phone ? 10 : 12 + oiW + 16));
  // the value labels sit past each bar's end, so the scale leaves their width at both ends it needs
  const labW = Math.max(...labels.map((s) => textWidth(s, 12))) + 6;
  const lo = Math.min(0, ...yearRates);
  const hi = Math.max(0, rest, ...yearRates);
  const left = LW + (lo < 0 ? labW : 4);
  const right = W - labW - 4;
  const X = linear(lo, hi === lo ? lo + 1 : hi, left, right);
  const x0 = r1(X(0));
  const nodes: SvgNode[] = [];
  const hits: Hit[] = [];
  const bottom = m.t + rowH * shown.length;
  // the value labels go on last, each with a surface halo, so the resting rate's line never runs through one
  const labs: SvgNode[] = [];
  shown.forEach((r, i) => {
    const key = `p${i}`;
    const v = yearRates[i];
    const top = m.t + i * rowH;
    const cy = top + rowH / 2;
    nodes.push({ t: "text", x: 0, y: r1(cy + 4.5), s: r.coin, c: "t-coin", k: key });
    if (!phone) nodes.push({ t: "text", x: r1(nameW + 12 + oiW), y: r1(cy + 4), s: oiTexts[i], c: "t-tick", a: "end", k: key });
    const len = Math.abs(X(v) - X(0));
    if (len > 0) nodes.push({ t: "path", d: barPath(x0, cy, Math.max(1, len), thick, v > 0 ? 1 : -1), c: v > 0 ? "m-long" : "m-short", k: key });
    const end = X(v);
    labs.push(
      v < 0
        ? { t: "text", x: r1(end - 6), y: r1(cy + 4), s: labels[i], c: "t-lab halo", a: "end", k: key }
        : { t: "text", x: r1(Math.max(end, X(0)) + 6), y: r1(cy + 4), s: labels[i], c: "t-lab halo", k: key },
    );
    const rate = r.rate as number;
    hits.push({
      key,
      x: 0,
      y: r1(top),
      w: W,
      h: r1(rowH),
      cx: r1(v < 0 ? Math.max(LW, end - 6 - textWidth(labels[i], 12)) : Math.min(W - 40, Math.max(end, X(0)) + 6 + textWidth(labels[i], 12))),
      cy: r1(cy),
      tip: {
        value: `${yearPct(v)} a year`,
        name: `${r.coin}, funding this hour`,
        rows: [
          { key: v > 0 ? "long" : v < 0 ? "short" : undefined, a: payer(rate) },
          { a: hourPct(rate), b: "an hour" },
          { a: compactUsd(r.oi), b: "open interest" },
          ...(r.vol !== null ? [{ a: compactUsd(r.vol), b: "volume 24H" }] : []),
        ],
      },
    });
  });
  // the zero line over the bars' square ends, the resting rate's thin neutral line over the bars, under the labels
  nodes.push({ t: "line", x1: x0 + 0.5, x2: x0 + 0.5, y1: m.t - 4, y2: r1(bottom + 4), c: "viz-axis" });
  const rx = r1(X(rest));
  nodes.push({ t: "line", x1: rx + 0.5, x2: rx + 0.5, y1: m.t - 4, y2: r1(bottom + 4), c: "viz-ref" });
  nodes.push(...labs);
  // under the rows: 0% at the zero line and the resting rate at its line (each kept inside the plot, never touching)
  const zeroLab = "0%";
  const restLab = yearPct(rest);
  const zx = Math.max(left + textWidth(zeroLab, 11) / 2, Math.min(right, X(0)));
  const restHalf = textWidth(restLab, 11) / 2;
  const rlx = Math.min(W - restHalf, Math.max(rx, zx + textWidth(zeroLab, 11) / 2 + 8 + restHalf));
  nodes.push({ t: "text", x: r1(zx), y: H - 7, s: zeroLab, c: "t-tick", a: "middle" });
  nodes.push({ t: "text", x: r1(rlx), y: H - 7, s: restLab, c: "t-tick", a: "middle" });
  return { w: W, h: H, nodes, hits, hitMode: "y" };
}

/**
 * The svg's hidden summary (its desc, never shown): one sentence from the drawn perps' own numbers at the plot's width
 * (12 rows on a wide plot, 10 on a phone; ChartFigure asks at each width it draws).
 */
export function perpsAnswer(rows: PerpRow[], s: PerpsSummary, width = 1000): string {
  const shown = chartRows(rows, width);
  if (!shown.length) return "No funding rates in the marks read.";
  const at = shown.filter((r) => r.rate === RESTING_RATE).length;
  const neg = shown.filter((r) => (r.rate as number) < 0).map((r) => r.coin);
  return `Funding a year of the ${shown.length} largest Hyperliquid perps by open interest: ${at} at the resting rate of ${yearPct(yearly(RESTING_RATE))}${neg.length ? `, shorts pay on ${neg.join(", ")}` : ", none where shorts pay"}; ${num(s.negative)} of ${num(s.nRate)} listed perps have negative funding.`;
}

/** The table view: every perp, largest open interest first (name, funding a year and an hour, open interest, volume). */
export function perpsTable(rows: PerpRow[], asOf: number): { caption: string; columns: { label: string; numeric?: boolean }[]; rows: string[][] } {
  return {
    caption: `Hyperliquid perps by open interest: funding rate for the hour of ${utcTime(asOf)}, a year and an hour, open interest and 24 hour volume in US dollars`,
    columns: [
      { label: "Perp" },
      { label: "Funding a year", numeric: true },
      { label: "An hour", numeric: true },
      { label: "Open interest", numeric: true },
      { label: "Volume 24H", numeric: true },
    ],
    rows: rows.map((r) => [r.coin, r.rate !== null ? yearPct(yearly(r.rate)) : "n/a", r.rate !== null ? hourPct(r.rate) : "n/a", compactUsd(r.oi), compactUsd(r.vol)]),
  };
}

/** How to read this: short labels and numbers. */
export function perpsHow(s: PerpsSummary, asOf: number): { term: string; text: string }[] {
  return [
    { term: "Source", text: `Hyperliquid main market, every listed perp but TAO, read ${utcTime(asOf)}` },
    { term: "Funding", text: "the rate for the hour being accrued, x 8,760 a year; positive: longs pay" },
    { term: PERPS_KEYS.rest, text: `${hourPct(RESTING_RATE)} an hour, ${yearPct(yearly(RESTING_RATE))} a year` },
    { term: "Open interest", text: `${compactUsd(s.oi)}, ${num(s.nOi)} perps, size x mark` },
    { term: "Volume 24H", text: `${compactUsd(s.vol)}, ${num(s.nVol)} perps, rolling 24 hours` },
    { term: "Avg funding", text: s.weighted !== null ? `${yearPct(yearly(s.weighted))} a year, weighted by open interest` : "n/a" },
    { term: "Longs pay", text: `${num(s.positive)} of ${num(s.nRate)} perps` },
    { term: "Shorts pay", text: `${num(s.negative)} of ${num(s.nRate)} perps` },
    { term: "Chart", text: `the ${PERPS_TOP.wide} largest by open interest, ${PERPS_TOP.phone} on phones; the table lists all` },
  ];
}
