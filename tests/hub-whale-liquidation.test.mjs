// Liquidation levels (BUILD-SPEC 7.1): the render-time window, the two figures' layouts, the stat tiles and every line
// of How to read this, on the real Dec 2, 2026 reads in tests/fixtures/hub. The cache-side ladder (ladderFor) is
// covered in hub-loaders; this file starts from its output.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { closesOf, parseCandles } from "../lib/hub/candles.ts";
import {
  NEAR_FLOOR,
  layoutLiqLadder,
  liqNamedBands,
  layoutLiqPrice,
  liqAnswer,
  liqHow,
  liqOffChart,
  liqPriceAnswer,
  liqSideWords,
  liqSplit,
  liqTable,
  liqTiles,
  usd,
  wordsText,
} from "../lib/hub/charts/liqLevels.ts";
import { WHALE_DEFINITIONS } from "../lib/hub/definitions.ts";
import { HLP_VAULT, parseWhales, pickWhaleCandidates } from "../lib/hub/hyperliquid.ts";
import { LIQ_COINS, ladderFor, ladderWindow, packPath, roundLadder, roundPrice, unpackPath } from "../lib/hub/liquidation.ts";
import { overlaps } from "../lib/hub/viz/marks.ts";
import { pickHit } from "../lib/hub/viz/model.ts";
import { bandStep } from "../lib/hub/viz/scale.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const gz = (name) => JSON.parse(gunzipSync(readFileSync(fx(name))).toString("utf8"));
const M = 1e6;

function dec2() {
  const exclude = new Set([HLP_VAULT, ...JSON.parse(readFileSync(fx("hl-hlp-exclusions-2026-12-02.json"), "utf8"))]);
  const states = gz("hl-states-2026-12-02.json.gz");
  const { whales, topTraders } = pickWhaleCandidates(gz("hl-leaderboard-2026-12-02.json.gz"), exclude);
  const wa = whales.map((w) => w.address);
  const traders = topTraders.map((t) => t.address);
  const addresses = [...wa, ...traders.filter((a) => !wa.includes(a))];
  const answers = addresses.filter((a) => states[a]).map((a) => ({ address: a, state: states[a] }));
  return parseWhales(answers, { queried: wa.length, whales: wa, traders });
}
const DATA = dec2();
const CANDLES = gz("hl-candles-4h-2026-12-02.json.gz").candles;
const closesFor = (coin) => closesOf(parseCandles(CANDLES[coin].map(([t, o, h, l, c, v]) => ({ t, o, h, l, c, v }))));
/** When the 4h candles were read (20:08:58Z): the last one, opened 20:00, is still open. */
const READ_AT = Date.UTC(2026, 11, 2, 20, 8, 58);

/** A coin's chart input exactly as LiqLevels.tsx builds it from the props the server sends. */
function inputFor(coin, { paths = true } = {}) {
  const ladder = roundLadder(DATA.ladders[coin]);
  const closes = paths ? unpackPath(packPath(closesFor(coin))) : null;
  return { coin, ladder, window: ladderWindow(ladder, closes), closes, closesAsOf: paths ? READ_AT : null, accounts: { queried: 150, answered: 150 } };
}

const texts = (m, cls) => m.nodes.flatMap((n) => (n.t === "g" ? n.kids : [n])).filter((n) => n.t === "text" && (!cls || n.c.split(" ").includes(cls)));
/** The ChartFigure server variants of the pair: the full panel's design widths split as the CSS splits them. */
const PAIRS = [
  [1000, false],
  [760, false],
  [358, true],
  [324, true],
].map(([total, phone]) => ({ total, phone, price: liqSplit(total, phone), ladder: total - liqSplit(total, phone) }));

test("bandStep: 2.5% of the mark rounded up to 1, 2, 2.5 or 5 x 10^k for the four marks", () => {
  assert.deepEqual(
    LIQ_COINS.map((c) => [Math.round(DATA.ladders[c].mark * 100) / 100, bandStep(DATA.ladders[c].mark)]),
    [
      [59708.92, 2000],
      [1675.97, 50],
      [72.6, 2],
      [67.28, 2],
    ],
  );
});

