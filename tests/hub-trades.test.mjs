// The Portfolio's trades (Dec 29, 2026; Jesus: "i don't think the port is updating correctly with p/l it should also have
// recent trades w/ something to indicate entries and something to indicate sells on the chart"): every trade found to its
// block, the price really paid, and what is made of it. node --test tests/hub-trades.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as W from "../lib/hub/walletBook.ts";
import { heldAt, worthOver, addUp } from "../lib/hub/bags.ts";
import { spots } from "../lib/hub/chartTools.ts";
import { owedAsk, owedTao, shareKeys, sharesOf } from "../lib/hub/myWallet.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const near = (a, b, by = 1e-9) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const HEAD = 1_000_000;
const px = (n) => (n === 0 ? 1 : 0.1);
/**
 * A chain with one wallet on it: `acts` change what it has at their block. Rewards: one part in a million a block. `m`:
 * what the block's events say of it, when that is more than one trade for the TAO that moved.
 */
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
  let prints = 0;
  let fulls = 0;
  let events = 0;
  return {
    look: (b) => (looks++, ((s) => [b, s.x, s.f])(at(b))),
    full: (b) => (fulls++, ((s) => ({ b, t: b * 12_000, x: s.x, f: s.f, h: [...(s.f ? [[0, s.f]] : []), ...Object.entries(s.h).map(([n, x]) => [Number(n), x])] }))(at(b))),
    act: (b) => (events++, { b, m: acts.filter((a) => a.b === b).flatMap((a) => a.m ?? Object.entries(a.h ?? {}).map(([n, by]) => [Number(n), by, Math.abs(a.tao ?? 0) > 0.01 ? Math.abs(a.tao) : 0])) }),
    // what the chain counts of a token: a trade or a transfer changes it, rewards don't
    print: (b, n) => (prints++, String(acts.filter((a) => a.b <= b).reduce((s, a) => s + (a.h?.[n] ? a.b + a.h[n] : 0), 0))),
    count: () => ({ looks, fulls, events }),
    prints: () => prints,
  };
}
/** Asks as the browser does (past.ts), one round after the other; `each` sees the book after every one. */
function find(c, from, each = () => {}, k = W.withRead(W.NO_BOOK, [], [c.full(HEAD)]), known = null) {
  let rounds = 0;
  const had = new Map();
  const prints = known && Object.assign((n) => had.get(n) ?? new Map(), { all: () => known !== "kept" });
  for (; ; rounds++) {
    assert.ok(rounds < 400, "it comes to an end");
    const acts = W.nextActs(k, from).slice(0, 3);
    const held = W.nextHeld(k, from, px, known !== "far", prints ?? undefined);
    const fulls = held.fulls.slice(0, 7);
    const looks = W.nextLooks(W.lineOf(k), from, rounds % 2 === 0);
    for (const [b, ns] of held.prints) for (const n of ns) had.set(n, new Map(had.get(n)).set(b, c.print(b, n)));
    if (!acts.length && !fulls.length && !looks.length && !held.prints.size) return { k, rounds };
    assert.ok(looks.length <= 110 && looks.every((b) => b >= from && b <= k.fulls.at(-1).b));
    k = W.withRead(k, looks.map(c.look), fulls.map(c.full), acts.map(c.act));
    each(k);
  }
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
  const s = W.storyOf([k], px);
  assert.deepEqual(s.deeds.map((d) => [d.b, d.n, d.buy, d.tokens]), [[950_001, 51, true, 12], [950_000, 64, false, 245], [800_777, 64, true, 290], [800_001, 64, true, 200]]);
  near(s.deeds[3].tao, 20.01, 1e-9);
  assert.deepEqual(s.flows.map((f) => [f.b, f.n, f.tokens]), [[700_123, 0, 100]]);
  assert.ok(s.sinceBlock <= 600_000);
  const n = c.count();
  assert.ok(n.looks < 330 && n.fulls <= 9 && n.events === 6 && rounds < 45, JSON.stringify({ ...n, rounds }));
  // a wallet nothing happened to takes only the first look at the way there
  const quiet = chain([], { x: 9, f: 5, h: { 64: 100 } });
  find(quiet, 949_600);
  assert.deepEqual(quiet.count(), { looks: 14, fulls: 2, events: 0 });
});

test("the newest trade shows first, and each one as soon as it is found", () => {
  // Jesus, Dec 29, 2026: "reading your wallets past looks stuck", "recent trades doesnt show anything"
  const c = chain(Array.from({ length: 12 }, (_, i) => ({ b: 951_111 + i * 4_000, tao: -1, h: { 64: 10 } })), { x: 1, f: 50, h: {} });
  const seen = [];
  const { k } = find(c, 949_600, (book) => seen.push([W.storyOf([book], px).deeds, W.lineOf(book).length]));
  assert.ok(seen.findIndex(([d]) => d.length) <= 6, "the first in a few trips to the node");
  assert.ok(new Set(seen.map(([d]) => d.length)).size > 4, "and then more and more of them");
  const all = W.storyOf([k], px).deeds.map((d) => d.b);
  assert.equal(all.length, 12);
  // what shows is always the newest of them, without a hole, at the price that stays
  for (const [d] of seen) assert.deepEqual(d.map((x) => [x.b, x.tokens, x.tao]), all.slice(0, d.length).map((b) => [b, 10, 1]));
});

test("the names of the blocks asked for next came along with the answer before", () => {
  const c = chain(Array.from({ length: 9 }, (_, i) => ({ b: 951_111 + i * 5_003, tao: -1, h: { 64: 10 } })), { x: 1, f: 50, h: {} });
  let k = W.withRead(W.NO_BOOK, [], [c.full(HEAD)]);
  const names = new Set([HEAD, ...W.gridOf(W.lineOf(k), 949_600)]);
  for (let i = 0, next; (next = W.nextLooks(W.lineOf(k), 949_600, i % 2 === 0, undefined, undefined, (b) => names.has(b))).length; i++) {
    for (const b of next) assert.ok(names.has(b), `${b}`);
    for (const b of W.aheadOf(W.lineOf(k), next)) names.add(b);
    k = W.withRead(k, next.map(c.look));
  }
  assert.equal(W.nextActs(k, 949_600).length, 9);
});

