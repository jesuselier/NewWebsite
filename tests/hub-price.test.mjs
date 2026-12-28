// The free price page (joinswarm.ai/, Dec 28, 2026; Jesus: "just have the page be a general Bittensor price watch",
// "I'd want the Bittensor price watch to look like the gamma, burn pages", "Track AI Crypto market cap as a whole /
// Against other narratives maybe"): its numbers, its art's candles, and what it may say.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import * as A from "../lib/hub/charts/priceArt.ts";
import { NARRATIVES, NARR_SPANS, narrRows, parseNarr } from "../lib/hub/narratives.ts";
import { withLive } from "../lib/hub/subnetCandles.ts";
import { TAO_RANGES, capOf, dayRange, dollars, joinBars, priceAgo, taoCharts, withBars } from "../lib/hub/taoPrice.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const P = "app/(swarm)/swarm/price/";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 1);

test("candles: joined on the clock, the open and close of what is inside, a hole left as a hole", () => {
  const h = (i, o, hi, lo, c, v = 1) => [T0 + i * HOUR, o, hi, lo, c, v];
  const bars = [h(0, 10, 12, 9, 11), h(1, 11, 15, 11, 14), h(2, 14, 14, 8, 9), h(3, 9, 10, 9, 10), h(8, 20, 21, 19, 20)];
  const four = joinBars(bars, 4 * HOUR, 0);
  assert.deepEqual(four.map((b) => b.slice(0, 5)), [[T0, 10, 15, 8, 10], [T0 + 8 * HOUR, 20, 21, 19, 20]]);
  assert.deepEqual(joinBars([], HOUR, 0), []);
});

test("the ranges: 24 hours to everything, each drawn only with enough of it", () => {
  assert.deepEqual(TAO_RANGES.map((r) => r.label), ["24 hours", "7 days", "30 days", "90 days", "1 year", "All"]);
  const now = T0 + 95 * DAY;
  const hours = Array.from({ length: 95 * 24 }, (_, i) => [T0 + i * HOUR, 100, 101, 99, 100, null]);
  const days = Array.from({ length: 95 }, (_, i) => [T0 + i * DAY, 100, 101, 99, 100, null]);
  const c = taoCharts(hours, days, now);
  for (const k of ["1d", "7d", "30d", "90d"]) assert.ok(c[k].length >= 12 && c[k].length <= 200, `${k}: ${c[k].length}`);
  for (const r of TAO_RANGES) for (const b of c[r.key] ?? []) assert.ok(b[2] >= Math.max(b[1], b[4]) && b[3] <= Math.min(b[1], b[4]), r.key);
  assert.equal(taoCharts([], [], now)["30d"], null);
});

test("the open candle follows the price: its own high and low, a new one when its time comes, never an old one", () => {
  const c = [[T0, 10, 11, 9, 10, 5], [T0 + HOUR, 10, 12, 10, 11, 5]];
  assert.deepEqual(withLive(c, HOUR, T0 + HOUR + 60_000, 13).at(-1), [T0 + HOUR, 10, 13, 10, 13, 5]);
  assert.deepEqual(withLive(c, HOUR, T0 + 2 * HOUR + 5, 8).at(-1), [T0 + 2 * HOUR, 11, 11, 8, 8, null]);
  assert.equal(withLive(c, HOUR, T0 + 5 * HOUR, 8), c, "hours missing: nothing made up");
  assert.equal(withLive(c, HOUR, T0 + 60_000, 8), c);
  assert.equal(withLive(c, HOUR, T0 + HOUR, null), c);
  assert.equal(withLive(null, HOUR, T0, 8), null);
  assert.deepEqual(c[1], [T0 + HOUR, 10, 12, 10, 11, 5], "the page's own candles are not written to");
});