test("window: BTC 28,000 to 90,000; 21 positions / $153M above, 3 / $45.0M below, 6 / $12.5M with none", () => {
  const { window: w, ladder } = inputFor("BTC");
  assert.equal(ladder.step, 2000);
  assert.deepEqual([w.lo, w.hi, w.aboveFrom, w.belowTo], [28_000, 90_000, 90_000, 28_000]);
  assert.deepEqual(
    w.bands.map((b) => b.lo),
    [36_000, 42_000, 70_000, 74_000, 76_000, 80_000, 84_000],
  );
  assert.deepEqual([w.above.n, w.above.shortN, (w.above.usd / M).toFixed(0)], [21, 21, "153"]);
  assert.deepEqual([w.below.n, w.below.longN, (w.below.usd / M).toFixed(1)], [3, 3, "45.0"]);
  assert.deepEqual([w.none.n, w.none.longN, w.none.shortN, (w.none.usd / M).toFixed(1)], [6, 6, 0, "12.5"]);
  const nearestShort = w.bands.find((b) => b.shortN && b.lo >= ladder.mark);
  assert.deepEqual([nearestShort.lo, nearestShort.shortN, (nearestShort.shortUsd / M).toFixed(1)], [70_000, 1, "51.9"]);
  const nearestLong = w.bands.filter((b) => b.longN && b.lo < ladder.mark).at(-1);
  assert.deepEqual([nearestLong.lo, (nearestLong.longUsd / M).toFixed(1)], [42_000, "14.2"]);
});

test("window: [0.5 M, 1.5 M] widened by the 30-day range, snapped to whole steps; no path, no widening", () => {
  const ladder = ladderFor(
    [
      { address: "0x" + "1".repeat(40), coin: "SOL", side: "long", size: 1, notionalUsd: 100, entryPx: 100, markPx: 100, unrealizedPnlUsd: 0, leverage: 2, leverageType: "cross", liquidationPx: 60 },
    ],
    "SOL",
  );
  assert.deepEqual([ladder.mark, ladder.step], [100, 2.5]);
  const t = (i) => Date.UTC(2026, 10, 2) + i * 4 * 3_600_000;
  const plain = ladderWindow(ladder, [[t(0), 90], [t(1), 110]]);
  assert.deepEqual([plain.lo, plain.hi], [50, 150]);
  const wide = ladderWindow(ladder, [[t(0), 41.3], null, [t(2), 171.1]]);
  assert.deepEqual([wide.lo, wide.hi], [40, 172.5], "the path's low and high, out to whole steps; gaps skipped");
  assert.deepEqual([wide.aboveFrom, wide.belowTo], [172.5, 40], "nothing folded past the span, the ledger starts at the window");
  const none = ladderWindow(ladder, null);
  assert.deepEqual([none.lo, none.hi, none.bands.length], [50, 150, 1]);
});

test("ledger totals + plotted bands = all positions of the coin, for every coin", () => {
  for (const coin of LIQ_COINS) {
    const raw = DATA.ladders[coin];
    const w = ladderWindow(raw, closesFor(coin));
    const inBands = w.bands.reduce((s, b) => s + b.longN + b.shortN, 0);
    assert.equal(inBands + w.above.n + w.below.n + w.none.n, raw.positions, coin);
    const usdIn = w.bands.reduce((s, b) => s + b.longUsd + b.shortUsd, 0);
    const total = usdIn + w.above.usd + w.below.usd + w.none.usd;
    assert.ok(Math.abs(total - (raw.long.usd + raw.short.usd)) < 1e-3, coin);
    for (const b of w.bands) assert.ok(b.lo >= w.lo && b.lo + raw.step <= w.hi, `${coin} band ${b.lo} inside the window`);
    // the table lists every position once
    const rows = liqTable(inputFor(coin));
    assert.equal(rows.reduce((s, r) => s + Number(r[3]), 0), raw.positions, coin);
  }
});

/** "How to read this" (the info disclosure), as { term: text }. */
const howOf = (input) => Object.fromEntries(liqHow(input).map((h) => [h.dt, wordsText(h.dd)]));
const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;

