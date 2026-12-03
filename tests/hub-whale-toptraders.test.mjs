// Top traders, 30 days (BUILD-SPEC 7.3) on the real Dec 2, 2026 reads: who is ranked (filter, HLP out, order), the
// holdings join and its words, the stat tiles, the layout and the address link boxes over it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { layoutTopTraders, topTraderLinkBoxes, topTradersHeight, topTradersHow, topTradersTable, ttModelWidth } from "../lib/hub/charts/topTraders.ts";
import { shortAddress } from "../lib/hub/format.ts";
import { HLP_VAULT, parseWhales, pickWhaleCandidates } from "../lib/hub/hyperliquid.ts";
import { HOLDS_MIN_USD, MIN_MONTH_VOLUME, TOP_TRADERS_SHOWN, holdsNet, holdsNowWords, holdsSigned, topTradersAnswer, topTradersTiles } from "../lib/hub/topTraders.ts";
import { overlaps } from "../lib/hub/viz/marks.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const gz = (name) => JSON.parse(gunzipSync(readFileSync(fx(name))).toString("utf8"));
const LEADERBOARD = gz("hl-leaderboard-2026-12-02.json.gz");
const EXCLUDE = new Set([HLP_VAULT, ...JSON.parse(readFileSync(fx("hl-hlp-exclusions-2026-12-02.json"), "utf8"))]);

function dec2() {
  const states = gz("hl-states-2026-12-02.json.gz");
  const { whales, topTraders } = pickWhaleCandidates(LEADERBOARD, EXCLUDE);
  const wa = whales.map((w) => w.address);
  const traders = topTraders.map((t) => t.address);
  const addresses = [...wa, ...traders.filter((a) => !wa.includes(a))];
  const data = parseWhales(
    addresses.filter((a) => states[a]).map((a) => ({ address: a, state: states[a] })),
    { queried: wa.length, whales: wa, traders },
  );
  return { topTraders, data };
}
const { topTraders: TOP, data: DATA } = dec2();
const ROWS = TOP.map((t, i) => ({ ...t, rank: i + 1, holding: DATA.holdings[t.address] }));
const texts = (m, cls) => m.nodes.filter((n) => n.t === "text" && (!cls || n.c === cls));

test("ranked: month volume of $1M or more, no HLP family, by 30-day PnL, 15 kept", () => {
  assert.equal(TOP.length, 15);
  for (const t of TOP) {
    assert.ok(t.vlm >= MIN_MONTH_VOLUME, t.address);
    assert.ok(!EXCLUDE.has(t.address), "HLP and its child vaults are never ranked");
  }
  for (let i = 1; i < TOP.length; i++) assert.ok(TOP[i - 1].pnl >= TOP[i].pnl);
  // the leaderboard's own top month PnL includes accounts that traded under $1M: they are skipped, never ranked
  const monthPnl = (row) => Number(row.windowPerformances.find(([w]) => w === "month")[1].pnl);
  const monthVlm = (row) => Number(row.windowPerformances.find(([w]) => w === "month")[1].vlm);
  const rows = LEADERBOARD.leaderboardRows ?? [];
  if (rows.length) {
    const lowVolume = rows.filter((r) => monthVlm(r) < MIN_MONTH_VOLUME && monthPnl(r) > TOP[14].pnl).map((r) => r.ethAddress);
    for (const a of lowVolume) assert.ok(!TOP.some((t) => t.address === a));
  }
});

test("expected rows (BUILD-SPEC 7.3): #1 0x5b5d…c060 +$101M, #2 +$84.0M, #3 +$38.0M net short $105M, #10 +$19.2M", () => {
  const table = topTradersTable(ROWS);
  assert.equal(table.length, 15);
  assert.deepEqual(table[0], ["1", "0x5b5d…c060", "+$101M", "+61.4%", "none"]);
  assert.deepEqual(table[1].slice(1, 3).concat(table[1][4]), ["0xb83d…6e36", "+$84.0M", "none"]);
  assert.deepEqual(table[2].slice(1), ["0x45d2…4029", "+$38.0M", "+118.2%", "-$105M"]);
  assert.equal(table[9][2], "+$19.2M");
  const h3 = ROWS[2].holding;
  assert.deepEqual([h3.largest.coin, h3.largest.side, (h3.largest.notionalUsd / 1e6).toFixed(1)], ["HYPE", "short", "29.1"]);
  // "How to read this" (the info icon): data lines, when each file was read, who is ranked, what Holds now counts;
  // and, when some of the top 10 did not answer, how many
  const how = Object.fromEntries(topTradersHow("Dec 2, 19:14 UTC", "Dec 2, 20:08 UTC").map((h) => [h.dt, h.dd]));
  assert.deepEqual(how, {
    Leaderboard: "Dec 2, 19:14 UTC",
    Positions: "Dec 2, 20:08 UTC",
    "Min volume": "$1M, 30 days",
    "Holds now": "net notional, none under $100K",
  });
  for (const [k, v] of Object.entries(how)) assert.ok(v.split(/\s+/).length <= 6 && !/[.!?]$/.test(v), `${k}: a data line`);
  const unread = topTradersHow("Dec 2, 19:14 UTC", "Dec 2, 20:08 UTC", 1);
  assert.deepEqual(unread.at(-1), { dt: "Not read", dd: "1 of 10" });
});

