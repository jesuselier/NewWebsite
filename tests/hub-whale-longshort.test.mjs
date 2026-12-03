// Long vs short by coin (BUILD-SPEC 7.2) on the real Dec 2, 2026 reads: the top 10, one symmetric scale, the net
// words, the answer line, the footnote and the table; the layout at every width the page renders.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  LONG_SHORT_STACK,
  layoutLongShort,
  longShortAnswer,
  longShortHow,
  longShortTable,
  netWords,
  symmetricMax,
  topCoins,
} from "../lib/hub/charts/longShort.ts";
import { wordsText } from "../lib/hub/charts/liqLevels.ts";
import { HLP_VAULT, parseWhales, pickWhaleCandidates } from "../lib/hub/hyperliquid.ts";
import { overlaps } from "../lib/hub/viz/marks.ts";
import { pickHit } from "../lib/hub/viz/model.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const gz = (name) => JSON.parse(gunzipSync(readFileSync(fx(name))).toString("utf8"));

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
    // the same scale on every row: PUMP's short is in proportion to BTC's
    const pump = m.nodes.find((n) => n.k === "c9" && n.c === "m-short");
    assert.ok(Math.abs(barLen(pump.d) / barLen(short.d) - 8.03 / 335.64) < 0.01);
  }
});

test("net words: the side with more notional and the gap, in text; never a colour", () => {
  const btc = INPUT.rows[0];
  assert.equal(netWords(btc), "Net short $244M");
  assert.equal(netWords(INPUT.rows.find((r) => r.coin === "NEAR")), "Net short $558K");
  assert.equal(netWords(split("X", 2e6, 5e5)), "Net long $1.50M");
  assert.equal(netWords(split("X", 7, 7)), "Even");
  assert.deepEqual(
    [btc.longUsd, btc.shortUsd, btc.longN, btc.shortN, btc.accounts].map((x, i) => (i < 2 ? (x / 1e6).toFixed(1) : x)),
    ["91.6", "335.6", 11, 27, 38],
  );
});

test("answer line and How to read this (BUILD-SPEC 7.2 expected values)", () => {
  // one sentence above the plot
  assert.equal(longShortAnswer(INPUT), "Net short in all 10 of their largest coins; the biggest gap is BTC, $91.6M long vs $336M short.");
  const totals = {
    coins: DATA.byCoin.length,
    allLong: DATA.byCoin.reduce((s, c) => s + c.longUsd, 0),
    allShort: DATA.byCoin.reduce((s, c) => s + c.shortUsd, 0),
    accountsWithPositions: DATA.accountsWithPositions,
    accounts: DATA.accountsQueried,
    positions: DATA.positionsTotal,
  };
  // under the plot: the totals over every coin, what is drawn, the hedge caveat and the scope
  assert.deepEqual(
    longShortHow(INPUT, totals).map((h) => [h.dt, wordsText(h.dd)]),
    [
      ["All coins", "All 175 coins with whale positions: long $451M, short $968M. 72 of the 150 accounts hold positions (947 in all)."],
      ["Drawn", "The 10 coins with the most whale notional (position size times price), short to the left, long to the right."],
      ["Hedges", "Large accounts include market makers, so some positions are hedges."],
      ["Scope", "Crypto perps on Hyperliquid's main market only: stock, index and commodity perps on builder-deployed markets (such as xyz:SP500) are not read."],
    ],
  );
  const M = 1e6;
  assert.equal(longShortAnswer({ rows: [split("A", 5 * M, M), split("B", M, 5 * M), split("C", 3 * M, M)] }), "Net long in 2 of their 3 largest coins; the biggest gap is A, $5.00M long vs $1.00M short.");
  assert.equal(longShortAnswer({ rows: [split("A", 5 * M, M), split("B", M, 6 * M)] }), "Net long in 1 and net short in 1 of their 2 largest coins; the biggest gap is B, $1.00M long vs $6.00M short.");
  assert.equal(longShortAnswer({ rows: [] }), "None of the tracked accounts holds a position right now.");
});

test("table: coin, long, short, net, long share, accounts", () => {
  const rows = longShortTable(INPUT);
  assert.equal(rows.length, 10);
  assert.deepEqual(rows[0], ["BTC", "$91.6M", "$336M", "Net short $244M", "21%", "38"]);
  assert.deepEqual(longShortTable({ rows: [split("Z", 0, 3e6)] })[0].slice(1, 5), ["$0", "$3.00M", "Net short $3.00M", "0%"]);
});

test("layout: rows stack under 720 px and sit on one line from 720; every row is a 24 px+ hit; labels never collide", () => {
  for (const w of [1038, 760, 520, 490, 358, 324]) {
    const m = layoutLongShort(INPUT, w);
    assert.ok(!/NaN|Infinity|null/.test(JSON.stringify(m.nodes)), `${w}: finite`);
    assert.equal(m.hits.length, 10);
    for (const h of m.hits) assert.ok(h.h >= 24 && h.w === m.w);
    const stacked = w < LONG_SHORT_STACK;
    assert.equal(texts(m, "t-cap").some((t) => t.s === "NET"), !stacked, `${w}: the NET caption only on one line`);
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
