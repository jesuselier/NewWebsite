// Stake flow (Dec 14, 2026, PLAN 3.7, addendum "From P3"): is staked TAO moving into subnets, out of them, or onto root?
// 1D and 7D from the screener's 5-minute archive read (hub-bt-recent-v4, lib/hub/subnetFlows.ts: each subnet's
// SubnetTaoFlow over the window, checked against its pool, plus the window's chain flow and root change); 30D and 90D
// from the archive's day blocks (hub-bt-net-day-v1, lib/hub/supply.ts flowWindow: one pair of day blocks a day, a
// failed or missing pair a gap, never filled in). The views, the tiles' text, the two charts (the 8 largest inflows and
// outflows as diverging bars; daily bars of net subnet flow with root's daily change as a line), the table and How to
// read this. Never gold: inflows in the long token, outflows in the short token, root in the first categorical token.
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out. No React, no DOM; run-time imports only
// from the hub's pure modules by .ts path.
import { num, share, signedAmount, signedCompactUsd, utcDay, utcTime } from "../format.ts";
import { FLOWS_FROM_TS, ROOT_GAP_TAO, flowWindow, rootShareAt, tao, type BtNet, type FlowDay } from "../supply.ts";
import { flowsOn, type SubnetFlows } from "../subnetFlows.ts";
import { axisNum, linTicks, linear, tickCountFor } from "../viz/scale.ts";
import { barPath, fitText, linePath, r1, textWidth } from "../viz/marks.ts";
import { emptyModel, type ChartModel, type Hit, type SvgNode } from "../viz/model.ts";

export const FLOW_WINDOWS = ["1D", "7D", "30D", "90D"] as const;
export type FlowWin = (typeof FLOW_WINDOWS)[number];
export const FLOW_DEFAULT: FlowWin = "1D";
/** The bars show this many of the largest inflows and as many of the largest outflows. */
export const FLOW_TOP = 8;
/** At this width and up the subnet names sit left of the bars; under it each name sits over its bar. */
export const FLOW_INLINE_W = 440;

export type FlowBar = { netuid: number; name: string; tao: number };
export type FlowTable = { caption: string; columns: { label: string; numeric?: boolean }[]; rows: string[][] };

/** One window, ready for the browser: totals (null: n/a), the chart's data, the table and How to read this. */
export type StakeFlowView = {
  win: FlowWin;
  /** The totals are whole: 1D and 7D read and their pool check passed; 30D and 90D every day block in, every pair passed. */
  ok: boolean;
  net: number | null;
  inflow: number | null;
  outflow: number | null;
  inCount: number | null;
  outCount: number | null;
  /** The chain's own flow (SubnetProtocolFlow) over the same subnets, and the pools' change: net plus chain flow. */
  proto: number | null;
  pools: number | null;
  /** Root's pool (SubnetTAO[0]) over the window. */
  root: number | null;
  /** 1D and 7D: the largest inflows then the largest outflows. */
  bars: FlowBar[] | null;
  /** 30D and 90D: one entry a day pair, oldest first (a gap's values are null). */
  days: FlowDay[] | null;
  table: FlowTable;
  how: { term: string; text: string }[];
};

/** The snapshot's totals the views need: root's pool and all stake now (TAO; null when unknown). */
export type FlowRootNow = { rootTao: number; stakeTao: number | null } | null;

/** "+7,656", "-11,205": a signed whole TAO amount. */
export function signedTao(x: number): string {
  const t = num(x);
  return x > 0 && t !== "0" ? `+${t}` : t;
}

/** "SN9", or "SN9 name" (names from the snapshot). */
function subnetLabel(netuid: number, names: Map<number, string>): string {
  const n = names.get(netuid);
  return n ? `SN${netuid} ${n}` : `SN${netuid}`;
}

