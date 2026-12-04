// How the top traders made their 30-day PnL, from what they held (lib/hub/positions.ts): the real reads of Dec 4, 2026
// 00:08 UTC (fixtures/hub/hl-trader-held-2026-12-04.json.gz: for #1 and #10 of the leaderboard, every userFunding page
// and 1h candleSnapshot answer exactly as the positions read asked for them). The read is replayed through the same
// calls lib/hub/sources-traders.ts makes; every number checked is recomputed in this file straight from the raw
// answers (funding rows by hour, closes by hour), never taken from the code under test.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseCandles } from "../lib/hub/candles.ts";
import {
  BEST_HEAD,
  LANE_HEAD,
  bestRows,
  holdText,
  laneTableRows,
  lanesHeight,
  layoutTraderLanes,
  rowLabel,
  topTradersTable,
  traderFacts,
  traderLanesAnswer,
  traderRow,
} from "../lib/hub/charts/topTraders.ts";
import {
  FUNDING_PAGE,
  HOUR_MS,
  KEEP_COINS,
  PART_PAGES,
  POS_WINDOW_MS,
  QUARTER_H,
  bookOf,
  coinsToPrice,
  dayStartOf,
  fundingWeight,
  historySpans,
  hourCloses,
  mergeBooks,
  nextFundingPage,
  parseFundingPage,
  positionsView,
  quarterStarts,
  readFundingPart,
  trimBook,
  valueAt,
} from "../lib/hub/positions.ts";
import { coinName, explainedOf, madeMostOn, peakLeverage, sideSplit, topTradersAnswer, topTradersTiles, winOf } from "../lib/hub/topTraders.ts";

const DAY = 86_400_000;
const H = JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/hub/hl-trader-held-2026-12-04.json.gz", import.meta.url))).toString("utf8"));
const NOW = H.now;
const A1 = Object.keys(H.accounts).find((a) => a.startsWith("0x5b5d")); // #1: busy, its history read in day parts
const A10 = Object.keys(H.accounts).find((a) => a.startsWith("0x218a")); // #10: quiet, 30 days in one page

/** A fake info call serving the recorded answers (a funding page by its exact body, candles by coin), counting each use. */
function replay(address) {
  const acc = H.accounts[address];
  const key = (b) => (b.type === "candleSnapshot" ? `c:${b.req.coin}` : JSON.stringify({ type: b.type, user: b.user, startTime: b.startTime, endTime: b.endTime }));
  const map = new Map(acc.calls.map((c) => [key(c.body), c.answer]));
  const used = new Map();
  const weights = [];
  const call = async (body, maxWeight) => {
    const k = key(body);
    assert.ok(map.has(k), `the live read never asked ${k}`);
    used.set(k, (used.get(k) ?? 0) + 1);
    weights.push([body.type, maxWeight]);
    return map.get(k);
  };
  return { call, used, weights, recorded: acc.calls.length };
}

/** The read, the same steps as lib/hub/sources-traders.ts (history, today's quarters, the merge, the candles). */
async function read(address) {
  const r = replay(address);
  const day = dayStartOf(NOW);
  const from = day - POS_WINDOW_MS;
  const span = async (start, end, bookFrom, h) => {
    const books = [];
    let at = start;
    for (let i = 0; i < 12; i++) {
      const p = await readFundingPart(address, at, end, bookFrom, h, r.call);
      books.push(p.book);
      if (p.next === null) return mergeBooks(books, bookFrom, h);
      at = p.next;
    }
    throw new Error("more than 12 parts");
  };
  const probe = parseFundingPage(await r.call({ type: "userFunding", user: address, startTime: from, endTime: day - 1 }, fundingWeight(FUNDING_PAGE)));
  let hist;
  if (probe.raw < FUNDING_PAGE) hist = trimBook(bookOf(probe.rows, from, 30 * 24));
  else {
    const spans = [];
    for (const { start, h } of historySpans(from, day)) spans.push(await span(start, start + h * HOUR_MS - 1, start, h));
    hist = trimBook(mergeBooks(spans, from, 30 * 24));
  }
  const quarters = [];
  for (const q of quarterStarts(day, NOW)) quarters.push(await span(q, q + QUARTER_H * HOUR_MS - 1, q, QUARTER_H));
  const book = mergeBooks([hist, mergeBooks(quarters, day, 24)], from, 31 * 24);
  const cf = Math.floor(NOW / HOUR_MS) * HOUR_MS - 31 * DAY;
  const prices = {};
  for (const coin of coinsToPrice(book)) prices[coin] = hourCloses(parseCandles(await r.call({ type: "candleSnapshot", req: { coin, interval: "1h", startTime: cf, endTime: NOW } }, 33)), cf, 31 * 24 + 2);
  return { r, book, view: positionsView(book, prices, NOW), probe };
}