test("stat tiles, side summaries, off-chart line and How to read this for BTC (BUILD-SPEC 7.1 expected values)", () => {
  const input = inputFor("BTC");
  // over the chart: the price, then the nearest band of each side (past the size floor) as the price where it starts,
  // its near edge, with that edge's distance from the price as a chip in the side's colour
  assert.deepEqual(liqTiles(input), [
    { label: "BTC price", value: "$59,709" },
    { label: "Nearest shorts", key: "short", value: "$70K", delta: { text: "+17%", dir: "short" } },
    { label: "Nearest longs", key: "long", value: "$44K", delta: { text: "-26%", dir: "long" } },
  ]);
  // the svg summary (desc, never shown) says the same numbers
  assert.equal(liqAnswer(input), "Nearest BTC liquidations: shorts from $70K (+17%), longs from $44K (-26%).");
  assert.equal(wordsText(liqSideWords(input.ladder, "long")), "$91.6M · 11 positions");
  assert.equal(wordsText(liqSideWords(input.ladder, "short")), "$336M · 27 positions");
  // the side totals behind them still hold the average entry and summed unrealized PnL (no longer printed)
  const L = input.ladder;
  assert.deepEqual([L.long.avgEntry, (L.long.upnl / M).toFixed(2)], [64_680, "-7.63"]);
  assert.deepEqual([L.short.avgEntry, (L.short.upnl / M).toFixed(1)], [68_827, "51.3"]);
  // what the window leaves out: the same two numbers as the ladder's edges
  assert.equal(liqOffChart(input), "↑ $153M · ↓ $45.0M");
  // How to read this: data lines only (term, then a number and a few words)
  const how = howOf(input);
  assert.deepEqual(Object.keys(how), ["Longs", "Shorts", "Biggest shorts", "Biggest longs", "Off chart", "No liquidation price", "Band", "Accounts"]);
  assert.equal(how.Longs, "$91.6M · 11 positions");
  assert.equal(how.Shorts, "$336M · 27 positions");
  assert.equal(how["Biggest shorts"], "$74K · $53.5M");
  assert.equal(how["Biggest longs"], "$38K · $19.8M");
  assert.equal(how["Off chart"], liqOffChart(input));
  assert.equal(how["No liquidation price"], "$12.5M · 6 positions");
  assert.equal(how.Band, "$2,000 · 3.3% of price");
  assert.equal(how.Accounts, "150 largest, active in 30 days");
  for (const [k, v] of Object.entries(how)) assert.ok(!/[.!?]$/.test(v) && words(v) <= 6, `${k}: a data line, not a sentence: ${v}`);
  // the scope (crypto perps on the main market, HLP excluded) is said once, in the footer's Sources and method
  assert.match(WHALE_DEFINITIONS.find((d) => d.term === "Source").text, /crypto perps on the main market, the 150 largest accounts active in 30 days, HLP excluded/);
  const copy = Object.values(how).join(" ") + liqAnswer(input) + JSON.stringify(liqTiles(input));
  assert.ok(!/[–—]/.test(copy), "no dashes in copy");
  assert.equal(liqPriceAnswer(input), "BTC 4h closes from Nov 2 to Dec 2: low 56,707, high 80,510, latest 59,708.");
});

test("tiles when a side has nothing on the chart, the size floor, and the other coins", () => {
  // SOL: no short band in the window, so the tile says where the window stops (no chip)
  assert.deepEqual(liqTiles(inputFor("SOL")), [
    { label: "SOL price", value: "$72.60" },
    { label: "Nearest shorts", key: "short", value: "Above $110" },
    { label: "Nearest longs", key: "long", value: "$38", delta: { text: "-48%", dir: "long" } },
  ]);
  assert.equal(liqAnswer(inputFor("SOL")), "Nearest SOL liquidations: no shorts until above $110, longs from $38 (-48%).");
  assert.deepEqual(liqTiles(inputFor("ETH")), [
    { label: "ETH price", value: "$1,676" },
    { label: "Nearest shorts", key: "short", value: "$2,050", delta: { text: "+22%", dir: "short" } },
    { label: "Nearest longs", key: "long", value: "$1,050", delta: { text: "-37%", dir: "long" } },
  ]);
  assert.equal(liqAnswer(inputFor("ETH")), "Nearest ETH liquidations: shorts from $2,050 (+22%), longs from $1,050 (-37%).");
  // HYPE: small bands sit close (a $2.77M long band at 62 to 64, a $1.90M short band at 82 to 84), under 10% of their
  // side's biggest band ($51.6M longs at 40, $24.3M shorts at 94): the tiles skip that dust and name 44 to 46 and 88
  const hype = inputFor("HYPE");
  const band = (lo) => hype.window.bands.find((b) => b.lo === lo);
  assert.deepEqual([(band(62).longUsd / M).toFixed(2), (band(82).shortUsd / M).toFixed(2)], ["2.77", "1.90"]);
  assert.ok(band(62).longUsd < NEAR_FLOOR * band(40).longUsd && band(82).shortUsd < NEAR_FLOOR * band(94).shortUsd);
  assert.equal(NEAR_FLOOR, 0.1);
  assert.deepEqual(liqTiles(hype), [
    { label: "HYPE price", value: "$67.28" },
    { label: "Nearest shorts", key: "short", value: "$88", delta: { text: "+31%", dir: "short" } },
    { label: "Nearest longs", key: "long", value: "$46", delta: { text: "-32%", dir: "long" } },
  ]);
  assert.equal(liqAnswer(hype), "Nearest HYPE liquidations: shorts from $88 (+31%), longs from $46 (-32%).");
  assert.deepEqual([howOf(hype)["Biggest longs"], howOf(hype)["Biggest shorts"]], ["$42 · $51.6M", "$94 · $24.3M"]);
  // every coin: three tiles, labels of at most 4 words with no colon, a value for each (never a dash), chips signed by
  // their side and coloured by it (never gold: the chip has no other colour)
  for (const coin of LIQ_COINS) {
    const tiles = liqTiles(inputFor(coin));
    assert.deepEqual(tiles.map((t) => t.label), [`${coin} price`, "Nearest shorts", "Nearest longs"]);
    assert.deepEqual(tiles.map((t) => t.key), [undefined, "short", "long"]);
    for (const t of tiles) {
      assert.ok(words(t.label) <= 4 && !/:/.test(t.label), `${coin}: ${t.label}`);
      assert.ok(t.value && !/^[-–—]$/.test(t.value), `${coin}: ${t.label} has a value`);
    }
    if (tiles[1].delta) assert.ok(/^\+\d+%$|^0%$/.test(tiles[1].delta.text) && tiles[1].delta.dir === "short");
    if (tiles[2].delta) assert.ok(/^-\d+%$|^0%$/.test(tiles[2].delta.text) && tiles[2].delta.dir === "long");
  }
});