/** The largest FLOW_TOP inflows (largest first) then the largest FLOW_TOP outflows (largest first). */
export function topBars(flows: { netuid: number; tao: number }[], names: Map<number, string>): FlowBar[] {
  const ins = flows.filter((f) => f.tao > 0).sort((a, b) => b.tao - a.tao || a.netuid - b.netuid).slice(0, FLOW_TOP);
  const outs = flows.filter((f) => f.tao < 0).sort((a, b) => a.tao - b.tao || a.netuid - b.netuid).slice(0, FLOW_TOP);
  return [...ins, ...outs].map((f) => ({ netuid: f.netuid, name: names.get(f.netuid) ?? "", tao: f.tao }));
}

/**
 * Root TAO from the first 30D day block to the snapshot, and root's share of stake now and then (How lines). Not the
 * 30D tile: that one ends at the last day block; this one runs to now, so it is named for it.
 */
function rootLines(net: BtNet | null, root: FlowRootNow): { term: string; text: string }[] {
  if (!root) return [];
  const from = net && net.d30.length ? net.d30[0] : null;
  const then = net && from !== null ? net.days.find((d) => d.block === from) : undefined;
  const nowShare = root.stakeTao !== null && root.stakeTao > 0 ? root.rootTao / root.stakeTao : null;
  const thenShare = rootShareAt(then);
  const items: { term: string; text: string }[] = [];
  if (from === null) return items;
  items.push({ term: "Root TAO to now", text: then && then.root !== null ? `${signedTao(root.rootTao - tao(then.root))} τ since block ${num(from)}` : `n/a, block ${num(from)} not read yet` });
  items.push({ term: "Root share", text: `${share(nowShare, 2)} now, ${share(thenShare, 2)} at block ${num(from)}` });
  return items;
}

const FLOW_WORDS = { term: "Flow", text: "stake in minus stake out, τ; not price" };

/**
 * 1D or 7D from the screener's read: every subnet with a flow in the window (registered before it started, its pool
 * check passed). All null (n/a) when the window was not read or its pool check failed (flowsOn false).
 */
export function recentView(
  win: "1D" | "7D",
  flows: SubnetFlows | null,
  headTs: number | null,
  subnets: { netuid: number; name: string; poolTao: number; registeredAt: number }[] | null,
  root: FlowRootNow,
  net: BtNet | null,
): StakeFlowView {
  const key = win === "1D" ? "d1" : "w1";
  const on = flowsOn(flows, key);
  const names = new Map((subnets ?? []).map((s) => [s.netuid, s.name]));
  const pools = new Map((subnets ?? []).map((s) => [s.netuid, s.poolTao]));
  const col = win === "1D" ? 3 : 4;
  const list = on && flows ? flows.rows.filter((r) => typeof r[col] === "number").map((r) => ({ netuid: r[0], tao: r[col] as number, d1: r[3], w1: r[4] })) : [];
  const sums = on && flows && flows.sums ? flows.sums[key] : null;
  const start = flows ? (win === "1D" ? flows.from : flows.week) : null;
  const ok = on && list.length > 0;
  const netT = ok ? list.reduce((s, f) => s + f.tao, 0) : null;
  const ins = list.filter((f) => f.tao > 0);
  const outs = list.filter((f) => f.tao < 0);
  const proto = ok && sums ? sums.protoTao : null;
  const fresh = start && subnets ? subnets.filter((s) => s.registeredAt > start.block).length : null;
  const rows = [...list].sort((a, b) => b.tao - a.tao || a.netuid - b.netuid);
  const how: { term: string; text: string }[] = [];
  if (start && flows) {
    how.push({ term: "Window", text: `block ${num(start.block)} to ${num(flows.head)}` });
    if (headTs !== null) how.push({ term: "Times", text: `${utcTime(start.ts)} to ${utcTime(headTs)}` });
  }
  how.push(FLOW_WORDS);
  how.push({ term: "Subnets compared", text: ok ? num(list.length) : "n/a" });
  if (fresh !== null) how.push({ term: "New, left out", text: `${num(fresh)} registered after the start` });
  how.push({ term: "Pool check", text: on ? "every compared subnet within 0.05 τ" : "not passed, no flows shown" });
  how.push(...rootLines(net, root));
  return {
    win,
    ok,
    net: netT,
    inflow: ok ? ins.reduce((s, f) => s + f.tao, 0) : null,
    outflow: ok ? outs.reduce((s, f) => s + f.tao, 0) : null,
    inCount: ok ? ins.length : null,
    outCount: ok ? outs.length : null,
    proto,
    pools: netT !== null && proto !== null ? netT + proto : null,
    root: ok && sums ? sums.rootDeltaTao : null,
    bars: ok ? topBars(list, names) : null,
    days: null,
    table: {
      caption: `Stake flow of every compared subnet over ${win}${start && flows ? `, block ${num(start.block)} to ${num(flows.head)}` : ""}, largest inflow first`,
      columns: [{ label: "Subnet" }, { label: "Flow 1D τ", numeric: true }, { label: "Flow 7D τ", numeric: true }, { label: "Pool τ", numeric: true }],
      rows: rows.map((f) => [
        subnetLabel(f.netuid, names),
        typeof f.d1 === "number" ? num(f.d1, 1) : "n/a",
        typeof f.w1 === "number" ? num(f.w1, 1) : "n/a",
        pools.has(f.netuid) ? num(pools.get(f.netuid) as number) : "n/a",
      ]),
    },
    how,
  };
}

