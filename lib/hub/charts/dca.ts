// TAO DCA (Dec 14, 2026): the panel's words, numbers and chart from a lib/hub/dca.ts result. The tiles' texts (money
// at one precision per scenario, chosen by the amount invested, so a live price never changes how a figure is written),
// the table view, How to read this, the svg's hidden summary, and the chart: the holdings' value (a cream line) against
// the cumulative amount invested (a stepped line in tick colour; a step at every buy), with a 10% wash between them,
// teal where the value is above what went in and coral where it is below. Daily points, one hit a day.
// Pure: data and a width in, plain values and a ChartModel out; run-time imports only from the hub's pure modules, by
// .ts path.
import { DAY_MS } from "../candles.ts";
import { compact, direction, num, sig, signedPct, usdPrice, utcTime } from "../format.ts";
import { axisUsd, linTicks, linear, tickCountFor, timeTicks } from "../viz/scale.ts";
import { linePath, pathPen, r1, textWidth } from "../viz/marks.ts";
import { emptyModel, type ChartModel, type Hit, type KeyName, type SvgNode } from "../viz/model.ts";
import { utcDate } from "./taoPrice.ts";
import type { DcaEvery, DcaResult } from "../dca";

/** The panel's source line (at most 5 words). */
export const DCA_SOURCE = "Hyperliquid TAO perp daily closes";
/** The source line when the window starts before Hyperliquid listed TAO (ALL): the seed's MEXC spot closes first. */
export const DCA_SOURCE_EARLY = "MEXC spot, then Hyperliquid perp";

/** The source line of a result (none: Hyperliquid's, as the server renders 1Y). */
export function dcaSource(r: DcaResult | null): string {
  return r && r.h0 !== null ? DCA_SOURCE_EARLY : DCA_SOURCE;
}
/** The Every control's buttons, and the word each makes in a line ("$100 every week"). */
export const EVERY_LABEL: Record<DcaEvery, string> = { day: "Day", week: "Week", month: "Month" };
const EVERY_WORD: Record<DcaEvery, string> = { day: "day", week: "week", month: "month" };

/** How a scenario's money is written: cents under $1,000 invested, whole dollars under $100,000, else 3 significant digits. */
export type MoneyUnit = "cents" | "dollars" | "compact";

export function moneyUnit(invested: number): MoneyUnit {
  const a = Math.abs(invested);
  return a < 1_000 ? "cents" : a < 100_000 ? "dollars" : "compact";
}

/** A money figure at its unit: cents and whole dollars are rounded first (half up), so sums of shown figures add up;
 * compact figures (3 significant digits) are rounded only as they are written. */
export function roundMoney(x: number, unit: MoneyUnit): number {
  return unit === "cents" ? Math.round(x * 100) / 100 : unit === "dollars" ? Math.round(x) : x;
}

/** "$662.50", "$5,300", "$1.23M"; "n/a" when not a number. */
export function money(x: number, unit: MoneyUnit): string {
  if (!Number.isFinite(x)) return "n/a";
  const r = roundMoney(x, unit);
  const a = Math.abs(r);
  const body = unit === "cents" ? num(a, 2) : unit === "dollars" ? num(a, 0) : compact(a);
  return `${r < 0 && /[1-9]/.test(body) ? "-" : ""}$${body}`;
}

/** A signed money figure: "+$1,234", "-$118", "$0". */
export function signedMoney(x: number, unit: MoneyUnit): string {
  const s = money(x, unit);
  if (!/[1-9]/.test(s)) return s.replace(/^-/, "");
  return x > 0 ? `+${s}` : s;
}

/** An amount per buy as the reader typed it: "$100", "$12.50". */
export function amountText(a: number): string {
  return Number.isInteger(a) ? `$${num(a, 0)}` : `$${num(a, 2)}`;
}

/** The amount in the box when it is not being edited: "100", "12.50" (cents as two digits, no grouping, so it is as
 * the reader would type it and at most 9 characters). */
