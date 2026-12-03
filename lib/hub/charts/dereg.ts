// Deregistration watch: a dot plot of EMA price from the next-out line (BUILD-SPEC 7.8).
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out (lib/hub/viz/model.ts): plain numbers and
// strings, the stat tiles' values, the svg's hidden summary, hit regions with tooltips, table rows. No React, no DOM; run-time imports only from the
// hub's pure modules by .ts path.
import { num, protectionDays, sig, signedPct } from "../format.ts";
import { axisNum, axisPct, linear, niceStep } from "../viz/scale.ts";
import { fitText, r1, textWidth } from "../viz/marks.ts";
import type { BittensorData, BittensorNetwork } from "../types";
import type { ChartModel, Hit, SvgNode } from "../viz/model";

export type DeregRow = {
  netuid: number;
  name: string;
  emaTao: number;
  priceTao: number | null;
  poolTao: number;
  /** Place in line (1 = next), or null for a protected subnet. */
  rank: number | null;
  protectedDaysLeft: number | null;
};

/** Protected subnets whose protection ends within this many days join the chart when they already sit low. */
export const DEREG_SOON_DAYS = 30;

const toRow = (r: BittensorData["subnets"][number]): DeregRow => ({
  netuid: r.netuid,
  name: r.name,
  emaTao: r.emaTao,
  priceTao: r.priceTao,
  poolTao: r.poolTao,
  rank: r.protectedDaysLeft === null ? r.deregRank : null,
  protectedDaysLeft: r.protectedDaysLeft,
});

/**
 * The chart's rows: the first `watch` (DEREG_WATCH, ten) in line, plus protected, started subnets with an EMA above 0
 * whose protection ends within 30 days and whose EMA is at or below the last of those ten (they move to the front when
 * protection ends), sorted by EMA. `line` is every unprotected subnet in order (the table). null when our line does
 * not match the chain's own answer (no rank is shown then, BUILD-SPEC 7.8) or nothing is in line.
 */
