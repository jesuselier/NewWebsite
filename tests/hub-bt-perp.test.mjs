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
import { FUNDING_FRESH_MS, FUNDING_PAGE_ROWS, TAO_PERP, mergeFunding, parseFunding, parseMarks, parseWhales, readFundingPages, taoPerpCtx } from "../lib/hub/hyperliquid.ts";
import {
  DAILY_DAYS,
  FUNDING_DEFAULT,
  FUNDING_KEYS,
  FUNDING_RANGES,
  FUNDING_UNIT,
  HOURS_A_YEAR,
  RESTING_RATE,
  WHALE_MAX_SHARE,
  YEAR_UNIT,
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
/** Relative closeness, for funding rates (about 1e-5): an absolute 1e-7 would pass a rate off by 1% (review N5). */
const rel = (a, b, eps = 1e-7) => assert.ok(Math.abs(a - b) <= eps * Math.abs(b), `${a} != ${b}`);
const H = 3_600_000;
const D = 86_400_000;
const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;
const BANNED = /locked in|forever|for life|lifetime|coming soon|[\u2013\u2014]/i;

const FUND = gz("hl-tao-funding-2026-12-14.json.gz");
/** When the fixture's read was made (Dec 14, 2026, 21:13:01 UTC): its UTC day is the one "so far". */
const READ_AT = FUND.readAt;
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
  // a page that is not a list throws even beside a good page (never skipped: review N5, H16)
  assert.throws(() => parseFunding([[{ coin: "TAO", fundingRate: "0.0000125", time: t }], {}]), { name: "BadData" });
  // a row stamped before 2020 is skipped (review N5, H12)
  assert.deepEqual(parseFunding([[{ coin: "TAO", fundingRate: "0.00002", time: 1e12 }, { coin: "TAO", fundingRate: "0.0000125", time: t }]]), [[Date.parse("2026-12-14T10:00:00Z"), 0.0000125]]);
  assert.throws(() => parseFunding([{ rows: [] }]), { name: "BadData" });
  assert.throws(() => parseFunding([[]]), { name: "BadData" }, "no TAO row at all: the last good entry is served");
  assert.throws(() => parseFunding([[{ coin: "BTC", fundingRate: "0.0001", time: t }]]), { name: "BadData" });
});

// the fixture's raw rows served the way Hyperliquid serves them: oldest first from startTime, at most `size` a request
const server = (rows, size = FUNDING_PAGE_ROWS) => {
  const calls = [];
  const post = async (body) => {
    calls.push(body);
    return rows.filter((r) => r.time >= body.startTime && r.time <= body.endTime).slice(0, size);
  };
  return { calls, post };
};

test("the paged read (readFundingPages): 5 requests, each from the last row's time + 1 ms, 2,160 rows to the newest hour", async () => {
  const { calls, post } = server(RAW_ROWS);
  const { startTime, endTime } = FUND.request;
  const rows = await readFundingPages(post, startTime, endTime);
  assert.deepEqual(rows, ROWS);
  assert.equal(calls.length, 5);
  const starts = [startTime, ...FUND.pages.slice(0, 4).map((p) => p.at(-1).time + 1)];
  assert.deepEqual(calls.map((c) => c.startTime), starts);
  assert.ok(calls.every((c) => c.type === "fundingHistory" && c.coin === "TAO" && c.endTime === endTime));
  // the hourly 7 day read: one request of 168 rows
  const week = server(RAW_ROWS);
  const recent = await readFundingPages(week.post, endTime - 7 * D, endTime);
  assert.equal(week.calls.length, 1);
  assert.deepEqual(recent, ROWS.slice(-168));
});

test("the paged read never stands a short read in for the current window: it throws instead (the last good entry stays)", async () => {
  const { startTime, endTime } = FUND.request;
  // Hyperliquid's page size falls to 100 rows: the read keeps paging (a short page does not end it) ...
  const small = server(RAW_ROWS, 100);
  await assert.rejects(readFundingPages(small.post, startTime, endTime, { maxPages: 8 }), { name: "BadData" }, "8 pages of 100 stop in October");
  assert.equal(small.calls.length, 8);
  const enough = server(RAW_ROWS, 100);
  assert.deepEqual(await readFundingPages(enough.post, startTime, endTime, { maxPages: 30 }), ROWS);
  assert.equal(enough.calls.length, 22);
  // ... and rows that stop more than 2 hours before the read's end throw (September as if it were now)
  assert.equal(FUNDING_FRESH_MS, 2 * H);
  const stale = server(RAW_ROWS.filter((r) => r.time < endTime - 3 * H));
  await assert.rejects(readFundingPages(stale.post, endTime - 7 * D, endTime), { name: "BadData" });
  // an answer that is not a list throws
  await assert.rejects(readFundingPages(async () => ({ error: "x" }), startTime, endTime), { name: "BadData" });
});