test("a book that was kept rounds what is held, and TAO that lies free may come out a speck more than all there is: that is none staked, not a crash", () => {
  // live from Dec 31, 5:55 AM ET until this was found the same day: "This page couldn't load", for whoever came back to such a wallet
  const T = (b) => b * 12_000;
  const k = {
    looks: [[5_000, 1, 118.883452125], [5_001, 2, 139.883320805]],
    fulls: [{ b: 1, t: T(1), x: 1, f: 118.883452125, h: [[0, 118.883452], [53, 1_000]] }, { b: 9_000, t: T(9_000), x: 2, f: 139.883320805, h: [[0, 139.883321], [53, 500]] }],
    acts: [{ b: 5_001, t: T(5_001), m: [[53, -500, 20.99986884]] }],
  };
  const all = W.pointsOf(k);
  assert.deepEqual(all.map((r) => r.b), [1, 5_000, 5_001, 9_000]);
  for (const r of all) for (const [, x] of r.h) assert.ok(x >= 0 && Number.isFinite(x));
  assert.equal(typeof W.wholeStory(k, () => 0.05), "boolean");
});

test("rewards on tokens that were all sold are not said of the ones bought after: two readings a week apart are enough", () => {
  const day = 7_200;
  const T = (b) => b * 12_000;
  const full = (b, x, f, h) => ({ b, t: T(b), x, f, h });
  // it had 1,000 of 64, earned 3 on them, sold all 1,003 on the second day, bought 500 on the sixth and earned 1 since
  const [sold, bought] = [2 * day, 6 * day];
  const k = {
    looks: [[sold - 1, 1, 10], [sold, 2, 20], [bought - 1, 2, 20], [bought, 3, 15]],
    fulls: [full(1, 1, 10, [[0, 10], [64, 1_000]]), full(7 * day, 3, 15, [[0, 15], [64, 501]])],
    acts: [{ b: sold, t: T(sold), m: [[64, -1_003, 10]] }, { b: bought, t: T(bought), m: [[64, 500, 5]] }],
  };
  const has = new Map(W.pointsOf(k).map((r) => [r.b, new Map(r.h).get(64) ?? 0]));
  assert.deepEqual([has.get(sold - 1), has.get(sold), has.get(bought - 1), has.get(bought), has.get(7 * day)], [1_003, 0, 0, 500, 501]);
});

test("sold as many as were bought and kept the rewards, then bought again: that sale was not of all, and what it made stays (Dec 31, 2026)", () => {
  const day = 7_200;
  const T = (b) => b * 12_000;
  const full = (b, x, f, h) => ({ b, t: T(b), x, f, h });
  // 1,000 bought for 100; 202 more earned by day 46, when 1,021.7 of the 1,202 go for 102.17; day 48: 500 more for 50
  const grow = 1.004 ** 46;
  const [first, sold, rest, bought, now] = [10, 46 * day, 47 * day, 48 * day, 50 * day];
  const had = 1_000 * grow;
  const left = had - 1_021.7;
  const book = (all) => {
    const deeds = [[first, 1_000, 100], [sold, -1_021.7, 102.17], ...(all ? [[rest, -left * 1.004, 18]] : []), [bought, 500, 50]];
    let f = 300;
    const looks = [[first - 1, 1, f]];
    deeds.forEach(([b, by, tao], i) => looks.push([b - 1, i + 1, f], [b, i + 2, (f += by > 0 ? -tao : tao)]));
    const end = (all ? 0 : left * 1.004 ** 4) + 500 * 1.004 ** 2;
    return { end, k: { looks, fulls: [full(1, 1, 300, [[0, 300]]), full(now, deeds.length + 1, f, [[0, f], [64, end]])], acts: deeds.map(([b, by, tao]) => ({ b, t: T(b), m: [[64, by, tao]] })) } };
  };
  const told = (k) => W.lotsOf(W.storyOf([k], px), W.beganWith([k]), (n, b) => W.tokensAt(k, n, b - 1), () => 1, px);
  const some = book(false);
  const { closed, lots } = told(some.k);
  // what those tokens had cost: their part of 100, so what was earned on the way is in the sale's gain
  near(closed[0].tao, 102.17 - (100 * 1_021.7) / had, 0.4);
  near(lots.get(64).tao, (100 * left) / had + 50, 0.4);
  near(W.tokensAt(some.k, 64, bought - 1), left * 1.004 ** 2, 2);
  // the rest sold too, and then bought again: both sales count, and the new ones cost what was paid for them
  const none = book(true);
  const two = told(none.k);
  assert.equal(two.closed.length, 2);
  near(two.closed[0].tao + two.closed[1].tao, 102.17 + 18 - 100, 0.4);
  near(two.lots.get(64).tao, 50, 1e-6);
  assert.ok(W.tokensAt(none.k, 64, bought - 1) < 2, "nothing between");
  // one number is the same looked up alone
  for (const { k } of [some, none]) for (let b = 1; b <= now; b += 1_777) for (const n of [0, 64, 5]) near(W.tokensAt(k, n, b), W.heldAt(k, b).get(n) ?? 0, 1e-9);
});

test("what it sold before it had bought as many was there where its known time begins: the buy after it keeps its size (Dec 31, 2026)", () => {
  const day = 7_200;
  const T = (b) => b * 12_000;
  // nobody read what it held at the start; it sells 5,000, buys 5,800 and 5,700, and is out of it four months later
  const deeds = [[10 * day, -5_000, 50], [10 * day + 500, 5_800, 60], [10 * day + 600, 5_700, 60], [11 * day, -11_500, 105]];
  let f = 100;
  const looks = [[1, 1, f]];
  deeds.forEach(([b, by, tao], i) => looks.push([b - 1, i + 1, f], [b, i + 2, (f += by > 0 ? -tao : tao)]));
  const k = { looks, fulls: [{ b: 130 * day, t: T(130 * day), x: 5, f, h: [[0, f]] }], acts: deeds.map(([b, by, tao]) => ({ b, t: T(b), m: [[64, by, tao]] })) };
  const story = W.storyOf([k], px);
  assert.deepEqual(story.deeds.map((d) => [d.b, d.buy, Math.round(d.tokens)]), deeds.map(([b, by]) => [b, by > 0, Math.abs(by)]).reverse());
  near(W.beganWith([k]).get(64), 5_000, 1);
  // bought first, and rewards of months sold with it: those were not there before
  const earned = [[10 * day, 1_000, 100], [100 * day, -1_450, 200]];
  const e = { looks: [[1, 1, 200], [10 * day - 1, 1, 200], [10 * day, 2, 100], [100 * day - 1, 2, 100], [100 * day, 3, 300]], fulls: [{ b: 130 * day, t: T(130 * day), x: 3, f: 300, h: [[0, 300]] }], acts: earned.map(([b, by, tao]) => ({ b, t: T(b), m: [[64, by, tao]] })) };
  assert.equal(W.beganWith([e]).get(64) ?? 0, 0);
  assert.deepEqual(W.storyOf([e], px).deeds.map((d) => [d.buy, Math.round(d.tokens)]), [[false, 1_450], [true, 1_000]]);
});

