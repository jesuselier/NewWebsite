// Long vs short by coin (BUILD-SPEC 7.2) on the real Dec 2, 2026 reads: the top 10, one symmetric scale, the signed
// net, the stat tiles, How to read this and the table; the layout at every width the page renders; plus the whale
// section's dashboard shape, read from the sources: tiles from the pure builder, no market number written into a
// component, the figure titled by its panel.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  LONG_SHORT_STACK,
  layoutLongShort,
  longShortAnswer,
  longShortHow,
  longShortTable,
  longShortTiles,
  netSigned,
  netWords,
  symmetricMax,
  topCoins,
} from "../lib/hub/charts/longShort.ts";
import { wordsText } from "../lib/hub/charts/tiles.ts";
import { HLP_VAULT, parseWhales, pickWhaleCandidates } from "../lib/hub/hyperliquid.ts";
import { overlaps } from "../lib/hub/viz/marks.ts";
import { pickHit } from "../lib/hub/viz/model.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const gz = (name) => JSON.parse(gunzipSync(readFileSync(fx(name))).toString("utf8"));
const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const C = "app/(swarm)/swarm/hub/_components/";

function dec2() {
  const exclude = new Set([HLP_VAULT, ...JSON.parse(readFileSync(fx("hl-hlp-exclusions-2026-12-02.json"), "utf8"))]);
  const states = gz("hl-states-2026-12-02.json.gz");
  const { whales } = pickWhaleCandidates(gz("hl-leaderboard-2026-12-02.json.gz"), exclude);
  const wa = whales.map((w) => w.address);
  return parseWhales(
    wa.filter((a) => states[a]).map((a) => ({ address: a, state: states[a] })),
    { queried: wa.length, whales: wa },
  );
}
const DATA = dec2();
const INPUT = { rows: topCoins(DATA.byCoin) };
const split = (coin, longUsd, shortUsd, o = {}) => ({ coin, longUsd, shortUsd, longN: 1, shortN: 1, accounts: 1, ...o });
const texts = (m, cls) => m.nodes.filter((n) => n.t === "text" && (!cls || n.c === cls));
/** A bar's length from its path: barPath starts at the baseline (M x0,...) and reaches its far end in the arc (A ... x,y). */
const barLen = (d) => {
  const x0 = Number(/^M(-?[\d.]+),/.exec(d)[1]);
  const far = [...d.matchAll(/A[\d.]+,[\d.]+ 0 0 [01] (-?[\d.]+),/g)].map((m) => Number(m[1]));
  return Math.max(...far.map((x) => Math.abs(x - x0)));
};

test("top 10 coins by whale notional, largest total first", () => {
  assert.deepEqual(
    INPUT.rows.map((r) => r.coin),
    ["BTC", "ETH", "HYPE", "SOL", "ZEC", "NEAR", "XRP", "LIT", "VVV", "PUMP"],
  );
  assert.equal(topCoins([split("A", 1, 1), split("B", 5, 0), split("C", 0, 3)], 2).map((r) => r.coin).join(), "B,C");
});

test("one symmetric scale: the largest long or short sets a round top for both sides", () => {
  assert.equal(symmetricMax(INPUT.rows), 400e6, "BTC's $336M short");
  for (const w of [760, 520, 324]) {
    const m = layoutLongShort(INPUT, w);
    const btc = m.nodes.filter((n) => n.k === "c0" && n.t === "path");
    const [short, long] = [btc.find((n) => n.c === "m-short"), btc.find((n) => n.c === "m-long")];
    const ratio = barLen(short.d) / barLen(long.d);
    assert.ok(Math.abs(ratio - 335.637882 / 91.599234) < 0.03, `${w}: short/long bar ratio ${ratio}`);
    // the same scale on every row: PUMP's short is in proportion to BTC's (a bar is never under 2 px)
    const pump = m.nodes.find((n) => n.k === "c9" && n.c === "m-short");
    const want = Math.max(2, (8.03 / 335.64) * barLen(short.d));
    assert.ok(Math.abs(barLen(pump.d) - want) < 1.2, `${w}: PUMP ${barLen(pump.d)} vs ${want}`);
  }
});

test("net: signed in the figure and the table (coloured by sign, the sign says it without colour), in words in the tooltip", () => {
  const btc = INPUT.rows[0];
  assert.deepEqual(netSigned(btc), { s: "-$244M", c: "t-neg" });
  assert.deepEqual(netSigned(split("X", 2e6, 5e5)), { s: "+$1.50M", c: "t-pos" });
  assert.deepEqual(netSigned(split("X", 7, 7)), { s: "$0", c: "t-tick" });
  assert.equal(netWords(btc), "Net short $244M");
  assert.equal(netWords(INPUT.rows.find((r) => r.coin === "NEAR")), "Net short $558K");
  assert.equal(netWords(split("X", 2e6, 5e5)), "Net long $1.50M");
  assert.equal(netWords(split("X", 7, 7)), "Even");
  assert.deepEqual(
    [btc.longUsd, btc.shortUsd, btc.longN, btc.shortN, btc.accounts].map((x, i) => (i < 2 ? (x / 1e6).toFixed(1) : x)),
    ["91.6", "335.6", 11, 27, 38],
  );
});

