// BTC cycle numbers and the month open (lib/hub/cycle.ts): the Fear & Greed panel's three BTC tiles (Since halving,
// From record close, This month) and the TAO price panel's This month. On the real reads in tests/fixtures/hub (BTC
// daily candles Dec 3, 2026, 21:47 UTC; TAO daily candles Dec 2, 2026) and on the calendar's edges: the month turns at
// 00:00 UTC whatever the reader's time zone, leap days (Feb 29, 2024 and 2028), a month whose first day is missing.
// The process's time zone is UTC+14 (Node applies a TZ change at run time; the first test checks it took), so a local
// date is a day ahead of the UTC one for half of every day: a function that used local dates would fail here.
process.env.TZ = "Pacific/Kiritimati";

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseCandles } from "../lib/hub/candles.ts";
import {
  BTC_HALVING,
  CYCLE_DEFINITIONS,
  changeFrom,
  cycleNumbers,
  daysSince,
  isMonthStart,
  monthOpenAt,
  monthOpens,
  monthStartDay,
  recordClose,
  utcDayOf,
} from "../lib/hub/cycle.ts";
import { btcDays } from "../lib/hub/fng.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const gz = (name) => JSON.parse(gunzipSync(readFileSync(fx(name))).toString("utf8"));
const DAY = 86_400_000;
const day = (iso) => Date.parse(`${iso}T00:00:00Z`) / DAY;
const at = (iso) => Date.parse(iso);
/** A traded daily candle at 00:00 UTC of `iso`: [t, open, high, low, close, volume]. */
const candle = (iso, open, close = open, v = 1) => [day(iso) * DAY, open, Math.max(open, close), Math.min(open, close), close, v];

const BTC_CANDLES = parseCandles(gz("hl-btc-1d-2026-12-03.json.gz").candles);
const BTC_DAYS = btcDays(BTC_CANDLES);
const TAO_CANDLES = parseCandles(gz("hl-tao-1d-2026-12-02.json.gz").candles);

test("the time zone is a day ahead of UTC here, so a local date would show", () => {
  assert.equal(new Date(at("2026-11-30T12:00:00Z")).getDate(), 1, "local date: Dec 1 in UTC+14");
  assert.equal(monthStartDay(at("2026-11-30T12:00:00Z")), day("2026-11-01"));
  assert.equal(utcDayOf(at("2026-11-30T23:59:59.999Z")), day("2026-11-30"));
});

// ---------- Since halving

test("the halving: block 840,000 on Apr 20, 2024, day 0 all that UTC day", () => {
  assert.equal(BTC_HALVING.block, 840_000);
  assert.equal(BTC_HALVING.day, day("2024-04-20"));
  assert.equal(daysSince(BTC_HALVING.day, at("2024-04-20T00:00:00Z")), 0);
  assert.equal(daysSince(BTC_HALVING.day, at("2024-04-20T23:59:59.999Z")), 0);
  assert.equal(daysSince(BTC_HALVING.day, at("2024-04-21T00:00:00Z")), 1);
  // Dec 14, 2026 (the day this was built): 968 days, all day long
  assert.equal(daysSince(BTC_HALVING.day, at("2026-12-14T00:00:00Z")), 968);
  assert.equal(daysSince(BTC_HALVING.day, at("2026-12-14T23:59:59.999Z")), 968);
  assert.equal(daysSince(BTC_HALVING.day, at("2026-12-15T00:00:00Z")), 969);
});

test("days since: leap days count once (Feb 29, 2028 is inside the halving's fourth year)", () => {
  assert.equal(daysSince(day("2028-02-28"), at("2028-03-01T00:00:00Z")), 2);
  assert.equal(daysSince(day("2027-02-28"), at("2027-03-01T00:00:00Z")), 1);
  assert.equal(daysSince(BTC_HALVING.day, at("2025-04-20T12:00:00Z")), 365);
  assert.equal(daysSince(BTC_HALVING.day, at("2028-04-20T12:00:00Z")), 365 * 4 + 1);
});

// ---------- the month: it turns at 00:00 UTC

test("monthStartDay: the first day of the UTC month, turning at 00:00 UTC, leap years included", () => {
  assert.equal(monthStartDay(at("2026-12-14T00:28:03Z")), day("2026-12-01"));
  assert.equal(monthStartDay(at("2026-12-01T00:00:00Z")), day("2026-12-01"));
  assert.equal(monthStartDay(at("2026-11-30T23:59:59.999Z")), day("2026-11-01"));
  // the year turns too
  assert.equal(monthStartDay(at("2026-12-31T23:59:59.999Z")), day("2026-12-01"));
  assert.equal(monthStartDay(at("2027-01-01T00:00:00Z")), day("2027-01-01"));
  // leap years: Feb 29 is February's; Mar 1 starts March
  assert.equal(monthStartDay(at("2024-02-29T23:59:59.999Z")), day("2024-02-01"));
  assert.equal(monthStartDay(at("2028-02-29T12:00:00Z")), day("2028-02-01"));
  assert.equal(monthStartDay(at("2028-03-01T00:00:00Z")), day("2028-03-01"));
  assert.equal(monthStartDay(at("2027-03-01T00:00:00Z")), day("2027-03-01"));
  for (const iso of ["2024-02-29", "2028-02-29", "2027-02-28", "2026-12-31"]) assert.ok(!isMonthStart(day(iso)), iso);
  for (const iso of ["2024-03-01", "2028-03-01", "2027-01-01", "2026-12-01"]) assert.ok(isMonthStart(day(iso)), iso);
});

