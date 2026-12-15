// Sum of subnet prices (hub v4): the alpha price of every subnet in TAO, added up, root (subnet 0) left out. One reading
// a day over 30 days from the archive history (the same samples as the 30-day small multiples and the screener's 1W and
// 1M) plus the live 5-minute snapshot. A reading is a whole price list from one block (SwapRuntimeApi
// current_alpha_price_all lists every subnet; lib/hub/btHistory.ts toSample drops the whole sample when any entry is
// bad), so no sum ever leaves a subnet out; a day the archive did not answer has no sum at all (a gap, never
// interpolated). Pure: data in, plain values and a ChartModel out (lib/hub/viz/model.ts); run-time imports only from
// the hub's pure modules, by .ts path.
import { num, signedPct, utcDay, utcTime } from "../format.ts";
import { BLOCK_MS } from "../bittensorRecent.ts";
import { BLOCKS_30D, BLOCKS_7D, BLOCKS_PER_DAY, day1Of, historyBlocks, historyFrame, type SnapshotRef } from "../btHistory.ts";
import { DAY_MS } from "../candles.ts";
import { axisNum, linTicks, linear, tickCountFor, timeTicks } from "../viz/scale.ts";
import { areaPath, linePath, r1, textWidth } from "../viz/marks.ts";
import { emptyModel, type ChartModel, type Hit, type SvgNode } from "../viz/model.ts";
import type { AlphaSample, BtHistory, SubnetRow } from "../types";

/** What the chart's unit line says (the ticks are sums in TAO). */
export const SUM_UNIT = "Sum in TAO";

/**
 * One point of the line: a block, its time (ms), the sum in TAO and how many subnets it adds up. `missing`: the archive
 * did not answer for that block (sum and count null; the time is estimated from the block number at 12 s a block, so
 * only its day is shown). `live`: the 5-minute snapshot, newer than the archive head.
 */
export type SumPoint = { block: number; t: number; sum: number | null; n: number | null; live?: boolean; missing?: boolean };

/** The sum of a price list (TAO per alpha), added in whole rao so no float noise reaches the 4th decimal. */
export function sumOfPrices(prices: readonly (readonly [number, number])[]): { sum: number; n: number } {
  let rao = 0;
  for (const [, p] of prices) rao += Math.round(p * 1e9);
  return { sum: rao / 1e9, n: prices.length };
}

/** The snapshot's sum, or null when any subnet has no price (a sum never leaves one out) or there is none. */
export function snapshotSum(subnets: readonly SubnetRow[]): { sum: number; n: number } | null {
  if (!subnets.length || subnets.some((r) => r.priceTao === null || !Number.isFinite(r.priceTao) || r.priceTao < 0)) return null;
  return sumOfPrices(subnets.map((r) => [r.netuid, r.priceTao as number] as const));
}

function pointOf(s: AlphaSample): SumPoint {
  const { sum, n } = sumOfPrices(s.prices);
  return { block: s.block, t: s.ts, sum, n };
}

export type SumSeries = {
  /** Oldest first: the 30D anchor (H - 216,000), every day block after it, the archive head, then the live point. */
  points: SumPoint[];
  /** The newest sum: the live snapshot's when it is newer than the archive head, else the head's. */
  now: SumPoint;
  /** The readings the changes are measured from: H - 7,200 and H - 216,000 (null: the archive did not answer). */
  from1: SumPoint | null;
  from30: SumPoint | null;
  /** now / from - 1, or null without a reading to compare with. */
  ch1: number | null;
  ch30: number | null;
  /** Days on the line without a reading. */
  missing: number;
};

/** A sum's change, a fraction: now / from - 1, or null without a reading to compare with. The browser's live point
 * (lib/hub/live.ts liveSumSeries) uses it too, so a live tile and a server tile never disagree. */
export function sumChange(now: SumPoint, from: SumPoint | null): number | null {
  return from && from.sum !== null && from.sum > 0 && now.sum !== null ? now.sum / from.sum - 1 : null;
}

/**
 * The line and its numbers from the archive history and the snapshot. The history's blocks (historyBlocks) less the
 * 7D anchor, which is not a day of its own: H - 216,000 (where 30D is measured from), each day block, H. A block with
 * no sample is a missing point. The snapshot is the last point when it is newer than the archive head and every
 * subnet in it has a price.
 */