test("holds now: net long or short in text, No positions under $100K, n/a when the account did not answer", () => {
  assert.equal(holdsNowWords(DATA.holdings[TOP[0].address]), "No positions");
  assert.equal(holdsNowWords(DATA.holdings[TOP[2].address]), "Net short $105M");
  assert.equal(holdsNowWords(undefined), "n/a");
  const h = (longUsd, shortUsd, n = 2) => ({ longUsd, shortUsd, n, largest: null });
  assert.equal(holdsNowWords(h(3e6, 1e6)), "Net long $2.00M");
  assert.equal(holdsNowWords(h(HOLDS_MIN_USD / 2, HOLDS_MIN_USD / 4)), "No positions");
  assert.equal(holdsNowWords(h(5e5, 5e5)), "Even");
  assert.equal(holdsNowWords(h(0, 0, 0)), "No positions");
  // the figure's and the table's column: signed and coloured by side, "none" under $100K, n/a when not read
  assert.deepEqual(holdsSigned(DATA.holdings[TOP[0].address]), { s: "none" });
  assert.deepEqual(holdsSigned(DATA.holdings[TOP[2].address]), { s: "-$105M", side: "short" });
  assert.deepEqual(holdsSigned(undefined), { s: "n/a" });
  assert.deepEqual(holdsSigned(h(3e6, 1e6)), { s: "+$2.00M", side: "long" });
  assert.deepEqual(holdsSigned(h(5e5, 5e5)), { s: "$0" });
  assert.deepEqual(holdsSigned(h(0, 0, 0)), { s: "none" });
});

test("stat tiles: the top 10's summed PnL, how many hold positions now (and which way), and their net position", () => {
  const tiles = topTradersTiles(TOP, DATA.holdings);
  assert.deepEqual(tiles, [
    { label: "Top 10 PnL", value: "+$422M", tone: "up" },
    { label: "Holds now", value: "7 of 10", delta: { text: "all short", dir: "short" } },
    { label: "Net position", value: "-$447M", tone: "short" },
  ]);
  // computed here independently: the 10 PnLs (the #1 alone is +$101M), and the net of the 7 holding (all 7 net short)
  const top10 = TOP.slice(0, 10);
  assert.equal((top10.reduce((s, t) => s + t.pnl, 0) / 1e6).toFixed(0), "422");
  assert.equal((TOP[0].pnl / 1e6).toFixed(0), "101");
  const nets = top10.map((t) => holdsNet(DATA.holdings[t.address])).filter((n) => n !== null);
  assert.deepEqual([nets.length, nets.filter((n) => n < 0).length], [7, 7]);
  assert.equal((nets.reduce((s, n) => s + n, 0) / 1e6).toFixed(0), "-447");
  // the svg summary (desc, never shown) says the same counts
  assert.equal(topTradersAnswer(TOP, DATA.holdings), "Of the top 10 by 30-day PnL, 7 hold positions now: 7 net short, 0 net long.");
  // one account not read, one flipped to net long: still 7 holding (the unread one counts as not holding), 6 of them short
  const holdings = { ...DATA.holdings };
  delete holdings[TOP[4].address];
  holdings[TOP[0].address] = { longUsd: 2e6, shortUsd: 0, n: 1, largest: null };
  assert.deepEqual(topTradersTiles(TOP, holdings).map((t) => [t.value, t.delta?.text]), [["+$422M", undefined], ["7 of 10", "6 short"], ["-$356M", undefined]]);
  assert.equal(
    topTradersAnswer(TOP, holdings),
    "Of the top 10 by 30-day PnL, 7 hold positions now: 6 net short, 1 net long. 1 of them could not be read just now.",
  );
  const one = { [TOP[0].address]: { longUsd: 0, shortUsd: 2e6, n: 1, largest: null } };
  assert.deepEqual(topTradersTiles(TOP.slice(0, 1), one).map((t) => t.value), ["+$101M", "1 of 1", "-$2.00M"]);
  assert.equal(topTradersAnswer(TOP.slice(0, 1), one), "Of the top 1 by 30-day PnL, 1 holds positions now: 1 net short, 0 net long.");
  const longs = { [TOP[0].address]: { longUsd: 3e6, shortUsd: 0, n: 1, largest: null } };
  assert.deepEqual(topTradersTiles(TOP.slice(0, 1), longs)[1].delta, { text: "all long", dir: "long" });
  assert.equal(topTradersTiles(TOP.slice(0, 1), longs)[2].tone, "long");
  // nobody holding: no chip and the net is n/a (null), never a dash; no ranked rows: no tiles (the panel's empty state)
  assert.deepEqual(topTradersTiles(TOP.slice(0, 2), {}).map((t) => [t.value, t.delta]), [["+$185M", undefined], ["0 of 2", undefined], [null, undefined]]);
  assert.deepEqual(topTradersTiles([], {}), []);
  for (const t of tiles) assert.ok(t.label.split(" ").length <= 4 && !/:/.test(t.label), t.label);
});

