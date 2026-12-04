import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EXPLORER_URL, HLP_VAULT, explorerUrl, hlpExclusions, oldestStateTime, parseMarks, parseWhales,
  pickWhaleCandidates,
} from "../lib/hub/hyperliquid.ts";
import * as hyperliquidModule from "../lib/hub/hyperliquid.ts";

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
    prevDayPx: Number(ctx.prevDayPx),
    dayNtlVlm: Number(ctx.dayNtlVlm),
    openInterest: Number(ctx.openInterest),
  });
  close(tao.markPx / tao.prevDayPx - 1, Number(ctx.markPx) / Number(ctx.prevDayPx) - 1);
  for (const gone of ["parsePulse", "PULSE_COINS"]) assert.ok(!(gone in hyperliquidModule), gone);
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
  // an unreadable open interest or volume keeps the perp's mark (the TAO "Now" and the round trips need only the
  // mark); only that field is null, and the heatmap leaves the perp out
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

test("positions: side from the sign of size, notional, PnL sign, leverage, null liquidation price", () => {
  const w = parseWhales(STATES, { queried: 5 });
  assert.equal(w.accountsQueried, 5);
  assert.equal(w.accountsAnswered, 4);
  assert.equal(w.accountsWithPositions, 3);
  const all = STATES.flatMap((s) => s.state.assetPositions);
  assert.equal(w.positionsTotal, all.length);
  for (let i = 1; i < w.positions.length; i++) assert.ok(w.positions[i - 1].notionalUsd >= w.positions[i].notionalUsd);
  for (const p of w.positions) {
    const raw = all.find((a) => a.position.coin === p.coin && Number(a.position.positionValue) === p.notionalUsd).position;
    assert.equal(p.side, Number(raw.szi) > 0 ? "long" : "short");
    assert.equal(p.size, Math.abs(Number(raw.szi)));
    assert.equal(p.entryPx, Number(raw.entryPx));
    assert.equal(p.unrealizedPnlUsd, Number(raw.unrealizedPnl));
    assert.equal(p.leverage, raw.leverage.value);
    assert.equal(p.leverageType, raw.leverage.type);
    assert.equal(p.liquidationPx, raw.liquidationPx == null ? null : Number(raw.liquidationPx));
    close(p.markPx, Number(raw.positionValue) / Math.abs(Number(raw.szi)), 1e-3); // the coin's one mark, within 0.1% of this position's own
    assert.ok(explorerUrl(p.address).startsWith(EXPLORER_URL));
  }
  assert.ok(w.positions.some((p) => p.liquidationPx === null), "fixture has a position with no liquidation price");
  assert.ok(w.positions.some((p) => p.leverageType === "isolated"), "fixture has an isolated position");
  assert.ok(w.positions.some((p) => p.side === "long") && w.positions.some((p) => p.side === "short"));
  assert.ok(w.positions.some((p) => p.unrealizedPnlUsd < 0) && w.positions.some((p) => p.unrealizedPnlUsd > 0));
});

test("long vs short: sums per coin, account counts, shares add to 100%", () => {
  const w = parseWhales(STATES, { queried: 4 });
  const btc = w.byCoin.find((c) => c.coin === "BTC");
  const btcPositions = w.positions.filter((p) => p.coin === "BTC");
  close(btc.longUsd, btcPositions.filter((p) => p.side === "long").reduce((s, p) => s + p.notionalUsd, 0));
  close(btc.shortUsd, btcPositions.filter((p) => p.side === "short").reduce((s, p) => s + p.notionalUsd, 0));
  assert.equal(btc.accounts, new Set(btcPositions.map((p) => p.address)).size);
  assert.equal(btc.longN, btcPositions.filter((p) => p.side === "long").length);
  assert.equal(btc.shortN, btcPositions.filter((p) => p.side === "short").length);
  for (let i = 1; i < w.byCoin.length; i++) {
    assert.ok(w.byCoin[i - 1].longUsd + w.byCoin[i - 1].shortUsd >= w.byCoin[i].longUsd + w.byCoin[i].shortUsd);
  }
});

test("positions: one mark per coin (the coin's notional over its size), the same in every row", () => {
  const w = parseWhales(STATES, { queried: 4, keep: 1000 });
  const byCoin = new Map();
  for (const p of w.positions) {
    if (!byCoin.has(p.coin)) byCoin.set(p.coin, p.markPx);
    assert.equal(p.markPx, byCoin.get(p.coin), `${p.coin}: one mark`);
    const same = w.positions.filter((q) => q.coin === p.coin);
    close(p.markPx, same.reduce((s, q) => s + q.notionalUsd, 0) / same.reduce((s, q) => s + q.size, 0), 1e-9);
  }
});

test("positions: keeps only the largest, ignores malformed entries, throws on no answers", () => {
  assert.equal(parseWhales(STATES, { queried: 4, keep: 2 }).positions.length, 2);
  const bad = [
    { address: "0xnotanaddress", state: STATES[0].state },
    { address: STATES[1].address, state: { assetPositions: [{ position: { coin: "BTC", szi: "x" } }, { position: { coin: "<b>", szi: "1", positionValue: "1", entryPx: "1", unrealizedPnl: "0", leverage: { type: "cross", value: 1 } } }] } },
  ];
  const w = parseWhales(bad, { queried: 2 });
  assert.equal(w.accountsAnswered, 1);
  assert.equal(w.positions.length, 0);
  assert.throws(() => parseWhales([], { queried: 150 }));
  assert.throws(() => parseWhales([{ address: STATES[0].address, state: null }], { queried: 1 }));
});

test("explorer links and the oldest answer time", () => {
  assert.equal(explorerUrl("0xfc27136e42af1732ddc9ce2605ea9bff1b959d9d"), "https://app.hyperliquid.xyz/explorer/address/0xfc27136e42af1732ddc9ce2605ea9bff1b959d9d");
  assert.equal(explorerUrl("javascript:alert(1)"), null);
  const times = STATES.map((s) => s.state.time);
  assert.equal(oldestStateTime(STATES, 1), Math.min(...times));
  assert.equal(oldestStateTime([{ state: {} }], 42), 42);
});