test("tokens sent in are found, however few trades say of them: only what was held earned, and only while it was (Jan 1, 2027)", () => {
  // 700 bought near the end of 90 days, and 240 sent in two days later: rewards of 90 days on 940 would have been enough to explain them
  const late = chain([{ b: 860_000, tao: -70, h: { 64: 700 } }, { b: 874_444, x: 0, h: { 64: 240 } }], { x: 3, f: 2_000, h: {} }, 2e-7);
  // 1,760 held all along, a little sent in on top of what they may earn, and the price of it two times what it was since
  const more = chain([{ b: 820_000, x: 0, h: { 64: 232 } }, { b: 990_000, tao: -9, h: { 64: 90 } }], { x: 3, f: 2_000, h: { 64: 1_760 } }, 5.5e-7);
  for (const [c, from, b, by] of [[late, 352_000, 874_444, 240], [more, 784_000, 820_000, 232]]) {
    const s = W.storyOf([find(c, from, undefined, undefined, "all").k], px);
    const sent = s.flows.filter((f) => f.n === 64);
    assert.equal(sent.length, 1, String(b));
    assert.equal(sent[0].b, b);
    near(sent[0].tokens, by, by * 0.01);
  }
});

test("what is being asked is not asked twice, and an answer that never came is asked again", () => {
  const c = chain([{ b: 960_000, tao: -1, h: { 64: 10 } }, { b: 980_000, tao: -1, h: { 64: 10 } }], { x: 1, f: 50, h: {} });
  let k = W.withRead(W.NO_BOOK, [], [c.full(HEAD)]);
  const busy = new Set();
  for (let next; (next = W.nextLooks(W.lineOf(k), 949_600, true, busy)).length; ) { assert.ok(next.every((b) => !busy.has(b))); next.forEach((b) => busy.add(b)); }
  // half of them come back
  const back = [...busy].filter((_, i) => i % 2);
  k = W.withRead(k, back.map(c.look));
  const { k: done } = find(c, 949_600, undefined, k);
  assert.deepEqual(W.storyOf([done], px).deeds.map((d) => d.b), [980_000, 960_000]);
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
  assert.deepEqual([W.nextLooks(W.lineOf(k), 600_000), W.nextFulls(k, 600_000, px, true), W.nextActs(k, 600_000)], [[], [], []], "nothing left to ask");
  // three thousand blocks later it sold
  const later = chain([...acts, { b: HEAD + 1_500, tao: 12, h: { 64: -100 } }], { x: 3, f: 50, h: {} });
  k = W.withRead(k, [], [later.full(HEAD + 3_000)]);
  const next = W.nextLooks(W.lineOf(k), 600_000);
  assert.ok(next.length && next.every((b) => b > HEAD), "only since the last visit");
  k = find(later, 600_000, undefined, k).k;
  assert.ok(later.count().looks < 60 && later.count().events === 1);
  assert.deepEqual(W.storyOf([k], px).deeds.map((d) => [d.b, d.buy, d.tao]), [[HEAD + 1_500, false, 12], [900_000, true, 10]]);
  assert.ok(JSON.stringify(W.thin(k)).length < 6_000);
});

test("tokens that went from one subnet into another, and tokens somebody sent", () => {
  const swap = { b: 900_000, tao: -0.0001, h: { 64: -100, 51: 90 }, m: [[64, -100, 9.7], [51, 90, 9.7]] };
  const c = chain([swap, { b: 910_000, x: 0, h: { 4: 500 } }, { b: 920_000, h: { 51: -40 } }], { x: 1, f: 3, h: { 64: 300 } });
  const { k } = find(c, 600_000);
  const s = W.storyOf([k], px);
  assert.deepEqual(s.deeds.map((d) => [d.b, d.n, d.buy, d.tao]).sort((a, b) => a[1] - b[1]), [[900_000, 51, true, 9.7], [900_000, 64, false, 9.7]]);
  assert.deepEqual(s.flows.map((f) => [f.n, f.tokens]), [[51, -40], [4, 500]], "sent out, and sent in though nothing was signed here");
  // what was signed for is known to its block; what came by itself to its day, and in a week to its hours
  assert.equal(s.flows[0].b, 920_000);
  assert.ok(s.flows[1].b >= 910_000 && s.flows[1].b <= 917_200, `${s.flows[1].b}`);
  const week = W.storyOf([find(chain([{ b: 970_000, x: 0, h: { 4: 500 } }], { x: 0, f: 3, h: {} }), 949_600).k], px).flows;
  assert.ok(week.length === 1 && week[0].b >= 970_000 && week[0].b <= 971_200, JSON.stringify(week));
  // until its events were read nothing is said about a block, nor about what came before: a guessed price would be a wrong profit
  const unread = W.storyOf([{ ...k, acts: k.acts.filter((a) => a.b !== 900_000) }], px);
  assert.deepEqual([unread.deeds, unread.sinceBlock], [[], 900_000]);
  assert.deepEqual(W.nextActs({ ...k, acts: k.acts.filter((a) => a.b !== 900_000) }, 600_000), [900_000]);
  // two trades in one block, each for its own TAO
  const both = find(chain([{ b: 900_000, tao: -30, h: { 64: 100, 51: 200 }, m: [[64, 100, 11], [51, 200, 19]] }], { x: 1, f: 40, h: {} }), 600_000).k;
  assert.deepEqual(W.storyOf([both], px).deeds.map((d) => [d.n, d.tao]).sort((a, b) => a[0] - b[0]), [[51, 19], [64, 11]]);
});