test("layout: 10 rows at every width, PnL bars in proportion, every row a 24 px+ hit, nothing collides", () => {
  for (const w of [760, 520, 490, 358, 324]) {
    const m = layoutTopTraders(ROWS, w);
    assert.ok(!/NaN|Infinity|null/.test(JSON.stringify(m.nodes)), `${w}: finite`);
    assert.equal(m.hits.length, TOP_TRADERS_SHOWN);
    assert.equal(m.h, topTradersHeight(ROWS));
    assert.equal(m.w, ttModelWidth(w));
    for (const h of m.hits) assert.ok(h.h >= 24);
    const bars = m.nodes.filter((n) => n.c === "m-cat1");
    assert.ok(!m.nodes.some((n) => /m-up|m-long|m-short|m-down/.test(n.c)), `${w}: PnL bars never use the long and short colours`);
    assert.equal(bars.length, 10);
    // each bar starts after the address column (its path's first point) and ends at its hit's cx
    const x0 = Number(/^M([\d.]+),/.exec(bars[0].d)[1]);
    for (const b of bars) assert.equal(Number(/^M([\d.]+),/.exec(b.d)[1]), x0, `${w}: one baseline`);
    const ends = m.hits.map((h) => h.cx - x0);
    for (let i = 0; i < 10; i++) assert.ok(Math.abs(ends[i] / ends[0] - ROWS[i].pnl / ROWS[0].pnl) < 0.01, `${w}: row ${i + 1} in proportion`);
    assert.deepEqual(texts(m, "t-lab").filter((t) => t.k).map((t) => t.s).slice(0, 3), ["+$101M", "+$84.0M", "+$38.0M"]);
    // no sentences in the figure: two short column heads and every label 1 to 3 words
    assert.deepEqual(texts(m, "t-cap").map((t) => t.s), ["30D PnL", "Holds now"]);
    // Holds now per row, signed and coloured by side
    assert.deepEqual(
      m.nodes.filter((n) => n.t === "text" && n.a === "end" && n.c !== "t-cap").map((n) => n.s),
      ROWS.slice(0, 10).map((r) => holdsSigned(r.holding).s),
    );
    for (const t of texts(m)) assert.ok(t.s.trim().split(/\s+/).length <= 3, `${w}: "${t.s}"`);
    // the address link boxes sit between the rank and the holds-now words of their row, clear of every text
    const links = topTraderLinkBoxes(ROWS, w);
    assert.equal(links.length, 10);
    const box = (t) => {
      const tw = t.s.length * (t.c === "t-tick" ? 6.6 : 7.2);
      return { x: t.a === "end" ? t.x - tw : t.x, y: t.y - 11, w: tw, h: 14 };
    };
    const all = texts(m).map(box);
    for (const l of links) for (const b of all) assert.ok(!overlaps(l, b), `${w}: a link box overlaps a label`);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.ok(!overlaps(all[i], all[j]), `${w}: labels ${i} ${j}`);
    assert.equal(links[0].w, Math.ceil(Array.from(shortAddress(TOP[0].address)).length * 7.2));
  }
  const tip = layoutTopTraders(ROWS, 520).hits[2].tip;
  assert.deepEqual(tip, {
    value: "+$38.0M",
    name: "0x45d2…4029, PnL over 30 days",
    rows: [
      { a: "+118.2%", b: "Return on the account, 30 days" },
      { a: "$7.76M", b: "Volume traded, 30 days" },
      { a: "$48.0M", b: "Account value now" },
      { key: "long", a: "$0", b: "Long now" },
      { key: "short", a: "$105M", b: "Short now" },
      { a: "$29.1M", b: "Largest: HYPE short" },
    ],
  });
  assert.deepEqual(layoutTopTraders(ROWS, 520).hits[0].tip.rows.at(-1), { a: "None", b: "Open positions" });
  assert.deepEqual(layoutTopTraders([{ ...ROWS[0], holding: undefined }], 520).hits[0].tip.rows.at(-1), { a: "n/a", b: "Positions could not be read" });
});
