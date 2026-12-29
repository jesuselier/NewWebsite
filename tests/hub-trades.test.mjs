// The Portfolio's trades (Dec 29, 2026; Jesus: "i don't think the port is updating correctly with p/l it should also have
// recent trades w/ something to indicate entries and something to indicate sells on the chart"): every trade found to its
// block, the price really paid, and what is made of it. node --test tests/hub-trades.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as W from "../lib/hub/walletBook.ts";
import { heldAt, worthOver, addUp } from "../lib/hub/bags.ts";
import { spaced } from "../lib/hub/chartTools.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const near = (a, b, by = 1e-9) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const HEAD = 1_000_000;
const px = (n) => (n === 0 ? 1 : 0.1);
/** A chain with one wallet on it: `acts` change what it has at their block. Rewards: one part in a million a block. */
function chain(acts, start = { x: 0, f: 0, h: {} }, rewards = 0) {
  const at = (b) => {
    const s = { x: start.x, f: start.f, h: { ...start.h } };
    let from = 0;
    const grow = (to) => { for (const n in s.h) s.h[n] *= 1 + rewards * (to - from); from = to; };
    for (const a of acts) if (a.b <= b) { grow(a.b); s.x += a.x ?? 1; s.f += a.tao ?? 0; for (const n in a.h ?? {}) s.h[n] = (s.h[n] ?? 0) + a.h[n]; for (const n in s.h) if (Math.abs(s.h[n]) < 1e-9) delete s.h[n]; }
    grow(b);
    return s;
  };
  let looks = 0;
  let fulls = 0;
  return {
    look: (b) => (looks++, ((s) => [b, s.x, s.f])(at(b))),
    full: (b) => (fulls++, ((s) => ({ b, t: b * 12_000, x: s.x, f: s.f, h: [...(s.f ? [[0, s.f]] : []), ...Object.entries(s.h).map(([n, x]) => [Number(n), x])] }))(at(b))),
    count: () => ({ looks, fulls }),
  };
}
function find(c, from, also = []) {
  let k = W.withRead(W.NO_BOOK, [], [c.full(HEAD)]);
  let rounds = 0;
  for (let next; (next = W.nextLooks(W.lineOf(k), from, 96)).length; rounds++) { assert.ok(next.length <= 96 && rounds < 60 && next.every((b) => b >= from && b < HEAD)); k = W.withRead(k, next.map(c.look), []); }
  for (let next; (next = W.nextFulls(k, from, px, also)).length; rounds++) { assert.ok(rounds < 200); k = W.withRead(k, [], next.slice(0, 16).map(c.full)); }
  return { k, rounds };
}

test("every trade is found to its block, with the price that was really paid, in few questions", () => {
  const c = chain([
    { b: 700_123, tao: 100, x: 0 }, // TAO sent in: nothing was signed
    { b: 800_001, tao: -20.01, h: { 64: 200 } },
    { b: 800_777, tao: -30, h: { 64: 290 } },
    { b: 950_000, tao: 27, h: { 64: -245 } },
    { b: 950_001, tao: -5, h: { 51: 12 } }, // the very next block
    { b: 990_000, x: 1 }, // something signed that is no trade
  ]);
  const { k, rounds } = find(c, 600_000);
  const s = W.storyOf([k], 600_000, px);
  assert.deepEqual(s.deeds.map((d) => [d.b, d.n, d.buy, d.tokens]), [[950_001, 51, true, 12], [950_000, 64, false, 245], [800_777, 64, true, 290], [800_001, 64, true, 200]]);
  near(s.deeds[3].tao, 20.01, 1e-9);
  assert.deepEqual(s.flows.map((f) => [f.b, f.n, f.tokens]), [[700_123, 0, 100]]);
  assert.ok(s.since <= 600_000 * 12_000);
  const n = c.count();
  assert.ok(n.looks < 330 && n.fulls <= 14 && rounds < 8, JSON.stringify({ ...n, rounds }));
  // a wallet nothing happened to takes one round of them
  const quiet = chain([], { x: 9, f: 5, h: { 64: 100 } });
  find(quiet, 600_000);
  assert.deepEqual(quiet.count(), { looks: 13, fulls: 2 });
});