test("ladder figure: bars per band on the shared scale, at most 6 value labels plus the two edge numbers, never colliding", () => {
  for (const coin of LIQ_COINS) {
    const input = inputFor(coin);
    for (const p of PAIRS) {
      const m = layoutLiqLadder(input, p.ladder, p.phone);
      assert.ok(!/NaN|Infinity|null/.test(JSON.stringify(m.nodes)), `${coin} ${p.total}: finite geometry`);
      const labels = texts(m, "t-lab");
      const values = labels.filter((t) => t.k);
      assert.ok(values.length <= 6, `${coin} ${p.total}: ${values.length} value labels`);
      // the two edge numbers: what the window leaves out above and below, nothing else unkeyed
      assert.deepEqual(labels.filter((t) => !t.k).map((t) => t.s[0]), [...(input.window.above.n ? ["↑"] : []), ...(input.window.below.n ? ["↓"] : [])]);
      const boxes = labels.map((t) => ({ x: t.x, y: t.y - 11, w: t.s.length * 7.2, h: 14 }));
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.ok(!overlaps(boxes[i], boxes[j]), `${coin} ${p.total}: labels ${labels[i].s} and ${labels[j].s}`);
      for (const b of boxes) assert.ok(b.x + b.w <= m.w + 2, `${coin} ${p.total}: label inside the figure`);
      // one hit per band, top to bottom, never overlapping
      assert.equal(m.hits.length, input.window.bands.length);
      for (let i = 1; i < m.hits.length; i++) assert.ok(m.hits[i].y >= m.hits[i - 1].y + m.hits[i - 1].h - 0.11, `${coin}: hits in order`);
      assert.equal(m.hitMode, "y");
      assert.equal(m.reach, 12);
    }
  }
  // the largest bands carry their value (3 a side at most); the edges carry the off-chart totals
  const m = layoutLiqLadder(inputFor("BTC"), 411, false);
  assert.deepEqual(texts(m, "t-lab").map((t) => t.s).sort(), ["↑ $153M", "↓ $45.0M", "$14.2M", "$19.8M", "$36.4M", "$51.9M", "$53.5M"].sort());
  assert.deepEqual(texts(m, "t-tick").map((t) => t.s), ["$0", "$20M", "$40M", "$60M"]);
  assert.deepEqual(texts(layoutLiqLadder(inputFor("BTC"), 157, true), "t-tick").map((t) => t.s), ["$0", "$60M"], "phones: the axis ends only");
  // no axis titles: the ticks carry the unit ($ and M), the tiles' dots name the sides
  for (const mm of [m, layoutLiqLadder(inputFor("BTC"), 162, true), layoutLiqPrice(inputFor("BTC"), 589, false), layoutLiqPrice(inputFor("BTC"), 162, true)]) {
    assert.deepEqual(texts(mm, "t-cap"), []);
    assert.deepEqual(texts(mm, "t-key"), []);
  }
});