export function amountInput(a: number): string {
  return Number.isInteger(a) ? String(a) : a.toFixed(2);
}

/** A TAO amount: 4 significant digits under 1 ("0.6742"), 2 decimals under 1,000 ("35.79"), else compact ("1.23K"). */
export function taoText(x: number): string {
  if (!Number.isFinite(x)) return "n/a";
  if (x >= 999.995) return compact(x);
  if (x >= 1) return num(x, 2);
  return sig(x, 4);
}

/**
 * A table column of TAO amounts, written at one precision chosen by its largest value (as moneyUnit does for money),
 * so a column never mixes "1.63" and "0.8095": compact from 1,000 ("1.23K", "167"), 2 decimals from 1 ("23.36",
 * "0.36"), else the decimals that give the largest 4 significant digits ("0.6745", "0.0820"; "0.001664").
 */
export function taoColumn(values: number[]): (x: number) => string {
  const max = Math.max(0, ...values.filter(Number.isFinite));
  if (max >= 999.995) return (x) => (Number.isFinite(x) ? compact(x) : "n/a");
  const decimals = max >= 1 || max === 0 ? 2 : Math.min(8, 3 - Math.floor(Math.log10(max)));
  return (x) => (Number.isFinite(x) ? num(x, decimals) : "n/a");
}

/** "53 buys", "1 buy". */
export function buysText(n: number): string {
  return `${num(n)} ${n === 1 ? "buy" : "buys"}`;
}

/** The five tiles' texts. Under $100,000 invested Profit is the shown value less the shown invested (to the cent or the
 * dollar), so the three tiles add up exactly; from $100,000 all three are compact (3 significant digits), each rounded
 * on its own ($27.0M, $18.9M, -$8.11M). */
export type DcaTileTexts = {
  invested: string;
  buys: string;
  tao: string;
  avg: string;
  value: string;
  profit: string;
  profitTone: "up" | "down" | undefined;
  pct: string;
  pctDir: "up" | "down" | "flat";
  lump: string;
  lumpPct: string;
  lumpDir: "up" | "down" | "flat";
  lumpSub: string;
};

/** The profit at a unit's precision: the rounded value less the rounded amount invested (in whole cents for cents);
 * compact: the profit itself, rounded as it is written. */
export function shownProfit(value: number, invested: number, unit: MoneyUnit): number {
  if (unit === "cents") return (Math.round(value * 100) - Math.round(invested * 100)) / 100;
  if (unit === "dollars") return Math.round(value) - Math.round(invested);
  return value - invested;
}

export function dcaTiles(r: DcaResult): DcaTileTexts {
  const unit = moneyUnit(r.invested);
  const profit = shownProfit(r.value, r.invested, unit);
  return {
    invested: money(r.invested, unit),
    buys: buysText(r.buys.length),
    tao: taoText(r.tao),
    avg: `Avg ${usdPrice(r.avgCost)}`,
    value: money(r.value, unit),
    profit: signedMoney(profit, unit),
    profitTone: profit > 0 ? "up" : profit < 0 ? "down" : undefined,
    pct: signedPct(r.profitPct, 1),
    pctDir: direction(r.profitPct, 1),
    lump: money(r.lump.value, unit),
    lumpPct: signedPct(r.lump.profitPct, 1),
    lumpDir: direction(r.lump.profitPct, 1),
    lumpSub: `All on ${utcDate(r.lump.day * DAY_MS)}`,
  };
}

/** A live figure's room (StatTile.room): its digits as 0s and a minus as the wider plus, each text once. */
export function roomOf(texts: string[]): string[] {
  return [...new Set(texts.map((s) => s.replace(/\d/g, "0").replace(/^-/, "+")))];
}

/** A live chip's room (StatDelta.room): the longest of roomOf. */
export function widest(texts: string[]): string {
  return roomOf(texts).reduce((a, b) => (b.length > a.length ? b : a), "");
}