test("a visit later asks only for what is new, and what is kept is small", () => {
  const acts = [{ b: 900_000, tao: -10, h: { 64: 100 } }];
  const c = chain(acts, { x: 3, f: 50, h: {} });
  let { k } = find(c, 600_000);
  k = JSON.parse(JSON.stringify(W.thin(k)));
  assert.equal(W.upToDate(k, { x: 4, f: 40, h: [[0, 40], [64, 100]] }, px), true);
  assert.equal(W.upToDate(k, { x: 5, f: 40, h: [[0, 40], [64, 100]] }, px), false, "it signed something");
  assert.equal(W.upToDate(k, { x: 4, f: 45, h: [[0, 45], [64, 100]] }, px), false, "TAO came in");
  assert.equal(W.upToDate(k, { x: 4, f: 40, h: [[0, 40], [64, 150]] }, px), false, "tokens came in");
  assert.deepEqual([W.nextLooks(W.lineOf(k), 600_000, 48), W.nextFulls(k, 600_000, px), W.nextEvents(k, 600_000, px)], [[], [], []], "nothing left to ask");
  // three thousand blocks later it sold
  const later = chain([...acts, { b: HEAD + 1_500, tao: 12, h: { 64: -100 } }], { x: 3, f: 50, h: {} });
  k = W.withRead(k, [], [later.full(HEAD + 3_000)]);
  const next = W.nextLooks(W.lineOf(k), 600_000, 48);
  assert.ok(next.length && next.every((b) => b > HEAD), "only since the last visit");
  for (let n = next; n.length; n = W.nextLooks(W.lineOf(k), 600_000, 48)) k = W.withRead(k, n.map(later.look), []);
  for (let n; (n = W.nextFulls(k, 600_000, px)).length; ) k = W.withRead(k, [], n.map(later.full));
  assert.deepEqual(W.storyOf([k], 600_000, px).deeds.map((d) => [d.b, d.buy, d.tao]), [[HEAD + 1_500, false, 12], [900_000, true, 10]]);
  // before the new block is found, what was known stays known up to the last visit
  assert.ok(JSON.stringify(W.thin(k)).length < 2_000);
});

test("tokens that went from one subnet into another, and tokens somebody sent", () => {
  const c = chain([{ b: 900_000, tao: -0.0001, h: { 64: -100, 51: 90 } }, { b: 910_000, x: 0, h: { 4: 500 } }, { b: 920_000, h: { 51: -40 } }], { x: 1, f: 3, h: { 64: 300 } });
  let { k } = find(c, 600_000);
  assert.deepEqual(W.nextEvents(k, 600_000, px), [900_000], "the block's own events say what it was for");
  // until they were read nothing is said about it, nor about what came before: a guessed price would be a wrong profit
  assert.deepEqual(W.storyOf([k], 600_000, px).deeds, []);
  assert.equal(W.storyOf([k], 600_000, px).sinceBlock, 900_000);
  const without = W.storyOf([{ ...k, fulls: k.fulls.map((r) => (r.b === 900_000 ? { ...r, s: [] } : r)) }], 600_000, px);
  assert.deepEqual(without.deeds.map((d) => [d.n, d.buy, d.tao]).sort((a, b) => a[0] - b[0]), [[51, true, 9], [64, false, 10]], "at what they are worth when the events say nothing");
  k = { ...k, fulls: k.fulls.map((r) => (r.b === 900_000 ? { ...r, s: [[64, -9.7], [51, 9.7]] } : r)) };
  assert.deepEqual(W.nextEvents(k, 600_000, px), []);
  const s = W.storyOf([k], 600_000, px);
  assert.deepEqual(s.deeds.map((d) => [d.b, d.n, d.buy, d.tao]).sort((a, b) => a[1] - b[1]), [[900_000, 51, true, 9.7], [900_000, 64, false, 9.7]]);
  assert.deepEqual(s.flows.map((f) => [f.b, f.n, f.tokens]), [[920_000, 51, -40], [910_000, 4, 500]], "sent out, and sent in though nothing was signed here");
  // two trades in one block share the TAO by what they are worth
  const both = find(chain([{ b: 900_000, tao: -30, h: { 64: 100, 51: 200 } }], { x: 1, f: 40, h: {} }), 600_000).k;
  const two = W.storyOf([{ ...both, fulls: both.fulls.map((r) => (r.b === 900_000 ? { ...r, s: [] } : r)) }], 600_000, px);
  assert.deepEqual(two.deeds.map((d) => [d.n, d.tao]).sort((a, b) => a[0] - b[0]), [[51, 20], [64, 10]]);
});