test("no sentences inside the figures: every svg text is 1 to 3 words, at every width, with and without the price path", () => {
  const long = [];
  for (const coin of LIQ_COINS) {
    for (const paths of [true, false]) {
      const input = inputFor(coin, { paths });
      for (const p of PAIRS) {
        for (const m of [layoutLiqPrice(input, p.price, p.phone), layoutLiqLadder(input, p.ladder, p.phone)]) {
          for (const t of texts(m)) if (t.s.trim().split(/\s+/).length > 3) long.push(`${coin} ${p.total}${paths ? "" : " no path"}: "${t.s}"`);
        }
      }
    }
  }
  // the empty ladder's message too
  const l = ladderFor([{ address: "0x" + "4".repeat(40), coin: "ETH", side: "short", size: 1, notionalUsd: 1000, entryPx: 1000, markPx: 1000, unrealizedPnlUsd: 0, leverage: 5, leverageType: "isolated", liquidationPx: null }], "ETH");
  const empty = { coin: "ETH", ladder: l, window: ladderWindow(l, null), closes: null, closesAsOf: null, accounts: { queried: 150, answered: 150 } };
  for (const [w, phone] of [[411, false], [157, true]]) for (const t of texts(layoutLiqLadder(empty, w, phone))) if (t.s.split(/\s+/).length > 3) long.push(`empty ${w}: "${t.s}"`);
  assert.deepEqual(long, []);
});

test("ladder hover: nearest band within 12 px; the tooltip gives notional, range, side counts and the total from the mark", () => {
  const input = inputFor("BTC");
  const m = layoutLiqLadder(input, 411, false);
  const band70 = m.hits.findIndex((h) => h.key === "b70000");
  const h = m.hits[band70];
  assert.equal(pickHit(m, 200, h.cy), band70);
  // a thin band is easy to hit: 10 px past an isolated band's box still finds it, 13 px does not
  const i42 = m.hits.findIndex((x) => x.key === "b42000");
  const b42 = m.hits[i42];
  assert.equal(pickHit(m, 5, b42.y - 10), i42);
  assert.equal(pickHit(m, 5, b42.y - 13), null);
  assert.equal(pickHit(m, 200, 4), null, "far above every band: nothing");
  assert.deepEqual(h.tip, {
    value: "$51.9M",
    name: "Liquidated between 70,000 and 72,000 (+17% to +21% from the mark)",
    rows: [
      { key: "short", a: "$51.9M", b: "Short, 1 position" },
      { a: "$51.9M", b: "Shorts from the mark up to 72,000" },
    ],
  });
  const b76 = m.hits.find((x) => x.key === "b76000").tip;
  assert.deepEqual(b76.rows, [
    { key: "short", a: "$36.4M", b: "Short, 2 positions" },
    { a: usd(DATA.ladders.BTC.bands.find((b) => b.lo === 76_000).largestUsd), b: "Largest position" },
    { a: "$142M", b: "Shorts from the mark up to 78,000" },
  ]);
  const b36 = m.hits.find((x) => x.key === "b36000").tip;
  assert.equal(b36.rows.at(-1).b, "Longs from the mark down to 36,000");
  assert.equal(b36.rows.at(-1).a, "$34.1M");
  // every isolated band is at least 24 px tall to point at
  for (const x of m.hits) if (x.key === "b36000" || x.key === "b42000") assert.ok(x.h >= 23.9, `${x.key} ${x.h}`);
  // phones: the shorter name
  assert.equal(layoutLiqLadder(input, 157, true).hits.find((x) => x.key === "b70000").tip.name, "70,000 to 72,000 (+17% to +21%)");
});

