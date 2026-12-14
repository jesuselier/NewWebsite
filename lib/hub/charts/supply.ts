// Supply and halving (Dec 14, 2026, PLAN 3.4, addendum "From P2"): the panel's view of the snapshot (TAO issued, the
// runtime's block emission, the block time) and the archive's day blocks (hub-bt-net-day-v1, lib/hub/supply.ts): the
// stat tiles' text, the "TAO issued" line (every 216,000 blocks from Sep 2023, plus the snapshot), the table, How to
// read this and the svg's summary. The Market cap tile follows the live TAO mid in the browser
// (_components/charts/SupplyLive.tsx), from supplyCap here.
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out (lib/hub/viz/model.ts). No React, no DOM;
// run-time imports only from the hub's pure modules by .ts path.
import { FIRST_HALVING, SUPPLY_CAP } from "../bittensor.ts";
import { BLOCKS_PER_DAY } from "../btHistory.ts";
import { compactUsd, num, share, utcTime } from "../format.ts";
import { BLOCK_MS, fullDate, mintedBetween, netIssued, nextHalving, supplySteps, tao, type BtNet, type Halving, type NetIssued, type SupplyNow, type SupplyStep } from "../supply.ts";
import { linear, timeTicks } from "../viz/scale.ts";
import { linePath, r1, textWidth } from "../viz/marks.ts";
import { emptyModel, type ChartModel, type Hit, type SvgNode } from "../viz/model.ts";

const DAY_MS = 86_400_000;

/** The chart's keys: the line, and the two halving thresholds drawn as reference lines. */
export const SUPPLY_KEYS = { line: "TAO issued", ref: "Halving thresholds" } as const;
/** The two thresholds drawn (the first halving's, passed on Dec 15, 2025, and the next), and their labels. */
export const SUPPLY_REFS: readonly { v: number; label: string }[] = [
  { v: SUPPLY_CAP / 2, label: "Halving 1" },
  { v: SUPPLY_CAP * 0.75, label: "Halving 2" },
];
/** The value axis: 0 to 16M TAO, a gridline every 4M. */
export const SUPPLY_Y_MAX = 16_000_000;
const Y_TICKS = [0, 4_000_000, 8_000_000, 12_000_000, 16_000_000];

/** A point of the line: a monthly day block (issued null while its entry is not in: a break, never filled in), or the
 * snapshot (`now`). */
export type SupplyLinePoint = { block: number; ts: number; issued: number | null; now?: true };

export type SupplyView = {
  now: SupplyNow;
  /** The runtime's TAO a block (get_block_emission). */
  emissionTao: number;
  line: SupplyLinePoint[];
  /** Monthly blocks in, of those the line wants. */
  monthlyIn: number;
  monthlyWant: number;
  halving: Halving | null;
  /** The first 30D day block (the window Net issued 30D counts from), null without the plan. */
  anchor30: number | null;
  net30: NetIssued | null;
  /** The next halving's date at the 30D net pace (null without Net issued 30D, or when that is not positive). */
  paceAt: number | null;
  /** TAO minted over the same window at 1 τ a block before the first halving and 0.5 after, normalised to 30 days. */
  minted30: number | null;
  steps: SupplyStep[];
};

/**
 * The panel's numbers from the snapshot (`now`, the runtime's block emission) and the day blocks filled so far (null:
 * the archive never answered). A monthly block not in yet is a break in the line, placed at 12 s a block from its
 * nearest entry; Net issued 30D reads n/a until the first 30D day block is in.
 */
export function supplyView(net: BtNet | null, now: SupplyNow, emissionTao: number): SupplyView {
  const days = net ? net.days : [];
  const by = new Map(days.map((d) => [d.block, d]));
  const monthly = net ? net.monthly.filter((b) => b < now.block) : [];
  const known = monthly.filter((b) => by.has(b)).map((b) => by.get(b)!);
  const timeOf = (block: number): number => {
    let near: { block: number; ts: number } = now;
    for (const k of known) if (Math.abs(k.block - block) < Math.abs(near.block - block)) near = k;
    return near.ts + (block - near.block) * BLOCK_MS;
  };
  const line: SupplyLinePoint[] = monthly.map((b) => {
    const d = by.get(b);
    return d ? { block: b, ts: d.ts, issued: tao(d.issued) } : { block: b, ts: timeOf(b), issued: null };
  });
  line.push({ block: now.block, ts: now.ts, issued: now.issuedTao, now: true });
  const halving = nextHalving(now.issuedTao, emissionTao, now.ts);
  const anchor30 = net && net.d30.length ? net.d30[0] : null;
  const net30 = anchor30 !== null ? netIssued(by.get(anchor30), now) : null;
  const paceAt = halving && net30 && net30.perDay > 0 ? now.ts + (halving.toGoTao / net30.perDay) * DAY_MS : null;
  const minted30 = net30 ? (mintedBetween(net30.from.block, net30.to.block) / net30.spanDays) * 30 : null;
  return {
    now,
    emissionTao,
    line,
    monthlyIn: known.length,
    monthlyWant: monthly.length,
    halving,
    anchor30,
    net30,
    paceAt,
    minted30,
    steps: supplySteps(days),
  };
}

