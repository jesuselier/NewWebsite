// Where TAO goes when it leaves a subnet for another one (Dec 31, 2026; "Where the money is moving" on the Terminal's
// Analytics). On the chain a move from one subnet to another is a sale and a purchase by the same wallet in the same block,
// for the same TAO: those pairs are kept beside the trades (sources-trades.ts) for a day. A sale that ends in TAO is not
// here: that is the stake flow's. Pure, for the browser and Node alike.
import type { Trade } from "./tape.ts";

/** One wallet's move: its block, the purchase's place in it, the subnet it left, the one it went to, TAO. No wallet: nothing here says who. */
export type Shift = readonly [block: number, at: number, from: number, to: number, tao: number];
/** The least one counts for, TAO, and the most that are kept. */
export const SHIFT_MIN_TAO = 0.1;
export const SHIFTS_MOST = 3_000;
/** What was paid may be this much apart: the purchase's own fee and rounding. */
const APART = 0.02;

/** The moves among one block's trades: each purchase with the last sale before it, in another subnet, by the same wallet for the same TAO. A sale is used once. */
export function shiftsOf(trades: readonly Trade[]): Shift[] {
  const out: Shift[] = [];
  const at = (t: Trade) => Number(t.id.split("-")[1]);
  const by = new Map<string, Trade[]>();
  for (const t of [...trades].sort((a, b) => at(a) - at(b))) {
    const sold = by.get(t.w) ?? [];
    if (!t.buy) {
      by.set(t.w, [...sold, t]);
      continue;
    }
    if (t.tao < SHIFT_MIN_TAO) continue;
    const i = sold.findLastIndex((s) => s.n !== t.n && Math.abs(s.tao - t.tao) <= APART * s.tao);
    if (i === -1) continue;
    out.push([t.block, at(t), sold[i].n, t.n, Number(t.tao.toPrecision(5))]);
    by.set(t.w, sold.filter((_, k) => k !== i));
  }
  return out;
}

/** The newest first, each once, none from before block `since`. */
export function mergeShifts(have: readonly Shift[], more: readonly Shift[], since: number): Shift[] {
  const by = new Map([...have, ...more].filter((s) => s[0] >= since).map((s) => [`${s[0]}-${s[1]}`, s]));
  return [...by.values()].sort((a, b) => b[0] - a[0] || b[1] - a[1]).slice(0, SHIFTS_MOST);
}

/** A subnet as the picture names it. */
export type FlowNet = { n: number; name: string; logo: string | null };
/** `from`: since when no block is missing, ms; `pairs`: TAO from one subnet to another over the day, the most first; `count`: moves. */
export type FlowView = { at: number; from: number; taoUsd: number | null; count: number; tao: number; nets: FlowNet[]; pairs: [from: number, to: number, tao: number][] };

/** The day's moves as one answer. `named`: the subnets that are there now; a move of one that is gone is left out. */
export function flowView(shifts: readonly Shift[], named: ReadonlyMap<number, FlowNet>, of: { at: number; from: number; taoUsd: number | null }): FlowView {
  const known = shifts.filter((s) => named.has(s[2]) && named.has(s[3]));
  const by = new Map<string, [number, number, number]>();
  for (const [, , from, to, tao] of known) {
    const was = by.get(`${from}-${to}`);
    if (was) was[2] += tao;
    else by.set(`${from}-${to}`, [from, to, tao]);
  }
  const pairs = [...by.values()].map(([a, b, tao]): [number, number, number] => [a, b, Number(tao.toPrecision(6))]).sort((a, b) => b[2] - a[2]);
  const ns = new Set(pairs.flatMap((p) => [p[0], p[1]]));
  return { ...of, count: known.length, tao: known.reduce((sum, s) => sum + s[4], 0), nets: [...ns].map((n) => named.get(n)!), pairs };
}

/** What came into a subnet and what left it, and the difference; the biggest gain first. */
export type Net = { n: number; came: number; left: number; net: number };
export function netsOf(pairs: FlowView["pairs"]): Net[] {
  const by = new Map<number, Net>();
  const of = (n: number) => by.get(n) ?? by.set(n, { n, came: 0, left: 0, net: 0 }).get(n)!;
  for (const [a, b, tao] of pairs) {
    of(a).left += tao;
    of(b).came += tao;
  }
  for (const x of by.values()) x.net = x.came - x.left;
  return [...by.values()].sort((a, b) => b.net - a.net || a.n - b.n);
}