/**
 * 30D or 90D from the day blocks (lib/hub/supply.ts flowWindow): the daily bars and root line always (gaps where an
 * entry is missing or a pair failed), the totals only when the window is whole (else n/a, How says how many are in).
 */
export function windowView(win: "30D" | "90D", net: BtNet | null, subnets: { netuid: number; name: string }[] | null, root: FlowRootNow): StakeFlowView {
  const names = new Map((subnets ?? []).map((s) => [s.netuid, s.name]));
  const blocks = net ? (win === "30D" ? net.d30 : net.d90) : [];
  const w = flowWindow(blocks, net ? net.days : []);
  const ok = w.complete;
  const how: { term: string; text: string }[] = [];
  if (blocks.length > 1) {
    how.push({ term: "Window", text: `block ${num(blocks[0])} to ${num(blocks[blocks.length - 1])}, ${num(w.pairs)} days` });
    if (w.from && w.to && w.from.block === blocks[0] && w.to.block === blocks[blocks.length - 1]) how.push({ term: "Times", text: `${utcTime(w.from.ts)} to ${utcTime(w.to.ts)}` });
  }
  how.push({ term: "Day blocks in", text: `${num(w.daysIn)} of ${num(blocks.length)}` });
  how.push({ term: "Days passed", text: `${num(w.pairsOk)} of ${num(w.pairs)}, every subnet's pool within 0.05 τ` });
  how.push(FLOW_WORDS);
  how.push({ term: "Subnets compared", text: num(w.subnets.filter((s) => s.current).length) });
  how.push({ term: "New in window", text: `${num(w.newSubnets)}, counted from their registration` });
  how.push({ term: "Root gaps", text: `${num(w.rootGaps)} ${w.rootGaps === 1 ? "day" : "days"} over ${num(ROOT_GAP_TAO)} τ booked on neither counter` });
  how.push(...rootLines(net, root));
  const pools = ok && w.net !== null && w.proto !== null ? w.net + w.proto : null;
  return {
    win,
    ok,
    net: w.net,
    inflow: w.inflow,
    outflow: w.outflow,
    inCount: w.inCount,
    outCount: w.outCount,
    proto: w.proto,
    pools,
    root: w.root,
    bars: null,
    days: w.days,
    table: {
      caption: `Stake flow of every compared subnet over ${win} of day blocks${blocks.length ? `, block ${num(blocks[0])} to ${num(blocks[blocks.length - 1])}` : ""}, largest inflow first`,
      columns: [{ label: "Subnet" }, { label: `Flow ${win} τ`, numeric: true }, { label: "Chain flow τ", numeric: true }, { label: "Days", numeric: true }, { label: "Pool τ", numeric: true }],
      rows: w.subnets.map((s) => [
        s.current ? subnetLabel(s.netuid, names) : `SN${s.netuid}, registered ${num(s.registeredAt)}`,
        num(s.tao, 1),
        num(s.proto, 1),
        num(s.days),
        s.pool === null ? "n/a" : num(s.pool),
      ]),
    },
    how,
  };
}