/** A tile as text (null: n/a); `unit` is drawn small after the value. */
export type SupplyTile = { label: string; short?: string; value: string | null; unit?: string; sub?: string };

/** "+103,182", "-743,401": a signed whole TAO amount. */
export function signedTao(x: number): string {
  const t = num(x);
  return x > 0 && t !== "0" ? `+${t}` : t;
}

/** The four tiles that are the snapshot's and the archive's (Market cap, the fifth, follows the live price: supplyCap). */
export function supplyTiles(v: SupplyView): SupplyTile[] {
  const perDay = v.emissionTao * BLOCKS_PER_DAY;
  const inflation = v.now.issuedTao > 0 ? (perDay * 365) / v.now.issuedTao : null;
  return [
    { label: "TAO issued", value: num(v.now.issuedTao), unit: "τ", sub: `${share(v.now.issuedTao / SUPPLY_CAP, 2)} of 21M` },
    { label: "Next halving", value: v.halving ? fullDate(v.halving.at) : null, sub: v.halving ? `in ${num(v.halving.days)} days` : undefined },
    { label: "Yearly inflation", short: "Inflation", value: inflation === null ? null : share(inflation, 2), sub: v.emissionTao > 0 ? `${num(perDay)} τ minted a day` : undefined },
    { label: "Net issued 30D", short: "Net 30D", value: v.net30 ? signedTao(v.net30.per30) : null, unit: v.net30 ? "τ" : undefined, sub: v.net30 ? `${num(v.net30.perDay)} τ a day` : undefined },
  ];
}

/** Market cap and FDV at a TAO price: TAO issued and 21M times it (null without a price). */
export function supplyCap(issuedTao: number, taoUsd: number | null): { cap: string; fdv: string } | null {
  if (taoUsd === null || !(taoUsd > 0) || !(issuedTao > 0)) return null;
  return { cap: compactUsd(issuedTao * taoUsd), fdv: compactUsd(SUPPLY_CAP * taoUsd) };
}

/** How to read this: label and number lines (the steps in TotalIssuance that are not emission last). */
export function supplyHow(v: SupplyView): { term: string; text: string }[] {
  const items: { term: string; text: string }[] = [
    { term: "Block", text: `${num(v.now.block)}, ${utcTime(v.now.ts)}` },
    { term: "Block emission", text: `${v.emissionTao} τ a block` },
  ];
  if (v.halving) {
    items.push({ term: "To go", text: `${num(v.halving.toGoTao)} τ to ${num(v.halving.threshold)}` });
    items.push({ term: "Date at 12 s a block", text: `${fullDate(v.halving.at)}, ${num(v.halving.blocks)} blocks` });
  }
  items.push({ term: "At the 30D net pace", text: v.paceAt === null ? "n/a" : fullDate(v.paceAt) });
  if (v.net30) {
    items.push({
      term: "Net issued window",
      text: `block ${num(v.net30.from.block)} to ${num(v.net30.to.block)}, ${num(v.net30.spanDays, 2)} days, ${signedTao(v.net30.deltaTao)} τ`,
    });
  } else if (v.anchor30 !== null) {
    items.push({ term: "Net issued window", text: `from block ${num(v.anchor30)}, not read yet` });
  }
  items.push({ term: "Minted over the same 30 days", text: v.minted30 === null ? "n/a" : `${num(v.minted30)} τ` });
  items.push({ term: "Monthly points", text: `${num(v.monthlyIn)} of ${num(v.monthlyWant)}, every 216,000 blocks` });
  for (const s of v.steps) items.push(s);
  return items;
}

/** The table view: every point of the line, oldest first. */
export function supplyTable(v: SupplyView): { caption: string; columns: { label: string; numeric?: boolean }[]; rows: string[][] } {
  // only points read from the archive: an entry not in yet has no time of its own, so it gets no row (never an estimate)
  const read = v.line.filter((p) => p.issued !== null);
  const rows = read.map((p) => [`${fullDate(p.ts)}${p.now ? ", now" : ""}`, num(p.block), num(p.issued as number, 1)]);
  const first = read.find((p) => !p.now);
  return {
    caption: `TAO issued every 216,000 blocks${first ? ` since ${fullDate(first.ts)}` : ""}, then block ${num(v.now.block)}`,
    columns: [{ label: "Date (UTC)" }, { label: "Block", numeric: true }, { label: "Issued τ", numeric: true }],
    rows,
  };
}

