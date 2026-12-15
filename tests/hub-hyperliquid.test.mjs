import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HLP_VAULT, hlpExclusions, oldestStateTime, parseMarks, parseWhales, pickWhaleCandidates } from "../lib/hub/hyperliquid.ts";
import * as hyperliquidModule from "../lib/hub/hyperliquid.ts";
import { shownPx } from "../lib/hub/market.ts";
// market track, B5 (Dec 14, 2026): hub-marks-v4's taoPerp and hub-whales-v6's largest accounts, on the real reads
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { marketCoins } from "../lib/hub/market.ts";
import { marketAnswer, marketStats, marketTable, marketTiles, moverLists } from "../lib/hub/charts/heatmap.ts";
import { layoutLongShort, longShortAnswer, longShortHow, longShortSource, longShortTable, longShortTiles, longShortTotals, roundSplit, topCoins } from "../lib/hub/charts/longShort.ts";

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

// ---------- Market track, B5 (Dec 14, 2026): hub-marks-v4 (TAO's perp context) and hub-whales-v6 (largest accounts)

const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const hash = (x) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);
const ADDRESS_LIKE = /0x[0-9a-fA-F]{40}/;

/** The crypto heatmap's derived output (what MarketHeatmap.tsx renders from), as the base commit computed it. */
function heatmapOut(m) {
  const coins = marketCoins(m.coins);
  return {
    coins,
    stats: [marketStats(coins, "vol"), marketStats(coins, "oi")],
    movers: moverLists(coins),
    tiles: [marketTiles(coins, "vol"), marketTiles(coins, "oi")],
    table: marketTable(coins),
    answer: [marketAnswer(coins, "vol"), marketAnswer(coins, "oi")],
  };
}

/** The Whale tracker's derived output (what Whales.tsx renders from), as the base commit computed it. */
function trackerOut(d) {
  const rows = topCoins(d.byCoin).map(roundSplit);
  const totals = longShortTotals(d.byCoin, rows, { accountsWithPositions: d.accountsWithPositions, accounts: d.accountsAnswered, positions: d.positionsTotal });
  return {
    rows,
    totals,
    tiles: longShortTiles(totals),
    source: longShortSource(d.accountsAnswered, rows.length, d.byCoin.length),
    answer: longShortAnswer({ rows }),
    how: longShortHow({ rows }, totals),
    table: longShortTable({ rows }),
    layouts: [320, 390, 600, 840, 1040].map((w) => layoutLongShort({ rows }, w)),
  };
}

const dec2Whales = () => {
  const ex = new Set([HLP_VAULT, ...fixture("hl-hlp-exclusions-2026-12-02.json")]);
  const st = gz("hl-states-2026-12-02.json.gz");
  const wa = pickWhaleCandidates(gz("hl-leaderboard-2026-12-02.json.gz"), ex).whales.map((w) => w.address);
  return { st, wa, data: parseWhales(wa.filter((a) => st[a]).map((a) => ({ address: a, state: st[a] })), { queried: wa.length, whales: wa }) };
};
const dec14Whales = () => {
  const fx = gz("hl-whale-states-2026-12-14.json.gz");
  return { fx, data: parseWhales(fx.answers, { queried: fx.queried, whales: fx.answers.map((a) => a.address) }) };
};

test("taoPerp: TAO's funding, premium, oracle, base volume and max leverage, by name, on the Dec 14 read", () => {
  const raw = gz("hl-meta-ctxs-2026-12-14.json.gz");
  const m = parseMarks(raw);
  // the answer's own TAO entry (index 116 on Dec 14): funding "0.0000125", premium "-0.0005053227", oraclePx "148.42",
  // dayBaseVlm "13136.124", maxLeverage 5
  assert.equal(raw[0].universe[116].name, "TAO");
  assert.deepEqual(m.taoPerp, { funding: 0.0000125, premium: -0.0005053227, oraclePx: 148.42, dayBaseVlm: 13136.124, maxLeverage: 5 });
  // by name, never by index: a reversed universe gives the same context
  const order = raw[0].universe.map((_, i) => i).reverse();
  const reversed = [{ ...raw[0], universe: order.map((i) => raw[0].universe[i]) }, order.map((i) => raw[1][i])];
  assert.deepEqual(parseMarks(reversed).taoPerp, m.taoPerp);
  // Dec 4: a different read, a different context
  assert.deepEqual(parseMarks(gz("hl-meta-ctxs-2026-12-04.json.gz")).taoPerp, { funding: 0.0000125, premium: -0.0001515593, oraclePx: 171.55, dayBaseVlm: 52918.176, maxLeverage: 5 });
});

