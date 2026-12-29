// joinswarm.ai/crypto (Jesus, Dec 29, 2026: "for people that aren't interested in bittensor we should have a more general
// momentum indicator for looking at normal cryptos and also risk on/ risk off whether you should hold or trade them",
// "in a different section of it"): the rules of lib/hub/coins.ts, and what the page may say.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  CHECKS, COINS, COIN_PARTS, COIN_RANGES, HOLD_WORDS, MOODS, SIGNS, chartOfCoin, coinLogo, checksOf, closesOf, coinScore, coinsView, foldBars, heldFor, lineOf, litOf,
  momTone, momWord, moodOf, moodsOf, parseBars, parseDays, parseListing, signsOf, sortCoins, supplyOf, unitOf,
} from "../lib/hub/coins.ts";
import { DAY, HOUR, unpackShape } from "../lib/hub/subnetCandles.ts";
import { COIN_LOGOS, COIN_LOGO_DIR } from "../lib/hub/coinLogos.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const D = "app/(swarm)/swarm/crypto/";
const END = 20_815;
const raw = (c, end = END) => c.map((x, i) => ({ t: (end - c.length + 1 + i) * DAY, o: String(x), h: String(x * 1.25), l: String(x * 0.75), c: String(x), v: "5" }));
/** `n` closes, each `step` times the last, ending at `last`. */
const path = (n, step, last = 100) => Array.from({ length: n }, (_, i) => last * step ** (i - n + 1));

test("a coin's finished days: up to the day asked for, none missing, nothing from before a hole", () => {
  assert.deepEqual(parseDays(raw([1, 2, 3]), END), { end: END, bars: [[1, 1.25, 0.75, 1], [2, 2.5, 1.5, 2], [3, 3.75, 2.25, 3]] });
  // today's candle is still moving: left out
  assert.equal(parseDays(raw([1, 2, 3], END + 1), END).bars.length, 2);
  assert.throws(() => parseDays(raw([1, 2, 3], END - 1), END), /not there yet/);
  // a day nobody traded on was filled in from elsewhere: what is before it is left out
  const filled = raw([1, 2, 3, 4]);
  filled[1].v = "0.0";
  assert.deepEqual(parseDays(filled, END).bars.map((b) => b[3]), [3, 4]);
  const hole = raw([1, 2, 3, 4]);
  hole.splice(1, 1);
  assert.deepEqual(parseDays(hole, END).bars.map((b) => b[3]), [3, 4]);
  // the price now is today's; a day the reading lacks stands at the last one it has
  const d = parseDays(raw([1, 2]), END);
  assert.deepEqual(closesOf(d, END + 1, 5), [1, 2, 5]);
  assert.deepEqual(closesOf(d, END + 2, 5), [1, 2, 2, 5]);
  assert.deepEqual(closesOf(d, END + 1, null), [1, 2, 2]);
});

test("momentum: six checks of a coin's own price, up from five, down up to one", () => {
  assert.deepEqual(CHECKS.map((c) => c.label), ["20-day average", "50-day average", "200-day average", "Past 7 days", "Past 30 days", "Past 90 days"]);
  const up = checksOf(lineOf(path(300, 1.01)));
  assert.ok(up.every((x) => x > 0));
  assert.ok(Math.abs(up[3] - (1.01 ** 7 - 1)) < 1e-9);
  assert.ok(checksOf(lineOf(path(300, 0.99))).every((x) => x < 0));
  assert.equal(checksOf(lineOf(path(150, 1.01))), null, "too young for its 200-day average");
  assert.deepEqual([0, 1, 2, 4, 5, 6].map(momWord), ["Down", "Down", "Mixed", "Mixed", "Up", "Up"]);
  assert.deepEqual([1, 2, 5].map(momTone), ["risk", "mid", "good"]);
});

test("trade or hold: three readings worth 100, a reading nobody knows leaves the count, and an ugly chart is never a hold", () => {
  assert.equal(COIN_PARTS.reduce((a, p) => a + p.max, 0), 100);
  assert.deepEqual(COIN_PARTS.map((p) => p.key), ["high", "trend", "supply"]);
  const up = path(400, 1.0005);
  const whole = coinScore(lineOf(up), { out: 2e9, all: 2e9 });
  assert.equal(whole.verdict, "hold");
  assert.deepEqual(whole.parts.map((p) => p.w), ["At its high", "+5%", "100%"]);
  const bare = coinScore(lineOf(up), null);
  assert.deepEqual(bare.parts[2], { w: "Not known", level: null });
  assert.ok(bare.score > 60 && bare.parts.slice(0, 2).every((p) => p.level !== null));
  // everything else in its favor, but down more than 60% from its year's high (Jesus: "Really ugly charts should not be holds")
  const fell = [...path(200, 1, 300), ...path(200, 1, 100)];
  const ugly = coinScore(lineOf(fell), { out: 1e10, all: 1e10 });
  assert.ok(ugly.score < 60 && ugly.verdict !== "hold", String(ugly.score));
  assert.equal(coinScore(lineOf(path(120, 1)), null), null, "under 200 days there is no score");
  assert.deepEqual(HOLD_WORDS.hold, "Hold");
});