test("the two reads merged by hour: the 90 day history and the hourly 7 days, the recent row winning", () => {
  const history = ROWS.slice(0, -5);
  const recent = ROWS.slice(-168).map(([t, r], i) => [t, i === 0 ? r + 1e-6 : r]);
  const merged = mergeFunding(history, recent);
  assert.equal(merged.length, ROWS.length);
  assert.deepEqual(merged.slice(-167), ROWS.slice(-167));
  assert.equal(merged.at(-168)[1], ROWS.at(-168)[1] + 1e-6);
  assert.deepEqual(mergeFunding(ROWS, []), ROWS);
});

test("the loader: a daily 90 day entry and an hourly 7 day entry, paged by readFundingPages; the marks and whale keys moved to v4 and v6", () => {
  const src = read("lib/hub/sources.ts");
  assert.match(src, /\["hub-hl-tao-funding-v1"\], \{ revalidate: 86_400, tags: \["hub-tao-funding"\] \}/);
  assert.match(src, /\["hub-hl-tao-funding-7d-v1"\], \{ revalidate: 3600, tags: \["hub-tao-funding"\] \}/);
  assert.match(src, /export const FUNDING_DAYS = 90;/);
  assert.match(src, /export const FUNDING_RECENT_DAYS = 7;/);
  assert.match(src, /readFundingPages\(\(body\) => hlInfo\(body, budget\), asOf - days \* DAY, asOf,/);
  assert.match(src, /mergeFunding\(history\.data\.rows, recent\.data\.rows\)/);
  assert.ok(!/hlInfo\(\{ type: "fundingHistory"/.test(src), "the paging lives in readFundingPages only");
  assert.match(src, /\["hub-marks-v4"\]/);
  assert.match(src, /\["hub-whales-v6"\]/);
  for (const gone of ['["hub-marks-v3"]', '["hub-whales-v5"]']) assert.ok(!src.includes(gone), gone);
  assert.equal(AGE_NOTE_AFTER.funding, 3 * H);
});

test("TAO's context: a leverage that is not a whole number is not read (review N5, H05)", () => {
  const u = [{ name: "BTC", maxLeverage: 40 }, { name: "TAO", maxLeverage: 5.5 }];
  const c = [{}, { funding: "0.0000125", premium: "0", oraclePx: "150", dayBaseVlm: "10" }];
  assert.equal(taoPerpCtx(u, c).maxLeverage, null);
  assert.equal(taoPerpCtx([u[0], { name: "TAO", maxLeverage: 5 }], c).maxLeverage, 5);
  assert.equal(taoPerpCtx([u[0], { name: "TAO", maxLeverage: 0 }], c).maxLeverage, null);
});

// ---------- the numbers

test("annualising: the hourly rate times 8,760; Hyperliquid's resting rate is 0.00125% an hour, 10.95% a year", () => {
  assert.equal(HOURS_A_YEAR, 24 * 365);
  assert.equal(RESTING_RATE, 0.0001 / 8);
  close(yearly(RESTING_RATE), 0.1095);
  // signed like the axis: + when longs pay, - when shorts pay (review P6)
  assert.equal(yearPct(yearly(RESTING_RATE)), "+10.95%");
  assert.equal(hourPct(RESTING_RATE), "+0.00125%");
  // the live read of Dec 14, 21:13 UTC: -0.0000142352 an hour
  assert.equal(yearPct(yearly(-0.0000142352)), "-12.47%");
  assert.equal(hourPct(-0.0000142352), "-0.00142%");
  // two decimals a year in every column (review P5: "-0.076%" stood among "10.95%")
  assert.equal(yearPct(yearly(-0.0000000867)), "-0.08%");
  assert.equal(yearPct(0.00042), "+0.04%");
  // a rate that is not zero never reads as zero and keeps its sign (review P1: "0.00000% an hour" under "-0.004%")
  assert.equal(hourPct(-4.57e-9), "-0.00000046%");
  assert.equal(yearPct(yearly(-4.57e-9)), "-0.004%");
  assert.equal(hourPct(4e-8), "+0.000004%");
  assert.equal(yearPct(yearly(4e-8)), "+0.04%");
  assert.equal(yearPct(-0.0000001), "-0.00001%");
  for (const x of [-4.57e-9, 4e-8, -1e-10, 3.3e-9, -0.0000013972]) {
    assert.ok(!/^[+-]?0\.0+%$/.test(hourPct(x)) && !/^[+-]?0\.0+%$/.test(yearPct(yearly(x))), String(x));
    assert.equal(hourPct(x)[0], x < 0 ? "-" : "+");
  }
  // zero has no sign
  assert.equal(yearPct(0), "0.00%");
  assert.equal(hourPct(-0), "0.00000%");
  assert.equal(yearPct(null), "n/a");
  assert.equal(hourPct(undefined), "n/a");
});

test("7D, 30D and 90D means: the hourly rows paid in the last 168, 720 and 2,160 hours, computed here from the raw rows", () => {
  const last = Math.max(...RAW_ROWS.map((r) => Math.floor(r.time / H) * H));
  for (const [hours, text, positive] of [
    [168, "+4.94%", 136],
    [720, "+0.15%", 476],
    [2160, "+9.59%", 1888],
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
  // a zero rate is not positive (review N5, F07)
  const z = windowMean([[0, 0.00001], [H, 0], [2 * H, -0.00001]], 168);
  assert.equal(z.positive, 1);
  assert.equal(z.n, 3);
});

test("the browser's series: 168 hourly slots and 90 UTC days' mean rates, today so far, about 3.4 KB", () => {
  const s = fundingSeries(ROWS, READ_AT);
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
    rel(s.daily[i], e.reduce((a, b) => a + b, 0) / e.length);
  }
  // Sep 15 (2 hours of the read) falls outside the 90 days; Dec 14 is today so far, 22 hours (00:00 to 21:00)
  assert.equal(s.hours.at(-1), 22);
  assert.equal(s.hours.slice(0, -1).every((h) => h === 24), true);
  const bytes = JSON.stringify(s).length;
  assert.ok(bytes < 4_000, `${bytes} bytes`);
  assert.equal(fundingSeries([], READ_AT), null);
  // a gap: an hour without a row is null in the hourly slots and counts no hour in its day
  const gap = ROWS.filter((r) => r[0] !== ROWS.at(-5)[0]);
  const g = fundingSeries(gap, READ_AT);
  assert.equal(g.hourly[163], null);
  assert.equal(g.hours.at(-1), 21);
});

test("the chart's points: 7D 168 hours, 30D and 90D one column a UTC day, the last marked today", () => {
  const s = fundingSeries(ROWS, READ_AT);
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

test("tiles on the Dec 14 reads: funding now and 7D avg a year, OI as mark x contracts, volume, whales under the guard", () => {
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
  // the funding values carry "a year" (review P2); "a year" and "an hour" never split over two lines
  assert.equal(YEAR_UNIT, "a\u00a0year");
  assert.deepEqual(tiles, [
    { label: "Funding now", value: "+10.95%", unit: YEAR_UNIT, sub: "+0.00125% an\u00a0hour" },
    { label: "Funding 7D avg", short: "Funding 7D", value: "+4.94%", unit: YEAR_UNIT, sub: "30D avg +0.15%" },
    { label: "Open interest", short: "OI", value: "$12.7M", sub: "85,704 τ" },
    { label: "Volume 24h", short: "Vol 24h", value: "$1.96M", sub: "Vol/OI 0.15" },
    { label: "Whales net", value: "Guarded", sub: "concentrated side" },
  ]);
  for (const t of tiles) {
    assert.ok(words(t.label) <= 4 && (!t.short || words(t.short) <= 2) && (!t.sub || words(t.sub) <= 6), t.label);
    assert.ok(!BANNED.test(JSON.stringify(t)), t.label);
    // short enough for one line in the narrowest tile (review P3): about 133 px at 12 px in a five tile row from an
    // 880 px panel, 136 px at 11 px on a 390 px phone (the browser check measures them)
    assert.ok(!t.sub || t.sub.length <= 20, `${t.label}: ${t.sub}`);
  }
  // with the guard passing, the net in its side's colour and the account count
  const ok = perpTiles(p, m7, m30, { state: "ok", accounts: 15, net: -595_990, long: 698_402, longN: 5, short: 1_294_392, shortN: 10 });
  assert.deepEqual(ok[4], { label: "Whales net", value: "-$596K", tone: "short", sub: "15 accounts" });
  // a missing read's tiles are left out, never n/a and never a guess (final review fixes, Dec 15, 2026)
  const none = perpTiles(null, null, null, null);
  assert.deepEqual(none, []);
  const noCtx = perpTiles(perpNow(TAO_ROW, null, MARKS_AT), m7, m30, w);
  assert.deepEqual(noCtx.map((t) => t.label), ["Funding 7D avg", "Open interest", "Volume 24h", "Whales net"], "no TAO context, no funding now");
  assert.equal(noCtx[1].value, "$12.7M");
});

test("whale guard (the B5 brief): 3 or more accounts, and on each side none at half of that side's notional", () => {
  assert.equal(WHALE_MIN_ACCOUNTS, 3);
  assert.equal(WHALE_MAX_SHARE, 0.5);
  const split = (o) => ({ coin: "TAO", longUsd: 0, shortUsd: 0, longN: 0, shortN: 0, accounts: 0, longEntry: null, shortEntry: null, longPnl: null, shortPnl: null, ...o });
  const big = (long, short) => ({ coin: "TAO", long, short });
  // Dec 14: 13 accounts; the largest holds 620,303 of the 1,690,909 gross (37%), but 96% of the long side's 642,917:
  // the per side rule guards the net (review N1, P4: the build had let it show)
  const tao = WHALES.byCoin.find((c) => c.coin === "TAO");
  const lg = WHALES.largest.find((c) => c.coin === "TAO");
  assert.ok(lg.long / (tao.longUsd + tao.shortUsd) < 0.5 && lg.long / tao.longUsd >= 0.5);
  assert.deepEqual(whaleNet(tao, lg), { state: "concentrated", accounts: 13 });
  // the live read of Dec 14, 21:45 UTC (the review's numbers): long 698,402 over 5 (largest 609,746, 87%), short
  // 1,294,392 over 10 (largest 795,993, 61%); 40% of the gross: guarded
  assert.equal(whaleNet(split({ longUsd: 698_402, shortUsd: 1_294_392, longN: 5, shortN: 10, accounts: 15 }), big(609_746, 795_993)).state, "concentrated");
  // fewer than 3 accounts
  assert.deepEqual(whaleNet(split({ longUsd: 5e6, shortUsd: 1e6, longN: 1, shortN: 1, accounts: 2 }), big(5e6, 1e6)), { state: "few", accounts: 2 });
  // a side at exactly half is guarded, just under half passes (review N5, F21)
  const s3 = split({ longUsd: 900, shortUsd: 600, longN: 3, shortN: 3, accounts: 6 });
  assert.equal(whaleNet(s3, big(450, 200)).state, "concentrated");
  assert.equal(whaleNet(s3, big(200, 300)).state, "concentrated");
  assert.deepEqual(whaleNet(s3, big(449.99, 299.99)), { state: "ok", accounts: 6, net: 300, long: 900, longN: 3, short: 600, shortN: 3 });
  // a side held by 2 accounts is guarded whatever the figures say (2 accounts cannot both be under half)
  assert.equal(whaleNet(split({ longUsd: 900, shortUsd: 600, longN: 4, shortN: 2, accounts: 6 }), big(300, 290)).state, "concentrated");
  // a side with no account has nothing to give away: the net is the other side's
  const oneSide = split({ longUsd: 0, shortUsd: 600, longN: 0, shortN: 3, accounts: 3 });
  assert.deepEqual(whaleNet(oneSide, big(0, 250)), { state: "ok", accounts: 3, net: -600, long: 0, longN: 0, short: 600, shortN: 3 });
  assert.equal(whaleNet(oneSide, big(1, 250)).state, "concentrated", "a largest figure on an empty side is not trusted");
  // no tracked account on TAO; no largest figure to check (nothing is shown then)
  assert.deepEqual(whaleNet(undefined, undefined), { state: "none", accounts: 0 });
  assert.deepEqual(whaleNet(s3, undefined), { state: "unknown", accounts: 6 });
  for (const bad of [big(NaN, 1), big(1, -1), { coin: "TAO", long: 1 }]) assert.equal(whaleNet(s3, bad).state, "unknown");
  // the tile: a number only when the guard passes, its state otherwise
  assert.deepEqual(whaleTile({ state: "few", accounts: 2 }), { label: "Whales net", value: "Guarded", sub: "2 accounts, needs 3" });
  assert.deepEqual(whaleTile({ state: "concentrated", accounts: 4 }), { label: "Whales net", value: "Guarded", sub: "concentrated side" });
  assert.deepEqual(whaleTile({ state: "none", accounts: 0 }), { label: "Whales net", value: "None", sub: "no tracked account" });
  assert.deepEqual(whaleTile({ state: "unknown", accounts: 4 }), { label: "Whales net", value: null });
  assert.deepEqual(whaleTile(null), { label: "Whales net", value: null });
  assert.deepEqual(whaleTile({ state: "ok", accounts: 6, net: 300, long: 900, longN: 3, short: 600, shortN: 3 }), { label: "Whales net", value: "+$300", tone: "long", sub: "6 accounts" });
});

test("the largest account's notional is never shown: not in the tiles, not in How to read this, never with an address", () => {
  const p = perpNow(TAO_ROW, MARKS.taoPerp, MARKS_AT);
  const means = { m7: windowMean(ROWS, 168), m30: windowMean(ROWS, 720), m90: windowMean(ROWS, 2160) };
  // the Dec 14 fixture (guarded) and a passing synthetic side set
  const cases = [
    [WHALES.byCoin.find((c) => c.coin === "TAO"), WHALES.largest.find((c) => c.coin === "TAO")],
    [{ coin: "TAO", longUsd: 912_345, shortUsd: 1_234_567, longN: 4, shortN: 6, accounts: 10 }, { coin: "TAO", long: 401_234, short: 587_654 }],
  ];
  for (const [split, big] of cases) {
    const w = whaleNet(split, big);
    const text = JSON.stringify([perpTiles(p, means.m7, means.m30, w), perpHow(p, means, w, WHALES.accountsAnswered)]);
    for (const v of [big.long, big.short]) {
      for (const s of [String(v), v.toLocaleString("en-US"), `$${(v / 1000).toFixed(0)}K`, `$${(v / 1000).toFixed(1)}K`, `$${(v / 1e6).toFixed(2)}M`]) {
        assert.ok(!text.includes(s), `largest ${s} shown`);
      }
    }
    assert.ok(!/0x[0-9a-fA-F]{6,}/.test(text), "no address");
    assert.ok(!/largest|single account/i.test(text), "no per account wording");
  }
  // guarded (Dec 14): no net and no side total
  const g = whaleNet(...cases[0]);
  const gText = JSON.stringify([perpTiles(p, means.m7, means.m30, g), perpHow(p, means, g, WHALES.accountsAnswered)]);
  assert.ok(!gText.includes("$643K") && !gText.includes("$1.05M") && !gText.includes("$405K"), "no net or side total while guarded");
  assert.ok(!/Long side|Short side/.test(gText));
});

test("How to read this: label and number lines, no dashes, no sentence over the hub's limits", () => {
  const p = perpNow(TAO_ROW, MARKS.taoPerp, MARKS_AT);
  const means = { m7: windowMean(ROWS, 168), m30: windowMean(ROWS, 720), m90: windowMean(ROWS, 2160) };
  const w = whaleNet(WHALES.byCoin.find((c) => c.coin === "TAO"), WHALES.largest.find((c) => c.coin === "TAO"));
  const how = perpHow(p, means, w, WHALES.accountsAnswered);
  const by = Object.fromEntries(how.map((h) => [h.term, h.text]));
  assert.equal(by["Now"], "+0.00125% an hour, accruing, paid Dec 14, 18:00 UTC");
  assert.equal(by["7D avg"], "+4.94%, 168 of 168 hours, Dec 7, 22:00 to Dec 14, 21:00 UTC");
  assert.equal(by["30D avg"], "+0.15%, 720 of 720 hours, Nov 14, 22:00 to Dec 14, 21:00 UTC");
  assert.equal(by["90D avg"], "+9.59%, 2,160 of 2,160 hours, Sep 15, 22:00 to Dec 14, 21:00 UTC");
  assert.equal(by["Hours positive"], "7D 81%, 30D 66%, 90D 87%");
  assert.equal(by[FUNDING_KEYS.rest], "+0.00125% an hour, +10.95% a year");
  assert.equal(by["Open interest"], "85,704.078 τ x mark $148.32, $12.7M");
  assert.equal(by["Volume 24h"], "$1.96M, 13,136 τ, rolling 24 hours");
  assert.equal(by["Mark, oracle"], "$148.32, $148.42");
  assert.equal(by["Max leverage"], "5x");
  assert.equal(by["Whales"], "13 accounts hold TAO of 150 tracked");
  // label and number lines only (review P9): the wording lines are the footer definitions' job
  assert.deepEqual(
    how.map((h) => h.term),
    ["Now", "7D avg", "30D avg", "90D avg", "Hours positive", "Resting rate", "Open interest", "Volume 24h", "Mark, oracle", "Max leverage", "Read", "Whales"],
  );
  for (const h of how) {
    assert.ok(!BANNED.test(`${h.term} ${h.text}`), h.term);
    assert.ok(words(h.term) <= 3 && !/[.!?;]$/.test(h.text) && !h.text.includes(";"), h.term);
    assert.match(h.text, /\d/, `${h.term}: a line with a number`);
  }
  // the guard passing: each side's notional and accounts; a side with no account says so
  const both = perpHow(null, null, { state: "ok", accounts: 6, net: 300, long: 900, longN: 3, short: 600, shortN: 3 }, 150);
  assert.ok(both.some((h) => h.term === "Long side" && h.text === "$900, 3 accounts"));
  assert.ok(both.some((h) => h.term === "Short side" && h.text === "$600, 3 accounts"));
  const one = perpHow(null, null, { state: "ok", accounts: 3, net: -600, long: 0, longN: 0, short: 600, shortN: 3 }, 150);
  assert.ok(one.some((h) => h.term === "Long side" && h.text === "no account"));
});

test("the age note follows whichever read turns old first, each at its own source's age", () => {
  const t = 1_797_282_781_155;
  assert.deepEqual(perpAge({ marks: t, funding: t, whales: t }), { source: "marks", asOf: t });
  // the funding history read 3 hours ago turns old before marks read now (3 h vs 30 min)
  assert.deepEqual(perpAge({ marks: t, funding: t - 2 * H - 55 * 60_000 }), { source: "funding", asOf: t - 2 * H - 55 * 60_000 });
  assert.deepEqual(perpAge({ marks: t, funding: t - H, whales: t - 6 * 60_000 }), { source: "whales", asOf: t - 6 * 60_000 });
  assert.deepEqual(perpAge({ marks: null, funding: t }), { source: "funding", asOf: t });
  assert.equal(perpAge({ marks: null, funding: null, whales: null }), null);
});

// ---------- the chart

test("chart: columns around zero in the long and short tokens, a thin neutral line at the resting rate, a hit a column", () => {
  const s = fundingSeries(ROWS, READ_AT);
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
  assert.deepEqual(last.tip, { value: "+10.95% a year", name: "Dec 14, 21:00 UTC", rows: [{ key: "long", a: "+0.00125% an hour", b: "Longs pay" }] });
  const neg = m.hits.find((h) => h.tip.value.startsWith("-"));
  assert.equal(neg.tip.rows[0].b, "Shorts pay");
  assert.equal(neg.tip.rows[0].key, "short");
  // a day column says "so far" once, in its name (review P10)
  const daily = layoutFunding(fundingPoints(s, "30D"), 1000).hits.at(-1).tip;
  assert.equal(daily.name, "Dec 14, 22 h so far");
  assert.deepEqual(daily.rows[1], { a: "Mean of 22 hours" });
  assert.equal(JSON.stringify(daily).match(/so far/g).length, 1);
  assert.deepEqual(layoutFunding(fundingPoints(s, "30D"), 1000).hits[0].tip.rows[1], { a: "Mean of 24 hours" });
  // no funding history: an empty frame at the chart's height, in the hub's words (never "no funding", a zero rate)
  const empty = layoutFunding([], 1000);
  assert.equal(empty.h, 260);
  assert.equal(empty.hits.length, 0);
  assert.ok(JSON.stringify(empty.nodes).includes("No readings"));
});

/** A column path's base (its M point's y) and its length (its far end from the base), from lib/hub/viz/marks.ts colPath. */
function colGeom(d) {
  const nums = (re) => [...d.matchAll(re)].map((x) => Number(x[1]));
  const base = Number(d.match(/^M[-\d.]+,([-\d.]+)/)[1]);
  const ys = [...nums(/V([-\d.]+)/g), ...nums(/A[-\d.]+,[-\d.]+ 0 0 [01] [-\d.]+,([-\d.]+)/g)];
  const xs = [Number(d.match(/^M([-\d.]+),/)[1]), ...nums(/H([-\d.]+)/g), ...nums(/A[-\d.]+,[-\d.]+ 0 0 [01] ([-\d.]+),/g)];
  const far = ys.reduce((a, y) => (Math.abs(y - base) > Math.abs(a - base) ? y : a), base);
  return { base, len: Math.abs(far - base), up: far < base, cx: (Math.min(...xs) + Math.max(...xs)) / 2 };
}

test("chart geometry: each column's length is its rate a year to scale, from the zero line; a gap has no column and no hit", () => {
  const s = fundingSeries(ROWS, READ_AT);
  for (const range of ["7D", "30D", "90D"]) {
    const pts = fundingPoints(s, range);
    for (const w of [390, 1000]) {
      const m = layoutFunding(pts, w);
      const zero = m.nodes.find((x) => x.t === "line" && x.c === "viz-axis").y1;
      const ref = m.nodes.find((x) => x.t === "line" && x.c === "viz-ref").y1;
      // the scale from the axis's outermost labels ("+20%" sits 4 px under its gridline): px per unit of % a year
      const ticks = m.nodes.filter((x) => x.t === "text" && /^[+-]?\d+(\.\d+)?%$/.test(x.s)).map((x) => ({ v: parseFloat(x.s) / 100, y: x.y - 4 }));
      const lo = ticks.reduce((a, b) => (b.v < a.v ? b : a));
      const hi = ticks.reduce((a, b) => (b.v > a.v ? b : a));
      const px = (lo.y - hi.y) / (hi.v - lo.v);
      assert.ok(px > 0);
      // the zero line and the resting line sit at their values on that scale
      assert.ok(Math.abs(zero - (lo.y + lo.v * px)) <= 0.3, `zero ${zero}`);
      assert.ok(Math.abs(ref - (lo.y - (yearly(RESTING_RATE) - lo.v) * px)) <= 0.3, `resting ${ref}`);
      const cols = m.nodes.filter((x) => x.t === "path");
      const known = pts.map((p, i) => ({ ...p, i })).filter((p) => p.rate !== null && p.rate !== 0);
      assert.equal(cols.length, known.length);
      cols.forEach((c, k) => {
        const g = colGeom(c.d);
        const p = known[k];
        const want = Math.max(1, Math.abs(yearly(p.rate)) * px);
        assert.ok(Math.abs(g.base - zero) <= 0.11, `${range} ${w} column ${p.i}: base ${g.base} vs zero ${zero}`);
        assert.ok(Math.abs(g.len - want) <= 0.25 + 0.003 * want, `${range} ${w} column ${p.i}: ${g.len} px vs ${want}`);
        assert.equal(g.up, p.rate > 0);
        // its centre is its hit's, the hits a constant step apart
        const hit = m.hits.find((h) => h.key === c.k);
        assert.ok(Math.abs(g.cx - hit.cx) <= 0.11);
      });
      const step = (m.hits.at(-1).cx - m.hits[0].cx) / (pts.length - 1);
      m.hits.forEach((h, i) => assert.ok(Math.abs(h.cx - (m.hits[0].cx + step * i)) <= 0.11));
      // every column inside the plot (the zero line and the reference line too)
      const bottom = m.h - 26;
      for (const y of [zero, ref]) assert.ok(y >= 10 - 0.1 && y <= bottom + 0.1, `${y}`);
      for (const c of cols) {
        const g = colGeom(c.d);
        const end = g.up ? g.base - g.len : g.base + g.len;
        assert.ok(end >= 10 - 0.1 && end <= bottom + 0.1, `${range} ${w} column end ${end}`);
      }
    }
  }
  // one hour missing (review N4, F40): 167 columns and 167 hits, the gap's slot empty
  const gap = ROWS.filter((r) => r[0] !== ROWS.at(-10)[0]);
  const gm = layoutFunding(fundingPoints(fundingSeries(gap, READ_AT), "7D"), 1000);
  assert.equal(gm.hits.length, 167);
  assert.equal(gm.nodes.filter((x) => x.t === "path").length, 167);
  assert.ok(!gm.hits.some((h) => h.key === "f158"));
  // a week at the resting rate only (review N4, F41): the zero line stays inside the plot, under the columns
  const flat = ROWS.slice(-168).map(([t]) => [t, RESTING_RATE]);
  const fm = layoutFunding(fundingPoints(fundingSeries(flat, READ_AT), "7D"), 1000);
  const fz = fm.nodes.find((x) => x.t === "line" && x.c === "viz-axis").y1;
  assert.ok(fz > 10 && fz <= fm.h - 26 + 0.1, `zero at ${fz}`);
  assert.ok(fm.nodes.filter((x) => x.t === "path").every((c) => colGeom(c.d).up));
  // an all negative week: zero at the top, every column down
  const down = ROWS.slice(-168).map(([t], i) => [t, -0.00001 - i * 1e-8]);
  const dm = layoutFunding(fundingPoints(fundingSeries(down, READ_AT), "7D"), 1000);
  assert.ok(dm.nodes.filter((x) => x.t === "path").every((c) => !colGeom(c.d).up));
});

test("table and summary: time, rate an hour and % a year, newest first; the summary from the range's own numbers", () => {
  const s = fundingSeries(ROWS, READ_AT);
  const t = fundingTable(fundingPoints(s, "7D"), "7D");
  assert.deepEqual(t.columns.map((c) => c.label), ["Time (UTC)", "Rate an hour", "% a year"]);
  assert.equal(t.rows.length, 168);
  assert.deepEqual(t.rows[0], ["Dec 14, 21:00 UTC", "+0.00125%", "+10.95%"]);
  // one number format a column: two decimals a year on every row (review P5), five an hour
  for (const r of t.rows) {
    assert.match(r[2], /^[+-]\d+\.\d\d%$/, r[0]);
    assert.match(r[1], /^[+-]0\.\d{5}%$/, r[0]);
  }
  const d = fundingTable(fundingPoints(s, "90D"), "90D");
  assert.deepEqual(d.columns.map((c) => c.label), ["Day (UTC)", "Mean an hour", "% a year"]);
  assert.equal(d.rows.length, 90);
  assert.equal(d.rows[0][0], "Dec 14, 22 h so far");
  assert.equal(d.rows.at(-1)[0], "Sep 16");
  assert.equal(
    fundingAnswer(fundingPoints(s, "7D"), "7D"),
    "TAO funding on Hyperliquid, hourly over the last 7 days: +10.95% a year at Dec 14, 21:00 UTC; the 168 hours shown average +4.94% a year; longs paid in 136 of 168 hours.",
  );
  // a zero rate is nobody paying, not longs (review N5, F38)
  const zero = [
    { t: 0, rate: 0.00001 },
    { t: H, rate: 0 },
    { t: 2 * H, rate: -0.00001 },
  ];
  assert.match(fundingAnswer(zero, "7D"), /longs paid in 1 of 3 hours\.$/);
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
  assert.match(panel, /<TaoPerp tiles=\{tiles\} how=\{how\} series=\{series\} down=\{!perp\.funding\.ok\} title=\{FUNDING_UNIT\} \/>/);
  assert.equal(FUNDING_UNIT, "Funding, % a year");
  assert.ok(!/largest=|whales=\{/.test(panel.split("return (")[1]), "the client gets text and rates, never the whale read");
  const client = read("app/(swarm)/swarm/hub/_components/charts/TaoPerp.tsx");
  assert.match(client, /^"use client";/);
  assert.ok(!/lib\/hub\/sources|lib\/hub\/hyperliquid|largest|useLiveMids/.test(client), "no loader, no whale figure, no live mids");
  assert.match(client, /label: FUNDING_KEYS\.longs, key: "long"/);
  // the unit over the plot and the source beside the key (review P2, P3); the funding values' unit after the number
  assert.match(client, /<p className="c-unit tp-unit">\{FUNDING_UNIT\}<\/p>/);
  assert.match(client, /<p className="c-src tp-src">Hyperliquid<\/p>/);
  assert.match(client, /\{t\.value\} <TileUnit>\{t\.unit\}<\/TileUnit>/);
  assert.match(client, /label: FUNDING_KEYS\.shorts, key: "short"/);
  assert.deepEqual(FUNDING_KEYS, { longs: "Longs pay", shorts: "Shorts pay", rest: "Resting rate" });
  // the CSS block: the panel's own classes, never gold
  const css = read("app/(swarm)/swarm/hub/charts-bittensor.css");
  const block = css.slice(css.indexOf("/* ---------- TAO perp (tp- classes"));
  assert.ok(block.length > 200 && /\.tp-p \.tiles\[data-n="5"\]/.test(block));
  const code = block.replace(/\/\*[\s\S]*?\*\//g, "");
  // phones: two tiles a row, Whales net across both (review P3)
  assert.match(code, /@container \(max-width: 439px\) \{\s*\.tp-p \.tiles\[data-n="5"\] \{ grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\); \}/);
  assert.match(code, /\.tp-p \.tiles\[data-n="5"\] > \.tile:nth-child\(5\) \{ grid-column: span 2; \}/);
  // the two column keys draw their direction: the long column above the line (top 0), the short one below it (7 px)
  assert.match(code, /\.tp-bar \.lk-rect\.k-long, \.tp-bar \.lk-rect\.k-short \{[^}]*linear-gradient\(var\(--k\), var\(--k\)\) 0 0 \/ 100% 6px/);
  assert.match(code, /\.tp-bar \.lk-rect\.k-short \{ background:[^}]*linear-gradient\(var\(--k\), var\(--k\)\) 0 7px \/ 100% 6px/);
  assert.ok(!/--swarm-gold|#F5C542|#D99A1E|dasharray/i.test(code), "comments may say never gold; code never uses it");
});

test("the browser's props: small, text and rates only, nothing address-like", () => {
  const p = perpNow(TAO_ROW, MARKS.taoPerp, MARKS_AT);
  const means = { m7: windowMean(ROWS, 168), m30: windowMean(ROWS, 720), m90: windowMean(ROWS, 2160) };
  const w = whaleNet(WHALES.byCoin.find((c) => c.coin === "TAO"), WHALES.largest.find((c) => c.coin === "TAO"));
  const props = { tiles: perpTiles(p, means.m7, means.m30, w), how: perpHow(p, means, w, WHALES.accountsAnswered), series: fundingSeries(ROWS, READ_AT), title: "Funding, % a year" };
  const json = JSON.stringify(props);
  assert.ok(json.length < 6_500, `${json.length} bytes`);
  assert.ok(!/0x[0-9a-fA-F]{40}/.test(json));
  assert.ok(!/"(?:long|short)":\d/.test(json), "no largest row");
});