// ------------------------------------------------------------------------------------------------------------------
// The independent recompute (no hub code): the raw funding rows by hour, the raw closes by hour.

const num = (v) => Number(v);
/** Every funding row of the answers, deduped by time and coin (a full page restarts at its last row's millisecond). */
function rawRows(calls) {
  const seen = new Map();
  for (const c of calls) {
    if (c.body.type !== "userFunding") continue;
    for (const r of c.answer) seen.set(`${r.time}|${r.delta.coin}`, r);
  }
  return [...seen.values()];
}
/** By coin: hour start -> size held, funding paid, notional; a row of k samples covers k hours from its own. */
function byHour(rows) {
  const coins = {};
  for (const r of rows) {
    const d = r.delta;
    const k = d.nSamples ?? 1;
    const t0 = Math.floor(r.time / HOUR_MS) * HOUR_MS;
    const rate = num(d.fundingRate);
    for (let j = 0; j < k; j++) {
      const t = t0 + j * HOUR_MS;
      const c = (coins[d.coin] ??= new Map());
      c.set(t, { szi: num(d.szi), usdc: num(d.usdc) / k, ntl: rate ? Math.abs(num(d.usdc) / (rate * k)) : 0 });
    }
  }
  return coins;
}
function closesOf(calls, coin) {
  const c = calls.find((x) => x.body.type === "candleSnapshot" && x.body.req.coin === coin);
  return new Map(c.answer.map((k) => [k.t, num(k.c)]));
}
/** The window's hours: after the hour 30 days before now, up to and including now's hour. */
const W0 = Math.floor((NOW - POS_WINDOW_MS) / HOUR_MS) * HOUR_MS + HOUR_MS;
const W1 = Math.floor(NOW / HOUR_MS) * HOUR_MS;
const hours = [];
for (let t = W0; t <= W1; t += HOUR_MS) hours.push(t);

function recompute(calls, coins) {
  const h = byHour(rawRows(calls));
  let funding = 0;
  let peak = 0;
  for (const t of hours) {
    let gross = 0;
    for (const c of Object.values(h)) {
      const x = c.get(t);
      if (!x) continue;
      funding += x.usdc;
      gross += x.ntl;
    }
    peak = Math.max(peak, gross);
  }
  const lanes = {};
  let trades = 0;
  let wins = 0;
  for (const coin of coins) {
    const px = closesOf(calls, coin);
    const l = { pnl: 0, long: 0, short: 0, runs: [] };
    let run = null;
    for (const t of hours) {
      const sz = h[coin]?.get(t)?.szi ?? 0;
      const side = sz > 0 ? "long" : sz < 0 ? "short" : null;
      if (run && run.side !== side) {
        l.runs.push(run);
        run = null;
      }
      if (side && !run) run = { side, start: t, pnl: 0 };
      const a = px.get(t - HOUR_MS);
      const b = px.get(t);
      if (run && a !== undefined && b !== undefined) {
        const v = sz * (b - a);
        run.pnl += v;
        l.pnl += v;
        l[side] += v;
      }
    }
    if (run) l.runs.push(run);
    trades += l.runs.length;
    wins += l.runs.filter((x) => x.pnl > 0).length;
    lanes[coin] = l;
  }
  return { funding, peak, lanes, trades, wins };
}
/** Coins by notional-hours over the window, most first. */
function rankedCoins(calls) {
  const h = byHour(rawRows(calls));
  return Object.entries(h)
    .map(([coin, m]) => [coin, hours.reduce((s, t) => s + (m.get(t)?.ntl ?? 0), 0)])
    .sort((a, b) => b[1] - a[1])
    .map(([c]) => c);
}
const near = (a, b, rel, abs = 1) => Math.abs(a - b) <= Math.max(abs, Math.abs(b) * rel);

const R1 = await read(A1);
const R10 = await read(A10);

