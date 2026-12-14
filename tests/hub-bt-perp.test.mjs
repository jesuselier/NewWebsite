// TAO perp (market track B5, Dec 14, 2026): lib/hub/charts/funding.ts and the hourly funding loader's parser
// (lib/hub/hyperliquid.ts parseFunding, hub-hl-tao-funding-v1), on real reads of Hyperliquid's info API:
// tests/fixtures/hub/hl-tao-funding-2026-12-14.json.gz is POST /info {"type":"fundingHistory","coin":"TAO"} for the 90
// days to Dec 14, 2026, 21:13:01 UTC, in the 5 pages the loader reads (500, 500, 500, 500 and 160 rows, as they came);
// hl-meta-ctxs-2026-12-14.json.gz is the metaAndAssetCtxs answer of the same day (TAO by name); hl-whale-states-2026-12-14
// is the whale read (addresses replaced by placeholders). Every expected number is computed here from the raw answers,
// independently of the module under test, or written out by hand.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { FUNDING_PAGE_ROWS, TAO_PERP, parseFunding, parseMarks, parseWhales } from "../lib/hub/hyperliquid.ts";
import {
  DAILY_DAYS,
  FUNDING_DEFAULT,
  FUNDING_KEYS,
  FUNDING_RANGES,
  HOURS_A_YEAR,
  RESTING_RATE,
  WHALE_MAX_SHARE,
  WHALE_MIN_ACCOUNTS,
  WINDOW_HOURS,
  fundingAnswer,
  fundingPoints,
  fundingSeries,
  fundingTable,
  hourPct,
  layoutFunding,
  oiUsd,
  perpAge,
  perpHow,
  perpNow,
  perpTiles,
  whaleNet,
  whaleTile,
  windowMean,
  yearPct,
  yearly,
} from "../lib/hub/charts/funding.ts";
import { AGE_NOTE_AFTER } from "../lib/hub/freshness.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} != ${b}`);
const H = 3_600_000;
const D = 86_400_000;
const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;
const BANNED = /locked in|forever|for life|lifetime|coming soon|[\u2013\u2014]/i;

const FUND = gz("hl-tao-funding-2026-12-14.json.gz");
const RAW_ROWS = FUND.pages.flat();
const ROWS = parseFunding(FUND.pages);
const META = gz("hl-meta-ctxs-2026-12-14.json.gz");
const MARKS = parseMarks(META);
const TAO_ROW = MARKS.coins.find((c) => c.coin === "TAO");
const MARKS_AT = Date.parse("2026-12-14T17:00:00Z");
const WH = gz("hl-whale-states-2026-12-14.json.gz");
const WHALES = parseWhales(WH.answers, { queried: WH.queried, whales: WH.answers.map((a) => a.address) });

// ---------- the loader's parser: hub-hl-tao-funding-v1

test("fundingHistory: 5 pages as read, 2,160 hourly TAO rows over 90 days, oldest first, each on its hour", () => {
  assert.equal(FUND.request.coin, "TAO");
  assert.deepEqual(FUND.pages.map((p) => p.length), [500, 500, 500, 500, 160]);
  assert.equal(FUNDING_PAGE_ROWS, 500, "a full page is 500 rows: the loader asks again from the last row's time + 1");
  assert.equal(TAO_PERP, "TAO");
  assert.equal(ROWS.length, 2_160);
  assert.equal(new Date(ROWS[0][0]).toISOString(), "2026-09-15T22:00:00.000Z");
  assert.equal(new Date(ROWS.at(-1)[0]).toISOString(), "2026-12-14T21:00:00.000Z");
  for (let i = 1; i < ROWS.length; i++) assert.equal(ROWS[i][0] - ROWS[i - 1][0], H, "one row every hour, no gap on this read");
  // Hyperliquid stamps a payment a few ms past the hour (".043Z"): each row goes on its hour, its rate as sent
  for (const r of RAW_ROWS) {
    const at = Math.floor(r.time / H) * H;
    const row = ROWS.find((x) => x[0] === at);
    assert.equal(row[1], Number(r.fundingRate));
  }
});