test("tokens sent in and sold soon after: they were there before the sale, at what they were worth", () => {
  // on a real wallet: 82.7 tokens bought, 383.8 sent in by another, all of them sold, between two of the readings
  const c = chain([{ b: 990_000, tao: -10, h: { 51: 83 } }, { b: 990_260, x: 0, h: { 51: 384 } }, { b: 990_495, tao: 56, h: { 51: -467 } }, { b: 992_000, tao: -30, h: { 51: 250 } }], { x: 4, f: 90, h: {} });
  for (const from of [949_600, 400_000]) {
    const { k } = find(c, from);
    const s = W.storyOf([k], () => 0.12);
    assert.deepEqual(s.deeds.map((d) => [d.b, d.buy, Math.round(d.tokens)]), [[992_000, true, 250], [990_495, false, 467], [990_000, true, 83]]);
    assert.ok(s.flows.length === 1 && s.flows[0].b > 990_000 && s.flows[0].b <= 990_495 && Math.abs(s.flows[0].tokens - 384) < 2, JSON.stringify(s.flows));
    const l = W.lotsOf(s, new Map(), (n, b) => W.heldAt(k, b - 1).get(n) ?? 0, () => 1, () => 0.12);
    near(l.closed[0].tao, 56 - 10 - 384 * 0.12, 0.3);
    near(l.lots.get(51).tao, 30, 0.1);
  }
});

test("tokens somebody sent are found to their block by the chain's own count of them, with few readings of all that is held", () => {
  // a coin it holds that earns, one that is sent more of between two purchases, and a new one that came by itself
  const c = () => chain([{ b: 700_000, tao: -20, h: { 64: 1000 } }, { b: 803_217, x: 0, h: { 51: 300 } }, { b: 850_000, tao: -5, h: { 51: 50 } }, { b: 911_111, x: 0, h: { 7: 90 } }], { x: 3, f: 50, h: {} }, 2e-7);
  const [plain, counted] = [c(), c()];
  const came = (k) => W.storyOf([k], px).flows.filter((f) => f.n).map((f) => [f.b, f.n, Math.round(f.tokens)]);
  const got = find(counted, 600_000, undefined, undefined, "counts");
  assert.deepEqual(came(got.k), [[911_111, 7, 90], [803_217, 51, 300]]);
  const before = came(find(plain, 600_000).k);
  assert.deepEqual(before.map((f) => f.slice(1)), [[7, 90], [51, 300]], "without them the same, to the day");
  assert.ok(Math.abs(before[0][0] - 911_111) < 7_200 && Math.abs(before[1][0] - 803_217) < 7_200);
  assert.ok(counted.count().fulls <= 8 && counted.count().fulls < plain.count().fulls / 2, `${counted.count().fulls} of ${plain.count().fulls}`);
  assert.ok(counted.prints() < 400, `${counted.prints()}`);
  // where the count did not change there is nothing to look for: it was rewards
  const rich = chain([{ b: 650_000, tao: -20, h: { 64: 1000 } }], { x: 3, f: 50, h: {} }, 4e-6);
  assert.deepEqual(came(find(rich, 600_000, undefined, undefined, "counts").k).filter((f) => f[1] !== 64), []);
  assert.ok(rich.count().fulls <= 3 && rich.prints() < 20, `${rich.count().fulls} ${rich.prints()}`);
});

test("tokens that came and were sold again between two readings far apart: the sale says so", () => {
  // nobody signed for them, and at the second reading they are gone: without this the purchase after it had the wrong amount
  const c = chain([{ b: 210_000, tao: -59, h: { 3: 590 } }, { b: 240_000, tao: 59, h: { 3: -590 } }, { b: 380_000, x: 0, h: { 3: 630 } }, { b: 450_000, tao: 63, h: { 3: -630 } }, { b: 480_000, tao: -67, h: { 3: 670 } }, { b: 990_000, tao: -5, h: { 64: 50 } }], { x: 2, f: 300, h: {} });
  // (they were with a validator that holds none of it now, so nobody counts them)
  const { k } = find({ ...c, print: (b, n) => (n === 3 ? String(b >= 480_000) : c.print(b, n)) }, 100_000, undefined, undefined, "far");
  const s = W.storyOf([k], px);
  assert.deepEqual(s.deeds.filter((d) => d.n === 3).map((d) => [d.b, d.buy, Math.round(d.tokens)]), [[480_000, true, 670], [450_000, false, 630], [240_000, false, 590], [210_000, true, 590]]);
  assert.ok(W.heldAt(k, 449_999).get(3) > 629 && c.count().fulls <= 8, `${c.count().fulls}`);
});

test("the count of what is held where a reading of before knew it says nothing of a validator nobody knows", () => {
  // the tokens came to one that is not counted: its count stands still, and yet there is more of them
  const c = chain([{ b: 803_217, x: 0, h: { 51: 300 } }], { x: 3, f: 50, h: { 51: 20 } });
  const blind = { ...c, print: () => "1" };
  const came = (k) => W.storyOf([k], px).flows.filter((f) => f.n === 51).length;
  assert.equal(came(find(blind, 600_000, undefined, undefined, "kept").k), 1, "read again until it is found");
});

test("a wallet's shares: where the chain counts them, and how many they are", () => {
  const raw = new Uint8Array(32).fill(7);
  const [now, old] = shareKeys(raw, "05".repeat(32), 258);
  assert.ok(now.startsWith("0x658faa385070e074c85bf6b568cf0555421d8174603a6a6036511a7619b402f0") && old.startsWith("0x658faa385070e074c85bf6b568cf05557261f9a8fde18018cccf70368697902f"));
  assert.ok(now.endsWith(`${"07".repeat(32)}0201`) && now.includes("05".repeat(32)) && now.length === 2 + 64 + 2 * (32 + 64) + 4);
  // the older one has 64 bits behind the point; the newer a whole number and by how many tens it is to be multiplied
  near(sharesOf([null, "0x5051cca73447f2f38330fcdaf7120000"]), 20855740223619, 1e5);
  near(sharesOf(["0xdf24017b5ede064f0b00000000000000f9ffffffffffffff", null]), 20860866780000, 1e5);
  assert.equal(sharesOf([null, null]), 0);
});