test("paging: the funding pages, the 5-day blocks of the history, today's quarters", () => {
  assert.deepEqual(nextFundingPage([], 7), { start: 7 });
  assert.deepEqual(nextFundingPage([{ n: 499, last: 9 }], 7), { done: true, next: null });
  assert.deepEqual(nextFundingPage([{ n: FUNDING_PAGE, last: 9 }], 7), { start: 9 });
  const full = Array.from({ length: PART_PAGES }, (_, i) => ({ n: FUNDING_PAGE, last: 10 + i }));
  assert.deepEqual(nextFundingPage(full, 7), { done: true, next: 10 + PART_PAGES - 1 });
  const day = dayStartOf(NOW);
  assert.equal(day, Date.UTC(2026, 11, 4));
  // the blocks are aligned to the epoch, so a block read once is the same block every day after
  assert.deepEqual(
    historySpans(day - POS_WINDOW_MS, day).map((s) => [new Date(s.start).toISOString().slice(0, 10), s.h]),
    [["2026-11-03", 120], ["2026-11-08", 120], ["2026-11-13", 120], ["2026-11-18", 120], ["2026-11-23", 120], ["2026-11-28", 120], ["2026-12-03", 24]],
  );
  assert.deepEqual(quarterStarts(day, NOW), [day]);
  assert.deepEqual(quarterStarts(day, day + 13 * HOUR_MS), [day, day + 6 * HOUR_MS, day + 12 * HOUR_MS]);
  assert.deepEqual(quarterStarts(day, day + DAY + 5), [day, day + 6 * HOUR_MS, day + 12 * HOUR_MS, day + 18 * HOUR_MS]);
});

test("parseFundingPage: every recorded row parses; a day's row covers its samples; bad rows are counted, not kept", () => {
  for (const a of [A1, A10]) {
    for (const c of H.accounts[a].calls.filter((x) => x.body.type === "userFunding")) {
      const p = parseFundingPage(c.answer);
      assert.deepEqual([p.raw, p.bad, p.rows.length], [c.answer.length, 0, c.answer.length]);
      for (const [i, r] of p.rows.entries()) {
        const d = c.answer[i].delta;
        assert.equal(r.k, d.nSamples ?? 1);
        assert.equal(r.t % HOUR_MS, 0);
        if (num(d.fundingRate) !== 0) assert.ok(near(r.ntl, Math.abs(num(d.usdc) / (num(d.fundingRate) * r.k)), 1e-9));
      }
    }
  }
  // #10's 30 days: older days come as one row per coin and day (24 samples), the last 7 days hourly
  const ks = R10.probe.rows.reduce((m, r) => ((m[r.k] = (m[r.k] ?? 0) + 1), m), {});
  assert.deepEqual(ks, { 1: 336, 24: 46 });
  const ok = { time: NOW, delta: { type: "funding", coin: "BTC", szi: "-1", usdc: "2", fundingRate: "0" } };
  const p = parseFundingPage([ok, { time: NOW, delta: { type: "deposit" } }, { time: "x", delta: ok.delta }, { ...ok, delta: { ...ok.delta, nSamples: 25 } }]);
  assert.deepEqual([p.raw, p.bad, p.rows.length, p.rows[0].ntl], [4, 3, 1, null]);
  assert.throws(() => parseFundingPage({}), /not a list/);
});

test("the read #1 (busy) and #10 (quiet): the calls the live read made, each once, at the page's weight", () => {
  for (const R of [R1, R10]) {
    assert.equal(R.r.used.size, R.r.recorded, "every recorded answer used");
    for (const [k, n] of R.r.used) assert.equal(n, 1, `${k} asked once`);
    for (const [type, w] of R.r.weights) if (type === "userFunding") assert.equal(w, fundingWeight(FUNDING_PAGE));
  }
  assert.equal(fundingWeight(FUNDING_PAGE), 45);
  // #1's 30-day probe came back full (500 rows): the history was read in its blocks, a busy block in 5-page parts
  assert.equal(R1.probe.raw, FUNDING_PAGE);
  assert.equal(R1.r.recorded, 27);
  assert.equal(R10.probe.raw, 382);
  assert.equal(R10.r.recorded, 4);
  // the book keeps the 12 coins held most, of 29
  assert.equal(new Set(rawRows(H.accounts[A1].calls.slice(1)).map((r) => r.delta.coin)).size, 29);
  assert.equal(Object.keys(R1.book.coins).length, KEEP_COINS);
});