test("fundingHistory: other coins and unreadable rows are skipped, a later row for the same hour wins, junk throws", () => {
  const t = Date.parse("2026-12-14T10:00:00.043Z");
  const rows = parseFunding([
    [
      { coin: "TAO", fundingRate: "0.0000125", premium: "0", time: t },
      { coin: "BTC", fundingRate: "0.0001", premium: "0", time: t + H },
      { coin: "TAO", fundingRate: "1e-5", premium: "0", time: t + 2 * H },
      { coin: "TAO", fundingRate: "0.00002", premium: "0", time: "1797000000000" },
      { coin: "TAO", fundingRate: "-0.0000142352", premium: "0", time: t + 3 * H },
    ],
    [{ coin: "TAO", fundingRate: "0.00003", premium: "0", time: t + 3 * H + 5 }],
  ]);
  assert.deepEqual(rows, [
    [Date.parse("2026-12-14T10:00:00Z"), 0.0000125],
    [Date.parse("2026-12-14T13:00:00Z"), 0.00003],
  ]);
  assert.throws(() => parseFunding([null]), { name: "BadData" });
  assert.throws(() => parseFunding([{ rows: [] }]), { name: "BadData" });
  assert.throws(() => parseFunding([[]]), { name: "BadData" }, "no TAO row at all: the last good entry is served");
  assert.throws(() => parseFunding([[{ coin: "BTC", fundingRate: "0.0001", time: t }]]), { name: "BadData" });
});

test("the loader: its own cache key, hourly, paged, with the hub's budget; the marks and whale keys moved to v4 and v6", () => {
  const src = read("lib/hub/sources.ts");
  assert.match(src, /\["hub-hl-tao-funding-v1"\],\s*\{ revalidate: 3600, tags: \["hub-tao-funding"\] \}/);
  assert.match(src, /type: "fundingHistory", coin: TAO_PERP, startTime: start, endTime: asOf/);
  assert.match(src, /settle\("funding", "Hyperliquid", \(\) => fundingCached\(\), "funding"\)/);
  assert.match(src, /\["hub-marks-v4"\]/);
  assert.match(src, /\["hub-whales-v6"\]/);
  for (const gone of ['["hub-marks-v3"]', '["hub-whales-v5"]']) assert.ok(!src.includes(gone), gone);
  assert.equal(AGE_NOTE_AFTER.funding, 3 * H);
});

// ---------- the numbers

test("annualising: the hourly rate times 8,760; Hyperliquid's resting rate is 0.00125% an hour, 10.95% a year", () => {
  assert.equal(HOURS_A_YEAR, 24 * 365);
  assert.equal(RESTING_RATE, 0.0001 / 8);
  close(yearly(RESTING_RATE), 0.1095);
  assert.equal(yearPct(yearly(RESTING_RATE)), "10.95%");
  assert.equal(hourPct(RESTING_RATE), "0.00125%");
  // the live read of Dec 14, 21:13 UTC: -0.0000142352 an hour
  assert.equal(yearPct(yearly(-0.0000142352)), "-12.47%");
  assert.equal(hourPct(-0.0000142352), "-0.00142%");
  // small means keep a third decimal, never "0.00%"; zero has no sign
  assert.equal(yearPct(0.00042), "0.042%");
  assert.equal(yearPct(-0.0000001), "0.000%");
  assert.equal(yearPct(null), "n/a");
  assert.equal(hourPct(undefined), "n/a");
});

test("7D, 30D and 90D means: the hourly rows paid in the last 168, 720 and 2,160 hours, computed here from the raw rows", () => {
  const last = Math.max(...RAW_ROWS.map((r) => Math.floor(r.time / H) * H));
  for (const [hours, text, positive] of [
    [168, "4.94%", 136],
    [720, "0.15%", 476],
    [2160, "9.59%", 1888],
  ]) {
    const inWin = RAW_ROWS.filter((r) => Math.floor(r.time / H) * H > last - hours * H).map((r) => Number(r.fundingRate));
    const mean = inWin.reduce((a, b) => a + b, 0) / inWin.length;
    const m = windowMean(ROWS, hours);
    assert.equal(m.n, hours);
    assert.equal(inWin.length, hours);
    close(m.mean, mean);
    assert.equal(yearPct(yearly(m.mean)), text);
    assert.equal(m.positive, inWin.filter((x) => x > 0).length);
    assert.equal(m.positive, positive);
    assert.equal(m.to, last);
    assert.equal(m.from, last - (hours - 1) * H);
  }
  assert.deepEqual(WINDOW_HOURS, { "7D": 168, "30D": 720, "90D": 2160 });
  // a missing hour is left out, never filled in
  const gappy = ROWS.filter((_, i) => i % 10 !== 3);
  const m = windowMean(gappy, 168);
  assert.ok(m.n < 168 && m.n > 140);
  const kept = gappy.filter((r) => r[0] > gappy.at(-1)[0] - 168 * H);
  close(m.mean, kept.reduce((a, r) => a + r[1], 0) / kept.length);
  assert.deepEqual(windowMean([], 168), { hours: 168, n: 0, mean: null, from: null, to: null, positive: 0 });
});