/** The four views, server side. */
export function stakeFlowViews(input: {
  flows: SubnetFlows | null;
  headTs: number | null;
  subnets: { netuid: number; name: string; poolTao: number; registeredAt: number }[] | null;
  root: FlowRootNow;
  net: BtNet | null;
}): Record<FlowWin, StakeFlowView> {
  const { flows, headTs, subnets, root, net } = input;
  return {
    "1D": recentView("1D", flows, headTs, subnets, root, net),
    "7D": recentView("7D", flows, headTs, subnets, root, net),
    "30D": windowView("30D", net, subnets, root),
    "90D": windowView("90D", net, subnets, root),
  };
}

/** One tile as text (null: n/a): `cols` makes the In and out split. */
export type FlowTile = {
  label: string;
  short?: string;
  value: string | null;
  unit?: string;
  tone?: "up" | "down";
  sub?: string;
  cols?: { key: string; short?: string; value: string | null; tone?: "up" | "down"; sub?: string }[];
};

const toneOf = (x: number | null): "up" | "down" | undefined => (x === null || num(x) === "0" || num(x) === "-0" ? undefined : x > 0 ? "up" : "down");

/** The four tiles for a view at a TAO price (the Net flow's dollars; null: none shown). */
export function stakeFlowTiles(v: StakeFlowView, taoUsd: number | null, rootShare: number | null): FlowTile[] {
  const subs = (n: number | null) => (n === null ? undefined : `${num(n)} ${n === 1 ? "subnet" : "subnets"}`);
  return [
    {
      label: `Net flow ${v.win}`,
      short: "Net flow",
      value: v.net === null ? null : signedTao(v.net),
      unit: v.net === null ? undefined : "τ",
      tone: toneOf(v.net),
      sub: v.net !== null && taoUsd !== null && taoUsd > 0 ? signedCompactUsd(v.net * taoUsd) : undefined,
    },
    {
      label: "In and out",
      value: null,
      cols: [
        { key: "Stake in", short: "In", value: v.inflow === null ? null : signedAmount(v.inflow), tone: toneOf(v.inflow), sub: subs(v.inCount) },
        { key: "Stake out", short: "Out", value: v.outflow === null ? null : signedAmount(v.outflow), tone: toneOf(v.outflow), sub: subs(v.outCount) },
      ],
    },
    { label: `Chain flow ${v.win}`, short: "Chain flow", value: v.proto === null ? null : signedTao(v.proto), unit: v.proto === null ? undefined : "τ", sub: v.pools === null ? undefined : `Pools ${signedTao(v.pools)} τ` },
    {
      label: `Root TAO ${v.win}`,
      short: "Root TAO",
      value: v.root === null ? null : signedTao(v.root),
      unit: v.root === null ? undefined : "τ",
      tone: toneOf(v.root),
      sub: rootShare === null ? undefined : `${share(rootShare, 1)} of stake`,
    },
  ];
}

/** The svg's hidden summary (its <desc>, never shown). */
export function stakeFlowAnswer(v: StakeFlowView): string {
  if (v.net === null) return `Stake flow over ${v.win}: n/a.`;
  return `Net stake flow into subnets over ${v.win}: ${signedTao(v.net)} τ (in ${signedTao(v.inflow ?? 0)} τ, out ${signedTao(v.outflow ?? 0)} τ).`;
}

const TAIL = 6;

/**
 * 1D and 7D: diverging bars, the largest inflows (long token, right of the zero line) then the largest outflows (short
 * token, left of it), each with its signed TAO at its end. From FLOW_INLINE_W the names sit in a left column; under it
 * each name sits over its bar. One hit per row ("y" mode).
 */