test("a part cut short by the minute's weight stops at the pages it read; the parts chained give the same book", async () => {
  // #1's block of Nov 8 to 12: 6 pages live (5 full, then 348 rows), read as one part of 5 pages and a second of 1
  const start = Date.UTC(2026, 10, 8);
  const end = start + 120 * HOUR_MS - 1;
  const chain = async (pagesPerPart) => {
    const r = replay(A1);
    const books = [];
    const parts = [];
    let at = start;
    for (;;) {
      let n = 0;
      const p = await readFundingPart(A1, at, end, start, 120, r.call, () => ++n < pagesPerPart);
      books.push(p.book);
      parts.push(p.pages);
      if (p.next === null) break;
      assert.ok(p.next > at, "a part always moves on");
      at = p.next;
    }
    return { book: mergeBooks(books, start, 120), parts, calls: [...r.used.values()].reduce((a, b) => a + b, 0) };
  };
  const whole = await chain(Infinity);
  assert.deepEqual(whole.parts, [PART_PAGES, 1]);
  for (const k of [1, 2, 3]) {
    const cut = await chain(k);
    assert.equal(cut.calls, whole.calls, `${k} page(s) a part: every page read once, none thrown away`);
    assert.ok(cut.parts.every((n) => n <= k));
    assert.deepEqual(Object.keys(cut.book.coins).sort(), Object.keys(whole.book.coins).sort());
    for (const [coin, c] of Object.entries(whole.book.coins)) {
      assert.deepEqual(cut.book.coins[coin].s, c.s, `${k}: ${coin} sizes`);
      assert.ok(Math.abs(cut.book.coins[coin].f - c.f) < 0.05, `${k}: ${coin} funding`);
    }
    for (let i = 0; i < 120; i++) assert.ok(Math.abs(cut.book.fund[i] - whole.book.fund[i]) < 0.05 && Math.abs(cut.book.gross[i] - whole.book.gross[i]) <= 1);
  }
});

test("#1 and #10 recomputed from the raw rows: PnL from the moves by coin and side, funding, peak, trades", () => {
  for (const [R, calls] of [
    [R1, H.accounts[A1].calls.slice(1)], // #1: the probe's rows are not used (its answer was full)
    [R10, H.accounts[A10].calls],
  ]) {
    const v = R.view;
    const priced = coinsToPrice(R.book);
    assert.deepEqual(priced, rankedCoins(calls).slice(0, 8), "the 8 coins held most (notional-hours) are priced");
    const x = recompute(calls, priced);
    assert.equal(v.hours, hours.length);
    assert.deepEqual([v.from, v.to], [W0, W1 + HOUR_MS]);
    assert.ok(near(v.funding, x.funding, 1e-6, 2), `funding ${v.funding} vs ${x.funding}`);
    assert.ok(near(v.peak, x.peak, 1e-6, 2), `peak ${v.peak} vs ${x.peak}`);
    assert.deepEqual([v.trades, v.wins], [x.trades, x.wins]);
    let all = 0;
    for (const l of v.lanes) {
      const y = x.lanes[l.coin];
      assert.ok(near(l.pnl, y.pnl, 1e-4), `${l.coin} ${l.pnl} vs ${y.pnl}`);
      assert.ok(near(l.long, y.long, 1e-4) && near(l.short, y.short, 1e-4), l.coin);
      assert.deepEqual(l.runs.map((r) => [r.s, r.side]), y.runs.map((r) => [r.start, r.side]));
    }
    for (const c of priced) all += x.lanes[c].pnl;
    assert.ok(near(v.pnl, all, 1e-4), `pnl ${v.pnl} vs ${all}`);
  }
  // the numbers as read on Dec 4 (USD): #1 short everything it held from Nov 4 and flat after Nov 16
  const v1 = R1.view;
  assert.deepEqual([v1.pnl, v1.long, v1.short, v1.funding, v1.trades, v1.wins], [85061068, 0, 85061068, 1325393, 8, 8]);
  assert.deepEqual(v1.lanes.map((l) => [l.coin, l.pnl]), [["ETH", 23742691], ["BTC", 23601531], ["ZEC", 11918824], ["HYPE", 11303309]]);
  assert.equal(v1.peak, 656347154);
  assert.equal(v1.peakAt, Date.UTC(2026, 10, 5));
  const v10 = R10.view;
  assert.deepEqual([v10.pnl, v10.long, v10.short, v10.funding, v10.trades, v10.wins], [23364733, 0, 23364733, 331924, 2, 2]);
  assert.deepEqual(v10.lanes.map((l) => [l.coin, l.pnl]), [["BTC", 20766561], ["ETH", 2598172]]);
  assert.equal(v10.pricedShare, 1);
  assert.ok(v1.pricedShare > 0.96 && v1.pricedShare < 0.97);
});

