// Stake flow (Dec 14, 2026, PLAN 3.7, addendum "From P3"): is staked TAO moving into subnets, out of them, or onto root?
// 1D and 7D from the screener's 10-minute archive read (hub-bt-recent-v9, lib/hub/subnetFlows.ts: each subnet's
// SubnetTaoFlow over the window, the pool check a guard on the counters with runtime 508's pool tax added back, a subnet
// whose pool a short moved counted, plus the window's chain flow and root change); 30D and 90D
// from the archive's day blocks (hub-bt-net-day-v1, v2 with the Lending books from shorting on; the committed seed
// first, lib/hub/netDaySeed.ts; lib/hub/supply.ts latestFlowWindow: the 30 or 90 day pairs ending at the newest day
// block, a missing day a gap, never filled in; each day checked by 1D and 7D's own rule since Dec 16, 2026). The
// views, the tiles' text, the two charts (the 8 largest inflows and outflows as diverging bars; daily bars of net
// subnet flow with root's daily change as a line) and the table. Never gold: inflows in the long token, outflows in the short token, root in the first categorical token.
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out. No React, no DOM; run-time imports only
// from the hub's pure modules by .ts path.
import { num, share, signedAmount, signedCompactUsd, utcDay } from "../format.ts";
import { FLOWS_FROM_TS, latestFlowWindow, type BtNet, type FlowDay } from "../supply.ts";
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

/**
 * One window, ready for the browser: totals (null when the window is not whole: the browser then never offers it,
 * charts/StakeFlow.tsx), the chart's data and the table.
 */