test("a payout every day is not hunted day by day", () => {
  const c = chain([...Array.from({ length: 60 }, (_, i) => ({ b: 562_000 + i * 7_200, x: 0, h: { 80: 220 } })), ...Array.from({ length: 8 }, (_, i) => ({ b: 640_000 + i * 45_000, tao: 9, h: { 80: -1_300 } }))], { x: 40, f: 5, h: { 80: 400 } });
  const { k } = find(c, 400_000);
  const { looks, fulls } = c.count();
  assert.ok(fulls < 230, `${fulls} readings of all it held`);
  // the steps of the week on the screen are for the week: what lies before it is not read as closely, though it is known
  const had = k.fulls.length;
  const wide = W.withRead({ looks: W.lineOf(k), fulls: k.fulls.filter((r, i) => i === 0 || r.b > 949_600), acts: k.acts }, []);
  assert.ok(had > 40 && W.nextFulls(wide, 949_600, () => 0.01, true).every((b) => b > 949_600 - 50_400));
  const s = W.storyOf([k], () => 0.01);
  assert.equal(s.deeds.length, 8);
  const { closed, blind } = W.lotsOf(s, new Map(), (n, b) => W.heldAt(k, b - 1).get(n) ?? 0, () => 1, () => 0.01);
  assert.ok(looks < 1_500 && closed.length + blind.length === 8 && blind.length <= 1, JSON.stringify([looks, blind.length]));
  // paid out at 0.01 each, sold at 0.007
  assert.ok(closed.every((x) => x.tao < 0 && x.tao > -5), JSON.stringify(closed.map((x) => x.tao)));
});

test("tokens moved from one validator to another are no trade", () => {
  // the same wallet, the same subnet: nothing was bought. It signed something, and that is all
  const c = chain([{ b: 900_000, tao: -10, h: { 64: 100 } }, { b: 930_000, m: [] }], { x: 1, f: 30, h: {} });
  const s = W.storyOf([find(c, 600_000).k], px);
  assert.deepEqual([s.deeds.map((d) => d.b), s.flows], [[900_000], []]);
});

test("the member's own wallets are one: what one sent the other is no trade, and keeps its entry", () => {
  const a = chain([{ b: 800_000, tao: -10, h: { 64: 100 } }, { b: 900_000, tao: -0.0002, h: { 64: -100 } }, { b: 905_000, tao: -5 }], { x: 1, f: 30, h: {} });
  const b = chain([{ b: 900_000, x: 0, h: { 64: 100 } }, { b: 905_000, x: 0, tao: 5 }], { x: 7, f: 60, h: {} });
  const ka = find(a, 600_000).k;
  // the events of a block are read for all the member's wallets at once
  const kb = W.withRead(find(b, 600_000).k, [899_999, 900_000].map(b.look), [], [{ b: 900_000, m: [[64, 100, 0]] }]);
  assert.deepEqual(W.storyOf([ka], px).flows.filter((f) => f.n !== 0).map((f) => [f.b, f.tokens]), [[900_000, -100]]);
  const s = W.storyOf([ka, kb], px);
  assert.deepEqual([s.deeds.length, s.flows], [1, []]);
  // also before the other's own book found anything
  const told = W.withRead(W.withRead(W.NO_BOOK, [], [b.full(HEAD), b.full(600_000)]), [899_999, 900_000, 904_999, 905_000].map(b.look), [], [{ b: 900_000, m: [[64, 100, 0]] }, { b: 905_000, m: [] }]);
  assert.deepEqual(W.storyOf([ka, told], px).flows, []);
});

test("two wallets, one read further back than the other: what is known of each counts", () => {
  const a = chain([{ b: 700_000, tao: -10, h: { 64: 100 } }, { b: 980_000, tao: 15, h: { 64: -100 } }], { x: 0, f: 30, h: {} });
  const b = chain([{ b: 970_000, tao: -10, h: { 4: 100 } }, { b: 985_000, tao: 11, h: { 4: -100 } }], { x: 0, f: 30, h: {} });
  const old = chain([{ b: 985_000, tao: 5, h: { 51: -40 } }], { x: 3, f: 30, h: { 51: 100 } });
  const [ka, kb, kc] = [find(a, 600_000).k, find(b, 949_600).k, find(old, 949_600).k];
  const over = (books) => {
    const s = W.storyOf(books, px);
    const l = W.lotsOf(s, W.beganWith(books), (n, at) => books.reduce((sum, k) => sum + (W.heldAt(k, at - 1).get(n) ?? 0), 0), () => 200, px);
    return { s, sold: l.closed.map((c) => [c.n, Math.round(c.tao * 100) / 100]), blind: l.blind.map((d) => d.n), lots: [...l.lots.keys()] };
  };
  assert.deepEqual(over([ka]).sold, [[64, 5]]);
  assert.deepEqual(over([kb]).sold, [[4, 1]]);
  // adding the second leaves the first's entry where it was; everything both did is known from the later of the two on
  const both = over([ka, kb]);
  assert.deepEqual([both.sold, both.blind, both.s.sinceBlock >= 949_600], [[[4, 1], [64, 5]], [], true]);
  assert.deepEqual(over([kb, ka]).sold, both.sold);
  // what one held already when its known time begins has no entry, and takes nobody else's away
  const three = over([ka, kb, kc]);
  assert.deepEqual([three.sold, three.blind, three.lots], [[[4, 1], [64, 5]], [51], []]);
});

test("TAO that goes in steps too small to count is no trade, and is not looked for without end", () => {
  // what a proxy, a claim or a fee takes: each under a thousandth of a TAO, together over it
  const drops = [[958_000, 0.0007], [963_500, 0.0008], [968_200, 0.0006]];
  const c = { look: (b) => [b, 6, 0.58 - drops.reduce((s, [at, x]) => s + (b >= at ? x : 0), 0)] };
  let k = { looks: [], fulls: [{ b: 950_000, t: 1, x: 6, f: 0.58, h: [[0, 0.58]] }, { b: 1_000_000, t: 2, x: 6, f: c.look(1_000_000)[2], h: [[0, 0.5779]] }], acts: [] };
  let asked = 0;
  for (let blocks; (blocks = W.nextLooks(W.lineOf(k), 950_000)).length; ) {
    asked += blocks.length;
    assert.ok(asked < 400, "it asks for ever");
    k = W.withRead(k, blocks.map(c.look));
  }
  assert.deepEqual(W.deedBlocks(W.lineOf(k), 950_000), { at: [], since: 950_000 });
  // and what is kept stays settled, however often something is added
  for (let i = 0; i < 3; i++) k = W.withRead(k, [c.look(955_000 + i)]);
  assert.deepEqual(W.nextLooks(W.lineOf(k), 950_000), []);
});

