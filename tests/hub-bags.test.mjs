// The members' Portfolio (Dec 28, 2026): what a wallet was worth, what the prices made of it, when its past is read, and
// what is news about it. node --test tests/hub-bags.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { register } from "node:module";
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

test("a gain is what the worth did apart from what was put in: prices, rewards and what a trade cost; without the trades, the prices alone", () => {
  // 10 tokens at $1, then $2; 10 more are bought at $2; then $3
  const held = [new Map([[64, 10]]), new Map([[64, 10]]), new Map([[64, 20]]), new Map([[64, 20]])];
  const w = B.worthOver([0, 1, 2, 3], held, (_, i) => [1, 2, 2, 3][i]);
  assert.deepEqual(w.worth, [10, 20, 40, 60]);
  assert.deepEqual(w.made, [0, 10, 10, 30]);
  assert.equal(w.gain, 30);
  assert.equal(w.moved, 20);
  near(w.by, 1, 1e-12); // 30 made of the 30 that went into it
  // a wallet with a crumb that fell to a tenth, filled and then up: a gain never has a loss beside it
  const crumb = B.worthOver([0, 1, 2], [new Map([[64, 1]]), new Map([[64, 1], [0, 1000]]), new Map([[64, 1], [0, 1000]])], (n, i) => (n === 0 ? [1, 1, 1.1][i] : [1, 0.1, 0.1][i]), [new Map([[0, 1000]]), new Map()]);
  assert.ok(crumb.gain > 0 && crumb.by > 0);
  near(crumb.by, crumb.gain / 1001, 1e-12);
  near(w.each.get(64).gain, 30);
  near(w.each.get(64).by, 1, 1e-12); // 30 made of the 10 it began with and the 20 put in
  // the same with the trade known: they were paid 21, so one was lost to the trade
  const put = [new Map(), new Map([[64, 21]]), new Map()];
  const k = B.worthOver([0, 1, 2, 3], held, (_, i) => [1, 2, 2, 3][i], put);
  assert.deepEqual([k.gain, k.moved], [29, 21]);
  // a staking reward is a gain: one token more, and nothing was put in
  near(B.worthOver([0, 1], [new Map([[64, 100]]), new Map([[64, 101]])], () => 2, [new Map()]).gain, 2);
  near(B.worthOver([0, 1], [new Map([[64, 100]]), new Map([[64, 101]])], () => 2, [null]).gain, 0, 1e-9);
  // TAO sent in is not
  const sent = B.worthOver([0, 1], [new Map([[0, 5]]), new Map([[0, 15]])], () => 200, [new Map([[0, 2000]])]);
  assert.deepEqual([sent.gain, sent.moved], [0, 2000]);
  // sold before it fell: no loss
  const s = B.worthOver([0, 1, 2], [new Map([[64, 10]]), new Map([[0, 10]]), new Map([[0, 10]])], (n, i) => (n === 0 ? 1 : [1, 1, 0.1][i]), [new Map([[64, -10], [0, 10]]), new Map()]);
  near(s.gain, 0);
  near(s.moved, 0);
  // the parts are the whole, whatever moves
  const g = B.gridOf(0, 7 * D, 4 * H);
  const many = g.map((_, i) => new Map([[0, 5 + i], [64, 100 - i], [4, i > 20 ? 7 : 0]]));
  const px = (n, i) => 1 + n / 100 + Math.sin(i * (n + 1)) / 3;
  for (const said of [[], g.map((_, i) => (i % 3 ? new Map([[64, i / 7], [0, -1]]) : null))]) {
    const all = B.worthOver(g, many, px, said);
    near([...all.each.values()].reduce((a, e) => a + e.gain, 0), all.gain, 1e-9);
    near(all.worth[0] + all.gain + all.moved, all.worth.at(-1), 1e-9);
  }
  // a price nobody has is no loss, and nothing held is no percentage
  assert.equal(B.worthOver([0, 1], [new Map([[9, 5]]), new Map([[9, 5]])], () => null).gain, 0);
  assert.equal(B.worthOver([0, 1], [new Map(), new Map()], () => 1).by, null);
});