export type StakeFlowView = {
  win: FlowWin;
  /** The totals are whole: 1D and 7D read and their pool check's guard held; 30D and 90D every day block in, no day a gap. */
  ok: boolean;
  net: number | null;
  inflow: number | null;
  outflow: number | null;
  inCount: number | null;
  outCount: number | null;
  /** The chain's own flow (SubnetProtocolFlow) over the same subnets, and those pools' change (SubnetTAO). */
  proto: number | null;
  pools: number | null;
  /** Root's pool (SubnetTAO[0]) over the window. */
  root: number | null;
  /** 1D and 7D: the largest inflows then the largest outflows. */
  bars: FlowBar[] | null;
  /** 30D and 90D: one entry a day pair, oldest first (a gap's values are null). */
  days: FlowDay[] | null;
  table: FlowTable;
};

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
 * 1D or 7D from the screener's read: every subnet counted in the window (registered before it started; its pool within
 * 0.05 τ, moved by a short on the books, or off by at most 1 τ or 1% of its flow); a subnet the
 * check left out is in no number, bar or table row. The flow totals are null only when the window
 * does not show (flowsOn false: not read, its start block missing, or its counters off); Root TAO comes with any window
 * that was read. The table shows the other window's flow too when that one has flows: "new" for a subnet registered
 * after that window started (the screener's word), an empty cell for a value the read did not have or a subnet that
 * window left out.
 */
export function recentView(
  win: "1D" | "7D",
  flows: SubnetFlows | null,
  subnets: { netuid: number; name: string; poolTao: number; registeredAt: number }[] | null,
): StakeFlowView {
  const key = win === "1D" ? "d1" : "w1";
  const on = flowsOn(flows, key);
  const regAt = new Map((subnets ?? []).map((s) => [s.netuid, s.registeredAt]));
  const names = new Map((subnets ?? []).map((s) => [s.netuid, s.name]));
  const pools = new Map((subnets ?? []).map((s) => [s.netuid, s.poolTao]));
  const col = win === "1D" ? 3 : 4;
  const list = on && flows ? flows.rows.filter((r) => typeof r[col] === "number").map((r) => ({ netuid: r[0], tao: r[col] as number, d1: r[3], w1: r[4] })) : [];
  // a window that was read and checked has its sums (Root TAO) even when no subnet passed
  const sums = flows && flows.sums ? flows.sums[key] : null;
  const start = flows ? (win === "1D" ? flows.from : flows.week) : null;
  const ok = on && list.length > 0;
  const netT = ok ? list.reduce((s, f) => s + f.tao, 0) : null;
  const ins = list.filter((f) => f.tao > 0);
  const outs = list.filter((f) => f.tao < 0);
  const proto = ok && sums ? sums.protoTao : null;
  const rows = [...list].sort((a, b) => b.tao - a.tao || a.netuid - b.netuid);
  // the flow columns: this window's, and the other one's when it passed its own check
  const cols = (["d1", "w1"] as const).filter((k) => k === key || flowsOn(flows, k));
  const cell = (netuid: number, v: number | null, k: "d1" | "w1"): string => {
    if (typeof v === "number") return num(v, 1);
    const from = flows ? (k === "d1" ? flows.from : flows.week) : null;
    return from && (regAt.get(netuid) ?? 0) > from.block ? "new" : "";
  };
  return {
    win,
    ok,
    net: netT,
    inflow: ok ? ins.reduce((s, f) => s + f.tao, 0) : null,
    outflow: ok ? outs.reduce((s, f) => s + f.tao, 0) : null,
    inCount: ok ? ins.length : null,
    outCount: ok ? outs.length : null,
    proto,
    // the pools' own change (shorts move a pool on neither counter); an entry without it: net plus chain flow
    pools: netT !== null && proto !== null ? (sums && typeof sums.poolTao === "number" ? sums.poolTao : netT + proto) : null,
    root: sums ? sums.rootDeltaTao : null,
    bars: ok ? topBars(list, names) : null,
    days: null,
    table: {
      caption: `Stake flow of every compared subnet over ${win}${start && flows ? `, block ${num(start.block)} to ${num(flows.head)}` : ""}, largest inflow first`,
      columns: [{ label: "Subnet" }, ...cols.map((k) => ({ label: k === "d1" ? "Flow 1D τ" : "Flow 7D τ", numeric: true })), { label: "Pool τ", numeric: true }],
      rows: rows.map((f) => [
        subnetLabel(f.netuid, names),
        ...cols.map((k) => cell(f.netuid, k === "d1" ? f.d1 : f.w1, k)),
        pools.has(f.netuid) ? num(pools.get(f.netuid) as number) : "",
      ]),
    },
  };
}

/**
 * 30D or 90D from the day blocks (lib/hub/supply.ts latestFlowWindow): the 30 or 90 day pairs ending at the newest day
 * block (while that one waits for the archive, the whole window a day earlier). The daily bars and root line always
 * (gaps where an entry is missing or a day is a gap); the totals and the table only when the window is whole (else
 * null and no rows: the browser never offers the window).
 */
export function windowView(win: "30D" | "90D", net: BtNet | null, subnets: { netuid: number; name: string }[] | null): StakeFlowView {
  const names = new Map((subnets ?? []).map((s) => [s.netuid, s.name]));
  const planned = net ? (win === "30D" ? net.f30 : net.f90) : [];
  const w = latestFlowWindow(planned, net ? net.days : []);
  const blocks = w.blocks;
  const ok = w.complete;
  const pools = ok && w.pools !== null ? w.pools : null;
  const span = blocks.length ? `, block ${num(blocks[0])} to ${num(blocks[blocks.length - 1])}` : "";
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
      caption: ok ? `Stake flow of every compared subnet over ${num(w.pairs)} days${span}, largest inflow first` : `Stake flow over ${win}${span}: ${num(w.daysIn)} of ${num(blocks.length)} day blocks in`,
      columns: [{ label: "Subnet" }, { label: `Flow ${win} τ`, numeric: true }, { label: "Chain flow τ", numeric: true }, { label: "Days", numeric: true }, { label: "Pool τ", numeric: true }],
      // a replaced subnet is named by its registration; its pool is the last day block it was compared at
      rows: ok
        ? w.subnets.map((s) => [
            s.current ? subnetLabel(s.netuid, names) : `SN${s.netuid}, registered ${num(s.registeredAt)}`,
            num(s.tao, 1),
            num(s.proto, 1),
            num(s.days),
            num(s.pool),
          ])
        : [],
    },
  };
}

/** The four views, server side. */
export function stakeFlowViews(input: {
  flows: SubnetFlows | null;
  subnets: { netuid: number; name: string; poolTao: number; registeredAt: number }[] | null;
  net: BtNet | null;
}): Record<FlowWin, StakeFlowView> {
  const { flows, subnets, net } = input;
  return {
    "1D": recentView("1D", flows, subnets),
    "7D": recentView("7D", flows, subnets),
    "30D": windowView("30D", net, subnets),
    "90D": windowView("90D", net, subnets),
  };
}

/**
 * The window a visitor sees first: 1D, else the first whole window (1D's read failed and the day blocks are in). Every
 * window that is not whole is never offered (its Seg option disabled), so no tile reads n/a while one is.
 */
export function firstFlowWindow(views: Record<FlowWin, StakeFlowView>): FlowWin {
  return views[FLOW_DEFAULT].ok ? FLOW_DEFAULT : (FLOW_WINDOWS.find((w) => views[w].ok) ?? FLOW_DEFAULT);
}