/** How long the moves were gathered over: a day, or less while the first day is filling. */
export function flowSpan({ at, from }: Pick<FlowView, "at" | "from">): string {
  const hours = Math.max(1, Math.round((at - from) / 3_600_000));
  return hours >= 23 ? "24 hours" : `${hours} ${hours === 1 ? "hour" : "hours"}`;
}

/** All the subnets that are not named on their side. */
export const REST = -1;
/** A subnet on one side of the picture: how much, where its bar starts and how tall it is, px. */
export type Node = { n: number; tao: number; y: number; h: number; /** Where its row starts, and how tall that is: a bar can be thinner than its name. */ top: number; row: number };
export type Band = { from: number; to: number; tao: number; y0: number; y1: number; h: number };
export type FlowShape = { left: Node[]; right: Node[]; bands: Band[]; height: number };

/**
 * The picture's shape: on the left what subnets lost to others, on the right what the others got, the most at the top, `most`
 * of them a side and the rest as one. A bar is as tall as its TAO, on one scale for both sides, and its row never lower than
 * `row`, so a name fits beside it. A band is as thick as the TAO that went that way.
 */
export function flowShape(pairs: FlowView["pairs"], { most, row, gap, tall }: { most: number; row: number; gap: number; /** All the TAO that moved, as this many px. */ tall: number }): FlowShape {
  const total = pairs.reduce((sum, p) => sum + p[2], 0);
  if (!total) return { left: [], right: [], bands: [], height: 0 };
  const side = (i: 0 | 1) => {
    const by = new Map<number, number>();
    for (const p of pairs) by.set(p[i], (by.get(p[i]) ?? 0) + p[2]);
    const all = [...by].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    // one more than fits is not worth a row that says "1 other"
    const cut = all.length > most ? most - 1 : most;
    const rest = all.slice(cut).reduce((sum, x) => sum + x[1], 0);
    return { list: [...all.slice(0, cut), ...(rest ? [[REST, rest] as [number, number]] : [])], named: new Set(all.slice(0, cut).map((x) => x[0])) };
  };
  const [L, R] = [side(0), side(1)];
  const place = (list: [number, number][]): [Node[], number] => {
    let top = 0;
    const nodes = list.map(([n, tao]) => {
      const h = Math.max(2, (tao / total) * tall);
      const own = Math.max(row, h);
      const node = { n, tao, h, y: top + (own - h) / 2, top, row: own };
      top += own + gap;
      return node;
    });
    return [nodes, Math.max(0, top - gap)];
  };
  const [[left, a], [right, b]] = [place(L.list), place(R.list)];
  const height = Math.max(a, b);
  // the shorter side stands in the middle of the taller one
  for (const [nodes, h] of [[left, a], [right, b]] as const) for (const x of nodes) {
    x.y += (height - h) / 2;
    x.top += (height - h) / 2;
  }
  const by = new Map<string, Band>();
  for (const [f, t, tao] of pairs) {
    const [from, to] = [L.named.has(f) ? f : REST, R.named.has(t) ? t : REST];
    const was = by.get(`${from}>${to}`);
    if (was) was.tao += tao;
    else by.set(`${from}>${to}`, { from, to, tao, y0: 0, y1: 0, h: 0 });
  }
  const order = (nodes: Node[]) => new Map(nodes.map((x, i) => [x.n, i]));
  const [li, ri] = [order(left), order(right)];
  const bands = [...by.values()];
  // the bands leave a bar in the order of where they go, and arrive in the order of where they come from: the fewest cross
  for (const x of left) {
    let y = x.y;
    for (const p of bands.filter((q) => q.from === x.n).sort((p, q) => ri.get(p.to)! - ri.get(q.to)!)) {
      p.h = (p.tao / x.tao) * x.h;
      p.y0 = y;
      y += p.h;
    }
  }
  for (const x of right) {
    let y = x.y;
    for (const p of bands.filter((q) => q.to === x.n).sort((p, q) => li.get(p.from)! - li.get(q.from)!)) {
      p.y1 = y;
      y += (p.tao / x.tao) * x.h;
    }
  }
  return { left, right, bands: bands.sort((p, q) => q.tao - p.tao), height };
}
