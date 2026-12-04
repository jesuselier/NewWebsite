// Top traders, 30 days (BUILD-SPEC 7.3) on the real Dec 2, 2026 reads: who is ranked (filter, HLP out, order), the
// holdings join (with the positions and unrealized PnL a row's detail shows) and its words, and the table view and
// info lines when no account's positions history has been read yet (a cold cache): every "how" cell n/a, never $0.
// The fills side (style, PnL line) is tested on the Dec 3 reads in hub-whale-toptraders-how.test.mjs, the positions side on
// the Dec 4 reads in hub-whale-positions-held.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { TOP_TRADERS_TABLE_COLUMNS, topTradersHow, topTradersTable, traderRow } from "../lib/hub/charts/topTraders.ts";
import { HLP_VAULT, parseWhales, pickWhaleCandidates } from "../lib/hub/hyperliquid.ts";
import {
  HELD_KEPT,
  HOLDS_MIN_USD,
  MIN_MONTH_VOLUME,
  TOP_TRADERS_SHOWN,
  holdingsFor,
  holdsNet,
  holdsNowWords,
  holdsSigned,
  topTradersAnswer,
  topTradersTiles,
  traderViews,
} from "../lib/hub/topTraders.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const gz = (name) => JSON.parse(gunzipSync(readFileSync(fx(name))).toString("utf8"));
const LEADERBOARD = gz("hl-leaderboard-2026-12-02.json.gz");
const EXCLUDE = new Set([HLP_VAULT, ...JSON.parse(readFileSync(fx("hl-hlp-exclusions-2026-12-02.json"), "utf8"))]);
const STATES = gz("hl-states-2026-12-02.json.gz");

function dec2() {
  const { whales, topTraders } = pickWhaleCandidates(LEADERBOARD, EXCLUDE);
  const wa = whales.map((w) => w.address);
  const traders = topTraders.map((t) => t.address);
  const addresses = [...wa, ...traders.filter((a) => !wa.includes(a))];
  const data = parseWhales(
    addresses.filter((a) => STATES[a]).map((a) => ({ address: a, state: STATES[a] })),
    { queried: wa.length, whales: wa, traders },
  );
  return { topTraders, data };
}
const { topTraders: TOP, data: DATA } = dec2();
const NOW = Date.UTC(2026, 11, 2, 20, 8);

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

test("holdings join: the positions a detail lists (5 largest + 5 largest uPnL) and uPnL by side, only with positions", () => {
  // #1 holds nothing: exactly the four fields (no top or upnl), so an empty account caches as before
  assert.deepEqual(DATA.holdings[TOP[0].address], { longUsd: 0, shortUsd: 0, n: 0, largest: null });
  const a3 = TOP[2].address;
  const h3 = DATA.holdings[a3];
  assert.deepEqual([h3.largest.coin, h3.largest.side, (h3.largest.notionalUsd / 1e6).toFixed(1)], ["HYPE", "short", "29.1"]);
  // computed here from the raw clearinghouseState: every position's unrealizedPnl by side, and the two top-5 lists
  const raw = STATES[a3].assetPositions.map((p) => p.position);
  assert.equal(raw.length, 49);
  assert.equal(h3.n, 49);
  const up = { long: 0, short: 0 };
  for (const p of raw) up[Number(p.szi) > 0 ? "long" : "short"] += Number(p.unrealizedPnl);
  assert.ok(Math.abs(h3.upnl.long - up.long) < 0.01 && Math.abs(h3.upnl.short - up.short) < 0.01);
  assert.equal((h3.upnl.short / 1e6).toFixed(2), "22.17");
  const big = [...raw].sort((x, y) => Number(y.positionValue) - Number(x.positionValue)).slice(0, HELD_KEPT).map((p) => p.coin);
  const moved = [...raw].sort((x, y) => Math.abs(Number(y.unrealizedPnl)) - Math.abs(Number(x.unrealizedPnl))).slice(0, HELD_KEPT).map((p) => p.coin);
  const kept = h3.top.map((p) => p.coin);
  assert.deepEqual([...kept].sort(), [...new Set([...big, ...moved])].sort());
  assert.deepEqual(kept, ["HYPE", "BTC", "ETH", "ZEC", "PUMP", "ENA", "FARTCOIN"]);
  for (let i = 1; i < h3.top.length; i++) assert.ok(h3.top[i - 1].notionalUsd >= h3.top[i].notionalUsd, "largest notional first");
  assert.ok(h3.top.length <= 2 * HELD_KEPT);
  // the pure function on its own: an account that did not answer is absent, one with none has no top
  const pos = (address, coin, side, notionalUsd, unrealizedPnlUsd) => ({ address, coin, side, size: 1, notionalUsd, entryPx: 1, markPx: 1, unrealizedPnlUsd, leverage: 3, leverageType: "cross", liquidationPx: null });
  const out = holdingsFor([pos("0xa", "BTC", "long", 5e6, 1e5), pos("0xa", "ETH", "short", 2e6, -3e4), pos("0xc", "SOL", "long", 1e6, 0)], ["0xa", "0xb", "0xc"], new Set(["0xa", "0xb"]));
  assert.deepEqual(Object.keys(out), ["0xa", "0xb"]);
  assert.deepEqual(out["0xa"].upnl, { long: 1e5, short: -3e4 });
  assert.deepEqual(out["0xa"].top.map((p) => p.coin), ["BTC", "ETH"]);
  assert.deepEqual(out["0xb"], { longUsd: 0, shortUsd: 0, n: 0, largest: null });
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
  // the table's column: signed and coloured by side, "none" under $100K, n/a when not read
  assert.deepEqual(holdsSigned(DATA.holdings[TOP[0].address]), { s: "none" });
  assert.deepEqual(holdsSigned(DATA.holdings[TOP[2].address]), { s: "-$105M", side: "short" });
  assert.deepEqual(holdsSigned(undefined), { s: "n/a" });
  assert.deepEqual(holdsSigned(h(3e6, 1e6)), { s: "+$2.00M", side: "long" });
  assert.deepEqual(holdsSigned(h(5e5, 5e5)), { s: "$0" });
  assert.deepEqual(holdsSigned(h(0, 0, 0)), { s: "none" });
  assert.equal(holdsNet(h(3e6, 1e6)), 2e6);
});