/** One tile as text (null: n/a): `cols` makes the In and out split. */
export type FlowTile = {
  label: string;
  short?: string;
  value: string | null;
  unit?: string;
  tone?: "up" | "down";
  sub?: string;
  cols?: { key: string; short?: string; value: string | null; unit?: string; tone?: "up" | "down"; sub?: string }[];
};

const toneOf = (x: number | null): "up" | "down" | undefined => (x === null || num(x) === "0" || num(x) === "-0" ? undefined : x > 0 ? "up" : "down");

/**
 * The tiles for a view at a TAO price (the Net flow's dollars; null: none shown): Net flow, In and out, Chain flow and
 * Root TAO, each only with its number (Dec 16, 2026: never an n/a tile). Net flow, In and out and Chain flow are over
 * the subnets the pool check counted; Root TAO is root's pool, whatever the subnets' check.
 */
export function stakeFlowTiles(v: StakeFlowView, taoUsd: number | null, rootShare: number | null): FlowTile[] {
  const subs = (n: number | null) => (n === null ? undefined : `${num(n)} ${n === 1 ? "subnet" : "subnets"}`);
  const all: FlowTile[] = [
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
        { key: "Stake in", short: "In", value: v.inflow === null ? null : signedAmount(v.inflow), unit: v.inflow === null ? undefined : "τ", tone: toneOf(v.inflow), sub: subs(v.inCount) },
        { key: "Stake out", short: "Out", value: v.outflow === null ? null : signedAmount(v.outflow), unit: v.outflow === null ? undefined : "τ", tone: toneOf(v.outflow), sub: subs(v.outCount) },
      ],
    },
    {
      label: `Chain flow ${v.win}`,
      short: "Chain flow",
      value: v.proto === null ? null : signedTao(v.proto),
      unit: v.proto === null ? undefined : "τ",
      tone: toneOf(v.proto),
      sub: v.pools === null ? undefined : `Pools ${signedTao(v.pools)} τ`,
    },
    {
      label: `Root TAO ${v.win}`,
      short: "Root TAO",
      value: v.root === null ? null : signedTao(v.root),
      unit: v.root === null ? undefined : "τ",
      tone: toneOf(v.root),
      sub: rootShare === null ? undefined : `${share(rootShare, 1)} of stake`,
    },
  ];
  // a tile without its number is left out (In and out needs both sides)
  return all.filter((t) => (t.cols ? t.cols.every((c) => c.value !== null) : t.value !== null));
}

/** The svg's hidden summary (its <desc>, never shown). */
export function stakeFlowAnswer(v: StakeFlowView): string {
  if (v.net === null) return `No stake flow shown over ${v.win}.`;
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
  // phones: the name close over its own bar (5 px), far from the bar above (13 px), so a name reads with its bar
  const rowH = inline ? 28 : 40;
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
    const by = inline ? top + rowH / 2 : top + 24;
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
 * gap breaks the line, and its tooltip names root's change that day as left out. One hit per day ("x" mode).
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
            // root: its change on the line; on a root gap day its change, named as left out (no key: no line there);
            // no root row when root's pool was not read (never n/a)
            rows: [
              { key: (d.net as number) >= 0 ? "long" : "short", a: "net subnet flow" },
              ...(d.root !== null
                ? [{ key: "cat1" as const, a: `${signedTao(d.root)} τ`, b: "Root TAO" }]
                : d.rootGap !== undefined
                  ? [{ a: `${signedTao(d.rootGap)} τ`, b: "Root gap, left out" }]
                  : []),
            ],
          }
        : { value: "No data", name: `block ${num(d.from)} to ${num(d.to)}` },
    };
  });
  return { w: W, h: H, nodes, hits, hitMode: "x", crosshair: { y0: m.t, y1: H - m.b } };
}

// ---------- the views as the page sends them (Dec 20, 2026)

/**
 * A window's days as columns, oldest first: one array a FlowDay field (rootGap null on a day without one), not one
 * object a day, so the field names travel once.
 */
export type FlowDayCols = {
  from: number[];
  to: number[];
  fromTs: number[];
  ts: number[];
  net: (number | null)[];
  inflow: (number | null)[];
  outflow: (number | null)[];
  root: (number | null)[];
  rootGap: (number | null)[];
  compared: number[];
};

/** A view as the page sends it: its days as columns, or `{ tail: n }`, the last n days of the 90D view's. */
export type StakeFlowViewWire = Omit<StakeFlowView, "days"> & { days: FlowDayCols | { tail: number } | null };
export type StakeFlowWire = Record<FlowWin, StakeFlowViewWire>;

