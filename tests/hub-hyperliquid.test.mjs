import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HLP_VAULT, hlpExclusions, oldestStateTime, parseMarks, parseWhales, pickWhaleCandidates } from "../lib/hub/hyperliquid.ts";
import * as hyperliquidModule from "../lib/hub/hyperliquid.ts";
import { shownPx } from "../lib/hub/market.ts";

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url), "utf8"));
const META = fixture("hl-meta-ctxs.json");
const STATES = fixture("hl-states.json");
const LEADERBOARD = fixture("hl-leaderboard.json");
const VAULT = fixture("hl-vault-details.json");
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} != ${b}`);

test("marks: every listed perp by name with its mark, prior mark, volume and OI; the Market pulse parser is gone", () => {
  const { coins, listed } = parseMarks(META);
  const [meta, ctxs] = META;
  // the small fixture lists 7 perps, MATIC delisted
  assert.deepEqual(coins.map((c) => c.coin), ["BTC", "ETH", "SOL", "AVAX", "TAO", "HYPE"]);
  assert.equal(listed, 6, "listed counts the perps that are not delisted");
  const tao = coins.find((c) => c.coin === "TAO");
  const ctx = ctxs[meta.universe.findIndex((u) => u.name === "TAO")];
  assert.deepEqual(tao, {
    coin: "TAO",
    markPx: Number(ctx.markPx),
    midPx: Number(ctx.midPx),
    prevDayPx: Number(ctx.prevDayPx),
    dayNtlVlm: Number(ctx.dayNtlVlm),
    openInterest: Number(ctx.openInterest),
  });
  close(tao.markPx / tao.prevDayPx - 1, Number(ctx.markPx) / Number(ctx.prevDayPx) - 1);
  // a book without a mid (null, "0", missing): no midPx, the mark stands in (lib/hub/market.ts shownPx)
  for (const midPx of [null, "0", undefined, "x"]) {
    const c2 = structuredClone(ctxs);
    c2[meta.universe.findIndex((u) => u.name === "TAO")].midPx = midPx;
    const t2 = parseMarks([meta, c2]).coins.find((c) => c.coin === "TAO");
    assert.equal("midPx" in t2, false, String(midPx));
    assert.equal(shownPx(t2), Number(ctx.markPx));
  }
  assert.equal(shownPx(tao), Number(ctx.midPx), "the mid when there is one");
  for (const gone of ["parsePulse", "PULSE_COINS", "explorerUrl", "EXPLORER_URL", "WHALE_POSITIONS_KEPT"]) assert.ok(!(gone in hyperliquidModule), gone);
});

test("marks: each context is paired with its own name, so a reordered universe gives the same perps", () => {
  const [meta, ctxs] = structuredClone(META);
  const order = meta.universe.map((_, i) => i).reverse();
  const shuffled = [{ ...meta, universe: order.map((i) => meta.universe[i]) }, order.map((i) => ctxs[i])];
  const byName = (d) => [...d.coins].sort((a, b) => (a.coin < b.coin ? -1 : 1));
  assert.deepEqual(byName(parseMarks(shuffled)), byName(parseMarks(META)));
});

test("marks: a delisted perp, or one without a finite positive mark and prior mark, is skipped (no oracle stands in)", () => {
  const [meta, ctxs] = structuredClone(META);
  const at = (name) => meta.universe.findIndex((u) => u.name === name);
  meta.universe[at("TAO")].isDelisted = true;
  ctxs[at("AVAX")].markPx = null;
  ctxs[at("ETH")].openInterest = "x";
  const first = parseMarks([meta, ctxs]);
  assert.deepEqual(first.coins.map((c) => c.coin), ["BTC", "ETH", "SOL", "HYPE"]);
  // AVAX is listed but has no mark: it counts as listed, so the heatmap can say it shows 4 of 5
  assert.equal(first.listed, 5);
  // an unreadable open interest or volume keeps the perp's mark (the TAO "Now" needs only the mark); only that field
  // is null, and the heatmap leaves the perp out
  const eth = first.coins.find((c) => c.coin === "ETH");
  assert.equal(eth.openInterest, null);
  assert.equal(eth.markPx, Number(ctxs[at("ETH")].markPx));
  ctxs[at("BTC")].dayNtlVlm = "-1";
  assert.equal(parseMarks([meta, ctxs]).coins.find((c) => c.coin === "BTC").dayNtlVlm, null);
  ctxs[at("SOL")].prevDayPx = "0";
  ctxs[at("ETH")].openInterest = "0";
  assert.deepEqual(parseMarks([meta, ctxs]).coins.map((c) => c.coin), ["BTC", "ETH", "HYPE"]);
  assert.equal(parseMarks([meta, ctxs]).coins.find((c) => c.coin === "ETH").openInterest, 0);
  // a name the hub would not show as it is (not letters and digits, or no capital or digit) is skipped
  const [m2, c2] = structuredClone(META);
  m2.universe[0].name = "BTC/USD";
  m2.universe[1].name = "other";
  assert.deepEqual(parseMarks([m2, c2]).coins.map((c) => c.coin), ["SOL", "AVAX", "TAO", "HYPE"]);
});

test("marks: answers it cannot trust throw, and so does one where under half the listed perps can be read", () => {
  assert.throws(() => parseMarks(null), { name: "BadData" });
  assert.throws(() => parseMarks([{ universe: [] }]), { name: "BadData" });
  assert.throws(() => parseMarks([{ universe: [{ name: "TAO" }] }, []]), { name: "BadData" });
  assert.throws(() => parseMarks([{ universe: [{ name: "TAO" }] }, [{ markPx: "0", oraclePx: "184" }]]), { name: "BadData" });
  const [meta, ctxs] = structuredClone(META);
  for (const c of ctxs.slice(0, 5)) delete c.prevDayPx;
  assert.throws(() => parseMarks([meta, ctxs]), /only 2 of 6 listed perps/);
});

test("whale list: no HLP family, active in the last 30 days, largest account value first, no nicknames", () => {
  const exclude = hlpExclusions(VAULT);
  assert.ok(exclude.has(HLP_VAULT));
  assert.equal(exclude.size, 1 + VAULT.relationship.data.childAddresses.length);
  const { whales: list } = pickWhaleCandidates(LEADERBOARD, exclude, 150);
  const rows = LEADERBOARD.leaderboardRows;
  const passive = rows[0].ethAddress.toLowerCase();
  const child = rows[1].ethAddress.toLowerCase();
  assert.ok(exclude.has(child), "fixture row 1 is an HLP child vault");
  assert.ok(!list.some((c) => c.address === passive), "no 30-day volume: left out");
  assert.ok(!list.some((c) => c.address === child), "HLP child: left out");
  assert.equal(list.length, rows.length - 2);
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].accountValue >= list[i].accountValue);
  for (const c of list) assert.deepEqual(Object.keys(c).sort(), ["accountValue", "address"]);
  assert.equal(pickWhaleCandidates(LEADERBOARD, exclude, 2).whales.length, 2);
  assert.throws(() => pickWhaleCandidates({}, exclude));
  assert.throws(() => hlpExclusions({}));
});

test("long vs short: side from the sign of size, notional from positionValue, sums and counts per coin", () => {
  const w = parseWhales(STATES, { queried: 5 });
  assert.equal(w.accountsQueried, 5);
  assert.equal(w.accountsAnswered, 4);
  assert.equal(w.accountsWithPositions, 3);
  const all = STATES.flatMap((s) => s.state.assetPositions.map((a) => ({ address: s.address, ...a.position })));
  assert.equal(w.positionsTotal, all.length);
  assert.ok(all.some((p) => Number(p.szi) > 0) && all.some((p) => Number(p.szi) < 0), "fixture has longs and shorts");
  assert.deepEqual(w.byCoin.map((c) => c.coin).sort(), [...new Set(all.map((p) => p.coin))].sort());
  for (const c of w.byCoin) {
    const mine = all.filter((p) => p.coin === c.coin);
    const longs = mine.filter((p) => Number(p.szi) > 0);
    const shorts = mine.filter((p) => Number(p.szi) < 0);
    close(c.longUsd, longs.reduce((s, p) => s + Number(p.positionValue), 0));
    close(c.shortUsd, shorts.reduce((s, p) => s + Number(p.positionValue), 0));
    assert.equal(c.longN, longs.length);
    assert.equal(c.shortN, shorts.length);
    assert.equal(c.accounts, new Set(mine.map((p) => p.address)).size);
    // each side's size weighted entry and summed uPnL (Dec 14, 2026); no position: no entry, $0 uPnL
    for (const [ps, entry, pnl] of [[longs, c.longEntry, c.longPnl], [shorts, c.shortEntry, c.shortPnl]]) {
      if (!ps.length) {
        assert.equal(entry, null);
        assert.equal(pnl, 0);
        continue;
      }
      const size = ps.reduce((s, p) => s + Math.abs(Number(p.szi)), 0);
      close(entry, ps.reduce((s, p) => s + Math.abs(Number(p.szi)) * Number(p.entryPx), 0) / size);
      close(pnl, ps.reduce((s, p) => s + Number(p.unrealizedPnl), 0));
    }
  }
  for (let i = 1; i < w.byCoin.length; i++) {
    assert.ok(w.byCoin[i - 1].longUsd + w.byCoin[i - 1].shortUsd >= w.byCoin[i].longUsd + w.byCoin[i].shortUsd);
  }
  assert.ok(!("positions" in w) && !("holdings" in w), "sums and counts only");
});

test("long vs short: only the whale list counts when it is given", () => {
  const whales = [STATES[0].address];
  const w = parseWhales(STATES, { queried: 1, whales });
  assert.equal(w.accountsAnswered, 1);
  assert.equal(w.positionsTotal, STATES[0].state.assetPositions.length);
  for (const c of w.byCoin) assert.equal(c.accounts, 1);
});

test("long vs short: ignores malformed entries, throws on no answers", () => {
  const bad = [
    { address: "0xnotanaddress", state: STATES[0].state },
    { address: STATES[1].address, state: { assetPositions: [{ position: { coin: "BTC", szi: "x" } }, { position: { coin: "<b>", szi: "1", positionValue: "1", entryPx: "1", unrealizedPnl: "0", leverage: { type: "cross", value: 1 } } }] } },
  ];
  const w = parseWhales(bad, { queried: 2 });
  assert.equal(w.accountsAnswered, 1);
  assert.equal(w.positionsTotal, 0);
  assert.deepEqual(w.byCoin, []);
  assert.throws(() => parseWhales([], { queried: 150 }));
  assert.throws(() => parseWhales([{ address: STATES[0].address, state: null }], { queried: 1 }));
});

test("the oldest answer time", () => {
  const times = STATES.map((s) => s.state.time);
  assert.equal(oldestStateTime(STATES, 1), Math.min(...times));
  assert.equal(oldestStateTime([{ state: {} }], 42), 42);
});
