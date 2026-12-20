// Stake flow (Dec 14, 2026, PLAN 3.7, addendum "From P3"): is staked TAO moving into subnets, out of them, or onto root?
// 1D and 7D from the screener's 10-minute archive read (hub-bt-recent-v9, lib/hub/subnetFlows.ts: each subnet's
// SubnetTaoFlow over the window, the pool check a guard on the counters with runtime 508's pool tax added back, a subnet
// whose pool a short moved counted and named, plus the window's chain flow and root change); 30D and 90D
// from the archive's day blocks (hub-bt-net-day-v1, v2 with the Lending books from shorting on; the committed seed
// first, lib/hub/netDaySeed.ts; lib/hub/supply.ts latestFlowWindow: the 30 or 90 day pairs ending at the newest day
// block, a missing day a gap, never filled in; each day checked by 1D and 7D's own rule since Dec 16, 2026). The
// views, the tiles' text, the two charts (the 8 largest inflows and outflows as diverging bars; daily bars of net
// subnet flow with root's daily change as a line), the table and How to read this. Never gold: inflows in the long token, outflows in the short token, root in the first categorical token.
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out. No React, no DOM; run-time imports only
// from the hub's pure modules by .ts path.
import { num, share, signedAmount, signedCompactUsd, utcDay, utcTime } from "../format.ts";
import { FLOWS_FROM_TS, ROOT_GAP_TAO, latestFlowWindow, rootShareAt, tao, type BtNet, type FlowDay } from "../supply.ts";
import { SHORTS_FROM_BLOCK, flowsOn, lendingOf, leftOutOf, offOf, type SubnetFlows, type WindowTaxSum } from "../subnetFlows.ts";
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
 * charts/StakeFlow.tsx), the chart's data, the table and How to read this.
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
/** How's term for the subnets counted with no position open although their pool missed (subnetFlows.ts offCounts). */
const OFF_SMALL = "Pool off, under 1 τ or 1% of flow";

/**
 * Shorts (Lending pallet, live since Dec 15, 2026, block SHORTS_FROM_BLOCK): a short's lift and sale (and its close)
 * move its subnet's pool and book neither counter (subtensor v507), so that pool can miss the check while the subnet's
 * stake flow stays exact (lib/hub/subnetFlows.ts). Never counted as stake. Said only for a window that reaches shorting
 * and has a subnet whose pool missed.
 */
const SHORTS_TEXT = "a short's lift and sale can move its subnet's pool on neither counter: not stake, not counted";

/** "SN28, SN35, SN50": netuids as the page names subnets. */
function snList(netuids: number[]): string {
  return netuids.map((n) => `SN${n}`).join(", ");
}

/** Said after the pool check's count when the window holds blocks the pool tax burned in (runtime 508, Dec 16, 2026). */
const AFTER_TAX = " after the pool tax";

/**
 * 1D or 7D's pool check: "every compared subnet within 0.05 τ", "123 of 138 within 0.05 τ" (with AFTER_TAX when the
 * window holds taxed blocks), or, when its guard did not hold (most subnets with no short on the books missed: the
 * counters are off), that no flows are shown; when the pool tax's rate is not known for the window, that instead.
 */
function poolCheckText(ok: boolean, checked: boolean, check: { compared: number; within: number } | null, tax?: WindowTaxSum | null): string {
  if (!checked) return "not run, the window's blocks did not load";
  if (tax === null) return "pool tax rate not known for the window, no flows shown";
  const after = tax ? AFTER_TAX : "";
  if (!check) return ok ? `every compared subnet within 0.05 τ${after}` : "counters off, no flows shown";
  if (!check.compared) return "no subnet to compare, no flows shown";
  const part = ok && check.within === check.compared ? "every compared subnet within 0.05 τ" : `${num(check.within)} of ${num(check.compared)} within 0.05 τ`;
  return ok ? `${part}${after}` : `${part}${after}, counters off, no flows shown`;
}

/** The pool tax's yearly rate: "18%", "18.5%". */
function taxRate(bps: number): string {
  return share(bps / 10_000, bps % 100 === 0 ? 0 : bps % 10 === 0 ? 1 : 2);
}

/**
 * How's Pool tax line: the modelled tax over the counted pools (TAO, as a pool change), its yearly rate, and the first
 * taxed block when the window starts before it: "-596 τ on the subnets compared, 18% a year from block 9,737,501". The
 * subnets compared only (Dec 17, 2026): Supply and halving's 1D burn is the same window over every pool, so the two
 * differ by the pools the check left out, and the line says whose tax it is.
 */
function taxLine(tax: WindowTaxSum, startBlock: number): { term: string; text: string } {
  return { term: "Pool tax", text: `${signedTao(-tax.tao)} τ on the subnets compared, ${taxRate(tax.bps)} a year${tax.from > startBlock + 1 ? ` from block ${num(tax.from)}` : ""}` };
}

