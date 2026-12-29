// What the subnet pages draw (Dec 26, 2026; lib/hub/subnetCandles.ts, sources-candles.ts): the overview's candles and
// cards, and one subnet's chart, tiles and words. Pure: worked out on the server, so every number is in its HTML, in
// dollars and in TAO.
import type { Verdict } from "./holdScore.ts";
import { CANDLE_RANGES, DAY, enough, foldCandles, openAt, inUsd, packShape, spanCandle, taoAt, type Point, type RangeKey, type SpanCandle, type SubCandle, type TaoRate } from "./subnetCandles.ts";
import { compact, usdPrice } from "./format.ts";
import type { CodeSeen } from "./codeFeed.ts";
import type { LinkRow, Sig } from "./glance.ts";

export type Unit = "usd" | "tao";
/** The overview's spans, a subset of the chart's ranges. */
export const SPANS = ["1d", "7d", "30d"] as const satisfies readonly RangeKey[];
export type SpanKey = (typeof SPANS)[number];
export const SPAN_MS: Record<SpanKey, number> = { "1d": DAY, "7d": 7 * DAY, "30d": 30 * DAY };

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const s5 = (x: number) => Number(x.toPrecision(5));

/** A small chart's candles: a day each, the last 30. */
const CARD_SLOTS = 30;

export type OverviewItem = {
  n: number;
  name: string;
  slug: string;
  logo: string | null;
  /** What it does in two words (subnetTags.ts). */
  tag?: string;
  /** Our one line, or the team's own from the chain (`own`: false), or none. */
  line: string | null;
  own: boolean;
  /** Its score out of 100 and the word for it (lib/hub/holdScore.ts): on the members' list only, and none before trading opens. */
  score?: [number, Verdict];
  /** Market cap and price now, TAO. */
  cap: number | null;
  px: number | null;
  since: number;
  /** Its trading opened less than 30 days ago, or has not yet (`open`: false). */
  young: boolean;
  open: boolean;
  /** Its website, code, X and Discord (glance.ts), and when its code last changed. */
  links: LinkRow;
  code?: CodeSeen;
  /** What stands out about it: on the members' list only. */
  sig?: Sig;
  /** Per unit: the three spans as one candle each, and the card's 30 daily candles. */
  usd: { sp: (SpanCandle | null)[]; shape: string };
  tao: { sp: (SpanCandle | null)[]; shape: string };
};

/** How many subnets are up over the past day in one unit, and how many are down: the same count on every page. */
export function upDown(items: readonly Pick<OverviewItem, Unit>[], unit: Unit): { up: number; down: number } {
  const all = items.flatMap((x) => x[unit].sp[0]?.[2] ?? []);
  return { up: all.filter((c) => c > 0).length, down: all.filter((c) => c < 0).length };
}

/** A change as of now: `change` was counted to the price `then`, and the live feed has the price at `now`. */
export function changeNow(change: number | null | undefined, then: number | null, now: number | null): number | null {
  if (change === null || change === undefined) return null;
  return then !== null && now !== null && then > 0 && now > 0 ? (1 + change) * (now / then) - 1 : change;
}

/** One subnet's candles for the overview, in one unit. Its changes are counted to `px`, the price shown beside them (none: the last point). */
export function overviewUnit(points: readonly Point[], now: number, px: number | null = null): OverviewItem["usd"] {
  return {
    sp: SPANS.map((k) => {
      const c = spanCandle(points, SPAN_MS[k], now);
      const open = c && px !== null && px > 0 ? openAt(points, SPAN_MS[k], now) : null;
      if (!c || !open) return c && (c.map(r4) as SpanCandle);
      const d = px! / open - 1;
      return [Math.max(c[0], d), Math.min(c[1], d), d].map(r4) as SpanCandle;
    }),
    shape: packShape(foldCandles(points, DAY, now - (CARD_SLOTS - 1) * DAY, now), DAY, CARD_SLOTS, now),
  };
}

/** One subnet's price at the start of each range, in one unit: what its change is counted from (null: no reading then). */
export type Opens = Record<RangeKey, number | null>;
export function opensOf(points: readonly Point[], now: number): Opens {
  return Object.fromEntries(CANDLE_RANGES.map((r) => [r.key, openAt(points, r.span, now)])) as Opens;
}

export type ChartSet = Record<RangeKey, SubCandle[] | null>;

/** One subnet's chart: every range's candles in both units; null where there is too little trading to draw. */
export function chartOf(points: readonly Point[], rate: TaoRate, now: number): { usd: ChartSet; tao: ChartSet } {
  const usdPoints = inUsd(points, rate);
  const set = (pts: readonly Point[], unit: (t: number) => number | null) =>
    Object.fromEntries(
      CANDLE_RANGES.map((r) => {
        const c = foldCandles(pts, r.step, now - r.span, now, unit);
        return [r.key, enough(c, r) ? c.map((x) => x.map((v, i) => (v === null || i === 0 ? v : s5(v))) as SubCandle) : null];
      }),
    ) as ChartSet;
  return { usd: set(usdPoints, (t) => taoAt(rate, t)), tao: set(points, () => 1) };
}

/** A price in its unit: "$10.61", "0.05707 TAO" (without the word when `bare`). */
export function priceText(x: number, unit: Unit, bare = false): string {
  if (unit === "usd") return usdPrice(x);
  const s = x >= 1 ? x.toFixed(3) : Number(x.toPrecision(4)).toFixed(Math.min(9, Math.max(0, 3 - Math.floor(Math.log10(x)))));
  return bare ? s : `${s} TAO`;
}

/** An amount in its unit: "$2.41M", "18.3K TAO". */
export function amountText(x: number, unit: Unit): string {
  return unit === "usd" ? `$${compact(x)}` : `${compact(x)} TAO`;
}

/** Round steps for an axis from `lo` to `hi`, about `n` of them. */
export function axisTicks(lo: number, hi: number, n: number): number[] {
  const raw = (hi - lo) / Math.max(1, n);
  if (!(raw > 0)) return [];
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let k = Math.ceil(lo / step); k * step <= hi + step * 1e-6; k++) out.push(Number((k * step).toPrecision(10)));
  return out;
}

/** The words for how long ago: "Mar 2025". */
export function monthYear(ms: number): string {
  return new Date(ms).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

/** "Dec 27, 2026", the day in New York. */
export function monthDay(ms: number): string {
  return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });
}

/** 1st, 2nd, 3rd, 4th, 11th, 21st. */
export function ordinal(n: number): string {
  const t = n % 100;
  const s = t >= 11 && t <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}
