// What a member's wallets did (Dec 29, 2026; Jesus: "i don't think the port is updating correctly with p/l it should also
// have recent trades w/ something to indicate entries and something to indicate sells on the chart"). Pure.
//
// The chain keeps no list of a wallet's trades. It does keep, at every block there ever was, how often the wallet had
// signed something and how much TAO it had: two blocks where both are the same have no trade between them, and where they
// differ the time between is cut up until the very block is known. What the wallet held one block before it and at it is
// the trade: what left, what came, and so the price that was really paid. Read by the member's own browser
// (portfolio/_components/past.ts); the address and all of this stay there.
import { shifted, type Holding } from "./bags.ts";

/** The account at a block: how often it had signed, and its TAO that is not staked. */
export type Look = readonly [b: number, x: number, f: number];
/** Everything it held at a block. `s`: the TAO each subnet's trade was for, out of that block's events (more than 0: bought), where the holdings alone don't tell. */
export type Full = { b: number; t: number; x: number; f: number; h: readonly Holding[]; s?: readonly Holding[] };
export type Kept = { looks: readonly Look[]; fulls: readonly Full[] };
export const NO_BOOK: Kept = { looks: [], fulls: [] };

/** The most trades (and other things signed) that are looked for, the newest first: one that trades all day long is not read to its beginning. */
export const MOST_DEEDS = 120;
/** Less TAO than this coming in is dust somebody sent. */
const DUST = 0.001;
const changed = (a: Look, b: Look): boolean => a[1] !== b[1] || Math.abs(a[2] - b[2]) > DUST;

/** One stretch of time is cut at so many places at once: more of them finish sooner, and ask the node for more. */
const CUTS = 12;

/** Every block the account is known at, oldest first. */
export function lineOf(k: Kept): Look[] {
  const by = new Map<number, Look>(k.looks.map((l) => [l[0], l]));
  for (const r of k.fulls) by.set(r.b, [r.b, r.x, r.f]);
  return [...by.values()].sort((a, b) => a[0] - b[0]);
}

/** The last block at or before `from` the account is known at; -1: none. */
const startOf = (line: readonly Look[], from: number): number => line.findLastIndex((l) => l[0] <= from);

/** Which blocks to look at next, at most `most` of them, so that everything since `from` is known to its block; none: it is, or MOST_DEEDS are. The newest first. */
export function nextLooks(line: readonly Look[], from: number, most: number): number[] {
  if (!line.length) return [];
  const first = startOf(line, from);
  // where it began, and the way there cut up already: one round of questions less
  if (first < 0) return [from, ...cut(from, line[0][0], Math.min(CUTS, most - 1))];
  const open: number[] = [];
  let deeds = 0;
  for (let i = line.length - 2; i >= first && deeds < MOST_DEEDS; i--) {
    if (!changed(line[i], line[i + 1])) continue;
    deeds++;
    if (line[i + 1][0] - line[i][0] > 1) open.push(i);
  }
  const now = open.slice(0, most);
  const each = Math.min(CUTS, Math.max(1, Math.floor(most / Math.max(1, now.length))));
  return now.flatMap((i) => cut(line[i][0], line[i + 1][0], each));
}
/** Up to `n` blocks between two others, evenly. */
function cut(a: number, b: number, n: number): number[] {
  const gap = b - a;
  const k = Math.min(n, gap - 1);
  return [...new Set(Array.from({ length: Math.max(0, k) }, (_, j) => a + Math.min(gap - 1, Math.max(1, Math.round((gap * (j + 1)) / (k + 1))))))];
}

/** The blocks at which something happened, the newest first, and the block since which all of them are known. */
export function deedBlocks(line: readonly Look[], from: number): { at: number[]; since: number } {
  const first = startOf(line, from);
  const at: number[] = [];
  for (let i = line.length - 2; i >= Math.max(0, first); i--) {
    if (!changed(line[i], line[i + 1])) continue;
    if (line[i + 1][0] - line[i][0] > 1 || at.length >= MOST_DEEDS) return { at, since: line[i + 1][0] };
    at.push(line[i + 1][0]);
  }
  return { at, since: line[Math.max(0, first)]?.[0] ?? Infinity };
}

/** A change this big with nothing signed and no TAO moved is tokens somebody sent, not rewards. */
const SENT = 0.03;
/** How many moments are read where a wallet's trades are too many to find. */
const ROUGH = 12;
/**
 * The blocks everything held is needed at, the newest first: at every deed and one block before it, at the start, and
 * where it holds something else than before though nothing was signed. `also`: deeds of the member's other wallets that
 * may have sent something here.
 */