test("a page made a while ago: the live feed's hourly candles bring the low, the high and the chart up to now", () => {
  const h = (i, o, hi, lo, c) => [T0 + i * HOUR, o, hi, lo, c];
  const page = [[T0, 10, 11, 9, 10, null], [T0 + 4 * HOUR, 10, 12, 10, 11, null]];
  // the price fell to 6 and came back while the page stood: the candle it fell in says so, and the next one is there
  const bars = [h(3, 9, 9, 5, 10), h(4, 10, 12, 10, 11), h(5, 11, 11, 6, 8), h(6, 8, 9, 8, 9), h(7, 9, 9, 9, 9), h(8, 9, 14, 9, 13)];
  assert.deepEqual(withBars(page, 4 * HOUR, bars), [page[0], [T0 + 4 * HOUR, 10, 12, 6, 9, null], [T0 + 8 * HOUR, 9, 14, 9, 13, null]]);
  assert.deepEqual(page[1], [T0 + 4 * HOUR, 10, 12, 10, 11, null], "the page's own candles are not written to");
  assert.deepEqual(withBars(page, 4 * HOUR, [h(16, 9, 14, 9, 13)]), page, "nothing past a gap");
  for (const none of [null, undefined, []]) assert.equal(withBars(page, 4 * HOUR, none), page);
  assert.equal(withBars(null, HOUR, bars), null);
  // the last 24 hours: the feed's own once it is there, so an old high is let go of too
  const server = { hi: 20, lo: 9 };
  const now = { usd: 13, at: T0 + 8 * HOUR + 60_000 };
  assert.deepEqual(dayRange(server, bars, now), { hi: 14, lo: 5 });
  assert.deepEqual(dayRange(server, null, now), { hi: 20, lo: 9 });
  assert.deepEqual(dayRange(server, null, { ...now, usd: 8 }), { hi: 20, lo: 8 });
  assert.deepEqual(dayRange(server, bars, { usd: 13, at: T0 + 28 * HOUR }), { hi: 14, lo: 6 });
});

test("the headline's price in two parts, and the market cap", () => {
  assert.deepEqual(dollars(179.063), { int: "179", frac: ".06", len: 7 });
  assert.deepEqual(dollars(1234.5), { int: "1,234", frac: ".50", len: 9 });
  assert.equal(capOf(200, 10), 2000);
  assert.equal(capOf(200, null), null);
  assert.equal(typeof priceAgo, "function");
});

// ---------- the narratives
const coin = (name, cap, p, over = {}) => ({ name, symbol: name.toUpperCase(), quote: { USD: { market_cap: cap, percent_change_24h: p, percent_change_7d: p, percent_change_30d: p, percent_change_90d: p, ...over } } });
const answer = (coins) => ({ data: { coins } });

test("a narrative's change is its coins' own, by size: one small coin up tenfold does not move it, a broken reading counts for nothing", () => {
  const many = Array.from({ length: 30 }, (_, i) => coin(`c${i}`, 1e9, 0));
  assert.equal(parseNarr("ai", answer(many)).row.ch["30d"], 0);
  const moved = parseNarr("ai", answer([...many, coin("tiny", 1e6, 900)])).row;
  assert.ok(Math.abs(moved.ch["30d"]) < 0.0001, String(moved.ch["30d"]));
  // half the size doubled: +33%... the sum now against the sum then
  const two = parseNarr("ai", answer([...many, coin("big", 30e9, 100)])).row;
  assert.ok(Math.abs(two.ch["7d"] - (60 / 45 - 1)) < 1e-3, String(two.ch["7d"]));
  // -99.995% and +758,699% are both in CoinMarketCap's answers (Dec 28, 2026)
  for (const p of [-99.995, -100, 758_699, null]) {
    const r = parseNarr("l2", answer([...many, coin("broken", 5e9, p)])).row;
    assert.equal(r.ch["7d"], 0, String(p));
    assert.equal(r.cap, 35e9, "its size still counts");
  }
  assert.throws(() => parseNarr("ai", { status: {} }), /no coins/);
  assert.throws(() => parseNarr("ai", answer(many.slice(0, 5))), /only 5 coins/);
  assert.deepEqual(parseNarr("ai", answer(many.map((c, i) => ({ ...c, quote: { USD: { ...c.quote.USD, market_cap: i + 1 } } }))), 3).coins.map((c) => c.cap), [30, 29, 28]);
});

test("the ranking: best first, the longest bar known, one without a number left out", () => {
  const ch = (v) => ({ "24h": v, "7d": v, "30d": v, "90d": v });
  const book = { at: 1, coins: [], rows: [{ key: "ai", cap: 1, ch: ch(-0.1) }, { key: "memes", cap: 1, ch: ch(0.02) }, { key: "l2", cap: 1, ch: ch(null) }] };
  const { rows, max } = narrRows(book, "7d");
  assert.deepEqual(rows.map((r) => [r.key, r.rank]), [["memes", 1], ["ai", 2]]);
  assert.equal(max, 0.1);
});