/** The svg's hidden summary (its desc, never shown), from the tiles' numbers. */
export function dcaAnswer(r: DcaResult): string {
  const t = dcaTiles(r);
  return (
    `${amountText(r.amount)} of TAO every ${EVERY_WORD[r.every]} from ${utcDate(r.start * DAY_MS)}: ${t.buys}, ${t.invested} in, ` +
    `${t.tao} TAO worth ${t.value} now (${t.pct}); the same total on the first day would be worth ${t.lump} (${t.lumpPct}).`
  );
}

/** How to read this: short labels and numbers. */
export function dcaHow(r: DcaResult): { term: string; text: string }[] {
  const first = r.buys[0];
  const last = r.buys[r.buys.length - 1];
  const at = (b: { day: number; px: number; live: boolean }) => `${utcDate(b.day * DAY_MS)} at ${usdPrice(b.px)}${b.live ? ", live" : ""}`;
  return [
    { term: "Schedule", text: `${amountText(r.amount)} every ${EVERY_WORD[r.every]}, ${num(r.points.length)} days` },
    { term: "First buy", text: at(first) },
    { term: "Last buy", text: at(last) },
    { term: "Buy price", text: "the UTC day's close; today's live" },
    { term: "Now", text: `${usdPrice(r.now.px)}, ${utcTime(r.now.at)}` },
    { term: "Lump sum", text: `${money(r.invested, moneyUnit(r.invested))} at ${usdPrice(r.lump.px)}, ${utcDate(r.lump.day * DAY_MS)}` },
    { term: "Fees", text: "none, no slippage" },
    ...(r.missed.length ? [{ term: "No candle", text: `${buysText(r.missed.length)} skipped` }] : []),
    // ALL reaches back before Hyperliquid listed TAO: where each part's closes come from (lib/hub/taoEarly.ts)
    ...(r.h0 !== null
      ? [
          { term: "Hyperliquid", text: `TAO perp daily closes from ${utcDate(r.h0 * DAY_MS)}` },
          { term: "MEXC spot", text: `TAO/USDT daily closes to ${utcDate((r.h0 - 1) * DAY_MS)}` },
        ]
      : []),
  ];
}