test("the browser's series: 168 hourly slots and 90 UTC days' mean rates, today so far, about 3.4 KB", () => {
  const s = fundingSeries(ROWS);
  assert.equal(s.hourly.length, 168);
  assert.equal(s.h0, ROWS.at(-1)[0] - 167 * H);
  assert.deepEqual(s.hourly, ROWS.slice(-168).map((r) => r[1]));
  assert.equal(DAILY_DAYS, 90);
  assert.equal(s.daily.length, 90);
  assert.equal(s.d0 * D, Date.parse("2026-09-16T00:00:00Z"));
  // independently: each UTC day's mean of the hourly rates paid that day
  const days = new Map();
  for (const r of RAW_ROWS) {
    const day = Math.floor(r.time / D);
    const e = days.get(day) || [];
    e.push(Number(r.fundingRate));
    days.set(day, e);
  }
  for (let i = 0; i < 90; i++) {
    const e = days.get(s.d0 + i);
    assert.equal(s.hours[i], e.length, `day ${i}`);
    close(s.daily[i], e.reduce((a, b) => a + b, 0) / e.length, 1e-7);
  }
  // Sep 15 (2 hours of the read) falls outside the 90 days; Dec 14 is today so far, 22 hours (00:00 to 21:00)
  assert.equal(s.hours.at(-1), 22);
  assert.equal(s.hours.slice(0, -1).every((h) => h === 24), true);
  const bytes = JSON.stringify(s).length;
  assert.ok(bytes < 4_000, `${bytes} bytes`);
  assert.equal(fundingSeries([]), null);
  // a gap: an hour without a row is null in the hourly slots and counts no hour in its day
  const gap = ROWS.filter((r) => r[0] !== ROWS.at(-5)[0]);
  const g = fundingSeries(gap);
  assert.equal(g.hourly[163], null);
  assert.equal(g.hours.at(-1), 21);
});

test("the chart's points: 7D 168 hours, 30D and 90D one column a UTC day, the last marked today", () => {
  const s = fundingSeries(ROWS);
  assert.equal(FUNDING_DEFAULT, "7D");
  assert.deepEqual(FUNDING_RANGES, ["7D", "30D", "90D"]);
  const h = fundingPoints(s, "7D");
  assert.equal(h.length, 168);
  assert.ok(h.every((p) => p.hours === undefined));
  const d30 = fundingPoints(s, "30D");
  const d90 = fundingPoints(s, "90D");
  assert.equal(d30.length, 30);
  assert.equal(d90.length, 90);
  assert.deepEqual(d30, d90.slice(-30));
  assert.deepEqual(d90.map((p) => p.today === true), [...new Array(89).fill(false), true]);
  assert.equal(d90.at(-1).t, Date.parse("2026-12-14T00:00:00Z"));
});

// ---------- the tiles