export function layoutFlowBars(bars: FlowBar[], width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const inline = W >= FLOW_INLINE_W;
  if (!bars.length) return emptyModel(W, 120, "No flows");
  const LW = inline ? Math.min(180, Math.round(W * 0.28)) : 0;
  // phones: the name close over its own bar (6 px), farther from the bar above (10 px), so a name reads with its bar
  const rowH = inline ? 28 : 38;
  const thick = inline ? 14 : 12;
  const sepGap = 10;
  const vals = bars.map((b) => signedTao(b.tao));
  const VW = Math.max(...vals.map((s) => textWidth(s, 12))) + TAIL + 2;
  const maxIn = Math.max(0, ...bars.map((b) => b.tao));
  const maxOut = Math.max(0, ...bars.map((b) => -b.tao));
  const x0p = LW + (maxOut > 0 ? VW : 4);
  const x1p = W - (maxIn > 0 ? VW : 4);
  const span = Math.max(1, x1p - x0p);
  const zero = maxIn + maxOut > 0 ? x0p + (span * maxOut) / (maxIn + maxOut) : x0p;
  const k = maxIn + maxOut > 0 ? span / (maxIn + maxOut) : 0;
  const nodes: SvgNode[] = [];
  const hits: Hit[] = [];
  const firstOut = bars.findIndex((b) => b.tao < 0);
  let y = 0;
  bars.forEach((b, i) => {
    if (i === firstOut && i > 0) y += sepGap;
    const key = `b${b.netuid}`;
    const top = y;
    const by = inline ? top + rowH / 2 : top + 25;
    const label = b.name ? `SN${b.netuid} ${b.name}` : `SN${b.netuid}`;
    nodes.push({ t: "text", x: inline ? 0 : 4, y: inline ? r1(by + 4) : top + 13, s: fitText(label, inline ? LW - 12 : W - 8, 13, "body"), c: "t-name", k: key });
    const len = Math.max(2, Math.abs(b.tao) * k);
    const pos = b.tao > 0;
    nodes.push({ t: "path", d: barPath(zero, by, len, thick, pos ? 1 : -1), c: pos ? "m-long" : "m-short", k: key });
    const tx = pos ? zero + len + TAIL : zero - len - TAIL;
    nodes.push({ t: "text", x: r1(tx), y: r1(by + 4), s: vals[i], c: pos ? "t-pos" : "t-neg", a: pos ? "start" : "end", k: key });
    hits.push({
      key,
      x: 0,
      y: top,
      w: W,
      h: rowH,
      cx: r1(pos ? Math.min(tx + textWidth(vals[i], 12), W - 40) : Math.max(tx, 40)),
      cy: r1(by),
      tip: { value: `${vals[i]} τ`, name: label, rows: [{ key: pos ? "long" : "short", a: pos ? "stake in" : "stake out", b: "net of the other way" }] },
    });
    y += rowH;
  });
  nodes.push({ t: "line", x1: r1(zero) + 0.5, x2: r1(zero) + 0.5, y1: 0, y2: y, c: "viz-axis" });
  return { w: W, h: y + 4, nodes, hits, hitMode: "y" };
}

/**
 * 30D and 90D: one column a day pair, its net subnet flow (long token above zero, short below), and root's daily
 * change as a line in the first categorical token. A missing or failed day is a muted band, never filled in; a root
 * gap breaks the line. One hit per day ("x" mode).
 */