test("bought and sold again between two moments of the chart: what that made counts, and is the same however far apart they are", () => {
  // 100 TAO; 10 of it into subnet 64 at hour 1, back as 12 at hour 3, and 5 into it at hour 9, worth 6 at the end
  const deeds = [[1, 64, 10, -10], [3, 64, -12, 12], [9, 64, 5, -5]];
  const had = (t) => new Map(t < 1 ? [[0, 100]] : t < 3 ? [[0, 90], [64, 100]] : t < 9 ? [[0, 102]] : [[0, 97], [64, 50]]);
  const px = (n, t) => (n === 0 ? 1 : t < 9 ? 0.1 + 0.01 * t : 0.12);
  const over = (grid) => B.worthOver(grid, grid.map(had), (n, i) => px(n, grid[i]), grid.slice(1).map((t, i) => {
    const m = new Map();
    for (const [at, n, by, tao] of deeds) if (at > grid[i] && at <= t) m.set(n, (m.get(n) ?? 0) + by).set(0, (m.get(0) ?? 0) + tao);
    return m;
  }));
  for (const grid of [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [0, 4, 8, 10], [0, 5, 10], [0, 10]]) {
    const w = over(grid);
    near(w.gain, 3, 1e-9);
    near(w.each.get(64).gain, 3, 1e-9);
    near(w.gain, w.worth[w.worth.length - 1] - w.worth[0], 1e-9);
    near(w.moved, 0, 1e-9);
  }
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
  // between two of them, for what a trade was worth in dollars
  assert.equal(B.priceIn(c, H, 2.5 * H), 10.5);
  assert.equal(B.priceIn(c, H, 3.5 * H), 11);
  assert.equal(B.priceIn(c, H, H), null);
  for (const r of B.BAG_RANGES) assert.equal(B.gridOf(0, r.span, r.step).length, r.span / r.step + 1, r.key);
  const bw = B.bestWorst([0, 12 * H, D, 2 * D], { made: [0, 5, 3, 13], worth: [9, 9, 9, 9] }, D);
  assert.deepEqual(bw, { best: { t: D, by: 10 }, worst: { t: 0, by: 3 } });
  assert.equal(B.bestWorst([0, H], { made: [0, 5], worth: [9, 9] }, D), null, "one day has no best and worst");
  assert.deepEqual(B.bestWorst([0, D, 2 * D, 3 * D, 4 * D], { made: [0, 0, 5, 7, 7], worth: [0, 0, 9, 9, 9] }, D), { best: { t: D, by: 5 }, worst: { t: 3 * D, by: 0 } }, "nor is a day before anything was held one");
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
  // a big subnet's whales are told of from 1,000 TAO, whatever $100,000 is in TAO
  const of = (pool, tao) => B.newsOf({ ns: new Set([51]), rows: [{ r: { n: 51, pool, was: { usd: [1] }, marks: [] }, usd: 1 }], moves: [], whales: [{ move: [W, 51, -1], usd: -tao * 146 }], who: {}, tao: { now: 146, was: 146 }, now }).length;
  assert.deepEqual([of(186_683, 990), of(186_683, 1_000), of(20_000, 700), of(20_000, 500)], [0, 1, 1, 0]);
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
  // the public node is asked gently: few blocks at a time, a rest when it says no, and only while the page is looked at
  assert.match(past, /const LANES = 14;\nconst BURST = 250;\nconst EACH_SECOND = 2;/, "under its 370 requests a minute");
  assert.match(past, /const REST_MS = \[1_000, 3_000, 8_000, 15_000\] as const;/);
  // one page of the member's reads at a time, and the others show what it finds
  assert.match(past, /navigator\.locks\.request\("swarm-bags", run\)/);
  assert.match(past, /addEventListener\("storage", other\)/);
  assert.match(past, /while \(document\.visibilityState === "visible"\)/);
  assert.match(read("lib/hub/burnsLive.ts"), /export const ARCHIVE_HTTP = "https:\/\/archive\.chain\.opentensor\.ai:443";/);
  // the page everyone else gets shows nothing but the door
  assert.match(read(`${DIR}page.tsx`), /<MembersPage title="Portfolio" here="portfolio"/);
  assert.ok(!/PortfolioView|_components/.test(read(`${DIR}page.tsx`).replace(/^\s*\/\/.*$/gm, "")));
});

