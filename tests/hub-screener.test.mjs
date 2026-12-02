import test from "node:test";
import assert from "node:assert/strict";
import { COLUMNS, DEFAULT_SORT, dirLabel, riskScore, sortRows } from "../lib/hub/screener.ts";
import { daysLeft, sharePct, utcMonthYear } from "../lib/hub/format.ts";

const row = (netuid, o = {}) => ({
  netuid,
  name: `Net ${netuid}`,
  priceTao: 0.01,
  priceVsEma: 0,
  marketCapTao: 1000,
  poolTao: 5000,
  emissionShare: 0.01,
  protectedDaysLeft: null,
  started: true,
  emissionOn: true,
  deregRank: null,
  thinPool: false,
  ...o,
});
const ids = (rows) => rows.map((r) => r.netuid);

test("screener: the default order is market cap, high to low, ties by netuid", () => {
  assert.deepEqual(DEFAULT_SORT, { key: "marketCapTao", dir: "desc" });
  const rows = [row(3, { marketCapTao: 10 }), row(1, { marketCapTao: 50 }), row(2, { marketCapTao: 10 }), row(4, { marketCapTao: null })];
  assert.deepEqual(ids(sortRows(rows, "marketCapTao", "desc", null)), [1, 2, 3, 4]);
  assert.deepEqual(ids(sortRows(rows, "marketCapTao", "asc", null)), [2, 3, 1, 4], "n/a stays last both ways");
});

test("screener: every column sorts, both ways", () => {
  const rows = [
    row(10, { name: "beta", priceTao: 0.2, marketCapTao: 5, poolTao: 900, emissionShare: 0.5, priceVsEma: -0.1, protectedDaysLeft: 3 }),
    row(2, { name: "Alpha", priceTao: 0.1, marketCapTao: 9, poolTao: 2000, emissionShare: 0, priceVsEma: 0.3, deregRank: 1 }),
    row(7, { name: "gamma", priceTao: 0.3, marketCapTao: 7, poolTao: 1500, emissionShare: 0.2, priceVsEma: null, protectedDaysLeft: 40, started: false }),
  ];
  const expect = {
    netuid: [2, 7, 10],
    name: [2, 10, 7],
    marketCapTao: [10, 7, 2],
    priceTao: [2, 10, 7],
    priceUsd: [2, 10, 7],
    poolTao: [10, 7, 2],
    emissionShare: [2, 7, 10],
    priceVsEma: [10, 2, 7],
    flags: [10, 7, 2],
    protection: [2, 10, 7],
  };
  assert.deepEqual(COLUMNS.map((c) => c.key), Object.keys(expect));
  for (const c of COLUMNS) {
    assert.deepEqual(ids(sortRows(rows, c.key, "asc", 180)), expect[c.key], `${c.key} asc`);
    const desc = ids(sortRows(rows, c.key, "desc", 180));
    if (c.key === "priceVsEma") assert.deepEqual(desc, [2, 10, 7], "n/a last");
    else assert.deepEqual(desc, [...expect[c.key]].reverse(), `${c.key} desc`);
  }
  assert.deepEqual(ids(sortRows(rows, "priceUsd", "desc", null)), [2, 7, 10], "no TAO price: all n/a, by netuid");
});

test("screener: flags sort the riskiest first (dereg line, then thin pool, emission off, not started)", () => {
  assert.ok(riskScore(row(1, { deregRank: 1 })) > riskScore(row(2, { deregRank: 5, thinPool: true })) - 10);
  assert.ok(riskScore(row(1, { deregRank: 1 })) > riskScore(row(2, { deregRank: 2 })));
  assert.ok(riskScore(row(1, { thinPool: true })) > riskScore(row(2, { emissionOn: false })));
  assert.ok(riskScore(row(1, { emissionOn: false })) > riskScore(row(2, { started: false })));
  assert.equal(riskScore(row(1, { deregRank: 6 })), 0, "only the first five carry the flag");
  assert.equal(riskScore(row(1)), 0);
});

test("screener: direction words", () => {
  assert.equal(dirLabel("name", "asc"), "A to Z");
  assert.equal(dirLabel("name", "desc"), "Z to A");
  assert.equal(dirLabel("poolTao", "desc"), "High to low");
  assert.equal(dirLabel("netuid", "asc"), "Low to high");
});

test("format: emission share, month and year, days left", () => {
  assert.equal(sharePct(0.14304876), "14.30%");
  assert.equal(sharePct(0.00005459), "<0.01%");
  assert.equal(sharePct(0.0001), "0.01%");
  assert.equal(sharePct(0), "0.00%");
  assert.equal(sharePct(null), "n/a");
  assert.equal(utcMonthYear(Date.UTC(2029, 11, 7)), "Dec 2029");
  assert.equal(utcMonthYear(null), "n/a");
  assert.equal(daysLeft(49.2), "50 days");
  assert.equal(daysLeft(0.3), "1 day");
  assert.equal(daysLeft(undefined), "n/a");
});