/** Six significant digits; null and a value that is not finite as they are. */
const short6 = (x: number | null): number | null => (x === null || !Number.isFinite(x) ? x : Number(x.toPrecision(6)));
const same = (x: number | null, y: number | null): boolean => Object.is(x, y);

function toCols(days: FlowDay[], round: boolean): FlowDayCols {
  const f = round ? short6 : (x: number | null) => x;
  return {
    from: days.map((d) => d.from),
    to: days.map((d) => d.to),
    fromTs: days.map((d) => d.fromTs),
    ts: days.map((d) => d.ts),
    net: days.map((d) => f(d.net)),
    inflow: days.map((d) => f(d.inflow)),
    outflow: days.map((d) => f(d.outflow)),
    root: days.map((d) => f(d.root)),
    rootGap: days.map((d) => (d.rootGap === undefined ? null : f(d.rootGap))),
    compared: days.map((d) => d.compared),
  };
}

function fromCols(c: FlowDayCols): FlowDay[] {
  return c.ts.map((ts, i) => {
    const d: FlowDay = { from: c.from[i], to: c.to[i], fromTs: c.fromTs[i], ts, net: c.net[i], inflow: c.inflow[i], outflow: c.outflow[i], root: c.root[i], compared: c.compared[i] };
    const gap = c.rootGap[i];
    if (gap !== null) d.rootGap = gap;
    return d;
  });
}

/**
 * The daily chart as it draws, at a phone's height and the wide one. Its y and its texts depend only on the height and
 * the days, its x only on the width and those texts, so these two widths stand for every width.
 */
function daysDrawn(days: FlowDay[]): string {
  return JSON.stringify([layoutFlowDays(days, 300), layoutFlowDays(days, 1000)]);
}

function sameDays(a: FlowDay[], b: FlowDay[]): boolean {
  return (
    a.length === b.length &&
    a.every((d, i) => {
      const e = b[i];
      return (
        d.from === e.from && d.to === e.to && d.fromTs === e.fromTs && d.ts === e.ts && d.compared === e.compared &&
        same(d.net, e.net) && same(d.inflow, e.inflow) && same(d.outflow, e.outflow) && same(d.root, e.root) &&
        same(d.rootGap ?? null, e.rootGap ?? null) && (d.rootGap === undefined) === (e.rootGap === undefined)
      );
    })
  );
}

/** A window's days as columns: to six significant digits when the chart draws the same from them, else as they are. */
function dayCols(days: FlowDay[]): FlowDayCols {
  const short = toCols(days, true);
  return daysDrawn(fromCols(short)) === daysDrawn(days) ? short : toCols(days, false);
}

/**
 * The views for the page (Dec 20, 2026): each daily window's days as columns (dayCols: net, inflow, outflow, root and
 * root gaps to six significant digits where the chart reads the same), and 30D as the last days of 90D whenever they
 * are the same days (both windows end at the newest day block) and draw the same. Everything else as it is: the totals,
 * the bars and the table (the tiles' TAO and their live dollars come from the totals, at full
 * precision). The browser turns it back with stakeFlowFromWire.
 */
export function stakeFlowWire(views: Record<FlowWin, StakeFlowView>): StakeFlowWire {
  const cols = (v: StakeFlowView): StakeFlowViewWire => ({ ...v, days: v.days ? dayCols(v.days) : null });
  const out = { "1D": cols(views["1D"]), "7D": cols(views["7D"]), "30D": cols(views["30D"]), "90D": cols(views["90D"]) } satisfies StakeFlowWire;
  const d30 = views["30D"].days;
  const d90 = views["90D"].days;
  const w90 = out["90D"].days;
  if (d30 && d30.length && d90 && w90 && !("tail" in w90) && d30.length <= d90.length && sameDays(d30, d90.slice(-d30.length))) {
    const tail = fromCols(w90).slice(-d30.length);
    if (daysDrawn(tail) === daysDrawn(d30)) out["30D"] = { ...out["30D"], days: { tail: d30.length } };
  }
  return out;
}

/** The views back from the page's data (stakeFlowWire): each window's days as FlowDay objects again. */
export function stakeFlowFromWire(wire: StakeFlowWire): Record<FlowWin, StakeFlowView> {
  const w90 = wire["90D"].days;
  const days90 = w90 && !("tail" in w90) ? fromCols(w90) : null;
  const back = (v: StakeFlowViewWire): StakeFlowView => {
    const d = v.days;
    return { ...v, days: d === null ? null : "tail" in d ? (days90 ? days90.slice(-d.tail) : null) : fromCols(d) };
  };
  return { "1D": back(wire["1D"]), "7D": back(wire["7D"]), "30D": back(wire["30D"]), "90D": back(wire["90D"]) };
}