export function nextFulls(k: Kept, from: number, px: (n: number) => number, also: readonly number[] = []): number[] {
  const line = lineOf(k);
  if (!line.length) return [];
  const { at, since } = deedBlocks(line, from);
  const have = new Set(k.fulls.map((r) => r.b));
  const start = line[Math.max(0, startOf(line, from))][0];
  const want = [...[...at, ...also.filter((b) => b > since)].flatMap((b) => [b, b - 1]), start];
  if (since > start) for (let i = 1; i <= ROUGH; i++) want.push(Math.round(start + ((since - start) * i) / ROUGH));
  const miss = [...new Set(want)].filter((b) => !have.has(b));
  if (miss.length) return miss.sort((a, b) => b - a);
  const fulls = k.fulls.filter((r) => r.b >= since);
  const open = fulls.slice(1).flatMap((b, i) => (b.b - fulls[i].b > 1 && shifted(fulls[i].h, b.h, px) > SENT ? [[fulls[i].b, b.b] as const] : [])).reverse().slice(0, CUTS);
  // over some days it can be rewards: a few moments between tell. In less than one it came in a block, and that one is found
  return open.flatMap(([a, b]) => cut(a, b, Math.min(b - a > 7_200 ? 3 : CUTS, Math.ceil(24 / open.length))));
}

/** With what was just read; what lies between two blocks that say the same is let go. */
export function withRead(k: Kept, looks: readonly Look[], fulls: readonly Full[]): Kept {
  const at = new Map([...k.fulls, ...fulls].map((r) => [r.b, r]));
  const all = lineOf({ looks: [...k.looks, ...looks], fulls: [...at.values()] });
  return {
    looks: all.filter((l, i) => !at.has(l[0]) && (i === 0 || i === all.length - 1 || changed(all[i - 1], l) || changed(l, all[i + 1]))),
    fulls: [...at.values()].sort((a, b) => a.b - b.b),
  };
}

/** Whether the newest of it still says what the wallet has now. */
export function upToDate(k: Kept, now: { x: number; f?: number; h: readonly Holding[] }, px: (n: number) => number): boolean {
  const last = k.fulls[k.fulls.length - 1];
  return last !== undefined && last.x === now.x && Math.abs(last.f - (now.f ?? last.f)) <= DUST && shifted(last.h, now.h, px) <= SENT;
}
/** Whether the wallet held no subnet at the start of what is known: every entry is in it then. */
export function wholeStory(k: Kept, from: number, px: (n: number) => number): boolean {
  const { since } = deedBlocks(lineOf(k), from);
  // more trades than are looked for: going further back finds nothing more
  if (since > from) return true;
  const first = k.fulls.find((r) => r.b >= since);
  return first !== undefined && first.h.every(([n, x]) => n === 0 || x * px(n) <= LEAST_FLOW);
}
/** How much of what is needed since `from` is done, 0 to 1, for a bar that fills: first every trade is closed in on, all of them at once, then what was held at each is read. */
export function doneOf(k: Kept, from: number, px: (n: number) => number): number {
  const line = lineOf(k);
  const first = startOf(line, from);
  if (first < 0) return 0;
  const all = line.slice(first);
  const gaps = all.slice(1).flatMap((l, i) => (changed(all[i], l) ? [l[0] - all[i][0]] : [])).slice(-MOST_DEEDS);
  const widest = Math.max(1, ...gaps);
  if (widest > 1) return FIND * (1 - Math.log2(widest) / Math.log2(Math.max(4, all[all.length - 1][0] - all[0][0])));
  return FIND + (1 - FIND) * (1 - Math.min(1, nextFulls(k, from, px).length / (2 * gaps.length + 1)));
}
/** The part of the way that is finding them. */
const FIND = 0.65;

const KEEP_ROUGH = 86_400_000;
/** What is worth keeping in the browser: the two sides of every deed, and else one moment a day. */
export function thin(k: Kept): Kept {
  const { fulls } = k;
  const deed = (i: number, j: number) => fulls[i] && fulls[j] && fulls[j].b - fulls[i].b === 1;
  let last = -Infinity;
  const keep = fulls.filter((r, i) => {
    const is = i === 0 || i === fulls.length - 1 || deed(i - 1, i) || deed(i, i + 1) || r.t - last > KEEP_ROUGH;
    if (is) last = r.t;
    return is;
  });
  return { looks: k.looks, fulls: keep.slice(-3 * MOST_DEEDS) };
}

// ---------- what those blocks say

/** A subnet's tokens bought or sold: how many, and the TAO that was paid or came back, fees with it. */
export type Deed = { b: number; t: number; n: number; buy: boolean; tokens: number; tao: number };
/** What came in (more than 0) or went out without a trade; `n` 0: TAO. */
export type Flow = { b: number; t: number; n: number; tokens: number };
export type Story = { deeds: Deed[]; flows: Flow[]; /** Everything since then is known, ms. */ since: number; sinceBlock: number };

