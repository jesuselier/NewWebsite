// The members' Portfolio (Dec 28, 2026): what a wallet was worth, what the prices made of it, when its past is read, and
// what is news about it. node --test tests/hub-bags.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as B from "../lib/hub/bags.ts";
import { signedOf } from "../lib/hub/myWallet.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const near = (a, b, by = 1e-9) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const H = 3_600_000;
const D = 24 * H;
const DIR = "app/(swarm)/swarm/portfolio/";

test("holdings: TAO staked and not are one, wallets add up, and between two readings it goes in a straight line", () => {
  assert.deepEqual(B.holdingsOf(2, [[0, 3], [64, 10]]), [[0, 5], [64, 10]]);
  assert.deepEqual(B.holdingsOf(0, [[64, 10]]), [[64, 10]]);
  assert.deepEqual([...B.addUp([[[0, 1], [64, 2]], [[64, 3], [4, 1]]])], [[0, 1], [64, 5], [4, 1]]);
  const r = [{ t: 0, x: 1, h: [[0, 10]] }, { t: 100, x: 2, h: [[0, 0], [64, 20]] }];
  assert.deepEqual(B.heldAt(r, 25), [[0, 7.5], [64, 5]]);
  assert.deepEqual(B.heldAt(r, -5), [[0, 10]], "before the first reading: the first");
  assert.deepEqual(B.heldAt(r, 500), [[0, 0], [64, 20]], "after the last: the last");
  assert.deepEqual(B.heldAt([], 5), []);
});

test("a gain is the prices' alone: tokens added, sent or earned are counted on their own", () => {
  // 10 tokens at $1, then $2; 10 more come in at $2; then $3
  const w = B.worthOver([0, 1, 2, 3], [new Map([[64, 10]]), new Map([[64, 10]]), new Map([[64, 20]]), new Map([[64, 20]])], (_, i) => [1, 2, 2, 3][i]);
  assert.deepEqual(w.worth, [10, 20, 40, 60]);
  assert.deepEqual(w.made, [0, 10, 10, 30]);
  assert.equal(w.gain, 30);
  assert.equal(w.moved, 20);
  near(w.by, 2, 1e-12); // the price tripled, whatever was added on the way
  near(w.each.get(64).gain, 30);
  near(w.each.get(64).by, 2, 1e-12);
  // sold before it fell: no loss
  const s = B.worthOver([0, 1, 2], [new Map([[64, 10]]), new Map([[0, 10]]), new Map([[0, 10]])], (n, i) => (n === 0 ? 1 : [1, 1, 0.1][i]));
  near(s.gain, 0);
  near(s.moved, 0);
  // the parts are the whole, whatever moves
  const g = B.gridOf(0, 7 * D, 4 * H);
  const held = g.map((_, i) => new Map([[0, 5 + i], [64, 100 - i], [4, i > 20 ? 7 : 0]]));
  const px = (n, i) => 1 + n / 100 + Math.sin(i * (n + 1)) / 3;
  const all = B.worthOver(g, held, px);
  near([...all.each.values()].reduce((a, e) => a + e.gain, 0), all.gain, 1e-9);
  near(all.worth[0] + all.gain + all.moved, all.worth.at(-1), 1e-9);
  // a price nobody has is no loss, and nothing held is no percentage
  assert.equal(B.worthOver([0, 1], [new Map([[9, 5]]), new Map([[9, 5]])], () => null).gain, 0);
  assert.equal(B.worthOver([0, 1], [new Map(), new Map()], () => 1).by, null);
});

test("the past is read at as few moments as it takes, and a trade is found to one step of the chart", () => {
  const px = () => 1;
  const now = 90 * D;
  // a wallet that never signed anything and holds the same: its start and its end say it all
  const run = (truth, step, from = 0) => {
    let readings = [truth(now)];
    let n = 0;
    for (let next = B.nextReads(readings, from, now, step, px); next.length && n < 200; next = B.nextReads(readings, from, now, step, px)) {
      readings = [...readings, truth(next[0])].sort((a, b) => a.t - b.t);
      n++;
    }
    return { readings, n };
  };
  const quiet = run((t) => ({ t, x: 4, h: [[64, 100]] }), D);
  assert.equal(quiet.n, 1);
  // staking rewards of 1% over the range are no trade
  assert.equal(run((t) => ({ t, x: 4, h: [[64, 100 + t / now]] }), D).n, 1);
  // one trade on day 31: known to a day, in few reads
  const once = run((t) => ({ t, x: t < 31 * D ? 4 : 5, h: t < 31 * D ? [[0, 100]] : [[64, 100]] }), D);
  assert.ok(once.n <= 12, `${once.n} reads`);
  const i = once.readings.findIndex((r) => r.h[0][0] === 64);
  assert.ok(once.readings[i].t - once.readings[i - 1].t <= 1.1 * D && once.readings[i - 1].t < 31 * D && once.readings[i].t >= 31 * D);
  // one that signs all the time without trading is looked at eight times or so, not at every step
  assert.ok(run((t) => ({ t, x: Math.floor(t / H), h: [[64, 100]] }), D).n <= 16);
  // sold, and bought back: the holdings look the same, but it signed
  const back = run((t) => ({ t, x: t < 20 * D ? 1 : t < 50 * D ? 2 : 3, h: t >= 20 * D && t < 50 * D ? [[0, 100]] : [[64, 100]] }), D);
  assert.ok(back.readings.some((r) => r.h[0][0] === 0), "found");
});