test("a wallet taken out leaves nothing behind: neither its address nor its trades, the last one too (Dec 31, 2026)", async () => {
  const had = globalThis.localStorage;
  const [a, b] = ["5GZJzCoZ6PcWjDtGp6gKSh7rHgpMxWgd6vHMq8rUq6eKSsBs", "5EYCAe5jLQhn6ofDSwHx3AZmsZPVFHnKpstqap4vqwDWtp7s"];
  const kept = new Map([["swarm-bags", JSON.stringify([a, b])], ["swarm-bags-now", JSON.stringify({ [a]: [1], [b]: [2] })], ["swarm-bags-acts", JSON.stringify({ [a]: { looks: [] }, [b]: { looks: [] } })], ["swarm-watch", "[64]"]]);
  Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, String(v)), removeItem: (k) => void kept.delete(k) } });
  try {
    register("./hub-node-hooks.mjs", import.meta.url);
    const { myWallets, toggleWallet } = await import("../app/(swarm)/swarm/portfolio/_components/store.ts");
    assert.deepEqual(myWallets(), [a, b]);
    toggleWallet(a);
    assert.ok(![...kept.values()].join().includes(a));
    assert.deepEqual([JSON.parse(kept.get("swarm-bags-now")), Object.keys(JSON.parse(kept.get("swarm-bags-acts")))], [{ [b]: [2] }, [b]], "the other one keeps its past");
    toggleWallet(b);
    assert.ok(![...kept.values()].join().includes(b));
    assert.deepEqual([...kept.keys()], ["swarm-bags", "swarm-watch"]);
    // put in again, nothing is touched
    toggleWallet(a);
    assert.deepEqual(myWallets(), [a]);
  } finally {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: had });
  }
  assert.match(read(`${DIR}_components/past.ts`), /import \{ BOOK_KEY, NOW_KEY, myWallets \} from "\.\/store";/);
});

test("a wallet whose first reading did not come is read at the next short question, and its best days are the chain's own (Dec 31, 2026)", () => {
  assert.match(read(`${DIR}_components/past.ts`), /got\[i\] && \(bad\.has\(w\) \|\| \(seen\.has\(w\) && seen\.get\(w\) !== mark\(got\[i\]\)\)\)/);
  for (const f of ["Portfolio.tsx", "Tiles.tsx"]) {
    const src = read(`${DIR}_components/${f}`);
    assert.match(src, /The chain didn&rsquo;t answer\. Trying again\./);
    assert.doesNotMatch(src, /two minutes/);
  }
  // a day begins at 00:00 UTC, the evening before in New York
  assert.match(read(`${DIR}_components/Portfolio.tsx`), /const dayOf = \(t: number\) => \(range === "1d" \? etClock\(t\) : utcDay\(t\)\);/);
});

test("a hundred crumbs do not keep the page waiting: only what is worth something needs its own chart", () => {
  const px = (n) => (n === 0 ? 1 : 0.005);
  const many = new Map([[0, 5], ...Array.from({ length: 100 }, (_, i) => [i + 1, i < 30 ? 0.5 : 400])]);
  const crumbs = B.crumbsOf([new Map([[0, 5], [7, 900]]), many], px);
  assert.equal(crumbs.size, 29, "0.0025 TAO each of a wallet of 145");
  assert.ok(!crumbs.has(7), "once worth 4.5 TAO");
  assert.equal(B.crumbsOf([new Map([[1, 1], [2, 1]])], px).size, 0, "a small wallet's coins all count");
  assert.doesNotMatch(readFileSync("app/(swarm)/swarm/portfolio/_components/useBags.ts", "utf8"), /slice\(0, 60\)/);
});