test("taoPerp: null without TAO, for a delisted or doubled TAO; an unreadable field alone reads null", () => {
  const raw = gz("hl-meta-ctxs-2026-12-14.json.gz");
  const at = raw[0].universe.findIndex((u) => u.name === "TAO");
  const edit = (f) => {
    const r = structuredClone(raw);
    f(r[0].universe, r[1]);
    return parseMarks(r).taoPerp;
  };
  assert.equal(edit((u) => (u[at] = { ...u[at], name: "TAOX" })), null);
  assert.equal(edit((u) => (u[at] = { ...u[at], isDelisted: true })), null);
  assert.equal(edit((u, c) => (u.push({ ...u[at] }), c.push({ ...c[at] }))), null);
  const bad = edit((u, c) => (c[at] = { ...c[at], funding: "1e-5", oraclePx: "0", dayBaseVlm: "-3" }));
  assert.deepEqual(bad, { funding: null, premium: -0.0005053227, oraclePx: null, dayBaseVlm: null, maxLeverage: 5 });
  assert.equal(edit((u, c) => (c[at] = { ...c[at], funding: "-0.0000142352" })).funding, -0.0000142352);
});

test("v4 marks: the coins and the crypto heatmap's derived output are exactly the base commit's (bc9a5d7), on both reads", () => {
  // sha256 of the base commit's parseMarks output and of the heatmap's derived output (tiles, stats, movers, table,
  // answers), computed at bc9a5d7 before this change
  const BASE = {
    "hl-meta-ctxs-2026-12-04.json.gz": ["18e425f90e253fa2", "839e1b67c6b7e1cc"],
    "hl-meta-ctxs-2026-12-14.json.gz": ["eb0e0c2364fab093", "8b1a49f52bfbd686"],
  };
  for (const [f, [data, derived]] of Object.entries(BASE)) {
    const m = parseMarks(gz(f));
    const { taoPerp, ...v3 } = m;
    assert.ok(taoPerp, f);
    assert.equal(hash(v3), data, `${f}: the coins and the count are v3's`);
    assert.equal(hash(heatmapOut(m)), derived, `${f}: the heatmap renders as before`);
  }
});

test("v6 whales: byCoin and the Whale tracker's derived output are exactly the base commit's (bc9a5d7), on both reads", () => {
  const BASE = { dec2: ["9047fac18b17ce46", "6e5496667d9ec0fc"], dec14: ["97508cb43f224614", "ed33250cd364a22d"] };
  for (const [name, d] of [["dec2", dec2Whales().data], ["dec14", dec14Whales().data]]) {
    const { largest, ...v5 } = d;
    assert.equal(largest.length, d.byCoin.length, name);
    assert.equal(hash(v5), BASE[name][0], `${name}: every v5 field as before`);
    assert.equal(hash(trackerOut(d)), BASE[name][1], `${name}: the tracker renders as before`);
  }
});

test("v6 whales: the largest account per coin and side is a number only, checked here against the raw positions", () => {
  for (const [name, { data, answers }] of [
    ["dec2", (() => { const { st, wa, data } = dec2Whales(); return { data, answers: wa.filter((a) => st[a]).map((a) => ({ address: a, state: st[a] })) }; })()],
    ["dec14", (() => { const { fx, data } = dec14Whales(); return { data, answers: fx.answers }; })()],
  ]) {
    // no address, no account row: the entry's text holds nothing address-like, each largest row three keys
    assert.ok(!ADDRESS_LIKE.test(JSON.stringify(data)), `${name}: no address in the entry`);
    for (const c of data.largest) {
      assert.deepEqual(Object.keys(c).sort(), ["coin", "long", "short"]);
      assert.ok(Number.isInteger(c.long) && Number.isInteger(c.short) && c.long >= 0 && c.short >= 0, `${name} ${c.coin}`);
    }
    // independently: per coin and side the largest account's summed positionValue, rounded up to the dollar
    const big = new Map();
    for (const { address, state } of answers) {
      for (const { position: p } of state.assetPositions || []) {
        const v = Number(p.positionValue);
        if (!(Number(p.szi) !== 0 && v > 0)) continue;
        const k = `${p.coin} ${Number(p.szi) > 0 ? "long" : "short"}`;
        const per = big.get(k) || new Map();
        per.set(address, (per.get(address) || 0) + v);
        big.set(k, per);
      }
    }
    for (const c of data.largest) {
      for (const side of ["long", "short"]) {
        const per = big.get(`${c.coin} ${side}`);
        assert.equal(c[side], per ? Math.ceil(Math.max(...per.values())) : 0, `${name} ${c.coin} ${side}`);
      }
    }
  }
  // TAO on Dec 14: 13 accounts, 4 long (one holds 620,303 of 642,917) and 9 short (one 619,124 of 1,047,992)
  const tao = dec14Whales().data;
  assert.deepEqual(tao.largest.find((c) => c.coin === "TAO"), { coin: "TAO", long: 620_303, short: 619_124 });
  const split = tao.byCoin.find((c) => c.coin === "TAO");
  assert.deepEqual([split.accounts, split.longN, split.shortN, Math.round(split.longUsd), Math.round(split.shortUsd)], [13, 4, 9, 642_917, 1_047_992]);
});