/** The table caption's source note when the window starts before Hyperliquid listed TAO. */
function earlyNote(r: DcaResult): string {
  return r.h0 === null ? "" : `; MEXC spot closes to ${utcDate((r.h0 - 1) * DAY_MS)}, Hyperliquid's from ${utcDate(r.h0 * DAY_MS)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The table view, newest first. Weekly and monthly: one row a buy (its day, the price it paid, the TAO it bought, then
 * invested, TAO held and their value at that day's price, after the buy). Daily: one row a UTC month (its buys, their
 * average price, the TAO they bought, then the same three at the month's last day in the window).
 */
export function dcaTable(r: DcaResult): { caption: string; columns: { label: string; numeric?: boolean }[]; rows: string[][] } {
  const unit = moneyUnit(r.invested);
  const head = `TAO bought with ${amountText(r.amount)} every ${EVERY_WORD[r.every]} from ${utcDate(r.start * DAY_MS)}`;
  const byDay = new Map(r.buys.map((b) => [b.day, b]));
  if (r.every === "day") {
    const months = new Map<string, { label: string; buys: number; spent: number; tao: number; end: (typeof r.points)[number] }>();
    for (const p of r.points) {
      const d = new Date(p.day * DAY_MS);
      const key = `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
      const m = months.get(key) ?? { label: `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`, buys: 0, spent: 0, tao: 0, end: p };
      if (p.buy) {
        const b = byDay.get(p.day);
        if (b) {
          m.buys++;
          m.spent += r.amount;
          m.tao += b.tao;
        }
      }
      m.end = p;
      months.set(key, m);
    }
    const list = [...months.values()].reverse();
    const bought = taoColumn(list.map((m) => m.tao));
    const held = taoColumn(list.map((m) => m.end.tao));
    const rows = list.map((m) => [
      m.end.day === r.today ? `${m.label}, to today` : m.label,
      num(m.buys),
      m.tao > 0 ? usdPrice(m.spent / m.tao) : "n/a",
      m.tao > 0 ? bought(m.tao) : "n/a",
      money(m.end.invested, unit),
      held(m.end.tao),
      m.end.value === null ? "n/a" : money(m.end.value, unit),
    ]);
    return {
      caption: `${head}, one row per UTC month, newest first; value at the month's last close in the window, today's live${earlyNote(r)}`,
      columns: [{ label: "Month (UTC)" }, { label: "Buys", numeric: true }, { label: "Avg price", numeric: true }, { label: "TAO bought", numeric: true }, { label: "Invested", numeric: true }, { label: "TAO held", numeric: true }, { label: "Value", numeric: true }],
      rows,
    };
  }
  const rows: string[][] = [];
  const bought = taoColumn(r.buys.map((b) => b.tao));
  const held = taoColumn([r.tao]);
  for (const p of r.points) {
    const b = p.buy ? byDay.get(p.day) : undefined;
    const missed = !b && r.missed.includes(p.day);
    if (!b && !missed) continue;
    rows.push(
      b
        ? [`${utcDate(p.day * DAY_MS)}${b.live ? ", today" : ""}`, `${usdPrice(b.px)}${b.live ? ", live" : ""}`, bought(b.tao), money(p.invested, unit), held(p.tao), p.value === null ? "n/a" : money(p.value, unit)]
        : [utcDate(p.day * DAY_MS), "No candle", "n/a", money(p.invested, unit), held(p.tao), "n/a"],
    );
  }
  return {
    caption: `${head}, one row per buy, newest first; value after the buy at that day's price${earlyNote(r)}`,
    columns: [{ label: "Day (UTC)" }, { label: "Price", numeric: true }, { label: "TAO bought", numeric: true }, { label: "Invested", numeric: true }, { label: "TAO held", numeric: true }, { label: "Value", numeric: true }],
    rows: rows.reverse(),
  };
}

/** Below this plot width the chart is the phone variant (shorter). */
export const DCA_PHONE_W = 480;

/**
 * The 10% wash between the value line and the invested step, split where they cross: teal (w-long) where the value is
 * above the amount invested, coral (w-short) where it is below. Each run of one side is one closed shape: the value
 * line forward, the invested step back. In data units (day, USD); the caller maps them.
 */
export function profitRuns(points: { day: number; invested: number; value: number | null }[]): { s: 1 | -1; top: [number, number][]; bot: [number, number][] }[] {
  type Run = { s: 1 | -1; top: [number, number][]; bot: [number, number][] };
  const runs: Run[] = [];
  let cur: Run | null = null;
  const close = () => {
    if (cur && cur.top.length > 1) runs.push(cur);
    cur = null;
  };
  // a piece of one side from (xa, va) to (xb, vb) over a flat amount invested: it joins the open run when it is the
  // same side and starts where the run ends (the step up at a buy is kept on the run's lower edge)
  const add = (s: 1 | -1, xa: number, va: number, xb: number, vb: number, level: number) => {
    let run: Run | null = cur;
    if (run && (run.s !== s || run.top[run.top.length - 1][0] !== xa)) {
      close();
      run = null;
    }
    if (!run) run = { s, top: [[xa, va]], bot: [[xa, level]] };
    else if (run.bot[run.bot.length - 1][1] !== level) run.bot.push([xa, level]);
    run.top.push([xb, vb]);
    run.bot.push([xb, level]);
    cur = run;
  };
  for (let i = 0; i + 1 < points.length; i++) {
    const p = points[i];
    const q = points[i + 1];
    if (p.value === null || q.value === null || !(p.invested > 0)) {
      close();
      continue;
    }
    // the amount invested is flat until the next day's buy
    const level = p.invested;
    const da = p.value - level;
    const db = q.value - level;
    const sa = Math.sign(da);
    const sb = Math.sign(db);
    if (sa && sb && sa !== sb) {
      const xc = p.day + (q.day - p.day) * (da / (da - db));
      add(sa as 1 | -1, p.day, p.value, xc, level, level);
      add(sb as 1 | -1, xc, level, q.day, q.value, level);
    } else if (sa || sb) {
      add((sa || sb) as 1 | -1, p.day, p.value, q.day, q.value, level);
    } else {
      close();
    }
  }
  close();
  return runs;
}