test("the bar of the first visit starts empty and is full when all is known", () => {
  const c = chain([{ b: 700_123, tao: 100, x: 0 }, { b: 800_001, tao: -20.01, h: { 64: 200 } }, { b: 950_777, tao: -30, h: { 4: 290 } }, { b: 960_000, tao: 12, h: { 64: -100 } }], { x: 3, f: 10, h: {} });
  const seen = [W.doneOf(W.withRead(W.NO_BOOK, [], [c.full(HEAD)]), 600_000)];
  find(c, 600_000, (k) => seen.push(W.doneOf(k, 600_000)));
  assert.equal(seen[0], 0);
  assert.equal(seen.at(-1), 1);
  assert.ok(new Set(seen.map((x) => x.toFixed(2))).size >= 6, "and there is something to see of it");
});

test("staking rewards are no trade, and one that trades all day is not read to its beginning", () => {
  const slow = chain([{ b: 700_000, tao: -10, h: { 64: 1000 } }], { x: 0, f: 20, h: {} }, 2e-7); // 2% in 100,000 blocks
  const { k } = find(slow, 600_000);
  const s = W.storyOf([k], px);
  assert.deepEqual([s.deeds.length, s.flows.length], [1, 0]);
  assert.ok(slow.count().fulls <= 12, `${slow.count().fulls}`);
  // what was held between the readings follows from the trade and the rewards since
  near(W.heldAt(k, 700_000).get(64), 1000, 1);
  near(W.heldAt(k, 850_000).get(64), slow.full(850_000).h.find((x) => x[0] === 64)[1], 20);
  const busy = chain(Array.from({ length: 1_000 }, (_, i) => ({ b: 940_000 + i * 60, tao: i % 2 ? 1 : -1, h: { 64: i % 2 ? -10 : 10 } })), { x: 0, f: 20, h: {} });
  const got = find(busy, 600_000).k;
  const all = W.storyOf([got], px);
  assert.equal(all.deeds.length, W.MOST_DEEDS);
  assert.equal(all.deeds[0].b, 999_940, "the newest are there");
  assert.ok(all.sinceBlock > 970_000, "and it says since when");
  assert.ok(busy.count().looks < 4_500, `${busy.count().looks}`);
  assert.equal(W.wholeStory(got, px), true, "going further back finds nothing more");
});

test("it goes further back while the entry of something held, or sold lately, is not known", () => {
  const c = chain([{ b: 700_000, tao: -10, h: { 64: 100 } }, { b: 710_000, tao: -10, h: { 51: 100 } }, { b: 980_000, tao: 12, h: { 51: -100 } }], { x: 0, f: 30, h: {} });
  const week = find(c, 949_600).k;
  assert.equal(W.wholeStory(week, px), false, "64 is held");
  const month = find(c, 690_000, undefined, week).k;
  assert.equal(W.wholeStory(month, px, 949_600), true);
  const sold = find(chain([{ b: 710_000, tao: -10, h: { 51: 100 } }, { b: 980_000, tao: 12, h: { 51: -100 } }], { x: 0, f: 30, h: {} }), 949_600).k;
  assert.equal(W.wholeStory(sold, px, 949_600), false);
  // nor does it stop while the list is short and the wallet did something before: its last trades may be months old
  const still = chain([{ b: 700_000, tao: -10, h: { 64: 100 } }, { b: 705_000, tao: 12, h: { 64: -100 } }], { x: 0, f: 30, h: {} });
  const none = find(still, 949_600).k;
  assert.deepEqual([W.storyOf([none], px).deeds.length, W.wholeStory(none, px)], [0, false]);
  const all = find(still, 690_000, undefined, none).k;
  assert.deepEqual([W.storyOf([all], px).deeds.length, W.wholeStory(all, px)], [2, true]);
});

test("entries at the average cost, and what every sale made", () => {
  const T = (b) => b * 12_000;
  const deed = (b, n, buy, tokens, tao) => ({ b, t: T(b), n, buy, tokens, tao });
  const usd = (t) => (t < T(150) ? 100 : 200);
  const held = { 100: 0, 110: 100, 160: 201, 161: 101, 170: 101 };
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
  const old = W.lotsOf({ ...story, deeds: [deed(200, 64, true, 10, 5), ...story.deeds] }, new Map([[64, 50]]), (_, b) => ({ 100: 50, 110: 150, 160: 250, 170: 101, 201: 10 })[b], usd, () => 0.1);
  assert.deepEqual([old.closed.length, old.blind.length, old.lots.get(64)], [0, 2, { paid: 10, tao: 5, usd: 1000 }]);
  // more sold than anybody knows of: no profit out of nothing (it said +$8,110 of a sale that made $35), and none on the rest either
  const free = W.lotsOf({ ...story, deeds: [deed(170, 64, false, 400, 80), deed(110, 64, true, 100, 20)] }, new Map(), (_, b) => ({ 110: 0, 170: 480, 171: 80 })[b], usd, () => 0.2);
  assert.deepEqual([free.closed.length, free.blind.length, free.lots.size], [0, 1, 0]);
  // a few more than were bought cost what they are worth
  const few = W.lotsOf({ ...story, deeds: [deed(170, 64, false, 110, 22), deed(110, 64, true, 100, 20)] }, new Map(), (_, b) => ({ 110: 0, 170: 110, 171: 0 })[b], usd, () => 0.2);
  assert.equal(few.blind.length, 0);
  near(few.closed[0].tao, 0, 0.01);
  // tokens that came from elsewhere cost what they were worth that day
  assert.deepEqual(W.lotsOf({ deeds: [], flows: [{ b: 100, t: T(100), n: 4, tokens: 50 }], since: 0, sinceBlock: 0 }, new Map(), () => 0, usd, () => 0.1).lots.get(4), { paid: 50, tao: 5, usd: 500 });
});