export function sumSeries(history: BtHistory, snapshot: SnapshotRef | null): SumSeries {
  const H = history.head;
  const byBlock = new Map(history.samples.map((s) => [s.block, s]));
  const want = historyBlocks(H).filter((b) => b !== H - BLOCKS_7D || b % BLOCKS_PER_DAY === 0);
  const points: SumPoint[] = want.map((block) => {
    const s = byBlock.get(block);
    return s ? pointOf(s) : { block, t: history.headTs - (H - block) * BLOCK_MS, sum: null, n: null, missing: true };
  });
  const head = points[points.length - 1];
  const live = snapshot && historyFrame(history, snapshot).live ? snapshotSum(snapshot.data.subnets) : null;
  const now: SumPoint = live && snapshot ? { block: snapshot.data.network.block, t: snapshot.ts as number, sum: live.sum, n: live.n, live: true } : head;
  if (now.live) points.push(now);
  const d1 = day1Of(history);
  const from1 = d1 ? pointOf(d1) : null;
  const from30 = points[0].block === H - BLOCKS_30D && !points[0].missing ? points[0] : null;
  return { points, now, from1, from30, ch1: sumChange(now, from1), ch30: sumChange(now, from30), missing: points.filter((p) => p.missing).length };
}

/**
 * The Subnet vol 24h tile (TAO hub B4, Dec 15, 2026): the subnet screener's Vol 24h column added up, the TAO swapped
 * through the subnets' pools in the 24 hours to the archive head (SubnetVolume's change, lib/hub/subnetFlows.ts; a
 * subnet registered after the 1D block reads "new" there and is not counted), exactly the numbers the column shows, and
 * how many subnets it adds. Null when no row has one: the tile is then left out, never n/a.
 */
export function subnetVolume(items: readonly { vol24h: number | null }[]): { tao: number; n: number } | null {
  let tao = 0;
  let n = 0;
  for (const it of items) {
    if (typeof it.vol24h !== "number" || !Number.isFinite(it.vol24h)) continue;
    tao += it.vol24h;
    n++;
  }
  return n ? { tao, n } : null;
}

/** "1.1351": a sum at 4 decimals, as the tiles, the tooltips and the table show it. */
export function sumText(x: number): string {
  return x.toFixed(4);
}

/**
 * The table view: one row per point, newest first: its time (UTC; only the day for a missing point, whose time is
 * estimated), the sum in TAO at 4 decimals and the subnets counted, or "No reading" and n/a.
 */
export function sumTable(points: SumPoint[]): string[][] {
  return [...points]
    .reverse()
    .map((p) =>
      p.missing || p.sum === null
        ? [utcDay(p.t), "No reading", "n/a"]
        : [`${utcTime(p.t)}${p.live ? ", live" : ""}`, sumText(p.sum), num(p.n)],
    );
}

/** The figure's hidden summary (its desc, never shown), from the same numbers as the tiles. */
export function sumAnswer(s: SumSeries): string {
  if (s.now.sum === null) return "No sum of subnet prices to show.";
  const over = `${sumText(s.now.sum)} TAO over ${num(s.now.n)} subnets`;
  const month = s.ch30 === null ? "no reading from 30 days ago" : `${signedPct(s.ch30, 1)} over 30 days`;
  const gaps = s.missing ? `; ${s.missing} ${s.missing === 1 ? "day has" : "days have"} no reading` : "";
  return `The sum of all subnet alpha prices is ${over}, ${month}${gaps}.`;
}

/**
 * The chart at a width: the sum on a right axis (round steps), day ticks under the plot, the line and a 10% wash in
 * the 30 days' direction (teal up, coral down, never gold), an end dot. A missing day breaks the line (never bridged)
 * and its stretch is a muted band, "No data" where there is room. One crosshair hit per point: the sum, its time, the
 * subnets counted and the change since the first point.
 */
