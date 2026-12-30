// What a member puts on the Terminal's charts (Dec 28, 2026; Jesus: "people should be able to draw indicators for their
// charts on the swarm terminal"): the indicators' arithmetic, and the lines they draw. Pure; the screen is
// terminal/_components/ChartTools.tsx, and what is kept in the browser is terminal/_components/lines.ts.
import type { SubCandle } from "./subnetCandles.ts";

// ---------- indicators, each with its usual settings

export const INDICATORS = [
  { key: "ema9", name: "EMA 9", line: "Average price, fast" },
  { key: "ema21", name: "EMA 21", line: "Average price, medium" },
  { key: "ema50", name: "EMA 50", line: "Average price, slow" },
  { key: "boll", name: "Bollinger Bands", line: "The usual range around the average" },
  { key: "rsi", name: "RSI", line: "Over 70 is hot, under 30 cold" },
  { key: "macd", name: "MACD", line: "Whether momentum builds or fades" },
] as const;
export type IndKey = (typeof INDICATORS)[number]["key"];
/** These two have a panel of their own under the candles. */
export const PANES: readonly IndKey[] = ["rsi", "macd"];
const KEYS = new Set<string>(INDICATORS.map((x) => x.key));
/** The chosen ones as they were kept, in this list's order; what this version doesn't know is dropped. */
export const parseInds = (raw: unknown): IndKey[] => (Array.isArray(raw) ? INDICATORS.filter((x) => raw.includes(x.key) && KEYS.has(x.key)).map((x) => x.key) : []);

type Row = (number | null)[];

/** The exponential average: it starts as the plain average of the first `len` values. */
export function ema(v: readonly number[], len: number): Row {
  const k = 2 / (len + 1);
  let sum = 0;
  let last: number | null = null;
  return v.map((x, i) => {
    if (i < len) sum += x;
    if (i < len - 1) return null;
    last = last === null ? sum / len : x * k + last * (1 - k);
    return last;
  });
}

/** The average of the last 20 closes, and two standard deviations either side of it. */
export function bands(v: readonly number[], len = 20, by = 2): { mid: Row; up: Row; lo: Row } {
  const out = { mid: [] as Row, up: [] as Row, lo: [] as Row };
  v.forEach((_, i) => {
    const w = i < len - 1 ? null : v.slice(i - len + 1, i + 1);
    const mid = w && w.reduce((a, x) => a + x, 0) / len;
    const sd = w && Math.sqrt(w.reduce((a, x) => a + (x - mid!) ** 2, 0) / len);
    out.mid.push(mid);
    out.up.push(w && mid! + by * sd!);
    out.lo.push(w && mid! - by * sd!);
  });
  return out;
}

/** Wilder's RSI: how much of the last moves was up, 0 to 100. */
export function rsi(v: readonly number[], len = 14): Row {
  let up = 0;
  let down = 0;
  return v.map((x, i) => {
    if (!i) return null;
    const d = x - v[i - 1];
    const [u, n] = [Math.max(0, d), Math.max(0, -d)];
    if (i <= len) {
      up += u / len;
      down += n / len;
      if (i < len) return null;
    } else {
      up = (up * (len - 1) + u) / len;
      down = (down * (len - 1) + n) / len;
    }
    return up + down === 0 ? 50 : (100 * up) / (up + down);
  });
}

/** The fast average less the slow one, that line's own average, and the space between the two. */
export function macd(v: readonly number[], fast = 12, slow = 26, sign = 9): { line: Row; signal: Row; bars: Row } {
  const [a, b] = [ema(v, fast), ema(v, slow)];
  const line = v.map((_, i) => (a[i] === null || b[i] === null ? null : a[i]! - b[i]!));
  const from = line.findIndex((x) => x !== null);
  const s = from < 0 ? [] : ema(line.slice(from) as number[], sign);
  const signal = v.map((_, i) => (from < 0 || i < from ? null : s[i - from]));
  return { line, signal, bars: v.map((_, i) => (line[i] === null || signal[i] === null ? null : line[i]! - signal[i]!)) };
}

/** An indicator over the candles shown, worked out with the closes before them (`lead`) so it starts at the first one. */
export function overCandles<T>(lead: readonly number[], candles: readonly SubCandle[], of: (closes: number[]) => T, cut: (made: T, from: number) => T): T {
  return cut(of([...lead, ...candles.map((c) => c[4])]), lead.length);
}

// ---------- the lines a member draws

/** Times are the middle of a candle (ms), prices in the unit they were drawn in. */
export type Drawn = ["line", t1: number, p1: number, t2: number, p2: number] | ["level", p: number];
export type Tool = Drawn[0];
export const TOOLS: readonly { key: Tool; label: string; name: string; how: string }[] = [
  { key: "line", label: "Line", name: "Trend line", how: "Drag from one point to another" },
  { key: "level", label: "Level", name: "Price level", how: "Tap a price" },
];