test("the committed reading: real, whole, dated, and CoinMarketCap credited with a link beside it", () => {
  const seed = JSON.parse(read("lib/hub/narrativesSeed.json"));
  assert.ok(seed.at > Date.UTC(2026, 11, 27));
  assert.deepEqual(seed.rows.map((r) => r.key).sort(), NARRATIVES.map((n) => n.key).sort());
  for (const r of seed.rows) {
    assert.ok(r.cap > 1e9 && r.cap < 1e12, r.key);
    for (const s of NARR_SPANS) assert.ok(r.ch[s.key] > -0.95 && r.ch[s.key] < 5, `${r.key} ${s.key}`);
  }
  assert.ok(seed.coins.length === 6 && seed.coins.some((c) => c.sym === "TAO"));
  const page = read(`${P}page.tsx`);
  assert.match(page, /<a href="https:\/\/coinmarketcap\.com\/cryptocurrency-category\/" target="_blank" rel="noopener nofollow">CoinMarketCap<\/a>/);
  assert.match(page, /when\(narr\.at\)/);
  // the key is the server's alone
  const src = read("lib/hub/sources-narratives.ts");
  assert.match(src, /^import "server-only";$/m);
  assert.match(src, /"X-CMC_PRO_API_KEY": key/);
  assert.doesNotMatch(src, /NEXT_PUBLIC|\?.*key=/);
});

// ---------- the art
test("the art: every candle a real day, under the words, over the floor, in front of the one before it", () => {
  let p = 200;
  const bars = Array.from({ length: 60 }, (_, i) => {
    const o = p;
    const c = o * (1 + 0.06 * Math.sin(i * 1.7) - (i === 30 ? 0.3 : 0));
    p = c;
    return [o, Math.max(o, c) * 1.02, Math.min(o, c) * 0.97, c];
  });
  for (const [w, below] of [[1440, 324], [440, 512], [390, 300], [1920, 420], [320, 170]]) {
    const s = A.priceScene(bars, w, below);
    assert.ok(s.data.every(Number.isFinite), `${w}`);
    assert.equal(s.data.length, s.corners * A.STRIDE);
    assert.ok(s.corners % 6 === 0 && s.corners > 0);
    assert.ok(s.now[0] > 0 && s.sky > 0);
  }
  // one day alone, and a price that never moved, still draw
  for (const odd of [[bars[0], bars[1]], [[5, 5, 5, 5], [5, 5, 5, 5]]]) assert.ok(A.priceScene(odd, 440, 400).data.every(Number.isFinite));
});

// ---------- the page
test("the page: free, first on the site, ISR at 1800 s, one h1, one gold button, no cadence and no advice", () => {
  const page = read(`${P}page.tsx`);
  assert.match(page, /^export const revalidate = 1800;$/m);
  const title = page.match(/const TITLE = "([^"]+)";/)[1];
  const description = page.match(/const DESCRIPTION =\s*"([^"]+)";/)[1];
  assert.ok(title.length <= 60 && title.startsWith("Bittensor Price Today"), `${title.length}`);
  assert.ok(description.length <= 155, `${description.length}`);
  for (const t of [title, description]) {
    assert.doesNotMatch(t, /[\u2013\u2014]|\b(?:every|hourly|daily|live|real-time|updated|minutes?|seconds?)\b|guarantee|\bbest\b/i);
  }
  assert.match(page, /alternates: \{ canonical: "\/" \}/);
  assert.match(page, /robots: \{ index: true, follow: true/);
  for (const f of readdirSync(new URL(`${P}_components`, root))) {
    const src = read(`${P}_components/${f}`);
    assert.doesNotMatch(src, /[\u2013\u2014]|F5C542/i, f);
    if (f.endsWith(".tsx")) assert.doesNotMatch(src, /from "@\/lib\/hub\/sources-(?!subnet-pages")/, `${f}: no reads`);
  }
  // the price's art stands still for whoever asked for that, and off the screen
  const field = read(`${P}_components/PriceField.tsx`);
  assert.match(field, /prefers-reduced-motion/);
  assert.match(field, /IntersectionObserver/);
});

test("the built page (when present): the price, the chart and the narratives are in the server's HTML", (t) => {
  const file = new URL("../.next/server/app/swarm/price.html", import.meta.url);
  if (!existsSync(file)) {
    t.skip("no build output: run npm run build first");
    return;
  }
  const html = readFileSync(file, "utf8").replace(/<script[^]*?<\/script>/g, "");
  assert.equal((html.match(/<h1[ >]/g) || []).length, 1);
  assert.match(html, /<h1[^>]*>Bittensor price today<\/h1>/);
  assert.match(html, /class="gh-int">\d{2,3}<\/span>/);
  for (const n of NARRATIVES) assert.ok(html.includes(n.name), n.name);
  assert.ok((html.match(/class="cc-b"/g) || []).length >= 12, "real candles");
  assert.doesNotMatch(html.replace(/<[^>]+>/g, " "), /NaN|undefined|\bn\/a\b|Infinity/);
});