test("the member's own wallets are one: what one sent the other is no trade, and keeps its entry", () => {
  const a = chain([{ b: 800_000, tao: -10, h: { 64: 100 } }, { b: 900_000, tao: -0.0002, h: { 64: -100 } }, { b: 905_000, tao: -5 }], { x: 1, f: 30, h: {} });
  const b = chain([{ b: 900_000, x: 0, h: { 64: 100 } }, { b: 905_000, x: 0, tao: 5 }], { x: 7, f: 60, h: {} });
  const ka = find(a, 600_000).k;
  const also = W.storyOf([ka], 600_000, px).flows.filter((f) => f.n !== 0 && f.tokens < 0).map((f) => f.b);
  assert.deepEqual(also, [900_000]);
  const kb = find(b, 600_000, also).k;
  const s = W.storyOf([ka, kb], 600_000, px);
  assert.deepEqual([s.deeds.length, s.flows], [1, []]);
});

test("the bar of the first visit starts empty, only fills, and is full when all is known", () => {
  const c = chain([{ b: 700_123, tao: 100, x: 0 }, { b: 800_001, tao: -20.01, h: { 64: 200 } }, { b: 950_777, tao: -30, h: { 4: 290 } }, { b: 960_000, tao: 12, h: { 64: -100 } }], { x: 3, f: 10, h: {} });
  let k = W.withRead(W.NO_BOOK, [], [c.full(HEAD)]);
  const seen = [W.doneOf(k, 600_000, px)];
  for (let next; (next = W.nextLooks(W.lineOf(k), 600_000, 96)).length; ) seen.push(W.doneOf((k = W.withRead(k, next.map(c.look), [])), 600_000, px));
  for (let next; (next = W.nextFulls(k, 600_000, px)).length; ) seen.push(W.doneOf((k = W.withRead(k, [], next.slice(0, 4).map(c.full))), 600_000, px));
  assert.equal(seen[0], 0);
  assert.equal(seen.at(-1), 1);
  assert.ok(seen.every((x, i) => i === 0 || x >= seen[i - 1]), seen.map((x) => x.toFixed(2)).join(" "));
  assert.ok(seen.filter((x) => x > 0 && x < 1).length >= 4, "and there is something to see of it");
});

test("staking rewards are no trade, and one that trades all day is not read to its beginning", () => {
  const slow = chain([{ b: 700_000, tao: -10, h: { 64: 1000 } }], { x: 0, f: 20, h: {} }, 2e-7); // 2% in 100,000 blocks
  const { k } = find(slow, 600_000);
  const s = W.storyOf([k], 600_000, px);
  assert.deepEqual([s.deeds.length, s.flows.length], [1, 0]);
  assert.ok(slow.count().fulls <= 12, `${slow.count().fulls}`);
  const busy = chain(Array.from({ length: 5_000 }, (_, i) => ({ b: 700_000 + i * 60, tao: i % 2 ? 1 : -1, h: { 64: i % 2 ? -10 : 10 } })), { x: 0, f: 20, h: {} });
  const got = find(busy, 600_000).k;
  const all = W.storyOf([got], 600_000, px);
  assert.equal(all.deeds.length, W.MOST_DEEDS);
  assert.equal(all.deeds[0].b, 999_940, "the newest are there");
  assert.ok(all.since > 990_000 * 12_000, "and it says since when");
  assert.ok(busy.count().looks < 1_800, `${busy.count().looks}`);
  assert.equal(W.wholeStory(got, 600_000, px), true, "going further back finds nothing more");
});