export function deregRows(data: BittensorData, watch: number): { rows: DeregRow[]; line: DeregRow[]; next: DeregRow } | null {
  if (data.network.deregCheck !== "match") return null;
  const line = data.subnets
    .filter((r) => r.protectedDaysLeft === null && r.deregRank !== null)
    .sort((a, b) => (a.deregRank as number) - (b.deregRank as number))
    .map(toRow);
  if (!line.length) return null;
  const inLine = line.slice(0, watch);
  const cutoff = inLine[inLine.length - 1].emaTao;
  const soon = data.subnets
    .filter((r) => r.protectedDaysLeft !== null && r.started && r.emaTao > 0 && r.protectedDaysLeft <= DEREG_SOON_DAYS && r.emaTao <= cutoff)
    .map(toRow);
  const rows = [...inLine, ...soon].sort((a, b) => a.emaTao - b.emaTao || (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.netuid - b.netuid);
  return { rows, line, next: line[0] };
}

/** EMA against the first in line's: "next" for #1, else "+4.5%", "-45.9%". */
export function vsNext(r: DeregRow, next: DeregRow): string {
  if (r.netuid === next.netuid) return "next";
  return next.emaTao > 0 ? signedPct(r.emaTao / next.emaTao - 1, 1) : "n/a";
}

/** "a", "a and b", "a, b and c". */
function listWords(xs: string[]): string {
  return xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** Free slots before the chain must remove one: the limit less subnets registered and those waiting to be cleaned up. */
export function freeSlots(n: BittensorNetwork): number {
  return Math.max(0, n.subnetLimit - n.subnetsUsed - n.cleanupQueue);
}

/**
 * The panel's stat tiles, plain values: the open slots (free: none can go until that many more register; `full` when
 * the next registration removes the first in line), who is next out, the #2's margin over the next out (its EMA over
 * the next out's, less 1: how far it sits above the line; null when nobody is second), plus the slots used of the
 * chain's limit and the protected subnets already below the line (`below`), for "How to read this". Dec 2: 28 open,
 * SN40 Ralph, #2 +4.5%, 132 of 160, SN86 and SN16 below.
 */
export function deregTiles(
  n: BittensorNetwork,
  rows: DeregRow[],
  next: DeregRow,
): { used: number; limit: number; next: { netuid: number; name: string }; free: number; full: boolean; margin: number | null; below: number[] } {
  const free = freeSlots(n);
  const second = rows.find((r) => r.rank === 2);
  return {
    used: n.subnetsUsed,
    limit: n.subnetLimit,
    next: { netuid: next.netuid, name: next.name },
    free,
    full: n.pruneRequiredNow || free === 0,
    margin: second && next.emaTao > 0 ? second.emaTao / next.emaTao - 1 : null,
    below: rows.filter((r) => r.protectedDaysLeft !== null && r.emaTao < next.emaTao).map((r) => r.netuid),
  };
}

/**
 * The svg's hidden summary (its <desc>, never shown), one sentence from the tiles' values: who is next, how many must
 * register before anyone goes, and the protected subnets already below the line. "Next out: SN40 Ralph, but not until
 * 28 more subnets register; SN86 and SN16 sit lower but are still protected."
 */
export function deregAnswer(n: BittensorNetwork, rows: DeregRow[], next: DeregRow): string {
  const { free, full, below: ids } = deregTiles(n, rows, next);
  const who = `SN${next.netuid} ${next.name}`;
  const head = full
    ? `Next out: ${who}, removed when the next subnet registers`
    : `Next out: ${who}, but not until ${free} more ${free === 1 ? "subnet registers" : "subnets register"}`;
  const below = ids.map((id) => `SN${id}`);
  if (!below.length) return `${head}.`;
  return `${head}; ${listWords(below)} ${below.length > 1 ? "sit lower but are" : "sits lower but is"} still protected.`;
}

/**
 * The table view, the chart's full equivalent: first the protected subnets the chart draws (place "11.7d", the days of
 * protection left), then every unprotected subnet in line (place, subnet, EMA, price, EMA vs next out, pool).
 */
export function deregTable(line: DeregRow[], next: DeregRow, rows: DeregRow[] = []): string[][] {
  const row = (r: DeregRow, place: string) => [place, `SN${r.netuid} ${r.name}`, sig(r.emaTao, 4), sig(r.priceTao, 4), vsNext(r, next), num(r.poolTao)];
  const watched = rows.filter((r) => r.protectedDaysLeft !== null).map((r) => row(r, `${protectionDays(r.protectedDaysLeft)}d`));
  return [...watched, ...line.map((r) => row(r, `#${r.rank}`))];
}

/** The axis caption under the dot plot (one, 3 words): "EMA vs SN40"; "EMA, TAO" if the next out's EMA were 0. */
export function deregCaption(next: DeregRow): string {
  return next.emaTao > 0 ? `EMA vs SN${next.netuid}` : "EMA, TAO";
}

/** Below this plot width each label sits on its own row above its dots (with a surface halo). */
export const DEREG_INLINE_W = 480;
/**
 * The label column's widest share of a wide plot: it takes what the longest name (or "11.7d protected" line) needs,
 * up to 42%, so the names never truncate at the 1,440 px half panel and the strip keeps the rest.
 */
export const DEREG_LABEL_SHARE = 0.42;

/** Round ticks inside [a, b], at most `count`, as many as fit (kept for callers that need a tight domain). */
export function deregTicks(a: number, b: number, count: number): { step: number; ticks: number[] } {
  const span = b - a;
  let step = niceStep(span / 12);
  for (let k = 0; k < 40; k++) {
    const ticks: number[] = [];
    for (let i = Math.ceil(a / step - 1e-9); i * step <= b + 1e-12; i++) ticks.push(Number((i * step).toPrecision(12)));
    if (ticks.length <= count) return { step, ticks };
    step = niceStep(step * 1.0001);
  }
  return { step: span, ticks: [a, b] };
}


/**
 * The x axis: a round step and the domain [a, b] widened out to whole steps, so a half-width plot still gets at least 3
 * ticks (a dot plot needs no 0). The smallest step whose labels (`label`, the EMA's distance from the next out's in %
 * by default on the chart) keep their own width plus 14 px apart, at most 6 ticks; fewer than 3 only when the plot
 * has no room for 3.
 */
export function deregAxis(
  a: number,
  b: number,
  plotW: number,
  label: (v: number, step: number) => string = axisNum,
): { lo: number; hi: number; step: number; ticks: number[] } {
  let step = niceStep((b - a) / 12);
  for (let k = 0; k < 40; k++) {
    const i0 = Math.floor(a / step + 1e-9);
    const i1 = Math.max(i0 + 1, Math.ceil(b / step - 1e-9));
    const ticks: number[] = [];
    for (let i = i0; i <= i1; i++) ticks.push(Number((i * step).toPrecision(12)));
    const labelW = Math.max(...ticks.map((t) => textWidth(label(t, step), 11)));
    if (ticks.length <= 6 && plotW / (ticks.length - 1) >= labelW + 14) return { lo: ticks[0], hi: ticks[ticks.length - 1], step, ticks };
    step = niceStep(step * 1.0001);
  }
  return { lo: a, hi: b, step: b - a || 1, ticks: [a, b] };
}

/**
 * x = each subnet's EMA against the first in line's, in % (the same units as the right-hand column, so the axis reads
 * without knowing what an EMA is: "-50%", "0%", "+25%"; dot positions are a linear rescale of the EMA itself); a 1px
 * reference line at 0, the first in line; a 2px stem from that line to each dot; filled dots for subnets in line,
 * hollow rings for protected ones. Right of the plot, the same % per row ("+4.5%", "next", "-46.0%"). One caption
 * under the axis ("EMA vs SN40"). Wide plots keep each label in a column left of its dots, the column as wide as the
 * longest name needs (up to 42%), with a small ring and "11.7d" (protection left) on a second line under a protected
 * subnet's name; narrow plots put each label on its own row above its dots (ring and "11.7d" at its right end), with
 * an 8 px surface halo so the reference line never runs through text. At least 3 round ticks where they fit
 * (deregAxis).
 */
export function layoutDereg(input: { rows: DeregRow[]; next: DeregRow }, width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const { rows, next } = input;
  const wide = W >= DEREG_INLINE_W;
  // the axis in % of the next out's EMA (EMA itself only if that EMA were 0, which the chain never reports)
  const pct = next.emaTao > 0;
  const val = (r: DeregRow) => (pct ? r.emaTao / next.emaTao - 1 : r.emaTao);
  const tickLabel = pct ? axisPct : axisNum;
  const pctW = Math.max(...rows.map((r) => textWidth(vsNext(r, next), 12)), 40);
  const anyProtected = rows.some((r) => r.protectedDaysLeft !== null);
  const pre = (r: DeregRow) => `${r.rank !== null ? `#${r.rank} ` : ""}SN${r.netuid}`;
  const preW = Math.max(...rows.map((r) => textWidth(pre(r), 11)));
  const nameX = preW + 6;
  const protWords = (r: DeregRow) => `${protectionDays(r.protectedDaysLeft)}d`;
  // the ring before "11.7d": 7 px wide, then 5 px of air
  const RING = 12;
  const need = Math.max(...rows.map((r) => nameX + Math.max(textWidth(r.name, 13, "body"), r.protectedDaysLeft !== null ? RING + textWidth(protWords(r), 11) : 0))) + 10;
  const LW = wide ? Math.min(Math.round(W * DEREG_LABEL_SHARE), Math.max(120, need)) : 0;
  const RW = pctW + 10;
  // a wide row holds a second line ("11.7d") under a protected subnet's name
  const rowH = wide ? (anyProtected ? 34 : 30) : 44;
  const m = { t: 8, b: 46 };
  const H = m.t + rows.length * rowH + m.b;
  // a phone's plot starts 16 px in, so the first % tick label (about 26 px wide) is centred on its tick, not nudged
  const x0 = wide ? LW + 8 : 16;
  const x1 = W - RW;
  const vals = rows.map((r) => r.emaTao);
  const lo = Math.min(...vals) * 0.92;
  const hi = Math.max(...vals) * 1.03;
  const xt = deregAxis(pct ? lo / next.emaTao - 1 : lo, pct ? hi / next.emaTao - 1 : hi, x1 - x0, tickLabel);
  const X = linear(xt.lo, xt.hi, x0, x1);
  const nodes: SvgNode[] = [];
  const hits: Hit[] = [];
  const axisY = H - m.b + 4;
  nodes.push({ t: "line", x1: x0, x2: x1, y1: axisY, y2: axisY, c: "viz-axis" });
  // centred under their value, nudged in at the figure's edges (the domain ends on a tick)
  for (const v of xt.ticks) {
    const s = tickLabel(v, xt.step);
    const half = textWidth(s, 11) / 2;
    nodes.push({ t: "text", x: r1(Math.max(half, Math.min(W - half, X(v)))), y: axisY + 15, s, c: "t-tick", a: "middle" });
  }
  nodes.push({ t: "text", x: x1, y: H - 4, s: deregCaption(next), c: "t-cap", a: "end" });
  const rx = r1(X(val(next)));
  nodes.push({ t: "line", x1: rx, x2: rx, y1: m.t - 6, y2: H - m.b, c: "viz-ref" });
  rows.forEach((r, i) => {
    const top = m.t + i * rowH;
    const yc = wide ? top + rowH / 2 : top + 31;
    const key = `sn${r.netuid}`;
    const protectedRow = r.protectedDaysLeft !== null;
    // wide: the name sits a little high when the "protected" line goes under it; narrow: the label row's baseline
    const ly = wide ? (protectedRow ? yc - 1 : yc + 4) : top + 14;
    nodes.push({ t: "line", x1: x0, x2: x1, y1: yc, y2: yc, c: "viz-grid" });
    const lab = wide ? "" : " halo";
    nodes.push({ t: "text", x: 0, y: ly, s: pre(r), c: `t-tick${lab}`, k: key });
    const protW = !wide && protectedRow ? RING + textWidth(protWords(r), 11) + 12 : 0;
    const room = wide ? LW - 10 - nameX : W - nameX - protW;
    nodes.push({ t: "text", x: nameX, y: ly, s: fitText(r.name, room, 13, "body"), c: `t-name${lab}`, k: key });
    if (protectedRow) {
      const pw = textWidth(protWords(r), 11);
      const py = wide ? yc + 12 : ly;
      const px = wide ? nameX : W - pw - RING;
      nodes.push({ t: "circle", cx: r1(px + 3.5), cy: py - 4, r: 3, c: "m-ring-cat1", k: key });
      nodes.push({ t: "text", x: r1(px + RING), y: py, s: protWords(r), c: wide ? "t-tick" : "t-tick halo", k: key });
    }
    const dx = r1(X(val(r)));
    if (Math.abs(dx - rx) > 0.5) nodes.push({ t: "line", x1: rx, x2: dx, y1: yc, y2: yc, c: "viz-stem", k: key });
    nodes.push({ t: "circle", cx: dx, cy: yc, r: 4.5, c: protectedRow ? "m-ring-cat1" : "m-cat1 ring2", k: key });
    nodes.push({ t: "text", x: W, y: yc + 4, s: vsNext(r, next), c: "t-lab", a: "end", k: key });
    const first = r.netuid === next.netuid;
    const days = protectedRow ? `${protectionDays(r.protectedDaysLeft)} days` : "";
    hits.push({
      key,
      x: 0,
      y: top,
      w: W,
      h: rowH,
      // with a mouse on a wide plot the card sits under the row (over the rows below, which are dimmed), or above it
      // in the lower half, so it never covers the dot it describes; on touch it goes above or below the row's box
      cx: dx,
      cy: i < rows.length / 2 ? yc + 84 : yc - 84,
      tip: {
        value: `${sig(r.emaTao, 4)} TAO`,
        name: `SN${r.netuid} ${r.name}, EMA price`,
        rows: [
          { key: "cat1", a: `${sig(r.priceTao, 4)} TAO`, b: "price now" },
          { a: first ? "#1" : vsNext(r, next), b: first ? "first in line" : `EMA vs SN${next.netuid}` },
          { a: `${num(r.poolTao)} TAO`, b: "pool, paid out if removed" },
          protectedRow ? { a: days, b: "of protection left" } : { a: `#${r.rank}`, b: "place in line" },
        ],
      },
    });
  });
  return { w: W, h: H, nodes, hits, hitMode: "y" };
}
