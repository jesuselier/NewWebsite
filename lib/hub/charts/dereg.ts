// Deregistration watch: a dot plot of EMA price from the next-out line (BUILD-SPEC 7.8).
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out (lib/hub/viz/model.ts): plain numbers and
// strings, the answer sentence, hit regions with tooltips, table rows. No React, no DOM; run-time imports only from the
// hub's pure modules by .ts path.
import { num, protectionDays, sig, signedPct } from "../format.ts";
import { axisNum, linear, niceStep } from "../viz/scale.ts";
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
 * The answer line: slots used of the limit, how many must register before anyone goes, who is next, and the
 * protected subnets already below the line. "132 of 160 slots are used, so none can go until 28 more register. Next
 * out: SN40 Ralph. SN86 OnSale and SN16 bitads are still protected but already below it."
 */
export function deregAnswer(n: BittensorNetwork, rows: DeregRow[], next: DeregRow): string {
  const free = freeSlots(n);
  const who = `SN${next.netuid} ${next.name}`;
  const head =
    n.pruneRequiredNow || free === 0
      ? `All ${n.subnetLimit} slots are used: the next subnet to register removes ${who}.`
      : `${n.subnetsUsed} of ${n.subnetLimit} slots are used, so none can go until ${free} more register. Next out: ${who}.`;
  const below = rows.filter((r) => r.protectedDaysLeft !== null && r.emaTao < next.emaTao).map((r) => `SN${r.netuid} ${r.name}`);
  if (!below.length) return head;
  return `${head} ${listWords(below)} ${below.length > 1 ? "are" : "is"} still protected but already below it.`;
}

/**
 * The table view, the chart's full equivalent: first the protected subnets the chart draws (place "Protected, 11.7
 * days left"), then every unprotected subnet in line (place, subnet, EMA, price, EMA vs next out, pool).
 */
export function deregTable(line: DeregRow[], next: DeregRow, rows: DeregRow[] = []): string[][] {
  const row = (r: DeregRow, place: string) => [place, `SN${r.netuid} ${r.name}`, sig(r.emaTao, 4), sig(r.priceTao, 4), vsNext(r, next), num(r.poolTao)];
  const watched = rows.filter((r) => r.protectedDaysLeft !== null).map((r) => row(r, `Protected, ${protectionDays(r.protectedDaysLeft)} days left`));
  return [...watched, ...line.map((r) => row(r, `#${r.rank}`))];
}

/** Below this plot width each label sits on its own row above its dots (with a surface halo). */
export const DEREG_INLINE_W = 480;

/** Round ticks inside [a, b], at most `count`, as many as fit: the domain itself stays tight (a dot plot needs no 0). */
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

/** Caption text in t-cap: 11px mono with .06em letter spacing. */
const capW = (s: string) => Math.ceil(Array.from(s).length * 11 * 0.66);

/**
 * x = EMA price in TAO; a 1px reference line at the first in line's EMA ("Next out if a slot is needed"); a 2px stem
 * from that line to each dot; filled dots for subnets in line, hollow rings for protected ones. Right of the plot,
 * under column headers: EMA against the first in line ("EMA VS SN40": "+4.5%", "next", "-46.0%"), and on wide plots
 * the days of protection left ("PROTECTION LEFT": "11.7 days"); on wide plots each header takes two lines so the
 * columns stay narrow. Ticks no closer than 84 px. Narrow plots put each label on its own row above its dots
 * ("protected 11.7 days" at its right end), with an 8 px surface halo so the reference line never runs through text.
 */