test("the card at a circle on the chart: one coin's buys or its sells, at the price they came to, and no gain that is not known", () => {
  const buy = (n, t, tokens, worth, gain) => ({ n, buy: true, t, tokens, worth, gain: null, up: gain === null ? null : { gain, cost: worth } });
  const sell = (n, t, tokens, worth, gain) => ({ n, buy: false, t, tokens, worth, gain, up: null });
  const said = (on) => ((r) => [r.last.n, r.last.t, r.times, r.price, r.gain, r.by])(B.atMark(on));
  assert.deepEqual(said([buy(4, 1, 100, 200, 50)]), [4, 1, 1, 2, 50, 0.25]);
  // the sale made 20 on what had cost 180
  assert.deepEqual(said([sell(4, 1, 100, 200, 20)]), [4, 1, 1, 2, 20, 20 / 180]);
  // three buys of one coin: 60 tokens for 90
  assert.deepEqual(said([buy(4, 1, 10, 10, 1), buy(4, 3, 20, 20, 2), buy(4, 2, 30, 60, 6)]), [4, 3, 3, 1.5, 9, 0.1]);
  // one of them unknown: no gain is said of both
  assert.deepEqual(said([sell(4, 1, 10, 10, null), sell(4, 3, 10, 20, 2)]), [4, 3, 2, 1.5, null, null]);
  assert.deepEqual(said([{ ...buy(4, 1, 10, 10, 1), worth: null }]), [4, 1, 1, null, 1, 0.1]);
});

test("a wallet being read puts its chart together out of blocks, and nothing waits for them", () => {
  const blocks = read(`${DIR}_components/Blocks.tsx`);
  const css = read(`${DIR}_components/worth.css`);
  // the line and its numbers are there first: the blocks lie behind them, and no finger or mouse meets them
  assert.match(read(`${DIR}_components/WorthChart.tsx`), /<Blocks up=\{up\} line=\{[^\n]+\n\s*<svg /);
  assert.match(css, /\.pf-blocks \{[^}]*pointer-events: none/);
  assert.match(read(`${DIR}_components/WorthNow.tsx`), /<div className="pf-read"><Blocks part=\{past\.busy \?\? 0\} \/>/);
  assert.match(read(`${DIR}_components/Portfolio.tsx`), /<div className="pf-read"><Blocks \/>/, "from the page's first moment");
  // a wallet that needed no reading shows at once, and who wants no motion has the bar
  assert.ok(blocks.includes("if (shaping) return null;"));
  assert.ok(blocks.includes('matchMedia("(prefers-reduced-motion: reduce)")'));
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.pf-blocks \{ display: none; \}[^\n]*\.pf-read i \{ display: block; \}/);
  // it says how far the reading is, and never looks like numbers before there are any
  assert.ok(!/fetch\(|localStorage|setTimeout|setInterval/.test(blocks));
});

test("a chart that stood is never taken away again while the trades come in, and nothing under it moves", () => {
  const bags = read(`${DIR}_components/useBags.ts`);
  // a coin sold in between turns up with the trades, and its prices take a moment
  assert.match(bags, /if \(line && loaded && stood !== mine\) setStood\(mine\);\n\s*const drawn = line && \(loaded \|\| stood === mine\);/);
  assert.match(bags, /const mine = `\$\{range\} \$\{unit\} \$\{wallets\.join\(\)\}`;/);
  // what it made is said only once every price is there
  assert.match(bags, /const sure = line && loaded && past\.busy === null;/);
  assert.match(read(`${DIR}_components/Portfolio.tsx`), /\{sure \|\| !wallets\.length \? null : <Nums n=\{3 \+ \(open\.of \? 0 : 1\) - \(extra\.any \? 1 : 0\)\} \/>\}/);
  assert.match(read(`${DIR}_components/WorthNow.tsx`), /<WorthChart b=\{b\} finding=\{!sure\}/);
  assert.match(read(`${DIR}_components/WorthChart.tsx`), /\{marks\.length \|\| finding \? <TradeKey off=\{!marks\.length\} \/> : null\}/);
});