test("what each buy is up or down: together they are the closed and the open profit", () => {
  const T = (b) => b * 12_000;
  const deed = (b, buy, tokens, tao) => ({ b, t: T(b), n: 64, buy, tokens, tao });
  const usd = (t) => (t < T(150) ? 100 : 200);
  const run = (deeds, flows, held, px = 0.1) => W.lotsOf({ deeds, flows, since: 0, sinceBlock: 0 }, new Map(), (_, b) => held[b], usd, () => px);
  const gain = (f, now) => f.backTao + f.left * now - f.tao;
  // bought at 0.1 and at 0.2, half of it sold at 0.3, the rest is worth 0.4 each
  const a = run([deed(160, false, 100, 30), deed(110, true, 100, 20), deed(100, true, 100, 10)], [], { 100: 0, 110: 100, 160: 200, 161: 100 });
  assert.deepEqual(a.buys.map((f) => [f.b, f.tao, f.usd, f.backTao, f.backUsd, f.left]), [[100, 10, 1000, 15, 3000, 0.5], [110, 20, 2000, 15, 3000, 0.5]]);
  near(gain(a.buys[0], 40) + gain(a.buys[1], 40), a.closed[0].tao + 40 - a.lots.get(64).tao, 1e-9);
  // all of it sold: nothing is left, and the buys made what the sales did
  const b = run([deed(170, false, 100, 25), deed(160, false, 100, 30), deed(110, true, 100, 20), deed(100, true, 100, 10)], [], { 100: 0, 110: 100, 160: 200, 170: 100, 171: 0 });
  assert.deepEqual(b.buys.map((f) => f.left), [0, 0]);
  near(gain(b.buys[0], 0) + gain(b.buys[1], 0), b.closed[0].tao + b.closed[1].tao, 1e-9);
  // rewards belong to the buy that earned them: one made just now is not up by what an older one earned (0.4% a day is the most)
  const day = 7200;
  const c = run([deed(100 + 50 * day, true, 100, 10), deed(100, true, 100, 10)], [], { 100: 0, [100 + 50 * day]: 115, [101 + 50 * day]: 215 });
  near(gain(c.buys[1], 21.5), 0, 1e-9);
  near(gain(c.buys[0], 21.5), 1.5, 1e-9);
  // sent to another wallet: neither a gain nor a loss
  const d = run([deed(100, true, 100, 10)], [{ b: 160, t: T(160), n: 64, tokens: -50 }], { 100: 0, 160: 100, 161: 50 });
  assert.deepEqual([d.buys[0].tao, d.buys[0].left, gain(d.buys[0], 5)], [5, 1, 0]);
});