test("tiles on the Dec 14 reads: funding now a year, 7D avg with 30D under it, OI as mark x contracts, volume, whales", () => {
  assert.deepEqual(MARKS.taoPerp, { funding: 0.0000125, premium: -0.0005053227, oraclePx: 148.42, dayBaseVlm: 13136.124, maxLeverage: 5 });
  const p = perpNow(TAO_ROW, MARKS.taoPerp, MARKS_AT);
  // the raw TAO context: openInterest "85704.078", markPx "148.32", dayNtlVlm "1959554.25352"
  const i = META[0].universe.findIndex((u) => u.name === "TAO");
  const ctx = META[1][i];
  close(oiUsd(p), Number(ctx.openInterest) * Number(ctx.markPx));
  const m7 = windowMean(ROWS, 168);
  const m30 = windowMean(ROWS, 720);
  const w = whaleNet(WHALES.byCoin.find((c) => c.coin === "TAO"), WHALES.largest.find((c) => c.coin === "TAO"));
  const tiles = perpTiles(p, m7, m30, w);
  assert.deepEqual(tiles, [
    { label: "Funding now", value: "10.95%", sub: "0.00125% an hour" },
    { label: "Funding 7D avg", short: "Funding 7D", value: "4.94%", sub: "30D avg 0.15%" },
    { label: "Open interest", short: "OI", value: "$12.7M", sub: "85,704 TAO, Hyperliquid" },
    { label: "Volume 24h", short: "Vol 24h", value: "$1.96M", sub: "Vol/OI 0.15" },
    { label: "Whales net", value: "-$405K", tone: "short", sub: "Net short, 13 accounts" },
  ]);
  for (const t of tiles) {
    assert.ok(words(t.label) <= 4 && (!t.short || words(t.short) <= 2) && (!t.sub || words(t.sub) <= 6), t.label);
    assert.ok(!BANNED.test(JSON.stringify(t)), t.label);
  }
  // missing reads read n/a in place, never a guess
  const none = perpTiles(null, null, null, null);
  assert.deepEqual(none.map((t) => t.value), [null, null, null, null, null]);
  const noCtx = perpTiles(perpNow(TAO_ROW, null, MARKS_AT), m7, m30, w);
  assert.equal(noCtx[0].value, null, "no TAO context, no funding now");
  assert.equal(noCtx[2].value, "$12.7M");
});

test("whale guard: 3 or more accounts, none at half the TAO notional; a side's own figures only when both sides pass", () => {
  assert.equal(WHALE_MIN_ACCOUNTS, 3);
  assert.equal(WHALE_MAX_SHARE, 0.5);
  const split = (o) => ({ coin: "TAO", longUsd: 0, shortUsd: 0, longN: 0, shortN: 0, accounts: 0, longEntry: null, shortEntry: null, longPnl: null, shortPnl: null, ...o });
  // Dec 14: 13 accounts; the largest holds 620,303 of 1,690,909 (37%): the net shows; the long side's largest holds 96%
  // of it, so neither side's own figure is shown (the net and one side would give away the other)
  const tao = WHALES.byCoin.find((c) => c.coin === "TAO");
  const big = WHALES.largest.find((c) => c.coin === "TAO");
  const w = whaleNet(tao, big);
  assert.equal(w.state, "ok");
  close(w.net, tao.longUsd - tao.shortUsd);
  assert.equal(Math.round(w.net), -405_075);
  assert.equal(w.sides, null);
  assert.ok(big.long / (tao.longUsd + tao.shortUsd) < 0.5 && big.long / tao.longUsd >= 0.5);
  // fewer than 3 accounts
  assert.deepEqual(whaleNet(split({ longUsd: 5e6, shortUsd: 1e6, longN: 1, shortN: 1, accounts: 2 }), { coin: "TAO", long: 5e6, short: 1e6 }), { state: "few", accounts: 2 });
  // one account at half the notional or more (exactly half counts)
  const s3 = split({ longUsd: 600, shortUsd: 400, longN: 2, shortN: 2, accounts: 4 });
  assert.equal(whaleNet(s3, { coin: "TAO", long: 500, short: 200 }).state, "concentrated");
  assert.equal(whaleNet(s3, { coin: "TAO", long: 300, short: 499.99 }).state, "ok");
  // no tracked account on TAO; no largest figure to check (nothing is shown then)
  assert.deepEqual(whaleNet(undefined, undefined), { state: "none", accounts: 0 });
  assert.deepEqual(whaleNet(s3, undefined), { state: "unknown", accounts: 4 });
  // both sides pass: each side's notional and accounts are shown
  const both = split({ longUsd: 900, shortUsd: 600, longN: 3, shortN: 3, accounts: 6 });
  assert.deepEqual(whaleNet(both, { coin: "TAO", long: 400, short: 250 }), { state: "ok", accounts: 6, net: 300, sides: { long: 900, longN: 3, short: 600, shortN: 3 } });
  // a side under the guard (2 short accounts): the net shows, the sides do not
  const oneSide = split({ longUsd: 900, shortUsd: 600, longN: 4, shortN: 2, accounts: 6 });
  const os = whaleNet(oneSide, { coin: "TAO", long: 300, short: 290 });
  assert.equal(os.state, "ok");
  assert.equal(os.sides, null);
  // the tile: a number only when the guard passes, its state otherwise
  assert.deepEqual(whaleTile({ state: "few", accounts: 2 }), { label: "Whales net", value: "Guarded", sub: "2 accounts, needs 3" });
  assert.deepEqual(whaleTile({ state: "concentrated", accounts: 4 }), { label: "Whales net", value: "Guarded", sub: "one account 50% or more" });
  assert.deepEqual(whaleTile({ state: "none", accounts: 0 }), { label: "Whales net", value: "None", sub: "no tracked account" });
  assert.deepEqual(whaleTile({ state: "unknown", accounts: 4 }), { label: "Whales net", value: null });
  assert.deepEqual(whaleTile(null), { label: "Whales net", value: null });
  assert.deepEqual(whaleTile({ state: "ok", accounts: 6, net: 300, sides: null }), { label: "Whales net", value: "+$300", tone: "long", sub: "Net long, 6 accounts" });
});