test("stat tiles, svg summary and How to read this (BUILD-SPEC 7.2 expected values)", () => {
  // over the plot: the long and short shares of the 10 coins' notional (whole percents adding up to 100), each with
  // its side's dot, then the 10 coins' total notional with the net side (long share minus short share) as a chip
  const tiles = longShortTiles(INPUT);
  assert.deepEqual(tiles, [
    { label: "Longs", key: "long", value: "32%" },
    { label: "Shorts", key: "short", value: "68%" },
    { label: "Total notional", value: "$1.30B", delta: { text: "Net short 36%", dir: "short" } },
  ]);
  // the shares and the total are the 10 rows' own sums, computed here independently
  const L = INPUT.rows.reduce((s, r) => s + r.longUsd, 0);
  const S = INPUT.rows.reduce((s, r) => s + r.shortUsd, 0);
  assert.equal(tiles[0].value, `${Math.round((L / (L + S)) * 100)}%`);
  assert.equal(((L / (L + S)) * 100).toFixed(2), "31.64");
  assert.equal(Number(tiles[0].value.slice(0, -1)) + Number(tiles[1].value.slice(0, -1)), 100);
  assert.equal(((L + S) / 1e9).toFixed(2), "1.30");
  assert.equal(`Net short ${Number(tiles[1].value.slice(0, -1)) - Number(tiles[0].value.slice(0, -1))}%`, tiles[2].delta.text);
  // 10 of the 10 coins are net short; the biggest gap is BTC's (How to read this and the summary)
  assert.equal(INPUT.rows.filter((r) => r.shortUsd > r.longUsd).length, 10);
  const btc = INPUT.rows[0];
  assert.deepEqual([(btc.longUsd / 1e6).toFixed(1), (btc.shortUsd / 1e6).toFixed(1), ((btc.longUsd - btc.shortUsd) / 1e6).toFixed(0)], ["91.6", "335.6", "-244"]);
  // the svg summary (desc, never shown): the same numbers in a sentence
  assert.equal(longShortAnswer(INPUT), "Net short in all 10 of their largest coins; the biggest gap is BTC, $91.6M long vs $336M short.");
  const totals = {
    coins: DATA.byCoin.length,
    allLong: DATA.byCoin.reduce((s, c) => s + c.longUsd, 0),
    allShort: DATA.byCoin.reduce((s, c) => s + c.shortUsd, 0),
    accountsWithPositions: DATA.accountsWithPositions,
    accounts: DATA.accountsQueried,
    positions: DATA.positionsTotal,
  };
  // How to read this (the info icon): data lines, the totals over every coin, the accounts, the biggest gap
  assert.deepEqual(
    longShortHow(INPUT, totals).map((h) => [h.dt, wordsText(h.dd)]),
    [
      ["All coins", "175 · long $451M · short $968M"],
      ["Accounts", "72 of 150 · 947 positions"],
      ["Biggest gap", "BTC · -$244M"],
    ],
  );
  for (const h of longShortHow(INPUT, totals)) assert.ok(wordsText(h.dd).split(/\s+/).length <= 7 && !/[.!?]$/.test(wordsText(h.dd)), `${h.dt}: a data line`);
  const M = 1e6;
  const mixed = { rows: [split("A", 5 * M, M), split("B", M, 5 * M), split("C", 3 * M, M)] };
  assert.deepEqual(longShortTiles(mixed), [
    // $9M long of $16M
    { label: "Longs", key: "long", value: "56%" },
    { label: "Shorts", key: "short", value: "44%" },
    { label: "Total notional", value: "$16.0M", delta: { text: "Net long 12%", dir: "long" } },
  ]);
  assert.equal(longShortAnswer(mixed), "Net long in 2 of their 3 largest coins; the biggest gap is A, $5.00M long vs $1.00M short.");
  const tie = { rows: [split("A", 5 * M, M), split("B", M, 6 * M)] };
  assert.deepEqual(longShortTiles(tie).map((t) => t.value), ["46%", "54%", "$13.0M"]);
  assert.equal(longShortAnswer(tie), "Net long in 1 and net short in 1 of their 2 largest coins; the biggest gap is B, $1.00M long vs $6.00M short.");
  // even: 50 | 50 and a flat (muted) "Even" chip; no rows: no tiles (the panel's empty state)
  assert.deepEqual(longShortTiles({ rows: [split("E", 2 * M, 2 * M)] }).map((t) => [t.value, t.delta?.text]), [["50%", undefined], ["50%", undefined], ["$4.00M", "Even"]]);
  assert.deepEqual(longShortTiles({ rows: [] }), []);
  assert.equal(longShortAnswer({ rows: [] }), "None of the tracked accounts holds a position right now.");
  for (const t of [...tiles, ...longShortTiles(mixed)]) assert.ok(t.label.split(" ").length <= 4 && !/:/.test(t.label), t.label);
});