/** The svg's hidden summary (its <desc>, never shown). */
export function supplyAnswer(v: SupplyView): string {
  const h = v.halving ? `; next halving at ${num(v.halving.threshold)} τ, ${fullDate(v.halving.at)} at 12 s a block` : "";
  return `${num(v.now.issuedTao)} τ issued at block ${num(v.now.block)}, ${share(v.now.issuedTao / SUPPLY_CAP, 2)} of 21M${h}.`;
}

/** "4M", "0". */
function axisM(v: number): string {
  return v === 0 ? "0" : `${num(v / 1e6, Number.isInteger(v / 1e6) ? 0 : 1)}M`;
}

/**
 * The line at a width: TAO issued over time on a 0 to 16M axis (right), the two halving thresholds as 1 px reference
 * lines labelled at the left, the first halving's block marked on the 10.5M line with a ring and a 1 px drop to the
 * time axis. The line breaks where a monthly entry is not in (never interpolated); the snapshot is its end dot. One
 * hit per point ("x" mode: the crosshair snaps to it). No projection.
 */
export function layoutSupply(line: SupplyLinePoint[], width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const H = W < 480 ? 220 : 300;
  const pts = line.filter((p) => Number.isFinite(p.ts));
  if (!pts.length) return emptyModel(W, H, "No readings");
  const labels = Y_TICKS.map(axisM);
  const labelW = Math.max(...labels.map((s) => textWidth(s, 11)));
  const m = { l: 6, r: Math.ceil(labelW) + 18, t: 18, b: 26 };
  const t0 = pts[0].ts;
  const t1 = pts[pts.length - 1].ts;
  const X = linear(t0, t1, m.l + 6, W - m.r - 10);
  const Y = linear(0, SUPPLY_Y_MAX, H - m.b, m.t);
  const nodes: SvgNode[] = [];
  Y_TICKS.forEach((v, k) => {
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
  // the thresholds: 1 px reference lines, each labelled at the left over its line (the line is far below there)
  for (const ref of SUPPLY_REFS) {
    const ry = r1(Y(ref.v));
    nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: ry, y2: ry, c: "viz-ref" });
    nodes.push({ t: "text", x: m.l + 2, y: r1(ry - 5), s: ref.label, c: "t-tick halo" });
  }
  // the first halving's block: a drop from the 10.5M line to the time axis and a ring where they meet
  if (FIRST_HALVING.ts >= t0 && FIRST_HALVING.ts <= t1) {
    const hx = r1(X(FIRST_HALVING.ts));
    const hy = r1(Y(SUPPLY_REFS[0].v));
    nodes.push({ t: "line", x1: hx, x2: hx, y1: hy, y2: H - m.b, c: "viz-ref" });
    nodes.push({ t: "circle", cx: hx, cy: hy, r: 4, c: "bt-sup-ring" });
  }
  const xy = (p: SupplyLinePoint): [number, number] | null => (p.issued === null ? null : [X(p.ts), Y(p.issued)]);
  const path = linePath(pts.map(xy));
  if (path) nodes.push({ t: "path", d: path, c: "viz-price", k: "s" });
  // a reading with no neighbour on either side is a dot (a line needs two)
  const has = (i: number) => i >= 0 && i < pts.length && pts[i].issued !== null;
  const last = pts.length - 1;
  pts.forEach((p, i) => {
    if (p.issued === null || i === last || has(i - 1) || has(i + 1)) return;
    nodes.push({ t: "circle", cx: r1(X(p.ts)), cy: r1(Y(p.issued)), r: 2.5, c: "m-price", k: "s" });
  });
  const end = pts[last];
  if (end.issued !== null) nodes.push({ t: "circle", cx: r1(X(end.ts)), cy: r1(Y(end.issued)), r: 4, c: "m-price ring2", k: "s" });
  const xs = pts.map((p) => X(p.ts));
  const hits: Hit[] = pts.map((p, i) => {
    const left = i > 0 ? (xs[i - 1] + xs[i]) / 2 : m.l;
    const right = i < last ? (xs[i] + xs[i + 1]) / 2 : W - m.r;
    const ok = p.issued !== null;
    return {
      key: `p${i}`,
      x: r1(left),
      y: m.t,
      w: r1(Math.max(1, right - left)),
      h: H - m.b - m.t,
      cx: r1(xs[i]),
      cy: ok ? r1(Y(p.issued as number)) : r1((m.t + H - m.b) / 2),
      dots: ok ? [{ x: r1(xs[i]), y: r1(Y(p.issued as number)) }] : undefined,
      tip: ok
        ? {
            value: `${num(p.issued as number)} τ`,
            name: `${fullDate(p.ts)}${p.now ? ", now" : ""}`,
            rows: [{ a: `block ${num(p.block)}` }, { key: "price", a: share((p.issued as number) / SUPPLY_CAP, 2), b: "of 21M" }],
          }
        : { value: "No reading", name: `block ${num(p.block)}` },
    };
  });
  return { w: W, h: H, nodes, hits, hitMode: "x", crosshair: { y0: m.t, y1: H - m.b } };
}