/**
 * The date labels under the plot, between x0 and x1: about one per 72 px (4 to 12), 8 px apart, fewer ticks rather
 * than a gap in an even run; only the first may fall off the left edge and the last off the right. The first label
 * shown always carries its year (a bare "Apr" after a dropped "Jan 2026" would not).
 */
export function dateMarks(r: DcaResult, X: (day: number) => number, x0: number, x1: number): { x: number; s: string }[] {
  const fit = (n: number) => {
    const out: { x: number; s: string }[] = [];
    let lastRight = -Infinity;
    for (const tk of timeTicks(r.start * DAY_MS, r.today * DAY_MS, n)) {
      let x = X(tk.t / DAY_MS);
      const s = !out.length && !/\d/.test(tk.label) ? `${tk.label} ${new Date(tk.t).getUTCFullYear()}` : tk.label;
      const half = textWidth(s, 11, "body") / 2;
      // a label up to 10 px past an edge is nudged in (there are no tick marks to misalign); further, it is left out
      if (x - half < x0) {
        if (x0 - (x - half) > 10) {
          if (out.length) return null;
          continue;
        }
        x = x0 + half;
      }
      if (x + half > x1) {
        if (x + half - x1 > 10) continue;
        x = x1 - half;
      }
      if (x - half < lastRight + 8) return null;
      lastRight = x + half;
      out.push({ x, s });
    }
    return out;
  };
  for (let n = Math.min(12, Math.max(4, Math.floor((x1 - x0) / 72))); n >= 1; n--) {
    const got = fit(n);
    if (got && got.length) return got;
  }
  return [];
}

/**
 * The chart at a width: a right axis in USD from $0 (round steps), date ticks under the plot, the wash, the amount
 * invested as a 1.5 px step line in tick colour (a step at each buy), the value as a 2 px cream line with an end dot.
 * Never gold, no dashes: the two lines differ by shape (stepped against smooth) and colour, and the legend shows both.
 * One crosshair hit a day: the value, invested, the change against it, TAO held and that day's price.
 */