test("monthOpens: the open of every traded 1st-of-the-month candle at 00:00 UTC, nothing else", () => {
  const candles = [
    candle("2028-01-31", 9, 10),
    candle("2028-02-01", 10, 11),
    candle("2028-02-28", 11, 12),
    candle("2028-02-29", 12, 13),
    candle("2028-03-01", 13.5, 14),
    candle("2028-03-02", 14, 15),
    // a filled-in day (no volume) and a candle that does not start at 00:00 UTC are not opens
    candle("2028-04-01", 16, 16, 0),
    [day("2028-05-01") * DAY + 60_000, 17, 17, 17, 17, 1],
  ];
  assert.deepEqual(monthOpens(candles), [
    [day("2028-02-01"), 10],
    [day("2028-03-01"), 13.5],
  ]);
  assert.deepEqual(monthOpens([]), []);
});

test("monthOpenAt: this month's open, or null when its first day is not read yet (never another month's)", () => {
  const opens = [
    [day("2026-11-01"), 77534],
    [day("2026-12-01"), 59588],
  ];
  assert.deepEqual(monthOpenAt(opens, at("2026-12-14T00:28:03Z")), [day("2026-12-01"), 59588]);
  assert.deepEqual(monthOpenAt(opens, at("2026-12-31T23:59:59.999Z")), [day("2026-12-01"), 59588]);
  assert.deepEqual(monthOpenAt(opens, at("2026-11-30T23:59:59.999Z")), [day("2026-11-01"), 77534]);
  // Jan 1, 00:00 UTC: January's open is not in the read yet, so This month has no value, not December's
  assert.equal(monthOpenAt(opens, at("2027-01-01T00:00:00Z")), null);
  assert.equal(monthOpenAt(opens, at("2026-10-15T00:00:00Z")), null);
  assert.equal(monthOpenAt([], at("2026-12-14T00:00:00Z")), null);
  // a month whose first day is missing has no open, even with its second day read
  const gap = monthOpens([candle("2027-01-02", 5), candle("2027-01-03", 6)]);
  assert.equal(monthOpenAt(gap, at("2027-01-15T00:00:00Z")), null);
  // leap year: Feb 29 still February's open, Mar 1 March's
  const leap = [
    [day("2028-02-01"), 10],
    [day("2028-03-01"), 13.5],
  ];
  assert.deepEqual(monthOpenAt(leap, at("2028-02-29T23:59:59.999Z")), [day("2028-02-01"), 10]);
  assert.deepEqual(monthOpenAt(leap, at("2028-03-01T00:00:00Z")), [day("2028-03-01"), 13.5]);
});

test("the real BTC read: 46 month opens from Mar 1, 2023, each its own candle's open, not the day before's close", () => {
  const opens = monthOpens(BTC_CANDLES);
  assert.equal(opens.length, 46);
  assert.deepEqual(opens[0], [day("2023-03-01"), 23128]);
  assert.deepEqual(opens.at(-1), [day("2026-12-01"), 59588]);
  for (let i = 1; i < opens.length; i++) assert.ok(isMonthStart(opens[i][0]) && opens[i][0] > opens[i - 1][0]);
  // Hyperliquid's daily open is the day's first trade: Nov 30, 2026 closed at 59,587, Dec 1 opened at 59,588
  const nov30 = BTC_CANDLES.find((k) => k[0] === day("2026-11-30") * DAY);
  assert.equal(nov30[4], 59587);
  // the cache keeps the opens beside the closes (hub-hl-btc-1d-v3): about 1 KB more
  const size = JSON.stringify({ days: BTC_DAYS, opens }).length - JSON.stringify({ days: BTC_DAYS }).length;
  assert.ok(size > 500 && size < 2_000, `${size} bytes`);
});

test("the real TAO read: Dec 1, 2026 opened at 183.30 (Nov 30 closed at 183.31)", () => {
  const opens = monthOpens(TAO_CANDLES);
  assert.deepEqual(opens.at(-1), [day("2026-12-01"), 183.3]);
  assert.deepEqual(opens[0], [day("2024-03-01"), 631.15], "TAO listed on Feb 19, 2024: March is its first whole month");
  assert.deepEqual(monthOpenAt(opens, at("2026-12-02T12:00:00Z")), [day("2026-12-01"), 183.3]);
});

// ---------- From record close