test("biggest trades: whole positions open to flat, never a single fill", () => {
  const rows = bestRows(R1.view.best);
  assert.deepEqual(BEST_HEAD, ["Coin", "Side", "From", "Held", "Peak", "Move", "PnL"]);
  assert.deepEqual(rows[0], ["ETH", "Short", "Nov 4", "12.9d", "$216M", "-19.6%", "+$23.7M"]);
  assert.deepEqual(rows.map((r) => r[0]), ["ETH", "BTC", "ZEC", "HYPE", "SOL"]);
  // each one: a run's first and last hour held; the move is the coin's own over those hours, from the raw closes
  const eth = R1.view.best[0];
  const px = closesOf(H.accounts[A1].calls, "ETH");
  assert.ok(near(eth.move, px.get(eth.end - HOUR_MS) / px.get(eth.start - HOUR_MS) - 1, 1e-4));
  assert.equal(eth.open, false);
  // #10 still holds both: "open", its hold the whole window
  assert.deepEqual(bestRows(R10.view.best).map((r) => [r[0], r[3]]), [["BTC", "30.0d, open"], ["ETH", "30.0d, open"]]);
  assert.equal(holdText(5 * HOUR_MS), "5h");
  assert.equal(holdText(null), "n/a");
});

test("the row, its facts, the lanes and the tiles over #1 and #10", () => {
  const row = (address, pnl, vlm) => ({ address, pnl, roi: 0, vlm, accountValue: 0 });
  // the leaderboard's numbers here are round test inputs (the formulas are checked, not the Dec 4 leaderboard)
  const v1 = { rank: 1, row: row(A1, 100e6, 700e6), pos: R1.view, posAt: NOW };
  const v10 = { rank: 10, row: row(A10, 25e6, 10e6), pos: R10.view, posAt: NOW };
  // the account values come with the fills read (the portfolio's month line): only the leverage reads them
  const v10av = { ...v10, how: { av: [[R10.view.peakAt - HOUR_MS, 24e6]], subAccounts: null } };
  assert.equal(madeMostOn(R1.view), "ETH");
  assert.equal(winOf(R1.view), 1);
  assert.deepEqual(sideSplit(R1.view), { long: 0, short: 1 });
  assert.equal(explainedOf(v1), (85061068 + 1325393) / 100e6);
  assert.equal(peakLeverage(v10av), 72001120 / 24e6);
  assert.equal(peakLeverage(v10), null);
  assert.equal(peakLeverage(v1), null, "no account values read: no leverage");
  assert.equal(valueAt([[1, 5], [3, 7]], 2), 5);
  assert.equal(valueAt([[1, 5], [3, 7]], 0), 5);
  assert.equal(valueAt([], 2), null);
  const f1 = Object.fromEntries(traderFacts(v1).map((f) => [f.label, f.value]));
  assert.deepEqual(f1, { Explained: "86%", "Peak size": "$656M", Leverage: "n/a", "Median hold": "12.9d", Funding: "+$1.33M", "PnL / volume": "+14.3%", "Volume 30D": "$700M" });
  assert.equal(Object.fromEntries(traderFacts(v10av).map((f) => [f.label, f.value])).Leverage, "3.0x");
  const r1 = traderRow(v1, null);
  assert.deepEqual([r1.topCoin, r1.split, r1.win, r1.trades, r1.read], ["ETH", { long: 0, short: 1 }, 1, "8", true]);
  assert.equal(rowLabel(r1), "Rank 1, 0x5b5d…c060, 30-day PnL +$100M, made most on ETH, long 0%, short 100%, win 100%, trades 8, style n/a");
  assert.deepEqual(topTradersTable([v1], [r1])[0].slice(3), ["n/a", "ETH", "$0", "+$85.1M", "+$1.33M", "86%", "100%", "8", "$656M", "n/a"]);
  // the lanes as text: one row per run, the coin's PnL on each
  assert.deepEqual(LANE_HEAD, ["Coin", "Side", "From", "To", "Peak", "Coin PnL"]);
  assert.deepEqual(laneTableRows(r1.detail.lanes)[0], ["ETH", "Short", "Nov 4", "Nov 16", "$216M", "+$23.7M"]);
  assert.deepEqual(laneTableRows(traderRow(v10, null).detail.lanes).map((r) => r[3]), ["now", "now"]);
  assert.equal(traderLanesAnswer(r1.detail.lanes), "Largest PnL from ETH, +$23.7M, held short.");
  assert.equal(coinName("xyz:SILVER"), "SILVER (xyz)");
  // the tiles: shorts' share, the coin made most on (its share of the group's PnL), the median win
  const tiles = topTradersTiles([v1, v10]);
  const btc = 23601531 + 20766561;
  const total = 85061068 + 23364733;
  assert.deepEqual(tiles.map((t) => [t.label, t.value, t.unit]), [["PnL from shorts", "100%", undefined], ["Made most on", "BTC", `${Math.round((btc / total) * 100)}% of PnL`], ["Median win", "100%", undefined]]);
  assert.equal(topTradersAnswer([v1, v10]), "Of the top 2 by 30-day PnL (2 with positions read): 100% of the positions PnL from shorts, made most on BTC at 41% of PnL, median win 100%.");
});