/** "143", or "156, 1 with no flow": so In's and Out's subnet counts add up to it. */
function comparedText(flows: number[]): string {
  const flat = flows.filter((x) => x === 0).length;
  return flat ? `${num(flows.length)}, ${num(flat)} with no flow` : num(flows.length);
}

/**
 * 1D or 7D from the screener's read: every subnet counted in the window (registered before it started; its pool within
 * 0.05 τ, moved by a short on the books, or off by at most 1 τ or 1% of its flow, each of those named in How); a subnet the
 * check left out is in no number, bar or table row, and How names it. The flow totals are null only when the window
 * does not show (flowsOn false: not read, its start block missing, or its counters off); Root TAO comes with any window
 * that was read. The table shows the other window's flow too when that one has flows: "new" for a subnet registered
 * after that window started (the screener's word), an empty cell for a value the read did not have or a subnet that
 * window left out.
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
  const regAt = new Map((subnets ?? []).map((s) => [s.netuid, s.registeredAt]));
  const names = new Map((subnets ?? []).map((s) => [s.netuid, s.name]));
  const pools = new Map((subnets ?? []).map((s) => [s.netuid, s.poolTao]));
  const col = win === "1D" ? 3 : 4;
  const list = on && flows ? flows.rows.filter((r) => typeof r[col] === "number").map((r) => ({ netuid: r[0], tao: r[col] as number, d1: r[3], w1: r[4] })) : [];
  // a window that was read and checked has its sums (Root TAO) even when no subnet passed
  const sums = flows && flows.sums ? flows.sums[key] : null;
  const start = flows ? (win === "1D" ? flows.from : flows.week) : null;
  const ok = on && list.length > 0;
  const checked = !!(flows && start && sums);
  const out = checked ? leftOutOf(flows, key) : [];
  const offs = checked ? offOf(flows, key) : [];
  const lend = checked ? lendingOf(flows, key) : [];
  const check = checked && flows && flows.check ? flows.check[key] : null;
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
  if (ok) how.push({ term: "Subnets compared", text: comparedText(list.map((f) => f.tao)) });
  if (fresh !== null) how.push({ term: "New subnets", text: `${num(fresh)} registered after the start, not compared` });
  const tax = checked && sums ? sums.tax : undefined;
  how.push({ term: "Pool check", text: poolCheckText(ok, checked, check, tax) });
  if (ok && tax && start) how.push(taxLine(tax, start.block));
  // the subnets whose pool missed: counted with a Lending position open at either end, or a miss under 1 τ or 1% of
  // the flow; left out otherwise
  const offOpen = offs.filter((n) => lend.includes(n));
  const offSmall = offs.filter((n) => !lend.includes(n));
  if (ok && offOpen.length) how.push({ term: "Pool off, position open", text: `${snList(offOpen)}; counted` });
  if (ok && offSmall.length) how.push({ term: OFF_SMALL, text: `${snList(offSmall)}; counted` });
  if (ok && out.length) how.push({ term: "Left out", text: `${snList(out)}: pool off by over 1 τ and 1% of the flow, no position open` });
  if (ok && (offs.length || out.length) && flows && flows.head >= SHORTS_FROM_BLOCK) how.push({ term: "Shorts", text: SHORTS_TEXT });
  how.push(...rootLines(net, root));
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
    how,
  };
}

/**
 * 30D or 90D from the day blocks (lib/hub/supply.ts latestFlowWindow): the 30 or 90 day pairs ending at the newest day
 * block (while that one waits for the archive, the whole window a day earlier). The daily bars and root line always
 * (gaps where an entry is missing or a day is a gap); the totals and the table only when the window is whole (else
 * null and no rows: the browser never offers the window, How says how many day blocks are in).
 */