test("a coin's size and its daily swings take nothing off its score (Jesus, Dec 29, 2026)", () => {
  // the same chart and the same share out: a coin worth $2 billion and one worth $200
  const l = lineOf(path(400, 1.0005));
  assert.deepEqual(coinScore(l, { out: 2e9, all: 4e9 }), coinScore(l, { out: 2, all: 4 }));
  assert.ok(!/swing|size|market cap/i.test(COIN_PARTS.map((p) => p.label + p.rule).join()));
});

const line = (n, step, last) => lineOf(path(n, step, last));
const alts = (n, step) => Array.from({ length: n }, () => line(400, step));

test("the market: six signs, on from four, off up to two, and one that is not known leaves the count", () => {
  const on = { btc: line(400, 1.002), eth: line(400, 1.006), stocks: line(400, 1.004), gold: line(400, 1), alts: alts(20, 1.005) };
  const signs = signsOf(on);
  assert.equal(signs.length, SIGNS.length);
  assert.deepEqual(signs.map((x) => x.got), [1, 1, 1, 1, 1, 1]);
  assert.deepEqual([signs[0].w, signs[1].w], ["Up", "20 of 20"]);
  const off = { btc: line(400, 0.998), eth: line(400, 0.99), stocks: line(400, 0.997), gold: line(400, 1.001), alts: alts(20, 0.99) };
  assert.deepEqual(signsOf(off).map((x) => x.got), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual([4, 3.5, 2.5, 2].map(moodOf), ["on", "mixed", "mixed", "off"]);
  const noStocks = signsOf({ ...on, stocks: null });
  assert.deepEqual(noStocks.map((x) => x?.got ?? null), [1, 1, 1, 1, null, null]);
  assert.equal(litOf(noStocks), 6, "the four known ones, out of six");
  assert.equal(litOf([null, null]), 3);
  assert.deepEqual(Object.values(MOODS).map((m) => m.word), ["Risk on", "Mixed", "Risk off"]);
});

test("a mood does not turn back and forth on a day at the line: three days' average, and half a sign more to end it", () => {
  // the coins that beat Bitcoin come and go every other day; everything else holds at three signs
  const flip = (n) => lineOf(path(400, 1.002).map((x, i) => (i % 2 ? x * 1.0001 : x)).map((x, i, a) => (i > n ? a[i] * 1 : x)));
  const m = { btc: flip(0), eth: line(400, 1.006), stocks: null, gold: null, alts: alts(20, 1.005) };
  const moods = moodsOf(m, 100);
  assert.equal(moods.length, 100);
  assert.ok(new Set(moods).size === 1 && moods[0] === "on");
  assert.equal(heldFor(moods), 100);
  assert.equal(heldFor(["on", "off", "off"]), 2);
});

const days = (c) => parseDays(raw(c), END);
const view = (over = {}) => coinsView({
  at: (END + 1) * DAY + 9 * HOUR,
  reads: COINS.slice(0, 12).map((coin, i) => ({ coin, days: days(path(coin.s === "BTC" || coin.s === "ETH" ? 565 : 455, 1 + i / 5000, 50)), px: 51, prev: 50, supply: { out: 1e9 * (12 - i), all: null } })),
  stocks: days(path(565, 1.001)), gold: days(path(565, 1)), ...over,
});

test("the page's data: a row a coin, a year of moods with Bitcoin's candles over the same days, small enough to send", () => {
  const v = view();
  assert.equal(v.rows.length, 12);
  assert.equal(v.moods.length, 365);
  assert.equal(v.btc.length, 365);
  assert.equal(v.btc[364][0], (END + 1) * DAY, "today last");
  assert.equal(v.btc[364][4], 51);
  assert.match(v.moods, /^[omf]+$/);
  assert.ok(Math.abs(v.rows[0].px / v.rows[0].was[0] - 1.02) < 1e-9);
  assert.equal(unpackShape(v.rows[0].shape, v.at).length > 20, true);
  assert.equal(v.rows[0].before, 0, "a week ago nothing was over its average: a flat price");
  assert.ok(JSON.stringify(v).length < 40_000);
  assert.equal(view({ reads: [] }), null);
  // a coin whose perp is of 1,000: dollars a coin
  const k = COINS.find((c) => c.s === "SHIB");
  assert.deepEqual([k.perp, unitOf(k.perp)], ["kSHIB", 1000]);
  const shib = view({ reads: [...COINS.slice(0, 10), k].map((coin) => ({ coin, days: days(path(565, 1, 0.003)), px: 0.003, prev: 0.003, supply: { out: 5.89e14, all: 5.89e14 } })) }).rows.at(-1);
  assert.ok(Math.abs(shib.px - 0.000003) < 1e-12);
  assert.equal(shib.out, 5.89e14);
  assert.equal(shib.score.parts[2].w, "100%");
});

test("the rows in the order asked for: the largest, the most checks on, the highest score", () => {
  const v = view();
  assert.deepEqual(sortCoins(v.rows, "size").map((r) => r.s), COINS.slice(0, 12).map((c) => c.s));
  const by = sortCoins(v.rows, "score").map((r) => r.score.score);
  assert.deepEqual(by, [...by].sort((a, b) => b - a));
  const mom = sortCoins(v.rows, "mom").map((r) => r.mom.filter((x) => x > 0).length);
  assert.deepEqual(mom, [...mom].sort((a, b) => b - a));
  assert.deepEqual(sortCoins(v.rows.map((r) => ({ ...r, out: null })), "size").map((r) => r.s), v.rows.map((r) => r.s), "no market caps: as they are listed");
});

test("one coin's chart: every range in its own candles, in dollars a coin, and no range it cannot fill", () => {
  const now = (END + 1) * DAY;
  const bars = parseBars(raw(path(800, 1.001, 2000)), 1000);
  assert.ok(Math.abs(bars.at(-1)[4] - 2) < 1e-9);
  assert.ok(Math.abs(bars.at(-1)[5] - 10_000) < 1e-6, "what was traded, in dollars");
  const c = chartOfCoin(bars, [], now);
  assert.deepEqual(COIN_RANGES.map((r) => r.key), ["7d", "30d", "90d", "1y", "all"]);
  assert.deepEqual([c["7d"], c["30d"]], [[], []]);
  assert.equal(c["90d"].length, 90);
  assert.ok(c["1y"].length >= 121 && c["1y"].length <= 122);
  // weeks begin on Monday
  for (const k of c.all) assert.equal(new Date(k[0]).getUTCDay(), 1);
  const [t, o, h, l, close, v] = foldBars([[0, 1, 3, 1, 2, 10], [HOUR, 2, 5, 0.5, 4, 5]], 4 * HOUR, 0)[0];
  assert.deepEqual([t, o, h, l, close, v], [0, 1, 5, 0.5, 4, 15]);
});

test("how many coins are out: CoinMarketCap's, by ticker and price; the committed reading has every coin of the list or says nothing", () => {
  const row = (symbol, price, circulating_supply, total_supply, max_supply) => ({ symbol, circulating_supply, total_supply, max_supply, quote: { USD: { price } } });
  const all = COINS.map((c) => row(c.s, 2, 100, 150, null));
  const list = parseListing({ data: [row("BTC", 50_000, 20, 20, 21), row("BTC", 0.01, 9e9, 9e9, null), ...all] });
  assert.deepEqual(list.BTC, { px: 50_000, out: 20, all: 21 });
  assert.deepEqual(list.ETH, { px: 2, out: 100, all: 150 });
  assert.deepEqual(supplyOf(list, "BTC", 48_000), { out: 20, all: 21 });
  assert.equal(supplyOf(list, "BTC", 0.01), null, "another coin of the same name");
  assert.equal(supplyOf(null, "BTC", 1), null);
  assert.throws(() => parseListing({ data: [row("BTC", 1, 1, 1, 1)] }), /only 1/);
  assert.throws(() => parseListing({ status: {} }), /no list/);
  const seed = JSON.parse(read("lib/hub/coinSupplySeed.json"));
  assert.match(seed.at, /^2026-12-\d\d$/);
  for (const [s, x] of Object.entries(seed.list)) {
    assert.ok(COINS.some((c) => c.s === s), s);
    assert.ok(x.out > 1e6 && (x.all === null || x.all > x.out * 0.99), s);
  }
  assert.ok(Object.keys(seed.list).length >= 36);
});

test("every coin has a logo of ours", () => {
  for (const c of COINS) {
    assert.ok(COIN_LOGOS.has(c.perp) && existsSync(new URL(`../public${coinLogo(c.perp)}`, import.meta.url)), c.s);
    assert.equal(coinLogo(c.perp), `${COIN_LOGO_DIR}/${c.perp}.webp`);
  }
  assert.equal(new Set(COINS.map((c) => c.s)).size, COINS.length);
});

test("the page is for members, in its own place, and promises nothing", () => {
  assert.ok(!/sources|lib\/hub\/coins/.test(read(`${D}page.tsx`)), "nothing of it on the page everyone can open");
  assert.match(read("app/(swarm)/swarm/api/hub/coin/[s]/route.ts"), /if \(!isMember\(request\)\) return Response\.json\(\{ error: "members only" \}, \{ status: 403/);
  assert.match(read("lib/hub/sources-coins.ts"), /^import "server-only";/);
  const words = ["_views/Crypto.tsx", "_components/Market.tsx", "_components/CoinList.tsx", "_components/CoinCard.tsx", "page.tsx"].map((f) => read(D + f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")).join("\n")
    + SIGNS.map((s) => s.rule).join() + COIN_PARTS.map((p) => p.rule).join();
  assert.ok(!/fear|greed|guarantee|undervalued|will (rise|grow|go up)|[\u2013\u2014]/i.test(words));
  assert.match(words, /It says what the market is doing now, not what it does next\./);
  // tried on past prices, the signs said nothing about the next month: written down where the next change would be made
  assert.match(read("design-lab/landing/HUB-NOTES.md"), /## Dec 29, 2026: Crypto\n/);
});
