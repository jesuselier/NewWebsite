// Top traders, 30 days (BUILD-SPEC 7.3) on the real Dec 2, 2026 reads: who is ranked (filter, HLP out, order), the
// holdings join and its words, the answer line, the layout and the address link boxes over it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { layoutTopTraders, topTraderLinkBoxes, topTradersHeight, topTradersHow, topTradersTable, ttModelWidth } from "../lib/hub/charts/topTraders.ts";
import { shortAddress } from "../lib/hub/format.ts";
import { HLP_VAULT, parseWhales, pickWhaleCandidates } from "../lib/hub/hyperliquid.ts";
import { HOLDS_MIN_USD, MIN_MONTH_VOLUME, TOP_TRADERS_SHOWN, holdsNowWords, topTradersAnswer } from "../lib/hub/topTraders.ts";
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
  assert.deepEqual(table[0].slice(0, 3).concat(table[0][6]), ["1", "0x5b5d…c060", "+$101M", "No positions"]);
  assert.deepEqual(table[1].slice(1, 3).concat(table[1][6]), ["0xb83d…6e36", "+$84.0M", "No positions"]);
  assert.deepEqual(table[2].slice(1, 4).concat(table[2][6]), ["0x45d2…4029", "+$38.0M", "+118.2%", "Net short $105M"]);
  assert.equal(table[9][2], "+$19.2M");
  const h3 = ROWS[2].holding;
  assert.deepEqual([h3.largest.coin, h3.largest.side, (h3.largest.notionalUsd / 1e6).toFixed(1)], ["HYPE", "short", "29.1"]);
  // "How to read this" under the plot: what PnL is, who is ranked, what Holds now counts, when each file was read
  const how = Object.fromEntries(topTradersHow("Dec 2, 19:14 UTC", "Dec 2, 20:08 UTC").map((h) => [h.dt, h.dd]));
  assert.deepEqual(Object.keys(how), ["PnL", "Ranked", "Holds now", "Read"]);
  assert.match(how.Ranked, /at least \$1M .* Addresses only, never display names\.$/);
  assert.equal(how.Read, "Leaderboard file of Dec 2, 19:14 UTC; positions read Dec 2, 20:08 UTC.");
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
});

test("answer line: of the top 10, how many hold positions now and which way", () => {
  assert.equal(topTradersAnswer(TOP, DATA.holdings), "Of the top 10 by 30-day PnL, 7 hold positions now: 7\u00a0net\u00a0short, 0\u00a0net\u00a0long.");
  const holdings = { ...DATA.holdings };
  delete holdings[TOP[4].address];
  holdings[TOP[0].address] = { longUsd: 2e6, shortUsd: 0, n: 1, largest: null };
  assert.equal(
    topTradersAnswer(TOP, holdings),
    "Of the top 10 by 30-day PnL, 7 hold positions now: 6\u00a0net\u00a0short, 1\u00a0net\u00a0long. 1 of them could not be read just now.",
  );
  assert.equal(topTradersAnswer(TOP.slice(0, 1), { [TOP[0].address]: { longUsd: 0, shortUsd: 2e6, n: 1, largest: null } }), "Of the top 1 by 30-day PnL, 1 holds positions now: 1\u00a0net\u00a0short, 0\u00a0net\u00a0long.");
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
    const ends = m.hits.map((h) => h.cx - 1);
    for (let i = 0; i < 10; i++) assert.ok(Math.abs(ends[i] / ends[0] - ROWS[i].pnl / ROWS[0].pnl) < 0.01, `${w}: row ${i + 1} in proportion`);
    assert.deepEqual(texts(m, "t-lab").filter((t) => t.k).map((t) => t.s).slice(0, 3), ["+$101M", "+$84.0M", "+$38.0M"]);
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