test("a mixed band (a long liquidating above the mark) is drawn on its true sides: long first, then short", () => {
  const p = (o) => ({ address: "0x" + "2".repeat(40), coin: "SOL", side: "long", size: 1, notionalUsd: 100, entryPx: 100, markPx: 100, unrealizedPnlUsd: 0, leverage: 1, leverageType: "cross", liquidationPx: 120, ...o });
  const ladder = ladderFor([p(), p({ side: "short", liquidationPx: 121, notionalUsd: 300, size: 3 })], "SOL");
  const input = { coin: "SOL", ladder, window: ladderWindow(ladder, null), closes: null, closesAsOf: null, accounts: { queried: 150, answered: 150 } };
  const m = layoutLiqLadder(input, 400, false);
  const marks = m.nodes.filter((n) => n.k === "b120");
  assert.deepEqual(marks.filter((n) => n.t !== "text").map((n) => [n.t, n.c]), [["rect", "m-long"], ["path", "m-short"]]);
  const long = marks[0];
  assert.equal(long.x, 1, "the long part starts at the baseline");
  assert.deepEqual(m.hits[0].tip.rows.slice(0, 3), [
    { key: "long", a: "$100", b: "Long, 1 position" },
    { key: "short", a: "$300", b: "Short, 1 position" },
    { a: "$300", b: "Largest position" },
  ]);
  assert.match(liqAnswer(input), /shorts from \$120\.0 \(\+20%\)/);
  assert.equal(liqTiles(input)[1].value, "$120.0");
});

test("price figure: 181 closes on the shared price scale, a crosshair hit per close and one at the price now, date ticks that never collide", () => {
  const input = inputFor("BTC");
  for (const p of PAIRS) {
    const m = layoutLiqPrice(input, p.price, p.phone);
    assert.ok(!/NaN|Infinity/.test(JSON.stringify(m)), `${p.total}: finite`);
    assert.equal(m.hits.length, 182);
    assert.equal(m.hits.at(-1).key, "pnow");
    assert.equal(m.hitMode, "x");
    for (let i = 1; i < m.hits.length; i++) assert.ok(m.hits[i].cx > m.hits[i - 1].cx);
    const dates = texts(m, "t-tick").filter((t) => /^[A-Z][a-z]{2} \d/.test(t.s));
    assert.ok(dates.length >= 2 && dates.length <= (p.phone ? 2 : 5), `${p.total}: ${dates.map((d) => d.s)}`);
    const boxes = dates.map((t) => {
      const w = t.s.length * 6.6;
      return { x: t.a === "end" ? t.x - w : t.x - w / 2, y: t.y - 10, w, h: 12 };
    });
    for (let i = 1; i < boxes.length; i++) assert.ok(!overlaps(boxes[i - 1], boxes[i], 4));
    // the y axis: $30K to $90K, every step (no tag over it: the line ends in a dot at the price now, the tile says it)
    assert.deepEqual(texts(m, "t-tick").filter((t) => /^\$/.test(t.s)).map((t) => t.s), ["$30K", "$40K", "$50K", "$60K", "$70K", "$80K", "$90K"]);
    assert.ok(!m.nodes.some((n) => n.t === "g" && n.c === "tag"));
    const markY = m.nodes.find((n) => n.t === "line" && n.c === "viz-ref").y1;
    const dot = m.nodes.find((n) => n.t === "circle" && n.c === "m-price ring2");
    assert.ok(dot && Math.abs(dot.cy - markY) < 0.6, `${p.total}: the dot sits on the price now`);
  }
  const desk = layoutLiqPrice(input, 589, false);
  assert.deepEqual(texts(desk, "t-tick").filter((t) => /^[A-Z]/.test(t.s)).map((t) => t.s), ["Dec 2", "Nov 25", "Nov 18", "Nov 11", "Nov 4"]);
  assert.deepEqual(texts(layoutLiqPrice(input, 167, true), "t-tick").filter((t) => /^[A-Z]/.test(t.s)).map((t) => t.s), ["Dec 2", "Nov 11"]);
  // the same price lands at the same y in both figures (one scale)
  const ladder = layoutLiqLadder(input, 411, false);
  const markLine = (mm) => mm.nodes.find((n) => n.t === "line" && n.c === "viz-ref").y1;
  assert.equal(markLine(desk), markLine(ladder));
  assert.equal(desk.h, ladder.h);
  // tooltips: the price now, then the latest close (the candle still open at the read), then 4h closes
  assert.deepEqual(desk.hits.at(-1).tip, { value: "59,709", name: "Mark now" });
  assert.deepEqual(desk.hits.at(-2).tip, { value: "59,708", name: "Dec 2, 20:08 UTC, latest, candle still open", rows: [{ a: "0.0%", b: "vs the mark now" }] });
  assert.equal(desk.hits.at(-3).tip.name, "Dec 2, 20:00 UTC, 4h close");
  const peak = desk.hits.reduce((a, b) => (Number(b.tip.value.replace(/,/g, "")) > Number(a.tip.value.replace(/,/g, "")) ? b : a));
  assert.deepEqual([peak.tip.value, peak.tip.rows[0].a], ["80,510", "+34.8%"]);
});