test("the largest account's notional is never shown: not in the tiles, not in How to read this, never with an address", () => {
  const big = WHALES.largest.find((c) => c.coin === "TAO");
  const w = whaleNet(WHALES.byCoin.find((c) => c.coin === "TAO"), big);
  const p = perpNow(TAO_ROW, MARKS.taoPerp, MARKS_AT);
  const means = { m7: windowMean(ROWS, 168), m30: windowMean(ROWS, 720), m90: windowMean(ROWS, 2160) };
  const text = JSON.stringify([perpTiles(p, means.m7, means.m30, w), perpHow(p, means, w, WHALES.accountsAnswered)]);
  for (const v of [big.long, big.short]) {
    for (const s of [String(v), v.toLocaleString("en-US"), `$${(v / 1000).toFixed(0)}K`, `$${(v / 1000).toFixed(1)}K`]) {
      assert.ok(!text.includes(s), `largest ${s} shown`);
    }
  }
  assert.ok(!/0x[0-9a-fA-F]{6,}/.test(text), "no address");
  assert.ok(!/largest|single account/i.test(text), "no per account wording");
  // the guarded sides: not shown on Dec 14
  assert.ok(text.includes("not shown, a side is under the guard"));
  assert.ok(!text.includes("$643K") && !text.includes("$1.05M"), "no side total while a side is guarded");
});

test("How to read this: label and number lines, no dashes, no sentence over the hub's limits", () => {
  const p = perpNow(TAO_ROW, MARKS.taoPerp, MARKS_AT);
  const means = { m7: windowMean(ROWS, 168), m30: windowMean(ROWS, 720), m90: windowMean(ROWS, 2160) };
  const w = whaleNet(WHALES.byCoin.find((c) => c.coin === "TAO"), WHALES.largest.find((c) => c.coin === "TAO"));
  const how = perpHow(p, means, w, WHALES.accountsAnswered);
  const by = Object.fromEntries(how.map((h) => [h.term, h.text]));
  assert.equal(by["Now"], "0.00125% an hour, accruing, paid Dec 14, 18:00 UTC");
  assert.equal(by["7D avg"], "4.94%, 168 of 168 hours, Dec 7, 22:00 to Dec 14, 21:00 UTC");
  assert.equal(by["30D avg"], "0.15%, 720 of 720 hours, Nov 14, 22:00 to Dec 14, 21:00 UTC");
  assert.equal(by["90D avg"], "9.59%, 2,160 of 2,160 hours, Sep 15, 22:00 to Dec 14, 21:00 UTC");
  assert.equal(by["Hours positive"], "7D 81%, 30D 66%, 90D 87%");
  assert.equal(by[FUNDING_KEYS.rest], "0.00125% an hour, 10.95% a year, Hyperliquid's interest rate");
  assert.equal(by["Open interest"], "85,704.078 TAO x mark $148.32, $12.7M");
  assert.equal(by["Volume 24h"], "$1.96M, 13,136 TAO, rolling 24 hours");
  assert.equal(by["Mark, oracle"], "$148.32, $148.42");
  assert.equal(by["Max leverage"], "5x");
  assert.equal(by["Whales"], "13 accounts hold TAO of 150 tracked");
  assert.equal(by["Venue"], "Hyperliquid's TAO perpetual only, one venue");
  for (const h of how) {
    assert.ok(!BANNED.test(`${h.term} ${h.text}`), h.term);
    assert.ok(words(h.term) <= 3 && !/[.!?]$/.test(h.text), h.term);
  }
  // both sides passing: each side's notional and accounts
  const both = perpHow(null, null, { state: "ok", accounts: 6, net: 300, sides: { long: 900, longN: 3, short: 600, shortN: 3 } }, 150);
  assert.ok(both.some((h) => h.term === "Long side" && h.text === "$900, 3 accounts"));
  assert.ok(both.some((h) => h.term === "Short side" && h.text === "$600, 3 accounts"));
});