export function layoutSumPrices(points: SumPoint[], width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const H = W < 480 ? 220 : 280;
  const idx = points.map((p, i) => (p.sum !== null && Number.isFinite(p.sum) && Number.isFinite(p.t) ? i : -1)).filter((i) => i >= 0);
  const has = new Set(idx);
  if (!idx.length) return emptyModel(W, H, "No readings");
  const vals = idx.map((i) => points[i].sum as number);
  const yt = linTicks(Math.min(...vals), Math.max(...vals), tickCountFor(H - 40, 44));
  const labels = yt.ticks.map((v) => axisNum(v, yt.step));
  const labelW = Math.max(...labels.map((s) => textWidth(s, 11)));
  const m = { l: 6, r: Math.ceil(labelW) + 18, t: 10, b: 26 };
  const t0 = points[0].t;
  const t1 = points[points.length - 1].t;
  const X = linear(t0, t1, m.l + 6, W - m.r - 10);
  const Y = linear(yt.lo, yt.hi, H - m.b, m.t);
  const nodes: SvgNode[] = [];
  yt.ticks.forEach((v, k) => {
    const gy = r1(Y(v));
    nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: gy, y2: gy, c: k === 0 ? "viz-axis" : "viz-grid" });
    nodes.push({ t: "text", x: W - m.r + 8, y: r1(gy + 4), s: labels[k], c: "t-tick" });
  });
  const maxTicks = Math.max(2, Math.floor((W - m.r - m.l) / 64));
  for (const tk of timeTicks(t0, t1, maxTicks)) {
    const tx = X(tk.t);
    const half = textWidth(tk.label, 11, "body") / 2;
    if (tx - half < m.l || tx + half > W - m.r) continue;
    nodes.push({ t: "text", x: r1(tx), y: H - 7, s: tk.label, c: "t-tick", a: "middle" });
  }
  const first = points[idx[0]].sum as number;
  const last = idx[idx.length - 1];
  const dir = (points[last].sum as number) < first ? "down" : "up";
  // the line: broken at a missing point, and between readings more than 1.6 days apart
  const gap = 1.6 * DAY_MS;
  const pts: ([number, number] | null)[] = [];
  let prevT: number | null = null;
  points.forEach((p, i) => {
    if (p.sum === null || !has.has(i)) {
      pts.push(null);
      prevT = null;
      return;
    }
    if (prevT !== null && p.t - prevT > gap) pts.push(null);
    pts.push([X(p.t), Y(p.sum)]);
    prevT = p.t;
  });
  // a stretch between two readings with a missing point (or a long pause) in it: a muted band, "No data" if it fits
  for (let k = 1; k < idx.length; k++) {
    const a = idx[k - 1];
    const b = idx[k];
    if (b === a + 1 && points[b].t - points[a].t <= gap) continue;
    const x0 = r1(X(points[a].t) + 3);
    const x1 = r1(X(points[b].t) - 3);
    if (x1 - x0 < 6) continue;
    nodes.push({ t: "rect", x: x0, y: m.t, w: r1(x1 - x0), h: H - m.b - m.t, c: "viz-gap" });
    if (x1 - x0 >= textWidth("No data", 11, "body") + 12) nodes.push({ t: "text", x: r1((x0 + x1) / 2), y: r1((m.t + H - m.b) / 2 + 4), s: "No data", c: "t-tick", a: "middle" });
  }
  // a missing point before the first reading or after the last one: its band reaches the plot's edge
  if (idx[0] > 0) nodes.push({ t: "rect", x: m.l, y: m.t, w: r1(Math.max(1, X(points[idx[0]].t) - 3 - m.l)), h: H - m.b - m.t, c: "viz-gap" });
  if (last < points.length - 1) nodes.push({ t: "rect", x: r1(X(points[last].t) + 3), y: m.t, w: r1(Math.max(1, W - m.r - X(points[last].t) - 3)), h: H - m.b - m.t, c: "viz-gap" });
  const area = areaPath(pts, H - m.b);
  if (area) nodes.push({ t: "path", d: area, c: dir === "up" ? "w-long" : "w-short", k: "s" });
  const line = linePath(pts);
  if (line) nodes.push({ t: "path", d: line, c: `viz-line ${dir === "up" ? "s-up" : "s-down"}`, k: "s" });
  // a reading with no neighbour on either side is a dot (a line needs two)
  const lone = idx.filter((i) => i !== last && (i === 0 || !has.has(i - 1)) && (i === points.length - 1 || !has.has(i + 1)));
  for (const i of lone) nodes.push({ t: "circle", cx: r1(X(points[i].t)), cy: r1(Y(points[i].sum as number)), r: 2.5, c: dir === "up" ? "m-up" : "m-down", k: "s" });
  // the end dot, without a halo, so the line runs into it
  nodes.push({ t: "circle", cx: r1(X(points[last].t)), cy: r1(Y(points[last].sum as number)), r: 3.5, c: dir === "up" ? "m-up" : "m-down", k: "s" });
  // one hit per point, each from halfway to its neighbours
  const xs = points.map((p) => X(p.t));
  const hits: Hit[] = points.map((p, i) => {
    const left = i > 0 ? (xs[i - 1] + xs[i]) / 2 : m.l;
    const right = i < points.length - 1 ? (xs[i] + xs[i + 1]) / 2 : W - m.r;
    const ok = has.has(i);
    const chText = ok ? signedPct((p.sum as number) / first - 1, 2) : "";
    const key = chText.startsWith("+") ? "up" : chText.startsWith("-") ? "down" : undefined;
    return {
      key: `p${i}`,
      x: r1(left),
      y: m.t,
      w: r1(Math.max(1, right - left)),
      h: H - m.b - m.t,
      cx: r1(xs[i]),
      cy: ok ? r1(Y(p.sum as number)) : r1((m.t + H - m.b) / 2),
      dots: ok ? [{ x: r1(xs[i]), y: r1(Y(p.sum as number)) }] : undefined,
      tip: ok
        ? {
            value: `${sumText(p.sum as number)} TAO`,
            name: `${utcTime(p.t)}${p.live ? ", live" : ""}`,
            rows: [{ a: `${num(p.n)} subnets` }, { key, a: chText, b: "since start" }],
          }
        : { value: "No reading", name: utcDay(p.t) },
    };
  });
  return { w: W, h: H, nodes, hits, hitMode: "x", crosshair: { y0: m.t, y1: H - m.b } };
}