test("price paths unavailable: the left figure says so and keeps the axis; the ladder still draws", () => {
  const input = inputFor("BTC", { paths: false });
  assert.deepEqual([input.window.lo, input.window.hi], [28_000, 90_000]);
  const m = layoutLiqPrice(input, 589, false);
  assert.equal(m.hits.length, 0);
  const msg = texts(m, "t-empty").find((t) => t.s === "Price path unavailable");
  const markY = m.nodes.find((n) => n.t === "line" && n.c === "viz-ref").y1;
  assert.ok(msg && Math.abs(msg.y - markY) >= 20 && msg.c.includes("halo"), "the message sits clear of the mark line, on a surface halo");
  assert.ok(texts(m, "t-tick").some((t) => t.s === "$90K"), "the price axis stays for the ladder");
  assert.deepEqual(texts(layoutLiqPrice(input, 167, true), "t-empty").map((t) => t.s), ["Price path", "unavailable"]);
  assert.equal(layoutLiqLadder(input, 411, false).hits.length, 7);
  assert.equal(liqPriceAnswer(input), "BTC price path unavailable right now.");
  // the tiles and How to read this do not need the path
  assert.deepEqual(liqTiles(input), liqTiles(inputFor("BTC")));
  assert.deepEqual(howOf(input), howOf(inputFor("BTC")));
});

test("the bands the tiles and How to read this name are always labelled, on phones too (6 value labels), then the rest by size", () => {
  for (const coin of LIQ_COINS) {
    const input = inputFor(coin);
    const named = Object.values(liqNamedBands(input)).filter(Boolean).map((b) => `b${b.lo}`);
    for (const [w, phone] of [[147, true], [180, true], [411, false]]) {
      const labelled = layoutLiqLadder(input, w, phone).nodes.filter((n) => n.t === "text" && n.c === "t-lab" && n.k).map((n) => n.k);
      for (const k of named) assert.ok(labelled.includes(k), `${coin} at ${w}: named band ${k} is labelled`);
      assert.ok(labelled.length <= 6);
    }
  }
  // the Dec 2 HYPE case: the tiles' 44 to 46 long band is labelled at every width, ahead of the bigger 42 to 44 next
  // to it; the dust at 62 and 82 is not named
  for (const [w, phone] of [[162, true], [411, false]]) {
    const hype = layoutLiqLadder(inputFor("HYPE"), w, phone).nodes.filter((n) => n.t === "text" && n.c === "t-lab").map((n) => n.k);
    assert.ok(hype.includes("b44") && hype.includes("b88") && hype.includes("b40") && hype.includes("b94"), `${w}: ${hype}`);
    assert.ok(!hype.includes("b62") && !hype.includes("b82"));
  }
});

test("liquidation prices that cannot be placed: 0 or not a number throws, null goes to none", () => {
  const p = (o) => ({ address: "0x" + "3".repeat(40), coin: "ETH", side: "short", size: 1, notionalUsd: 1000, entryPx: 1000, markPx: 1000, unrealizedPnlUsd: 0, leverage: 5, leverageType: "isolated", liquidationPx: 1200, ...o });
  assert.throws(() => ladderFor([p({ liquidationPx: 0 })], "ETH"), { name: "BadData" });
  assert.throws(() => ladderFor([p({ liquidationPx: Infinity })], "ETH"), { name: "BadData" });
  const l = ladderFor([p({ liquidationPx: null })], "ETH");
  assert.deepEqual([l.none.n, l.bands.length], [1, 0]);
  const input = { coin: "ETH", ladder: l, window: ladderWindow(l, null), closes: null, closesAsOf: null, accounts: { queried: 150, answered: 148 } };
  assert.equal(liqAnswer(input), "Nearest ETH liquidations: no short has a liquidation price, no long has a liquidation price.");
  assert.equal(howOf(input).Accounts, "148 of 150 largest, active in 30 days");
  assert.equal(howOf(input).Longs, "none");
  assert.equal(howOf(input).Shorts, "$1.00K · 1 position");
  assert.ok(!("Biggest shorts" in howOf(input)) && !("Biggest longs" in howOf(input)), "no band to name");
  assert.equal(howOf(input)["Off chart"], "none");
  assert.equal(howOf(input)["No liquidation price"], "$1.00K · 1 position");
  // the tiles say None (the data is there: no position of either side has a liquidation price), never a dash
  assert.deepEqual(liqTiles(input), [
    { label: "ETH price", value: "$1,000" },
    { label: "Nearest shorts", key: "short", value: "None" },
    { label: "Nearest longs", key: "long", value: "None" },
  ]);
  assert.ok(texts(layoutLiqLadder(input, 400, false), "t-empty").some((t) => t.s === "No liquidation levels"));
  assert.ok(texts(layoutLiqLadder(input, 157, true), "t-empty").some((t) => t.s === "None here"));
});