test("the age note follows whichever read turns old first, each at its own source's age", () => {
  const t = 1_797_282_781_155;
  assert.deepEqual(perpAge({ marks: t, funding: t, whales: t }), { source: "marks", asOf: t });
  // the funding history read 3 hours ago turns old before marks read now (3 h vs 10 min)
  assert.deepEqual(perpAge({ marks: t, funding: t - 2 * H - 55 * 60_000 }), { source: "funding", asOf: t - 2 * H - 55 * 60_000 });
  assert.deepEqual(perpAge({ marks: t, funding: t - H, whales: t - 6 * 60_000 }), { source: "whales", asOf: t - 6 * 60_000 });
  assert.deepEqual(perpAge({ marks: null, funding: t }), { source: "funding", asOf: t });
  assert.equal(perpAge({ marks: null, funding: null, whales: null }), null);
});

// ---------- the chart

test("chart: columns around zero in the long and short tokens, a thin neutral line at the resting rate, a hit a column", () => {
  const s = fundingSeries(ROWS);
  for (const [range, n] of [
    ["7D", 168],
    ["30D", 30],
    ["90D", 90],
  ]) {
    const pts = fundingPoints(s, range);
    for (const w of [320, 390, 760, 1000]) {
      const m = layoutFunding(pts, w);
      assert.equal(m.h, w < 600 ? 200 : 260);
      assert.equal(m.hits.length, n, `${range} at ${w}`);
      assert.equal(m.hitMode, "x");
      const cols = m.nodes.filter((x) => x.t === "path");
      const up = pts.filter((p) => p.rate > 0).length;
      const down = pts.filter((p) => p.rate < 0).length;
      assert.equal(cols.filter((c) => c.c === "m-long").length, up);
      assert.equal(cols.filter((c) => c.c === "m-short").length, down);
      const refs = m.nodes.filter((x) => x.t === "line" && x.c === "viz-ref");
      assert.equal(refs.length, 1, "one resting rate line");
      const zero = m.nodes.find((x) => x.t === "line" && x.c === "viz-axis");
      assert.ok(refs[0].y1 < zero.y1, "the resting rate sits above zero");
      // never gold, no dashes, labels only from the data
      assert.ok(!/gold|dash/i.test(JSON.stringify(m.nodes)));
      for (const t of m.nodes.filter((x) => x.t === "text")) assert.ok(!BANNED.test(t.s), t.s);
    }
  }
  const m = layoutFunding(fundingPoints(s, "7D"), 1000);
  const last = m.hits.at(-1);
  assert.deepEqual(last.tip, { value: "10.95% a year", name: "Dec 14, 21:00 UTC", rows: [{ key: "long", a: "0.00125% an hour", b: "Longs pay" }] });
  const neg = m.hits.find((h) => h.tip.value.startsWith("-"));
  assert.equal(neg.tip.rows[0].b, "Shorts pay");
  assert.equal(neg.tip.rows[0].key, "short");
  const daily = layoutFunding(fundingPoints(s, "30D"), 1000).hits.at(-1).tip;
  assert.equal(daily.name, "Dec 14, 22 h so far");
  assert.deepEqual(daily.rows[1], { a: "Mean of 22 hours", b: "today so far" });
  assert.deepEqual(layoutFunding(fundingPoints(s, "30D"), 1000).hits[0].tip.rows[1], { a: "Mean of 24 hours", b: undefined });
  // no funding at all: an empty frame at the chart's height
  const empty = layoutFunding([], 1000);
  assert.equal(empty.h, 260);
  assert.equal(empty.hits.length, 0);
});