export function layoutDca(r: DcaResult, width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const H = W < DCA_PHONE_W ? 220 : 300;
  const pts = r.points;
  const n = pts.length;
  let max = 0;
  for (const p of pts) max = Math.max(max, p.invested, p.value ?? 0);
  if (!n || !(max > 0)) return emptyModel(W, H, "No buys");
  const unit = moneyUnit(r.invested);
  const yt = linTicks(0, max, tickCountFor(H - 40, 44));
  const labels = yt.ticks.map(axisUsd);
  const labelW = Math.max(...labels.map((s) => textWidth(s, 11)));
  const m = { l: 6, r: Math.ceil(labelW) + 18, t: 10, b: 26 };
  const X = linear(r.start, r.today, m.l + 4, W - m.r - 8);
  const Y = linear(yt.lo, yt.hi, H - m.b, m.t);
  const nodes: SvgNode[] = [];
  yt.ticks.forEach((v, k) => {
    const gy = r1(Y(v));
    nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: gy, y2: gy, c: k === 0 ? "viz-axis" : "viz-grid" });
    nodes.push({ t: "text", x: W - m.r + 8, y: r1(gy + 4), s: labels[k], c: "t-tick" });
  });
  for (const tk of dateMarks(r, X, m.l, W - m.r)) nodes.push({ t: "text", x: r1(tk.x), y: H - 7, s: tk.s, c: "t-tick", a: "middle" });
  // the wash between the lines, then the invested step, then the value over both
  const wash: Record<1 | -1, string> = { 1: "", [-1]: "" };
  for (const run of profitRuns(pts)) {
    const pen = pathPen();
    [...run.top, ...[...run.bot].reverse()].forEach(([d, v], i) => (i ? pen.line(X(d), Y(v)) : pen.move(X(d), Y(v))));
    pen.close();
    wash[run.s] += pen.d();
  }
  if (wash[1]) nodes.push({ t: "path", d: wash[1], c: "w-long" });
  if (wash[-1]) nodes.push({ t: "path", d: wash[-1], c: "w-short" });
  const step = pathPen();
  let level: number | null = null;
  let y = 0;
  for (const p of pts) {
    if (!(p.invested > 0)) continue;
    const x = X(p.day);
    if (level === null) step.move(x, Y(p.invested));
    else if (p.invested !== level) {
      step.line(x, y);
      step.line(x, Y(p.invested));
    }
    y = Y(p.invested);
    level = p.invested;
  }
  if (level !== null) {
    step.line(X(pts[n - 1].day), y);
    nodes.push({ t: "path", d: step.d(), c: "dca-inv" });
  }
  const line = linePath(pts.map((p) => (p.value === null ? null : [X(p.day), Y(p.value)])));
  if (line) nodes.push({ t: "path", d: line, c: "viz-line s-price" });
  let end = n - 1;
  while (end > 0 && pts[end].value === null) end--;
  const ev = pts[end].value;
  if (ev !== null) nodes.push({ t: "circle", cx: r1(X(pts[end].day)), cy: r1(Y(ev)), r: 4, c: "m-price ring2" });
  // one hit a day, each from halfway to its neighbours
  const xs = pts.map((p) => X(p.day));
  const mid = r1((m.t + H - m.b) / 2);
  const hits: Hit[] = pts.map((p, i) => {
    const left = i > 0 ? (xs[i - 1] + xs[i]) / 2 : m.l;
    const right = i < n - 1 ? (xs[i] + xs[i + 1]) / 2 : W - m.r;
    const today = p.day === r.today;
    // a day before Hyperliquid listed TAO is the seed's MEXC spot close
    const early = r.h0 !== null && p.day < r.h0;
    const name = `${utcDate(p.day * DAY_MS)}${today ? ", now" : early ? ", MEXC close (UTC day)" : ", close (UTC day)"}${p.buy ? ", a buy" : ""}`;
    const box = { key: `d${i}`, x: r1(left), y: m.t, w: r1(Math.max(1, right - left)), h: H - m.b - m.t, cx: r1(xs[i]) };
    if (p.value === null || p.px === null) return { ...box, cy: mid, tip: { value: "No candle", name } };
    const ch = p.invested > 0 ? p.value / p.invested - 1 : null;
    const dir = direction(ch, 1);
    const key: KeyName | undefined = dir === "flat" ? undefined : dir;
    return {
      ...box,
      cy: r1(Y(p.value)),
      dots: [
        { x: r1(xs[i]), y: r1(Y(p.value)) },
        ...(p.invested > 0 ? [{ x: r1(xs[i]), y: r1(Y(p.invested)), c: "dca-dot" }] : []),
      ],
      tip: {
        value: money(p.value, unit),
        name,
        rows: [
          { key: "tick", a: money(p.invested, unit), b: "invested" },
          ...(ch !== null ? [{ key, a: signedPct(ch, 1), b: "vs invested" }] : []),
          { a: `${taoText(p.tao)} τ`, b: "held" },
          { a: usdPrice(p.px), b: today ? "TAO now" : "TAO close" },
        ],
      },
    };
  });
  return { w: W, h: H, nodes, hits, hitMode: "x", crosshair: { y0: m.t, y1: H - m.b } };
}