test("recordClose: the highest close over closed days; today's open day left out; the earliest on a tie", () => {
  assert.deepEqual(recordClose([[1, 10], [2, 30], [3, 50]], true), [2, 30]);
  assert.deepEqual(recordClose([[1, 10], [2, 30], [3, 50]], false), [3, 50]);
  assert.deepEqual(recordClose([[1, 30], [2, 30], [3, 20]], false), [1, 30]);
  assert.equal(recordClose([], false), null);
  assert.equal(recordClose([[1, 10]], true), null);
  // the real read: Oct 6, 2025 at $124,711, with or without Dec 3's open day
  assert.deepEqual(recordClose(BTC_DAYS, true), [day("2025-10-06"), 124711]);
  assert.deepEqual(recordClose(BTC_DAYS, false), [day("2025-10-06"), 124711]);
  assert.ok(BTC_DAYS.every((d) => d[1] <= 124711));
});

test("changeFrom: a fraction, null unless both are positive prices", () => {
  assert.ok(Math.abs(changeFrom(110, 100) - 0.1) < 1e-12);
  assert.ok(Math.abs(changeFrom(90, 100) + 0.1) < 1e-12);
  assert.equal(changeFrom(100, 100), 0);
  for (const [px, from] of [[null, 100], [100, null], [undefined, 100], [100, 0], [0, 100], [-5, 100], [Number.NaN, 100], [100, Number.NaN]]) {
    assert.equal(changeFrom(px, from), null, `${px} from ${from}`);
  }
});

// ---------- the three numbers together

test("cycleNumbers: the three BTC tiles at one price and its time (Dec 14, 2026, 00:28 UTC read)", () => {
  // Hyperliquid's BTC mid 47,911.5 read at 00:28:03 UTC; the record close and this month's open as read then
  const now = { px: 47911.5, at: at("2026-12-14T00:28:03Z") };
  const record = [day("2025-10-06"), 124711];
  const opens = [
    [day("2026-11-01"), 77534],
    [day("2026-12-01"), 59588],
  ];
  const c = cycleNumbers(now, record, opens, 0);
  assert.equal(c.sinceHalving, 968);
  assert.deepEqual(c.record.close, record);
  assert.ok(Math.abs(c.record.change - (47911.5 / 124711 - 1)) < 1e-12);
  assert.equal((c.record.change * 100).toFixed(1), "-61.6");
  assert.deepEqual(c.month.open, [day("2026-12-01"), 59588]);
  assert.equal((c.month.change * 100).toFixed(1), "-19.6");
  // the month and the day count are the price's own time, not the render time
  const jan = cycleNumbers({ px: 50000, at: at("2027-01-01T00:00:30Z") }, record, opens, at("2026-12-31T23:59:00Z"));
  assert.equal(jan.sinceHalving, 986);
  assert.equal(jan.month, null, "January's open is not read yet");
  assert.ok(jan.record);
  // no price yet: the day count at the render time, the two changes n/a
  const none = cycleNumbers(null, record, opens, at("2026-12-14T12:00:00Z"));
  assert.deepEqual(none, { sinceHalving: 968, record: null, month: null });
  // no record close (no closed day read)
  assert.equal(cycleNumbers(now, null, opens, 0).record, null);
});

test("the footer's lines: one per tile and one for BTC now, plain words", () => {
  assert.deepEqual(
    CYCLE_DEFINITIONS.map((d) => d.term),
    ["Since halving", "From record close", "This month", "BTC now"],
  );
  for (const d of CYCLE_DEFINITIONS) {
    assert.ok(!/[–—]/.test(d.text) && d.text.length < 140, d.text);
    assert.ok(!/locked in|forever|for life|lifetime|coming soon/i.test(d.text), d.text);
  }
  assert.match(CYCLE_DEFINITIONS[0].text, /840,000/);
  assert.match(CYCLE_DEFINITIONS[2].text, /00:00 UTC/);
});

test("the BTC daily read is keyed by UTC day and falls back to yesterday's entry (Dec 14, 2026 final review, B2 review)", () => {
  const src = readFileSync(new URL("../lib/hub/sources-sentiment.ts", import.meta.url), "utf8");
  // a new day's empty key has no stale entry to serve when its first read fails: yesterday's entry stands in. A day
  // key (not the month's, as before the B2 review) puts yesterday's close in within a minute of 00:00 UTC, for TAO vs
  // BTC's ratio, and the month's open on the 1st, for This month
  assert.match(src, /const day = now\.toISOString\(\)\.slice\(0, 10\);/);
  assert.match(src, /const prev = new Date\(now\.getTime\(\) - 86_400_000\)\.toISOString\(\)\.slice\(0, 10\);/);
  assert.match(src, /return btcCached\(day\)\.catch\(\(\) => btcCached\(prev\)\);/);
  assert.ok(!/slice\(0, 7\)/.test(src), "no month key left");
  // just after midnight the key is the new day, and yesterday's across a month and a year
  const now = new Date("2027-01-01T00:00:20Z");
  assert.equal(now.toISOString().slice(0, 10), "2027-01-01");
  assert.equal(new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10), "2026-12-31");
});