test("table and summary: time, rate an hour and % a year, newest first; the summary from the range's own numbers", () => {
  const s = fundingSeries(ROWS);
  const t = fundingTable(fundingPoints(s, "7D"), "7D");
  assert.deepEqual(t.columns.map((c) => c.label), ["Time (UTC)", "Rate an hour", "% a year"]);
  assert.equal(t.rows.length, 168);
  assert.deepEqual(t.rows[0], ["Dec 14, 21:00 UTC", "0.00125%", "10.95%"]);
  const d = fundingTable(fundingPoints(s, "90D"), "90D");
  assert.deepEqual(d.columns.map((c) => c.label), ["Day (UTC)", "Mean an hour", "% a year"]);
  assert.equal(d.rows.length, 90);
  assert.equal(d.rows[0][0], "Dec 14, 22 h so far");
  assert.equal(d.rows.at(-1)[0], "Sep 16");
  assert.equal(
    fundingAnswer(fundingPoints(s, "7D"), "7D"),
    "TAO funding on Hyperliquid, hourly over the last 7 days: 10.95% a year at Dec 14, 21:00 UTC; the columns average 4.94% a year; longs paid in 136 of 168 hours.",
  );
  for (const x of [t.caption, d.caption]) assert.ok(!BANNED.test(x));
});

// ---------- the page

test("the panel: last in the Price group after TAO vs BTC, its own files, server numbers only, no whale's own figure", () => {
  const section = read("app/(swarm)/swarm/hub/_components/BittensorSection.tsx");
  const lines = section.split("\n");
  const tb = lines.findIndex((l) => l.includes("<TaoBtcPanel "));
  assert.match(lines[tb + 1], /^\s*<TaoPerpPanel marks=\{props\.marks\} perp=\{props\.perp\} renderedAt=\{renderedAt\} \/>$/);
  assert.equal(section.match(/<TaoPerpPanel\b/g).length, 1);
  const page = read("app/(swarm)/swarm/hub/page.tsx");
  assert.match(page, /perp=\{\{ whales, funding \}\}/);
  assert.match(page, /const fundingRead = getTaoFunding\(\);/);
  const panel = read("app/(swarm)/swarm/hub/_components/TaoPerpPanel.tsx");
  assert.match(panel, /id="taoperp"/);
  assert.match(panel, /title="TAO perp"/);
  assert.match(panel, /liveAge=\{false\}/);
  assert.match(panel, /<TaoPerp tiles=\{tiles\} how=\{how\} series=\{series\} title="Funding, % a year" \/>/);
  assert.ok(!/largest=|whales=\{/.test(panel.split("return (")[1]), "the client gets text and rates, never the whale read");
  const client = read("app/(swarm)/swarm/hub/_components/charts/TaoPerp.tsx");
  assert.match(client, /^"use client";/);
  assert.ok(!/lib\/hub\/sources|lib\/hub\/hyperliquid|largest|useLiveMids/.test(client), "no loader, no whale figure, no live mids");
  assert.match(client, /label: FUNDING_KEYS\.longs, key: "long"/);
  assert.match(client, /label: FUNDING_KEYS\.shorts, key: "short"/);
  assert.deepEqual(FUNDING_KEYS, { longs: "Longs pay", shorts: "Shorts pay", rest: "Resting rate" });
  // the CSS block: the panel's own classes, never gold
  const css = read("app/(swarm)/swarm/hub/charts-bittensor.css");
  const block = css.slice(css.indexOf("/* ---------- TAO perp (tp- classes"));
  assert.ok(block.length > 200 && /\.tp-p \.tiles\[data-n="5"\]/.test(block));
  const code = block.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/--swarm-gold|#F5C542|#D99A1E|dasharray/i.test(code), "comments may say never gold; code never uses it");
});

test("the browser's props: small, text and rates only, nothing address-like", () => {
  const p = perpNow(TAO_ROW, MARKS.taoPerp, MARKS_AT);
  const means = { m7: windowMean(ROWS, 168), m30: windowMean(ROWS, 720), m90: windowMean(ROWS, 2160) };
  const w = whaleNet(WHALES.byCoin.find((c) => c.coin === "TAO"), WHALES.largest.find((c) => c.coin === "TAO"));
  const props = { tiles: perpTiles(p, means.m7, means.m30, w), how: perpHow(p, means, w, WHALES.accountsAnswered), series: fundingSeries(ROWS), title: "Funding, % a year" };
  const json = JSON.stringify(props);
  assert.ok(json.length < 6_500, `${json.length} bytes`);
  assert.ok(!/0x[0-9a-fA-F]{40}/.test(json));
  assert.ok(!/"(?:long|short)":\d/.test(json), "no largest row");
});