test("a fresh trade is a step, not a slope: buying makes nothing by itself", () => {
  // what was wrong: 10 TAO became 100 tokens at the end of the week, and the line drew them as if they had come bit by bit
  const c = chain([{ b: 999_000, tao: -10, h: { 64: 100 } }], { x: 1, f: 20, h: {} });
  const { k } = find(c, 949_600);
  const s = W.storyOf([k], px);
  const grid = Array.from({ length: 43 }, (_, i) => (949_600 + i * 1_200) * 12_000);
  const held = grid.map((t) => addUp([heldAt(W.pointsOf(k), t)]));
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

test("marks: a buy is a B in a green circle under its candle, a sell an S in a red one over it, and never on top of each other", () => {
  // the newest trade stands at the right edge, where a box without its own width shrinks to nothing
  assert.match(read("app/(swarm)/swarm/subnets/_components/subnets.css"), /\.td-at \{[^}]*width: max-content;/);
  // a count in a column's style must never take the name of a colour: --up is the green of a buy (it drew them black)
  const column = read("app/(swarm)/swarm/subnets/_components/TradeMark.tsx");
  assert.match(column, /"--above": mid \? n \/ 2 : up, "--all": n/);
  assert.ok(!/"--(?:up|dn|mid|ink|line|card|on)"/.test(column));
  // on the line of what a wallet was worth the circles stand on the line itself (Jesus, Dec 30, 2026)
  const chart = read("app/(swarm)/swarm/portfolio/_components/WorthChart.tsx");
  assert.match(chart, /<MarkStack [^>]*\bmid\b/);
  // that line is what was made, so that money put in is no climb: "if i sold then why did it go up more then"
  assert.match(chart, /const line = made\.map\(/);
  assert.ok(!/worth\[/.test(chart));
  // the card at a circle: the amount and the price, never how many trades it stands for, and nothing runs over the profit
  const card = read("app/(swarm)/swarm/portfolio/_components/MarkCard.tsx");
  assert.match(card, /`\$\{b\.money\(worth\)\} at \$\{priceWords\(price, b\.unit\)\}`/);
  assert.ok(!/times|avg/.test(card.replace(/\/\*[\s\S]*?\*\//g, "")));
  assert.match(read("app/(swarm)/swarm/subnets/_components/subnets.css"), /\.td-tip i span \{ overflow: hidden; text-overflow: ellipsis; \}/);
  // "I just wanna see it if I put my mouse over the circle B/S": trades close to each other stand in one column with a
  // circle for each coin's buys and one for its sells, and every trade is behind one of them
  const [p, q, r, s, u] = [{ n: 4, buy: true, x: 10 }, { n: 8, buy: true, x: 11 }, { n: 4, buy: false, x: 11.5 }, { n: 4, buy: true, x: 20 }, { n: 4, buy: true, x: 10.5 }];
  assert.deepEqual(spots([p, q, r, s, u], 2.5, (m) => `${m.n}${m.buy}`), [{ at: s, on: [[s]] }, { at: r, on: [[p, u], [q], [r]] }]);
  assert.deepEqual(spots([p, u, s], 0.2, () => ""), [{ at: s, on: [[s]] }, { at: u, on: [[u]] }, { at: p, on: [[p]] }]);
  assert.deepEqual(spots([], 2.5, () => ""), []);
  const mark = read("app/(swarm)/swarm/subnets/_components/TradeMark.tsx");
  assert.match(mark, /buy \? "up" : "dn"/);
  assert.match(mark, /<circle cx="10" cy="10" r="10" \/><text[^>]*>\{buy \? "B" : "S"\}<\/text>/);
  const view = read("app/(swarm)/swarm/subnets/_components/CandleView.tsx");
  assert.match(mark, /You bought<\/span>.*You sold<\/span>/);
  for (const f of ["subnets/_components/CandleView.tsx", "portfolio/_components/WorthChart.tsx"]) assert.match(read(`app/(swarm)/swarm/${f}`), /<TradeKey( off=\{!marks\.length\})? \/>/, f);
  // only where a member is: the free pages' charts get none
  for (const f of ["subnets/_components/CandleChart.tsx", "price/_components/TaoChart.tsx"]) assert.ok(!/marks=|walletBook|useMarks/.test(read(`app/(swarm)/swarm/${f}`)), f);
  assert.ok(!/from "@\/lib\/hub\/walletBook"/.test(view));
});

// ---------- staking rewards (Dec 30, 2026; Jesus: "a tracker next to your holdings that tracks how much extra you've earned from staking rewards") ----------
const RATE = 2e-7; // tokens a block: 0.14% a day
const earned = (ks, n) => {
  const { grown, lots } = W.lotsOf(W.storyOf(ks, px), W.beganWith(ks), (m, b) => ks.reduce((s, k) => s + (W.heldAt(k, b - 1).get(m) ?? 0), 0), () => 1, px);
  const x = ks.reduce((s, k) => s + (new Map(k.fulls.at(-1).h).get(n) ?? 0), 0);
  return { lot: lots.has(n), by: W.earnedOf(grown.get(n), x, HEAD * 12_000), x };
};
const book = (acts, rewards = RATE, start) => find(chain(acts, start, rewards), 1).k;

test("staking rewards: every token held that was not bought, through a second buy and a sale of a part", () => {
  const start = { x: 0, f: 1000, h: {} };
  const one = earned([book([{ b: 500_000, tao: -100, h: { 64: 1000 } }], RATE, start)], 64);
  near(one.by, 1000 * ((1 + RATE * 500_000) - 1), 1e-3);
  const k = book([{ b: 500_000, tao: -100, h: { 64: 1000 } }, { b: 600_000, tao: -50, h: { 64: 500 } }, { b: 800_000, tao: 70, h: { 64: -700 } }], RATE, start);
  const three = earned([k], 64);
  near(three.by, three.x - (1000 + 500 - 700), 1e-3);
  assert.ok(three.by > 0);
  // a validator that pays nothing: none, and known
  near(earned([book([{ b: 500_000, tao: -100, h: { 64: 1000 } }], 0, start)], 64).by, 0, 1e-9);
});

test("staking rewards start again when all was sold, and two wallets are one", () => {
  const start = { x: 0, f: 1000, h: {} };
  const c = chain([{ b: 300_000, tao: -100, h: { 64: 1000 } }], start, RATE);
  const all = new Map(c.full(500_000 - 1).h).get(64) * (1 + RATE / (1 + RATE * 199_999));
  const again = earned([book([{ b: 300_000, tao: -100, h: { 64: 1000 } }, { b: 500_000, tao: 100, h: { 64: -all } }, { b: 900_000, tao: -10, h: { 64: 100 } }], RATE, start)], 64);
  near(again.by, 100 * RATE * 100_000, 1e-3);
  const a = book([{ b: 500_000, tao: -100, h: { 64: 1000 } }], RATE, start);
  const b = book([{ b: 700_000, tao: -100, h: { 64: 1000 } }], RATE, start);
  near(earned([a, b], 64).by, 1000 * RATE * 500_000 + 1000 * RATE * 300_000, 2e-3);
});

test("staking rewards: tokens nobody can explain are never called rewards", () => {
  const k = { looks: [], acts: [], fulls: [] };
  const at = (b, x) => ({ b, t: b * 12_000, x: 1, f: 0, h: x ? [[64, x]] : [] });
  const known = W.withRead(k, [], [at(999_000, 0), at(999_001, 100), at(HEAD, 160)], [{ b: 999_001, m: [[64, 100, 10]] }]);
  const { grown } = W.lotsOf(W.storyOf([known], px), W.beganWith([known]), (m, b) => W.heldAt(known, b - 1).get(m) ?? 0, () => 1, px);
  assert.ok(!W.earnedOf(grown.get(64), 160, HEAD * 12_000), "sent in, or not known: no reward either way");
  // since the last trade more came than any validator pays
  assert.equal(W.earnedOf({ b: 1, t: 0, x: 100, grown: 5 }, 160, 86_400_000), null);
  assert.equal(W.earnedOf({ b: 1, t: 0, x: 100, grown: 5 }, 80, 86_400_000), null);
  near(W.earnedOf({ b: 1, t: 0, x: 100, grown: 5 }, 100.4, 86_400_000), 5.4);
  assert.equal(W.earnedOf(undefined, 160, HEAD * 12_000), null);
});

test("a claim of Root's rewards is a gain, not TAO put in, and is counted as claimed", () => {
  const at = (b, free, root) => ({ b, t: b * 12_000, x: 1, f: free, h: [[0, free + root]] });
  const fulls = [at(400_000, 500, 0), at(400_001, 300, 200), at(799_999, 300, 200), at(800_000, 299.9985, 201.5), at(HEAD, 299.9985, 201.5)];
  const root = { b: 400_001, m: [[0, 200, 200]] };
  const claimed = W.withRead({ looks: [], fulls: [], acts: [] }, [], fulls, [root, { b: 800_000, m: [] }]);
  assert.deepEqual(W.storyOf([claimed], px).flows, []);
  near(W.claimedOf([claimed]), 1.5);
  // the same TAO sent to the wallet is no claim
  const sent = W.withRead({ looks: [], fulls: [], acts: [] }, [], [...fulls.slice(0, 3), at(800_000, 301.5, 200), at(HEAD, 301.5, 200)], [root, { b: 800_000, m: [] }]);
  assert.deepEqual(W.storyOf([sent], px).flows.map((f) => [f.b, f.n, f.tokens]), [[800_000, 0, 1.5]]);
  near(W.claimedOf([sent]), 0);
  // it had TAO on Root before what is known begins: what was claimed then is not known
  assert.equal(W.claimedOf([W.withRead({ looks: [], fulls: [], acts: [] }, [], fulls.slice(1), [])]), null);
});

test("what waits to be claimed on Root is asked for one wallet and read in TAO", () => {
  const [method, [name, arg]] = owedAsk(new Uint8Array(32).fill(1));
  assert.deepEqual([method, name, arg], ["state_call", "BetaBasketRuntimeApi_get_root_basket_owed", `0x${"01".repeat(32)}`]);
  near(owedTao("0x002f685900000000"), 1.5);
  assert.match(read("app/(swarm)/swarm/portfolio/_components/past.ts"), /if \(mine\) readOwed\(w\)/, "only for the member's own wallets, and nothing waits for it");
});