const LEAST = 0.0005;
const LEAST_FLOW = 0.01;
/** Next to a trade, a change this small is a reward that came in the same block. */
const BESIDE = 0.02;
const taoOf = (h: readonly Holding[]): number => h.find((x) => x[0] === 0)?.[1] ?? 0;

/** The subnets whose tokens a deed changed. */
function changes(a: readonly Holding[], b: readonly Holding[], px: (n: number) => number): { n: number; by: number; worth: number }[] {
  const was = new Map(a);
  const is = new Map(b);
  const all = [...new Set([...was.keys(), ...is.keys()])].filter((n) => n !== 0).map((n) => {
    const by = (is.get(n) ?? 0) - (was.get(n) ?? 0);
    return { n, by, worth: Math.abs(by) * px(n) };
  });
  const most = Math.max(Math.abs(taoOf(b) - taoOf(a)), ...all.map((x) => x.worth));
  return all.filter((x) => Math.abs(x.by) > 1e-6 && x.worth >= Math.max(LEAST, most * BESIDE));
}

/** The blocks whose events are needed: more than one subnet changed at once, or tokens went from one into another. */
export function nextEvents(k: Kept, from: number, px: (n: number) => number): number[] {
  const by = new Map(k.fulls.map((r) => [r.b, r]));
  return deedBlocks(lineOf(k), from).at.filter((b) => {
    const [r, was] = [by.get(b), by.get(b - 1)];
    return r && was && !r.s && changes(was.h, r.h, px).length > 1;
  });
}

function deedOf(b: number, t: number, was: readonly Holding[], is: readonly Holding[], said: ReadonlyMap<number, number>, px: (n: number) => number): { deeds: Deed[]; flows: Flow[] } {
  const tao = taoOf(is) - taoOf(was);
  const all = changes(was, is, px);
  const deeds: Deed[] = [];
  const flows: Flow[] = [];
  const put = (n: number, by: number, paid: number) => deeds.push({ b, t, n, buy: by > 0, tokens: Math.abs(by), tao: paid });
  const ups = all.filter((x) => x.by > 0);
  const downs = all.filter((x) => x.by < 0);
  // the block's own events say what each was for
  const told = all.filter((x) => (said.get(x.n) ?? 0) * x.by > 0);
  for (const x of told) put(x.n, x.by, Math.abs(said.get(x.n)!));
  let left = tao - told.reduce((s, x) => s - said.get(x.n)!, 0);
  const rest = all.filter((x) => !told.includes(x));
  const worth = (l: typeof all) => l.reduce((s, x) => s + x.worth, 0);
  if (rest.length && ups.length && downs.length && !told.length) {
    // from one into another, and the events did not come: at what they are worth
    for (const x of rest) put(x.n, x.by, x.worth);
    left = 0;
  } else if (rest.length && Math.abs(left) > LEAST && rest.every((x) => x.by * left < 0)) {
    for (const x of rest) put(x.n, x.by, (Math.abs(left) * x.worth) / (worth(rest) || 1));
    left = 0;
  } else for (const x of rest) flows.push({ b, t, n: x.n, tokens: x.by });
  const traded = deeds.reduce((s, d) => s + d.tao, 0);
  if (Math.abs(left) > Math.max(LEAST_FLOW, traded * BESIDE)) flows.push({ b, t, n: 0, tokens: left });
  return { deeds, flows };
}

/** The newest block since which everything is known and read. */
function readSince(k: Kept, from: number, px: (n: number) => number): number {
  const { at, since } = deedBlocks(lineOf(k), from);
  const have = new Set(k.fulls.map((r) => r.b));
  // a swap whose events are still to come has no price yet: nothing before it counts either
  const unsaid = new Set(nextEvents(k, from, px));
  return at.find((b) => !have.has(b) || !have.has(b - 1) || unsaid.has(b)) ?? since;
}

/** Everything the wallets did since `from`, the newest first: what one of them sent another is nothing at all. `px`: each token's price in TAO, about. */
export function storyOf(books: readonly Kept[], from: number, px: (n: number) => number): Story {
  const by = new Map<number, { t: number; was: Map<number, number>; is: Map<number, number>; said: Map<number, number> }>();
  let since = 0;
  let sinceT = 0;
  const add = (m: Map<number, number>, l: readonly Holding[]) => l.forEach(([n, x]) => m.set(n, (m.get(n) ?? 0) + x));
  for (const k of books) {
    const known = readSince(k, from, px);
    if (known > since) {
      since = known;
      sinceT = k.fulls.find((r) => r.b >= known)?.t ?? Infinity;
    }
    k.fulls.forEach((r, i) => {
      const a = k.fulls[i - 1];
      if (!a || r.b - a.b !== 1) return;
      const e = by.get(r.b) ?? { t: r.t, was: new Map(), is: new Map(), said: new Map() };
      add(e.was, a.h);
      add(e.is, r.h);
      if (r.s) add(e.said, r.s);
      by.set(r.b, e);
    });
  }
  const all = [...by].filter(([b]) => b > since).sort((a, b) => b[0] - a[0]).map(([b, e]) => deedOf(b, e.t, [...e.was], [...e.is], e.said, px));
  return { deeds: all.flatMap((x) => x.deeds), flows: all.flatMap((x) => x.flows), since: sinceT, sinceBlock: since };
}