test("the chart's moments and prices: the clock's own steps, the open of a candle, else the last close", () => {
  const g = B.gridOf(1.5 * H, 5.2 * H, H);
  assert.deepEqual(g.map((t) => t / H), [1.5, 2, 3, 4, 5, 5.2]);
  assert.deepEqual(B.gridOf(0, 5.01 * H, H).map((t) => t / H), [0, 1, 2, 3, 4, 5.01], "no two moments on top of each other at the end");
  const c = [[2 * H, 10, 12, 9, 11, 1], [4 * H, 20, 22, 19, 21, 1]];
  assert.equal(B.priceFrom(c, H, 2 * H), 10);
  assert.equal(B.priceFrom(c, H, 3 * H), 11, "an hour without a trade keeps the last price");
  assert.equal(B.priceFrom(c, H, 4.5 * H), 20);
  assert.equal(B.priceFrom(c, H, 9 * H), 21);
  assert.equal(B.priceFrom(c, H, 0), 10);
  assert.equal(B.priceFrom([], H, 0), null);
  for (const r of B.BAG_RANGES) assert.equal(B.gridOf(0, r.span, r.step).length, r.span / r.step + 1, r.key);
  const bw = B.bestWorst([0, 12 * H, D, 2 * D], [0, 5, 3, 13], D);
  assert.deepEqual(bw, { best: { t: D, by: 10 }, worst: { t: 0, by: 3 } });
  assert.equal(B.bestWorst([0, H], [0, 5], D), null, "one day has no best and worst");
});

test("the alerts: only what is held, major moves alone, each once, the newest first", () => {
  const now = 100 * D + 5 * H;
  const row = (n, was, tone = "good") => ({ r: { n, was: { usd: [was] }, marks: [null, null, null, null, null, { tone }] }, usd: 1 });
  const W = "5HfzhnLuzVkKgCJNLshTpLpU2icAJrWtA9kYfsyJEBAm7NDv";
  const news = B.newsOf({
    ns: new Set([0, 64, 4]),
    rows: [row(64, 0.8), row(4, 0.95, "risk"), row(51, 0.1)],
    moves: [{ netuid: 64, at: now - 3 * H, ch: 0.07, on: false }, { netuid: 4, at: now - H, ch: -0.06, on: true }, { netuid: 51, at: now, ch: 0.5, on: true }, { netuid: 64, at: now - 2 * D, ch: 0.07, on: false }],
    whales: [{ move: [W, 64, 1], usd: -250_000 }, { move: [W, 51, 1], usd: 900_000 }, { move: [W, 4, 1], usd: 20_000 }],
    who: { [W]: { kind: "team" } },
    tao: { now: 94, was: 100 },
    now,
  });
  assert.deepEqual(news.map((x) => [x.is, x.n]), [["hour", 4], ["hour", 64], ["day", 0], ["day", 64], ["whale", 64], ["risk", 4]]);
  assert.equal(news[4].team, true);
  assert.equal(new Set(news.map((x) => x.key)).size, news.length);
  // the same thing an hour later is the same alert; the next day it is a new one
  const day = (at) => B.newsOf({ ns: new Set([0]), rows: [], moves: [], whales: [], who: {}, tao: { now: 94, was: 100 }, now: at })[0].key;
  assert.equal(day(now), day(now + H));
  assert.notEqual(day(now), day(now + D));
  assert.deepEqual(B.newsOf({ ns: new Set([0]), rows: [], moves: [], whales: [], who: {}, tao: { now: null, was: 100 }, now }), []);
});

test("a wallet's count of signed things, as the chain keeps it", () => {
  assert.equal(signedOf("0x05010000" + "00".repeat(76)), 261);
  assert.equal(signedOf(null), 0);
});

test("the addresses and amounts stay in the browser: none of the page's files can send them to a route of ours", () => {
  for (const f of readdirSync(new URL(`${DIR}_components/`, root))) {
    const src = read(`${DIR}_components/${f}`);
    assert.ok(!/(\/api\/|searchParams|URLSearchParams|sendBeacon|history\.(?:push|replace)State)/.test(src), f);
    const asks = [...src.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]);
    assert.deepEqual(asks, f === "past.ts" ? ["ARCHIVE_HTTP"] : [], f);
  }
  const past = read(`${DIR}_components/past.ts`);
  assert.match(past, /const MOST = 40;\nconst AT_ONCE = 3;/, "the public node is asked gently");
  assert.match(read("lib/hub/burnsLive.ts"), /export const ARCHIVE_HTTP = "https:\/\/archive\.chain\.opentensor\.ai:443";/);
  // the page everyone else gets shows nothing but the door
  assert.match(read(`${DIR}page.tsx`), /<MembersPage title="Portfolio" here="portfolio"/);
  assert.ok(!/PortfolioView|_components/.test(read(`${DIR}page.tsx`).replace(/^\s*\/\/.*$/gm, "")));
});