export function layoutFlowDays(days: FlowDay[], width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const H = W < 480 ? 220 : 280;
  const shown = days.filter((d) => d.ts >= FLOWS_FROM_TS);
  if (!shown.length) return emptyModel(W, H, "No days in yet");
  const vals = shown.flatMap((d) => [d.net, d.root]).filter((v): v is number => v !== null && Number.isFinite(v));
  const lo = Math.min(0, ...vals);
  const hi = Math.max(0, ...vals);
  const yt = linTicks(lo, hi, tickCountFor(H - 40, 44));
  const labels = yt.ticks.map((v) => axisNum(v, yt.step));
  const labelW = Math.max(...labels.map((s) => textWidth(s, 11)));
  const m = { l: 6, r: Math.ceil(labelW) + 18, t: 10, b: 26 };
  const n = shown.length;
  const slot = (W - m.l - m.r) / n;
  const cx = (i: number) => m.l + slot * (i + 0.5);
  const Y = linear(yt.lo, yt.hi, H - m.b, m.t);
  const nodes: SvgNode[] = [];
  yt.ticks.forEach((v, k) => {
    const gy = r1(Y(v));
    nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: gy, y2: gy, c: v === 0 ? "viz-axis" : "viz-grid" });
    nodes.push({ t: "text", x: W - m.r + 8, y: r1(gy + 4), s: labels[k], c: "t-tick" });
  });
  // a date under every few columns, as many as fit
  const every = Math.max(1, Math.ceil(64 / slot));
  for (let i = n - 1; i >= 0; i -= every) {
    const s = utcDay(shown[i].ts);
    const half = textWidth(s, 11, "body") / 2;
    if (cx(i) - half < m.l || cx(i) + half > W - m.r) continue;
    nodes.push({ t: "text", x: r1(cx(i)), y: H - 7, s, c: "t-tick", a: "middle" });
  }
  // gaps: a muted band over each run of missing days, "No data" where it fits
  for (let i = 0; i < n; i++) {
    if (shown[i].net !== null) continue;
    let j = i;
    while (j + 1 < n && shown[j + 1].net === null) j++;
    const x0 = r1(m.l + slot * i + 1);
    const x1 = r1(m.l + slot * (j + 1) - 1);
    nodes.push({ t: "rect", x: x0, y: m.t, w: r1(Math.max(1, x1 - x0)), h: H - m.b - m.t, c: "viz-gap" });
    if (x1 - x0 >= textWidth("No data", 11, "body") + 12) nodes.push({ t: "text", x: r1((x0 + x1) / 2), y: r1((m.t + H - m.b) / 2 + 4), s: "No data", c: "t-tick", a: "middle" });
    i = j;
  }
  const bw = Math.max(1, Math.min(slot * 0.7, 16));
  const y0 = Y(0);
  shown.forEach((d, i) => {
    if (d.net === null || d.net === 0) return;
    const yv = Y(d.net);
    const top = Math.min(y0, yv);
    const h = Math.max(0.5, Math.abs(yv - y0));
    nodes.push({ t: "rect", x: r1(cx(i) - bw / 2), y: r1(top), w: r1(bw), h: r1(h), c: d.net > 0 ? "m-long" : "m-short", k: `d${i}` });
  });
  const pts = shown.map((d, i): [number, number] | null => (d.root === null ? null : [cx(i), Y(d.root)]));
  const line = linePath(pts);
  if (line) nodes.push({ t: "path", d: line, c: "viz-line s-cat1", k: "root" });
  pts.forEach((p, i) => {
    if (p && !pts[i - 1] && !pts[i + 1]) nodes.push({ t: "circle", cx: r1(p[0]), cy: r1(p[1]), r: 2.5, c: "m-cat1", k: "root" });
  });
  const hits: Hit[] = shown.map((d, i) => {
    const ok = d.net !== null;
    const dots = d.root !== null ? [{ x: r1(cx(i)), y: r1(Y(d.root)), c: "m-cat1" }] : undefined;
    return {
      key: `d${i}`,
      x: r1(m.l + slot * i),
      y: m.t,
      w: r1(Math.max(1, slot)),
      h: H - m.b - m.t,
      cx: r1(cx(i)),
      cy: ok ? r1(Y(d.net as number)) : r1((m.t + H - m.b) / 2),
      dots,
      tip: ok
        ? {
            value: `${signedTao(d.net as number)} τ`,
            name: `${utcDay(d.fromTs)} to ${utcDay(d.ts)}, ${num(d.compared)} subnets`,
            rows: [
              { key: (d.net as number) >= 0 ? "long" : "short", a: "net subnet flow" },
              { key: "cat1", a: d.root === null ? "n/a" : `${signedTao(d.root)} τ`, b: "Root TAO" },
            ],
          }
        : { value: "No data", name: `block ${num(d.from)} to ${num(d.to)}` },
    };
  });
  return { w: W, h: H, nodes, hits, hitMode: "x", crosshair: { y0: m.t, y1: H - m.b } };
}