// ---------- profit and loss

/** What was paid for the tokens of a subnet still held: `paid` of them, for so much TAO, worth so many dollars then. */
export type Lot = { paid: number; tao: number; usd: number };
/** A sale's profit: what came back less what those tokens had cost. */
export type Closed = { b: number; t: number; n: number; tao: number; usd: number; /** Over what they cost. */ byTao: number | null; byUsd: number | null };
/**
 * The entries, at the average cost: a sale takes its share of the cost with it, rewards cost nothing, and tokens that
 * came from elsewhere cost what they were worth when they came. A subnet held since before `story.since` has no known
 * entry until all of it was sold. `held`: tokens held right before a block. `rate`: TAO in dollars. `px`: a token in TAO.
 */
export function lotsOf(story: Story, start: ReadonlyMap<number, number>, held: (n: number, b: number) => number, rate: (t: number) => number | null, px: (n: number, t: number) => number | null): { lots: Map<number, Lot>; closed: Closed[]; /** Sales of what has no known entry. */ blind: Deed[] } {
  const lots = new Map<number, Lot>();
  const none = new Set([...start].filter(([n, x]) => n !== 0 && x * (px(n, story.since) ?? 1) > LEAST_FLOW).map(([n]) => n));
  const closed: Closed[] = [];
  const blind: Deed[] = [];
  const steps = [...story.deeds.map((d) => ({ ...d, deed: d as Deed | null, by: d.buy ? d.tokens : -d.tokens, cost: d.tao as number | null })), ...story.flows.filter((f) => f.n !== 0).map((f) => ({ ...f, deed: null as Deed | null, by: f.tokens, cost: null as number | null }))].sort((a, b) => a.b - b.b || a.by - b.by);
  for (const s of steps) {
    const usd = rate(s.t);
    const lot = lots.get(s.n) ?? { paid: 0, tao: 0, usd: 0 };
    const cost = s.cost ?? Math.abs(s.by) * (px(s.n, s.t) ?? NaN);
    if (s.by > 0) {
      if (Number.isNaN(cost) || usd === null) none.add(s.n);
      else lots.set(s.n, { paid: lot.paid + s.by, tao: lot.tao + cost, usd: lot.usd + cost * usd });
      continue;
    }
    const before = Math.max(held(s.n, s.b), -s.by);
    const part = before > 0 ? Math.min(1, -s.by / before) : 1;
    const gone = part > 0.998;
    if (s.deed) {
      if (none.has(s.n) || usd === null) blind.push(s.deed);
      else closed.push({ b: s.b, t: s.t, n: s.n, tao: cost - lot.tao * part, usd: cost * usd - lot.usd * part, byTao: lot.tao > 0 ? cost / (lot.tao * part) - 1 : null, byUsd: lot.usd > 0 ? (cost * usd) / (lot.usd * part) - 1 : null });
    }
    if (gone) {
      lots.delete(s.n);
      none.delete(s.n);
    } else lots.set(s.n, { paid: lot.paid * (1 - part), tao: lot.tao * (1 - part), usd: lot.usd * (1 - part) });
  }
  for (const n of none) lots.delete(n);
  return { lots, closed: closed.reverse(), blind };
}

/**
 * What was put into each token between one moment of the chart and the next, in the chart's unit; null where not
 * everything is known. `rate`: what one TAO is in that unit.
 */
export function putsOf(story: Story, until: number, grid: readonly number[], rate: (t: number) => number | null, px: (n: number, t: number) => number | null): (Map<number, number> | null)[] {
  const out = grid.slice(1).map((t, i): Map<number, number> | null => (grid[i] >= story.since - 60_000 && t <= until ? new Map() : null));
  const put = (t: number, n: number, tao: number | null) => {
    const i = grid.findIndex((g) => g >= t) - 1;
    const m = out[i];
    if (!m) return;
    const r = rate(t);
    if (tao === null || r === null) out[i] = null;
    else m.set(n, (m.get(n) ?? 0) + tao * r);
  };
  for (const d of story.deeds) {
    put(d.t, d.n, d.buy ? d.tao : -d.tao);
    put(d.t, 0, d.buy ? -d.tao : d.tao);
  }
  for (const f of story.flows) {
    const p = f.n === 0 ? 1 : px(f.n, f.t);
    put(f.t, f.n, p === null ? null : f.tokens * p);
  }
  return out;
}
