import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EXPLORER_URL, HLP_VAULT, PULSE_COINS, explorerUrl, hlpExclusions, longShare, oldestStateTime, parsePulse, parseWhales,
  pickWhaleCandidates,
} from "../lib/hub/hyperliquid.ts";

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url), "utf8"));
const META = fixture("hl-meta-ctxs.json");
const STATES = fixture("hl-states.json");
const LEADERBOARD = fixture("hl-leaderboard.json");
const VAULT = fixture("hl-vault-details.json");
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} != ${b}`);

test("pulse: the five coins by name, in order, with change, funding and open interest", () => {
  const { coins } = parsePulse(META);
  assert.deepEqual(coins.map((c) => c.coin), ["BTC", "ETH", "SOL", "TAO", "HYPE"]);
  assert.deepEqual(coins.map((c) => c.name), PULSE_COINS.map((c) => c.name));
  const btc = coins[0];
  assert.equal(btc.available, true);
  assert.equal(btc.markPx, 59741);
  close(btc.change24h, 59741 / 61070 - 1);
  assert.equal(btc.fundingHourly, 0.0000125);
  close(btc.fundingAnnualized, 0.0000125 * 24 * 365);
  assert.equal(btc.openInterestCoins, 35797.53798);
  close(btc.openInterestUsd, 35797.53798 * 59741);
  close(btc.volume24hUsd, 2804089385.4458756447);
  assert.ok(coins[1].fundingHourly < 0, "negative funding keeps its sign");
});

test("pulse: totals count listed markets only (the delisted MATIC is left out)", () => {
  const { totals } = parsePulse(META);
  const [meta, ctxs] = META;
  let oi = 0, vol = 0, listed = 0;
  meta.universe.forEach((u, i) => {
    if (u.isDelisted) return;
    listed++;
    oi += Number(ctxs[i].openInterest) * Number(ctxs[i].markPx);
    vol += Number(ctxs[i].dayNtlVlm);
  });
  assert.equal(totals.listedMarkets, 6);
  assert.equal(listed, 6);
  close(totals.openInterestUsd, oi);
  close(totals.volume24hUsd, vol);
});

test("pulse: a missing or delisted coin is unavailable, the others still show", () => {
  const [meta, ctxs] = structuredClone(META);
  const i = meta.universe.findIndex((u) => u.name === "TAO");
  meta.universe[i].isDelisted = true;
  const j = meta.universe.findIndex((u) => u.name === "HYPE");
  meta.universe.splice(j, 1);
  ctxs.splice(j, 1);
  const { coins } = parsePulse([meta, ctxs]);
  assert.equal(coins.find((c) => c.coin === "TAO").available, false);
  assert.equal(coins.find((c) => c.coin === "HYPE").available, false);
  assert.equal(coins.find((c) => c.coin === "BTC").available, true);
});

test("pulse: a missing mark falls back to the oracle price; no price 24h ago gives a null change", () => {
  const [meta, ctxs] = structuredClone(META);
  ctxs[0].markPx = null;
  ctxs[0].prevDayPx = null;
  const btc = parsePulse([meta, ctxs]).coins[0];
  assert.equal(btc.markPx, 59759.9);
  assert.equal(btc.change24h, null);
});

test("pulse: answers it cannot trust throw", () => {
  assert.throws(() => parsePulse(null));
  assert.throws(() => parsePulse([{ universe: [] }]));
  assert.throws(() => parsePulse([{ universe: [{ name: "BTC" }] }, []]));
  assert.throws(() => parsePulse([{ universe: [{ name: "DOGE" }] }, [{ markPx: "1", openInterest: "1", dayNtlVlm: "1", funding: "0" }]]));
});

test("whale list: no HLP family, active in the last 30 days, largest account value first, no nicknames", () => {
  const exclude = hlpExclusions(VAULT);
  assert.ok(exclude.has(HLP_VAULT));
  assert.equal(exclude.size, 1 + VAULT.relationship.data.childAddresses.length);
  const list = pickWhaleCandidates(LEADERBOARD, exclude, 150);
  const rows = LEADERBOARD.leaderboardRows;
  const passive = rows[0].ethAddress.toLowerCase();
  const child = rows[1].ethAddress.toLowerCase();
  assert.ok(exclude.has(child), "fixture row 1 is an HLP child vault");
  assert.ok(!list.some((c) => c.address === passive), "no 30-day volume: left out");
  assert.ok(!list.some((c) => c.address === child), "HLP child: left out");
  assert.equal(list.length, rows.length - 2);
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].accountValue >= list[i].accountValue);
  for (const c of list) assert.deepEqual(Object.keys(c).sort(), ["accountValue", "address"]);
  assert.equal(pickWhaleCandidates(LEADERBOARD, exclude, 2).length, 2);
  assert.throws(() => pickWhaleCandidates({}, exclude));
  assert.throws(() => hlpExclusions({}));
});

test("positions: side from the sign of size, notional, PnL sign, leverage, null liquidation price", () => {
  const w = parseWhales(STATES, 5);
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
    close(p.markPx, Number(raw.positionValue) / Math.abs(Number(raw.szi)), 1e-9);
    assert.ok(explorerUrl(p.address).startsWith(EXPLORER_URL));
  }
  assert.ok(w.positions.some((p) => p.liquidationPx === null), "fixture has a position with no liquidation price");
  assert.ok(w.positions.some((p) => p.leverageType === "isolated"), "fixture has an isolated position");
  assert.ok(w.positions.some((p) => p.side === "long") && w.positions.some((p) => p.side === "short"));
  assert.ok(w.positions.some((p) => p.unrealizedPnlUsd < 0) && w.positions.some((p) => p.unrealizedPnlUsd > 0));
});

test("long vs short: sums per coin, account counts, shares add to 100%", () => {
  const w = parseWhales(STATES, 4);
  const btc = w.byCoin.find((c) => c.coin === "BTC");
  const btcPositions = w.positions.filter((p) => p.coin === "BTC");
  close(btc.longUsd, btcPositions.filter((p) => p.side === "long").reduce((s, p) => s + p.notionalUsd, 0));
  close(btc.shortUsd, btcPositions.filter((p) => p.side === "short").reduce((s, p) => s + p.notionalUsd, 0));
  assert.equal(btc.accounts, new Set(btcPositions.map((p) => p.address)).size);
  for (let i = 1; i < w.byCoin.length; i++) {
    assert.ok(w.byCoin[i - 1].longUsd + w.byCoin[i - 1].shortUsd >= w.byCoin[i].longUsd + w.byCoin[i].shortUsd);
  }
  for (const c of w.byCoin) {
    const ls = longShare(c);
    assert.ok(ls >= 0 && ls <= 1);
    close(ls + (1 - ls), 1);
  }
  assert.equal(longShare({ coin: "X", longUsd: 0, shortUsd: 0, accounts: 0 }), null);
});

test("positions: keeps only the largest, ignores malformed entries, throws on no answers", () => {
  assert.equal(parseWhales(STATES, 4, 2).positions.length, 2);
  const bad = [
    { address: "0xnotanaddress", state: STATES[0].state },
    { address: STATES[1].address, state: { assetPositions: [{ position: { coin: "BTC", szi: "x" } }, { position: { coin: "<b>", szi: "1", positionValue: "1", entryPx: "1", unrealizedPnl: "0", leverage: { type: "cross", value: 1 } } }] } },
  ];
  const w = parseWhales(bad, 2);
  assert.equal(w.accountsAnswered, 1);
  assert.equal(w.positions.length, 0);
  assert.throws(() => parseWhales([], 150));
  assert.throws(() => parseWhales([{ address: STATES[0].address, state: null }], 1));
});

test("explorer links and the oldest answer time", () => {
  assert.equal(explorerUrl("0xfc27136e42af1732ddc9ce2605ea9bff1b959d9d"), "https://app.hyperliquid.xyz/explorer/address/0xfc27136e42af1732ddc9ce2605ea9bff1b959d9d");
  assert.equal(explorerUrl("javascript:alert(1)"), null);
  const times = STATES.map((s) => s.state.time);
  assert.equal(oldestStateTime(STATES, 1), Math.min(...times));
  assert.equal(oldestStateTime([{ state: {} }], 42), 42);
});