/** The most lines on one chart: the oldest goes first. */
export const MOST = 30;
const good = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;
/** What this version doesn't draw is left out: the Fibonacci levels went on Dec 29, 2026 (Jesus: "fib is useless"). */
function parseOne(x: unknown): Drawn | null {
  if (!Array.isArray(x)) return null;
  if (x[0] === "level") return good(x[1]) ? ["level", x[1]] : null;
  return x[0] === "line" && x.slice(1, 5).length === 4 && x.slice(1, 5).every(good) ? [x[0], x[1], x[2], x[3], x[4]] : null;
}
export type Book = Readonly<Record<string, readonly Drawn[]>>;
/** One chart's lines are kept under its subnet and unit: "64usd". */
export const bookKey = (n: number, unit: "usd" | "tao"): string => `${n}${unit}`;
export function parseBook(text: string | null): Book {
  try {
    const raw = JSON.parse(text ?? "null") as { v?: unknown; by?: Record<string, unknown> } | null;
    if (raw?.v !== 1 || !raw.by || typeof raw.by !== "object") return {};
    return Object.fromEntries(
      Object.entries(raw.by)
        .filter(([k, v]) => /^\d{1,4}(?:usd|tao)$/.test(k) && Array.isArray(v))
        .slice(0, 400)
        .map(([k, v]) => [k, (v as unknown[]).map(parseOne).filter((x) => x !== null).slice(-MOST)])
        .filter(([, v]) => v.length),
    );
  } catch {
    return {};
  }
}
export function putLines(book: Book, key: string, lines: readonly Drawn[]): Book {
  const rest = Object.fromEntries(Object.entries(book).filter(([k]) => k !== key));
  return lines.length ? { ...rest, [key]: lines.slice(-MOST) } : rest;
}

/** A chart's own measures: percent of its width and height for a time and a price, and back. */
export type Geo = {
  /** Candles across, and how long each is (ms). */
  n: number;
  step: number;
  x: (t: number) => number;
  y: (p: number) => number;
  time: (x: number) => number;
  price: (y: number) => number;
};
export type Size = { w: number; h: number };
type Spot = { x: number; y: number };

const toLine = (p: Spot, a: Spot, b: Spot): number => {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const k = dx || dy ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(p.x - a.x - k * dx, p.y - a.y - k * dy);
};

/** The ends of a drawn line in pixels. */
export const endsOf = (d: Drawn, g: Geo, s: Size): Spot[] =>
  d[0] === "level" ? [] : [{ x: (g.x(d[1]) * s.w) / 100, y: (g.y(d[2]) * s.h) / 100 }, { x: (g.x(d[3]) * s.w) / 100, y: (g.y(d[4]) * s.h) / 100 }];

/** Where a trend line meets the right side, in percent; null: it goes straight up, or ends there. */
export function onward(d: Drawn, g: Geo): { x: number; y: number } | null {
  if (d[0] !== "line") return null;
  const [a, b] = d[1] <= d[3] ? [[d[1], d[2]], [d[3], d[4]]] : [[d[3], d[4]], [d[1], d[2]]];
  const [x1, y1, x2, y2] = [g.x(a[0]), g.y(a[1]), g.x(b[0]), g.y(b[1])];
  return x2 - x1 < 0.01 || x2 >= 100 ? null : { x: 100, y: y2 + ((y2 - y1) / (x2 - x1)) * (100 - x2) };
}

/** How far a finger is from what was drawn, in pixels. */
export function farFrom(d: Drawn, at: Spot, g: Geo, s: Size): number {
  const across = (p: number) => Math.abs(at.y - (g.y(p) * s.h) / 100);
  if (d[0] === "level") return across(d[1]);
  const [a, b] = endsOf(d, g, s);
  const on = onward(d, g);
  const far = a.x <= b.x ? b : a;
  return Math.min(toLine(at, a, b), on ? toLine(at, far, { x: s.w, y: (on.y * s.h) / 100 }) : Infinity);
}

/** A spot on the chart as a time and a price: the nearest candle, and its open, high, low or close when that close. */
export function pinTo(at: Spot, g: Geo, s: Size, candles: readonly SubCandle[], reach = 12): [t: number, p: number] {
  // every candle starts on a whole step of the clock, wherever the chart's own side is
  const t = Math.floor(g.time(Math.min(99.99, Math.max(0, (at.x / s.w) * 100))) / g.step) * g.step;
  const p = Math.max(Number.MIN_VALUE, g.price((at.y / s.h) * 100));
  const c = candles.find((k) => k[0] === t);
  let best = p;
  let by = reach;
  for (const v of c ? [c[1], c[2], c[3], c[4]] : []) {
    const d = Math.abs((g.y(v) * s.h) / 100 - at.y);
    if (d < by) [best, by] = [v, d];
  }
  return [t + g.step / 2, best];
}

/** What was drawn, moved by a time and a price. Null: it would leave the prices there can be. */
export function shift(d: Drawn, dt: number, dp: number): Drawn {
  if (d[0] === "level") return d[1] + dp > 0 ? ["level", d[1] + dp] : d;
  return d[2] + dp > 0 && d[4] + dp > 0 ? [d[0], d[1] + dt, d[2] + dp, d[3] + dt, d[4] + dp] : d;
}

/** Marks for a chart: of the same kind and closer than `least` to the one after it, a mark is left out. `x`: where each stands, 0 to 100. */
export function spaced<T extends { buy: boolean; x: number }>(marks: readonly T[], least: number): T[] {
  const out: T[] = [];
  for (const m of [...marks].sort((a, b) => b.x - a.x)) if (!out.some((o) => o.buy === m.buy && o.x - m.x < least)) out.push(m);
  return out;
}
/** The same marks in heaps to point at, from the right: each heap stands where one of the marks that are drawn does, and every mark, drawn or left out, is in the nearest one. */
export function heaps<T extends { buy: boolean; x: number }>(marks: readonly T[], least: number): { at: T; on: T[] }[] {
  const out: { at: T; on: T[] }[] = [];
  for (const m of spaced(marks, least)) if (!out.some((o) => Math.abs(o.at.x - m.x) < least)) out.push({ at: m, on: [] });
  for (const m of marks) out.reduce((best, o) => (Math.abs(o.at.x - m.x) < Math.abs(best.at.x - m.x) ? o : best)).on.push(m);
  return out;
}
