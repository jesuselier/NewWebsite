import test from "node:test";
import assert from "node:assert/strict";
import {
  NA, ageText, coinAmount, compact, compactUsd, direction, fundingHourly, fundingYearly, leverage, num, price, share,
  shortAddress, sig, signedCompactUsd, signedPct, usdPrice, utcDay, utcTime,
} from "../lib/hub/format.ts";

const DASHES = /[–—]/;

test("num groups thousands and keeps a minus only when the rounded value is not zero", () => {
  assert.equal(num(59479.4), "59,479");
  assert.equal(num(1667.2, 2), "1,667.20");
  assert.equal(num(-184281.2), "-184,281");
  assert.equal(num(-0.004, 2), "0.00");
  assert.equal(num(0), "0");
  assert.equal(num(1234567890), "1,234,567,890");
});

test("usdPrice: no decimals from $1,000, two from $1, four significant digits under $1", () => {
  assert.equal(usdPrice(59479), "$59,479");
  assert.equal(usdPrice(59479.6), "$59,480");
  assert.equal(usdPrice(1667.2), "$1,667");
  assert.equal(usdPrice(183.49), "$183.49");
  assert.equal(usdPrice(72.1), "$72.10");
  assert.equal(usdPrice(1), "$1.00");
  assert.equal(usdPrice(999.996), "$1,000");
  assert.equal(usdPrice(0.08626886), "$0.08627");
  assert.equal(usdPrice(0.001392), "$0.001392");
  assert.equal(price(0.11101834), "0.1110");
  assert.equal(price(62168.3), "62,168");
});

test("sig never uses exponent notation", () => {
  assert.equal(sig(0.0013921), "0.001392");
  assert.equal(sig(0.000001234), "0.000001234");
  assert.equal(sig(0), "0");
});

test("compact: three significant digits with a unit, rolling over to the next unit", () => {
  assert.equal(compact(2130465586), "2.13B");
  assert.equal(compact(18342454), "18.3M");
  assert.equal(compact(412e6), "412M");
  assert.equal(compact(999.6e6), "1.00B");
  assert.equal(compact(999_499), "999K");
  assert.equal(compact(999_700), "1.00M");
  assert.equal(compact(6208324906), "6.21B");
  assert.equal(compact(950), "950");
  assert.equal(compact(12.34), "12.3");
  assert.equal(compact(0), "0.00");
  assert.equal(compactUsd(2130465586), "$2.13B");
  assert.equal(compactUsd(-184281), "-$184K");
});

test("signed money and percentages carry an explicit sign; zero has none", () => {
  assert.equal(signedCompactUsd(2414278), "+$2.41M");
  assert.equal(signedCompactUsd(-184281), "-$184K");
  assert.equal(signedCompactUsd(0), "$0");
  assert.equal(signedPct(0.0214), "+2.14%");
  assert.equal(signedPct(-0.0261), "-2.61%");
  assert.equal(signedPct(0), "0.00%");
  assert.equal(signedPct(-0.00001), "0.00%");
  assert.equal(signedPct(2344.4301), "+234,443%");
  assert.equal(signedPct(-12.5), "-1,250%");
  assert.equal(signedPct(9.99949), "+999.95%");
  assert.equal(direction(-0.0261), "down");
  assert.equal(direction(0.0214), "up");
  assert.equal(direction(0.00001), "flat");
  assert.equal(direction(null), "flat");
  assert.equal(share(0.58), "58%");
});

test("funding: hourly to three significant digits (4 to 6 decimals), yearly simple to one decimal", () => {
  assert.equal(fundingHourly(0.0000125), "0.00125%/h");
  assert.equal(fundingYearly(0.0000125), "11.0%/yr");
  // the shown hourly figure reproduces the shown yearly one (hourly x 24 x 365)
  assert.ok(Math.abs(0.00125 * 24 * 365 - 11.0) <= 0.05 + 1e-9);
  assert.equal(fundingHourly(0.000125), "0.0125%/h");
  assert.equal(fundingHourly(0.00125), "0.1250%/h");
  assert.equal(fundingHourly(0.0000045), "0.000450%/h");
  assert.equal(fundingHourly(-0.000001), "-0.000100%/h");
  assert.equal(fundingYearly(-0.000001), "-0.9%/yr");
  assert.equal(fundingHourly(1e-9), "0.000000%/h");
  assert.equal(fundingHourly(-1e-9), "0.000000%/h");
  assert.equal(fundingHourly(0), "0.0000%/h");
});

test("coin amounts, leverage and addresses", () => {
  assert.equal(coinAmount(35819.4), "35,819");
  assert.equal(coinAmount(18964152), "19.0M");
  assert.equal(coinAmount(12.5), "12.50");
  assert.equal(leverage(25, "cross"), "25x cross");
  assert.equal(leverage(8, "isolated"), "8x isolated");
  assert.equal(shortAddress("0xfc27136e42af1732ddc9ce2605ea9bff1b959d9d"), "0xfc27…9d9d");
  assert.equal(shortAddress("not an address"), NA);
});

test("missing values read n/a everywhere", () => {
  for (const f of [num, sig, usdPrice, price, compact, compactUsd, signedCompactUsd, coinAmount, signedPct, share, fundingHourly, fundingYearly]) {
    for (const bad of [null, undefined, NaN, Infinity]) assert.equal(f(bad), NA, `${f.name}(${bad})`);
  }
  assert.equal(leverage(NaN, "cross"), NA);
});

test("times are UTC with a fixed format, ages are relative", () => {
  const t = Date.UTC(2026, 11, 2, 15, 2, 5);
  assert.equal(utcTime(t), "Dec 2, 15:02 UTC");
  assert.equal(utcTime(Date.UTC(2026, 0, 9, 4, 7)), "Jan 9, 04:07 UTC");
  assert.equal(utcDay(t), "Dec 2");
  assert.equal(ageText(t, t + 59_999), "under 1 min ago");
  assert.equal(ageText(t, t + 60_000), "1 min ago");
  assert.equal(ageText(t, t + 59 * 60_000), "59 min ago");
  assert.equal(ageText(t, t + 2 * 3600_000), "2 h ago");
  assert.equal(ageText(t, t + 49 * 3600_000), "2 days ago");
  assert.equal(ageText(t, t - 5000), "under 1 min ago");
});

test("no formatter output contains an en or em dash", () => {
  const outs = [num(-5), usdPrice(-3), compactUsd(-5e6), signedCompactUsd(-5e6), signedPct(-0.1), fundingHourly(-1e-5), fundingYearly(-1e-5), utcTime(0), ageText(0, 1e9)];
  for (const o of outs) assert.ok(!DASHES.test(o), o);
});