test("lanes chart: a lane per coin, short runs in coral only, a ring where a run opened, a dot where it went flat", () => {
  for (const [R, flat] of [[R1, true], [R10, false]]) {
    const p = { from: R.view.from, to: R.view.to, lanes: R.view.lanes };
    for (const w of [1040, 520, 358, 240]) {
      const m = layoutTraderLanes(p, w);
      assert.ok(!/NaN|Infinity|null|undefined/.test(JSON.stringify(m.nodes)), `${w}: finite`);
      assert.equal(m.h, lanesHeight(p.lanes.length));
      assert.equal(m.hits.length, p.lanes.length);
      for (const h of m.hits) assert.ok(h.h >= 44, "a 44 px hit per lane");
      assert.equal(m.hitMode, "y");
      for (const n of m.nodes) assert.ok(!/long|up\b|gold/i.test(n.c ?? "") || n.c === "viz-line s-other", `${n.c}: shorts only`);
      assert.equal(m.nodes.filter((n) => n.c === "m-ring-short").length, p.lanes.length, "one open ring per run");
      assert.equal(m.nodes.filter((n) => n.c === "m-short ring2").length, flat ? p.lanes.length : 0, "a flat dot only where it went flat");
      const labels = m.nodes.filter((n) => n.t === "text").map((n) => n.s);
      for (const l of p.lanes) assert.ok(labels.includes(l.coin), l.coin);
      assert.ok(labels.includes("Nov 4") || labels.includes("Nov 3"), labels.join(" "));
    }
    assert.deepEqual(layoutTraderLanes(p, 520).hits[0].tip.rows.map((r) => r.a), ["Short"]);
  }
  const none = layoutTraderLanes({ from: 0, to: 1, lanes: [] }, 400);
  assert.deepEqual([none.hits.length, none.h], [0, lanesHeight(0)]);
});

test("visible words: no en or em dashes, none of the banned phrases", () => {
  const p = { from: R1.view.from, to: R1.view.to, lanes: R1.view.lanes };
  const words = [
    ...bestRows(R1.view.best).flat(),
    ...bestRows(R10.view.best).flat(),
    ...laneTableRows(p).flat(),
    traderLanesAnswer(p),
    ...layoutTraderLanes(p, 520).nodes.filter((n) => n.t === "text").map((n) => n.s),
    ...layoutTraderLanes(p, 520).hits.flatMap((h) => [h.tip.value, h.tip.name, ...(h.tip.rows ?? []).flatMap((r) => [r.a, r.b])]),
  ].filter((s) => typeof s === "string");
  assert.ok(words.length > 60, `${words.length}`);
  for (const s of words) {
    assert.ok(!/[–—]/.test(s), `dash in "${s}"`);
    assert.ok(!/locked in|forever|for life|lifetime|coming soon|martinezaccess/i.test(s), s);
  }
});