test("entries at the average cost, and what every sale made", () => {
  const T = (b) => b * 12_000;
  const deed = (b, n, buy, tokens, tao) => ({ b, t: T(b), n, buy, tokens, tao });
  const usd = (t) => (t < T(150) ? 100 : 200);
  const held = { 100: 0, 110: 100, 160: 201, 170: 101 };
  const story = { deeds: [deed(170, 64, false, 101, 15), deed(160, 64, false, 100, 30), deed(110, 64, true, 100, 20), deed(100, 64, true, 100, 10)], flows: [], since: 0, sinceBlock: 0 };
  // a token of rewards had come by block 160
  const { lots, closed, blind } = W.lotsOf(story, new Map(), (_, b) => held[b], usd, () => 0.1);
  assert.equal(lots.has(64), false, "all of it was sold");
  assert.deepEqual([closed.length, blind.length], [2, 0]);
  // 100 of 201 take 100/201 of the 30 TAO, bought for $3,000 and sold for $6,000
  near(closed[1].tao, 30 - 30 * (100 / 201));
  near(closed[1].usd, 6000 - 3000 * (100 / 201));
  near(closed[1].byUsd, 6000 / (3000 * (100 / 201)) - 1);
  near(closed[0].tao + closed[1].tao, 45 - 30, 1e-9);
  // still held: the entry is what was paid for each token, whatever rewards came
  const some = W.lotsOf({ ...story, deeds: story.deeds.slice(1) }, new Map(), (_, b) => held[b], usd, () => 0.1).lots.get(64);
  near(some.tao / some.paid, 0.15);
  near(some.usd / some.paid, 15);
  // held since before anything is known: no entry and no profit are made up, until all of it is gone
  const old = W.lotsOf({ ...story, deeds: [deed(200, 64, true, 10, 5), ...story.deeds] }, new Map([[64, 50]]), (_, b) => ({ 100: 50, 110: 150, 160: 250, 170: 101 })[b], usd, () => 0.1);
  assert.deepEqual([old.closed.length, old.blind.length, old.lots.get(64)], [0, 2, { paid: 10, tao: 5, usd: 1000 }]);
  // tokens that came from elsewhere cost what they were worth that day
  assert.deepEqual(W.lotsOf({ deeds: [], flows: [{ b: 100, t: T(100), n: 4, tokens: 50 }], since: 0, sinceBlock: 0 }, new Map(), () => 0, usd, () => 0.1).lots.get(4), { paid: 50, tao: 5, usd: 500 });
});

test("a fresh trade is a step, not a slope: buying makes nothing by itself", () => {
  // what was wrong: 10 TAO became 100 tokens at the end of the week, and the line drew them as if they had come bit by bit
  const c = chain([{ b: 999_000, tao: -10, h: { 64: 100 } }], { x: 1, f: 20, h: {} });
  const { k } = find(c, 949_600);
  const s = W.storyOf([k], 949_600, px);
  const grid = Array.from({ length: 43 }, (_, i) => (949_600 + i * 1_200) * 12_000);
  const held = grid.map((t) => addUp([heldAt(k.fulls, t)]));
  // the token went from 0.05 to 0.1 TAO over the week, before it was bought
  const at = (n, i) => (n === 0 ? 1 : 0.05 + (0.05 * i) / 42);
  const put = W.putsOf(s, Infinity, grid, () => 1, () => 0.1);
  assert.equal(put.filter(Boolean).length, 42);
  const w = worthOver(grid, held, at, put);
  near(w.gain, 0, 0.13);
  near(w.moved, 0, 1e-9);
  // not known up to now: the last steps are the prices' alone
  assert.deepEqual(W.putsOf(s, grid[40], grid, () => 1, () => 0.1).slice(-3).map(Boolean), [true, false, false]);
  // a price nobody has leaves that step to the prices as well
  assert.equal(W.putsOf(s, Infinity, grid, () => null, () => 0.1).filter((x) => x === null).length, 1);
});

test("marks: an entry up in green under its candle, a sell down in red over it, and never on top of each other", () => {
  // the newest trade stands at the right edge, where a box without its own width shrinks to nothing
  assert.match(read("app/(swarm)/swarm/subnets/_components/subnets.css"), /\.td-at \{[^}]*width: max-content;/);
  assert.deepEqual(spaced([{ buy: true, x: 10 }, { buy: true, x: 11 }, { buy: false, x: 11 }, { buy: true, x: 20 }], 2.5), [{ buy: true, x: 20 }, { buy: true, x: 11 }, { buy: false, x: 11 }]);
  const mark = read("app/(swarm)/swarm/subnets/_components/TradeMark.tsx");
  assert.match(mark, /buy \? "up" : "dn"/);
  assert.match(mark, /buy \? "M7 1\.500 13 10\.500H1z" : "M7 10\.500 1 1\.500h12z"/);
  const view = read("app/(swarm)/swarm/subnets/_components/CandleView.tsx");
  assert.match(mark, /You bought<\/span>.*You sold<\/span>/);
  for (const f of ["subnets/_components/CandleView.tsx", "portfolio/_components/WorthChart.tsx"]) assert.match(read(`app/(swarm)/swarm/${f}`), /<TradeKey \/>/, f);
  // only where a member is: the free pages' charts get none
  for (const f of ["subnets/_components/CandleChart.tsx", "price/_components/TaoChart.tsx"]) assert.ok(!/marks=|walletBook|useMarks/.test(read(`app/(swarm)/swarm/${f}`)), f);
  assert.ok(!/from "@\/lib\/hub\/walletBook"/.test(view));
});