test("cold cache (nothing read): ranking and holdings stay, every how cell is n/a, the tiles are n/a, no $0 claims", () => {
  const views = traderViews(TOP, {}, DATA.holdings, NOW);
  assert.equal(views.length, TOP_TRADERS_SHOWN);
  const rows = views.map((v) => traderRow(v, null));
  const table = topTradersTable(views, rows);
  assert.equal(table.length, 10);
  for (const r of table) assert.equal(r.length, TOP_TRADERS_TABLE_COLUMNS.length);
  // #, Account, 30D PnL, Style, Made most on, Long, Short, Funding, Explained, Win, Trades, Peak size, Holds now
  assert.deepEqual(TOP_TRADERS_TABLE_COLUMNS.map((c) => c.label), ["#", "Account", "30D PnL", "Style", "Made most on", "Long", "Short", "Funding", "Explained", "Win", "Trades", "Peak size", "Holds now"]);
  assert.deepEqual(table[0], ["1", "0x5b5d…c060", "+$101M", "n/a", "n/a", "n/a", "n/a", "n/a", "n/a", "n/a", "n/a", "n/a", "none"]);
  assert.deepEqual(table[1].slice(1, 3), ["0xb83d…6e36", "+$84.0M"]);
  // #3: what it holds now is known (the minute read); everything the positions history answers is n/a, never $0
  assert.deepEqual(table[2], ["3", "0x45d2…4029", "+$38.0M", "n/a", "n/a", "n/a", "n/a", "n/a", "n/a", "n/a", "n/a", "n/a", "-$105M"]);
  assert.equal(table[9][2], "+$19.2M");
  for (const r of rows) {
    assert.deepEqual([r.topCoin, r.split, r.win, r.trades, r.style, r.detail.line, r.detail.best, r.detail.lanes], [null, null, null, null, null, null, null, null]);
    assert.equal(r.read, false);
  }
  // the detail's facts: only the two the leaderboard answers (PnL over volume, the volume) have values; the rest n/a
  const facts = Object.fromEntries(rows[0].detail.facts.map((f) => [f.label, f.value]));
  assert.deepEqual(facts, { Explained: "n/a", "Peak size": "n/a", Leverage: "n/a", "Median hold": "n/a", Funding: "n/a", "PnL / volume": "+14.1%", "Volume 30D": "$718M" });
  assert.ok(Math.abs(TOP[0].pnl / TOP[0].vlm - 0.141) < 0.0005, "PnL / volume is the leaderboard's own month PnL over its month volume");
  // the positions a detail lists come from the minute read even so
  assert.deepEqual(rows[2].detail.positions.map((p) => p.coin), ["HYPE", "BTC", "ETH", "ZEC", "PUMP", "ENA", "FARTCOIN"]);
  assert.equal(rows[2].detail.positionsOpen, 49);
  assert.deepEqual(rows[0].detail.positions, []);
  const tiles = topTradersTiles(views);
  assert.deepEqual(tiles.map((t) => [t.label, t.value]), [["PnL from shorts", null], ["Made most on", null], ["Median win", null]]);
  assert.equal(topTradersAnswer(views), "Of the top 10 by 30-day PnL (0 with positions read): n/a of the positions PnL from shorts, made most on n/a, median win n/a.");
  assert.deepEqual(topTradersTiles([]), []);
  // "How to read this": when each file was read, and every rank whose positions were not read
  const how = Object.fromEntries(topTradersHow({ leaderboardAt: "Dec 2, 19:14 UTC", positionsAt: "Dec 2, 20:08 UTC", heldAt: null, views }).map((h) => [h.dt, h.dd]));
  assert.equal(how.Leaderboard, "Dec 2, 19:14 UTC");
  assert.equal(how["Positions now"], "Dec 2, 20:08 UTC");
  assert.equal(how["Held read"], "n/a");
  assert.equal(how["Not read"], "#1 to #10");
  assert.equal(how.Capped, undefined);
  assert.equal(how["Min volume"], "$1M, 30 days");
  assert.equal(how["Holds now"], "net notional, none under $100K");
  assert.equal(how.Excluded, "HLP and its vaults");
});