export function layoutDereg(input: { rows: DeregRow[]; next: DeregRow }, width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const { rows, next } = input;
  const wide = W >= DEREG_INLINE_W;
  // column headers: two lines on wide plots ("EMA VS" / "SN40", "PROTECTION" / "LEFT"), one line on narrow ones,
  // where only the % column has a header and nothing else shares its row
  const vsHead = wide ? ["EMA VS", `SN${next.netuid}`] : [`EMA VS SN${next.netuid}`];
  const daysHead = ["PROTECTION", "LEFT"];
  const pctW = Math.max(wide ? Math.max(...vsHead.map(capW)) : 0, 50);
  const daysW = wide && rows.some((r) => r.protectedDaysLeft !== null) ? Math.max(...daysHead.map(capW), textWidth("26.1 days", 11)) : 0;
  const LW = wide ? Math.min(196, Math.round(W * 0.36)) : 0;
  const RW = pctW + (daysW ? daysW + 12 : 0) + 10;
  const rowH = wide ? 30 : 44;
  const m = { t: wide ? 56 : 42, b: 46 };
  const H = m.t + rows.length * rowH + m.b;
  const x0 = LW + 8;
  const x1 = W - RW;
  const daysX = W - pctW - 12;
  const emas = rows.map((r) => r.emaTao);
  const a = Math.min(...emas) * 0.92;
  const b = Math.max(...emas) * 1.03;
  const X = linear(a, b, x0, x1);
  const nodes: SvgNode[] = [];
  const hits: Hit[] = [];
  // column headers over the right side
  vsHead.forEach((s, i) => nodes.push({ t: "text", x: W, y: 12 + i * 14, s, c: "t-cap", a: "end" }));
  if (daysW) daysHead.forEach((s, i) => nodes.push({ t: "text", x: daysX, y: 12 + i * 14, s, c: "t-cap", a: "end" }));
  // as many round ticks as keep 84 px apart (one on a very narrow plot)
  let xt = deregTicks(a, b, 1);
  for (let c = Math.min(6, Math.floor((x1 - x0) / 84) + 1); c >= 2; c--) {
    const t = deregTicks(a, b, c);
    if (t.ticks.length >= 2 && X(t.ticks[1]) - X(t.ticks[0]) >= 84) {
      xt = t;
      break;
    }
  }
  const axisY = H - m.b + 4;
  nodes.push({ t: "line", x1: x0, x2: x1, y1: axisY, y2: axisY, c: "viz-axis" });
  for (const v of xt.ticks) nodes.push({ t: "text", x: r1(X(v)), y: axisY + 15, s: axisNum(v, xt.step), c: "t-tick", a: "middle" });
  nodes.push({ t: "text", x: x1, y: H - 4, s: "EMA price, TAO", c: "t-lab", a: "end" });
  const rx = r1(X(next.emaTao));
  nodes.push({ t: "line", x1: rx, x2: rx, y1: m.t - 6, y2: H - m.b, c: "viz-ref" });
  // the line's label sits above where the line starts: beside it when it fits, else centred over it
  const refLabel = "Next out if a slot is needed";
  const rw = textWidth(refLabel, 12);
  const refX = rx + 6 + rw <= W ? rx + 6 : rx - 6 - rw >= 0 ? rx - 6 - rw : Math.max(0, Math.min(W - rw, rx - rw / 2));
  nodes.push({ t: "text", x: r1(refX), y: m.t - 10, s: refLabel, c: "t-lab" });
  const pre = (r: DeregRow) => `${r.rank !== null ? `#${r.rank} ` : ""}SN${r.netuid}`;
  const preW = Math.max(...rows.map((r) => textWidth(pre(r), 11)));
  rows.forEach((r, i) => {
    const top = m.t + i * rowH;
    const yc = wide ? top + rowH / 2 : top + 31;
    const ly = wide ? yc + 4 : top + 14;
    const key = `sn${r.netuid}`;
    const protectedRow = r.protectedDaysLeft !== null;
    nodes.push({ t: "line", x1: x0, x2: x1, y1: yc, y2: yc, c: "viz-grid" });
    const days = protectedRow ? `${protectionDays(r.protectedDaysLeft)} days` : "";
    const lab = wide ? "" : " halo";
    nodes.push({ t: "text", x: 0, y: ly, s: pre(r), c: `t-tick${lab}`, k: key });
    const nameX = preW + 6;
    const protW = !wide && protectedRow ? textWidth(`protected ${days}`, 11) + 12 : 0;
    const room = wide ? LW - 10 - nameX : W - nameX - protW;
    nodes.push({ t: "text", x: nameX, y: ly, s: fitText(r.name, room, 13, "body"), c: `t-name${lab}`, k: key });
    if (!wide && protectedRow) nodes.push({ t: "text", x: W, y: ly, s: `protected ${days}`, c: "t-tick halo", a: "end", k: key });
    const dx = r1(X(r.emaTao));
    if (Math.abs(dx - rx) > 0.5) nodes.push({ t: "line", x1: rx, x2: dx, y1: yc, y2: yc, c: "viz-stem", k: key });
    nodes.push({ t: "circle", cx: dx, cy: yc, r: 4.5, c: protectedRow ? "m-ring-cat1" : "m-cat1 ring2", k: key });
    nodes.push({ t: "text", x: W, y: yc + 4, s: vsNext(r, next), c: "t-lab", a: "end", k: key });
    if (daysW && protectedRow) nodes.push({ t: "text", x: daysX, y: yc + 4, s: days, c: "t-tick", a: "end", k: key });
    const first = r.netuid === next.netuid;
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