test("props: the 30-day path packs to one rounded close per 4h slot (gaps stay gaps) and the ladder to whole dollars", () => {
  const h4 = 4 * 3_600_000;
  const t0 = Date.UTC(2026, 10, 2, 20);
  const packed = packPath([
    [t0, 59708.4],
    [t0 + h4, 1675.966],
    [t0 + 3 * h4, 0.123456],
  ]);
  assert.deepEqual(packed, { t0, dt: h4, c: [59708, 1676, null, 0.1235] }, "rounded as format.ts price prints them");
  assert.deepEqual(unpackPath(packed), [[t0, 59708], [t0 + h4, 1676], null, [t0 + 3 * h4, 0.1235]]);
  assert.equal(packPath([]), null);
  assert.deepEqual([roundPrice(999.996), roundPrice(72.603588), roundPrice(-3.14159)], [1000, 72.6, -3.14]);
  const btc = packPath(closesFor("BTC"));
  assert.equal(btc.c.length, 181);
  assert.ok(JSON.stringify(btc).length < 1500, "about 1.1 KB per coin");
  const r = roundLadder(DATA.ladders.BTC);
  assert.ok(r.bands.every((b) => Number.isInteger(b.longUsd) && Number.isInteger(b.shortUsd)));
  assert.equal(r.mark, DATA.ladders.BTC.mark);
  assert.ok(JSON.stringify(r).length < 2000);
});

test("the ladder's edge numbers (what the window leaves out) sit at its top and bottom, clear of every bar and label", () => {
  for (const coin of LIQ_COINS) {
    const input = inputFor(coin);
    for (const p of PAIRS) {
      const m = layoutLiqLadder(input, p.ladder, p.phone);
      const markY = m.nodes.find((n) => n.t === "line" && n.c === "viz-ref").y1;
      const edges = texts(m, "t-lab").filter((t) => !t.k);
      const bars = m.nodes.filter((n) => (n.t === "rect" || n.t === "path") && n.k);
      const labels = texts(m, "t-lab").filter((t) => t.k);
      for (const k of edges) {
        assert.ok(k.s.startsWith("↑") ? k.y < markY - 4 : k.y - 12 > markY + 4, `${coin} ${p.total}: ${k.s} on its side of the mark`);
        const box = { x: k.x, y: k.y - 11, w: k.s.length * 7.2, h: 14 };
        assert.ok(box.x >= 0 && box.x + box.w <= m.w, `${coin} ${p.total}: ${k.s} inside the figure`);
        for (const l of labels) assert.ok(!overlaps(box, { x: l.x, y: l.y - 11, w: l.s.length * 7.2, h: 14 }), `${coin} ${p.total}: ${k.s} / ${l.s}`);
        for (const b of bars) {
          const hit = m.hits.find((h) => h.key === b.k);
          // a bar's box: from the baseline to its end, one band tall at most around its centre
          const bb = { x: 1, y: hit.cy - 6, w: hit.cx, h: 12 };
          assert.ok(!overlaps(box, bb), `${coin} ${p.total}: ${k.s} on the ${b.k} bar`);
        }
      }
    }
  }
});

test("on phones a value label never sits on a neighbouring bar (only the named bands are always labelled)", () => {
  for (const coin of LIQ_COINS) {
    const input = inputFor(coin);
    const named = new Set(Object.values(liqNamedBands(input)).filter(Boolean).map((b) => `b${b.lo}`));
    const m = layoutLiqLadder(input, 162, true);
    for (const l of m.nodes.filter((n) => n.t === "text" && n.c === "t-lab" && n.k && !named.has(n.k))) {
      for (const h of m.hits.filter((x) => x.key !== l.k)) {
        const thick = Math.min(24, Math.max(2, h.h - 2));
        const bar = { x: 1, y: h.cy - thick / 2, w: h.cx - 1, h: thick };
        assert.ok(!overlaps({ x: l.x, y: l.y - 9, w: l.s.length * 7.2, h: 9 }, bar, 2.5), `${coin}: ${l.s} on ${h.key}`);
      }
    }
  }
});