export function windowView(win: "30D" | "90D", net: BtNet | null, subnets: { netuid: number; name: string }[] | null, root: FlowRootNow): StakeFlowView {
  const names = new Map((subnets ?? []).map((s) => [s.netuid, s.name]));
  const planned = net ? (win === "30D" ? net.f30 : net.f90) : [];
  const w = latestFlowWindow(planned, net ? net.days : []);
  const blocks = w.blocks;
  const ok = w.complete;
  const how: { term: string; text: string }[] = [];
  if (blocks.length > 1) {
    how.push({ term: "Window", text: `block ${num(blocks[0])} to ${num(blocks[blocks.length - 1])}, ${num(w.pairs)} days` });
    if (w.from && w.to && w.from.block === blocks[0] && w.to.block === blocks[blocks.length - 1]) how.push({ term: "Times", text: `${utcTime(w.from.ts)} to ${utcTime(w.to.ts)}` });
  }
  if (w.behind !== null) {
    how.push(
      w.behindDays > 1
        ? { term: "Newest day blocks", text: `${num(w.behindDays)} up to ${num(w.behind)}, not read yet` }
        : { term: "Newest day block", text: `${num(w.behind)}, not read yet` },
    );
  }
  how.push({ term: "Day blocks in", text: `${num(w.daysIn)} of ${num(blocks.length)}` });
  if (w.pairsOk > 0) {
    how.push({ term: "Days compared", text: `${num(w.pairsOk)} of ${num(w.pairs)}` });
    const offDays = w.offBy.reduce((s, x) => s + x.days, 0);
    const missDays = w.leftOut + offDays;
    const after = w.tax ? AFTER_TAX : "";
    how.push({ term: "Pool check", text: missDays ? `${num(missDays)} subnet ${missDays === 1 ? "day" : "days"} over 0.05 τ${after}` : `every compared subnet within 0.05 τ${after}` });
    if (ok && w.tax) how.push(taxLine(w.tax, blocks[0]));
    const byDays = (list: { netuid: number; days: number }[]) => list.map((x) => `SN${x.netuid} ${num(x.days)} ${x.days === 1 ? "day" : "days"}`).join(", ");
    // each subnet counted on some day although its pool missed (a position open at either day block, as 1D and 7D;
    // else a miss under 1 τ or 1% of the day's flow), and each left out (its flow on those days in no number)
    const openDays = new Map(w.openBy.map((x) => [x.netuid, x.days]));
    const small = w.offBy.map((x) => ({ netuid: x.netuid, days: x.days - (openDays.get(x.netuid) ?? 0) })).filter((x) => x.days > 0);
    if (w.openBy.length) how.push({ term: "Pool off, position open", text: `${byDays(w.openBy)}; counted` });
    if (small.length) how.push({ term: OFF_SMALL, text: `${byDays(small)}; counted` });
    if (w.leftOutBy.length) how.push({ term: "Left out", text: `${byDays(w.leftOutBy)}: pool off by over 1 τ and 1% of the day's flow, no position open` });
    const end = blocks.length ? blocks[blocks.length - 1] : 0;
    if (missDays && end >= SHORTS_FROM_BLOCK) how.push({ term: "Shorts", text: SHORTS_TEXT });
  }
  how.push(FLOW_WORDS);
  // the window's counts only when it is whole (a partial window's counts would read as the window's)
  if (ok) {
    how.push({ term: "Subnets compared", text: comparedText(w.subnets.map((x) => x.tao)) });
    how.push({ term: "New in window", text: `${num(w.newSubnets)}, counted from their registration` });
    if (w.replaced) how.push({ term: "Replaced in window", text: `${num(w.replaced)} ${w.replaced === 1 ? "netuid" : "netuids"}, old and new subnet apart` });
    // each root gap day with root's change that day, left out of the Root TAO tile as it is off root's line
    const gaps = w.rootGapDays.map((g) => `${utcDay(g.ts)} ${signedTao(g.tao)} τ`).join(", ");
    how.push({
      term: "Root gaps",
      text: w.rootGaps ? `${num(w.rootGaps)} ${w.rootGaps === 1 ? "day" : "days"} over ${num(ROOT_GAP_TAO)} τ unbooked, left out: ${gaps}` : `0 days over ${num(ROOT_GAP_TAO)} τ unbooked`,
    });
  }
  how.push(...rootLines(net, root));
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
    how,
  };
}

/**
 * The four views, server side. While 30D or 90D is not whole (a cold cache filling, about 25 minutes), 1D and 7D's How
 * says how many of the day blocks are in.
 */
export function stakeFlowViews(input: {
  flows: SubnetFlows | null;
  headTs: number | null;
  subnets: { netuid: number; name: string; poolTao: number; registeredAt: number }[] | null;
  root: FlowRootNow;
  net: BtNet | null;
}): Record<FlowWin, StakeFlowView> {
  const { flows, headTs, subnets, root, net } = input;
  const views: Record<FlowWin, StakeFlowView> = {
    "1D": recentView("1D", flows, headTs, subnets, root, net),
    "7D": recentView("7D", flows, headTs, subnets, root, net),
    "30D": windowView("30D", net, subnets, root),
    "90D": windowView("90D", net, subnets, root),
  };
  if (net && net.f90.length && (!views["30D"].ok || !views["90D"].ok)) {
    const have = new Set(net.days.map((d) => d.block));
    const line = { term: "30D and 90D", text: `${num(net.f90.filter((b) => have.has(b)).length)} of ${num(net.f90.length)} day blocks in` };
    for (const k of ["1D", "7D"] as const) views[k].how.push(line);
  }
  return views;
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
 * the bars, the table and How to read this (the tiles' TAO and their live dollars come from the totals, at full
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