test("table: coin, long, short, signed net, long share, accounts", () => {
  const rows = longShortTable(INPUT);
  assert.equal(rows.length, 10);
  assert.deepEqual(rows[0], ["BTC", "$91.6M", "$336M", "-$244M", "21%", "38"]);
  assert.deepEqual(longShortTable({ rows: [split("Z", 0, 3e6)] })[0].slice(1, 5), ["$0", "$3.00M", "-$3.00M", "0%"]);
});

test("layout: one line per row at every width (compact under 600 px); every row is a 24 px+ hit; labels never collide", () => {
  assert.equal(LONG_SHORT_STACK, 600);
  for (const w of [1038, 760, 520, 490, 358, 324]) {
    const m = layoutLongShort(INPUT, w);
    assert.ok(!/NaN|Infinity|null/.test(JSON.stringify(m.nodes)), `${w}: finite`);
    assert.equal(m.hits.length, 10);
    for (const h of m.hits) assert.ok(h.h >= 24 && h.w === m.w);
    assert.equal(m.h, w < LONG_SHORT_STACK ? 328 : 348, `${w}: 30 px rows compact, 32 px from 600`);
    // three one-word column heads, the same at every width
    assert.deepEqual(texts(m, "t-cap").map((t) => t.s), ["Short", "Long", "Net"]);
    // each row's net, signed and coloured by its sign
    assert.deepEqual(m.nodes.filter((n) => n.t === "text" && (n.c === "t-neg" || n.c === "t-pos")).map((n) => n.s), INPUT.rows.map((r) => netSigned(r).s));
    const all = texts(m).filter((t) => t.c !== "t-cap");
    const box = (t) => {
      const per = t.c === "t-tick" ? 6.6 : t.c === "t-coin" ? 8.6 : 7.2;
      const tw = t.s.length * per;
      return { x: t.a === "end" ? t.x - tw : t.x, y: t.y - 10, w: tw, h: 12 };
    };
    for (let i = 0; i < all.length; i++) {
      const b = box(all[i]);
      assert.ok(b.x >= -1 && b.x + b.w <= m.w + 1, `${w}: ${all[i].s} inside the figure`);
      for (let j = i + 1; j < all.length; j++) assert.ok(!overlaps(b, box(all[j])), `${w}: ${all[i].s} / ${all[j].s}`);
    }
    // no sentences in the figure: every text 1 to 3 words (heads Short, Long, Net; coins; values; signed nets)
    for (const t of texts(m)) assert.ok(t.s.trim().split(/\s+/).length <= 3, `${w}: "${t.s}"`);
    // hover by row: a pointer anywhere in BTC's row picks BTC
    assert.equal(pickHit(m, 3, m.hits[0].y + 2), 0);
    assert.equal(pickHit(m, m.w - 3, m.hits[9].y + m.hits[9].h - 2), 9);
  }
  const tip = layoutLongShort(INPUT, 520).hits[0].tip;
  assert.deepEqual(tip, {
    value: "Net short $244M",
    name: "BTC, 38 accounts",
    rows: [
      { key: "long", a: "$91.6M", b: "Long, 11 positions" },
      { key: "short", a: "$336M", b: "Short, 27 positions" },
      { a: "21%", b: "Long share" },
    ],
  });
});

test("the whale panel is dashboard style: tiles from the pure builder, nothing under the chart, the figure titled by its panel", () => {
  const whales = read(`${C}Whales.tsx`);
  // the tiles come from the builder, through WhaleTiles (StatTiles)
  assert.match(whales, /tiles=\{ls && ls\.rows\.length \? <WhaleTiles tiles=\{longShortTiles\(ls\)\} \/> : undefined\}/);
  // the liquidation levels panel is gone (hub v3: the sentiment section replaced it)
  assert.ok(!/LiqLevels|liqCoins|title="Liquidation levels"/.test(whales), "no liquidation levels panel");
  assert.ok(!existsSync(new URL(`../${C}charts/LiqLevels.tsx`, import.meta.url)), "the liquidation chart is gone");
  // the figure's svg title is its panel's title
  assert.match(whales, /<LongShortChart rows=\{ls\.rows\} question="Long vs short"/);
  // empty states are a few words (no sentences)
  const empties = [...whales.matchAll(/-empty">\s*(?:\{d \? )?<p>([^<]*)<\/p>/g)].map((m) => m[1]);
  assert.ok(empties.includes("No open whale positions"), "the long vs short empty state");
  for (const t of empties) assert.ok(t.split(" ").length <= 4, t);
});

test("no market number is written into a whale component: every figure on the panel comes from the data", () => {
  const files = ["Whales.tsx", "charts/LongShortChart.tsx", "charts/WhaleWords.tsx"];
  for (const f of files) {
    const src = read(`${C}${f}`)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    const bad = src.match(/["'`>][^"'`<]*?(?:\$\d|\d+(?:\.\d+)?%|\b\d+(?:\.\d+)?[KMB]\b)[^"'`<]*/g) ?? [];
    assert.deepEqual(bad, [], `${f}: a number written in`);
  }
});
