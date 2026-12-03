import test from "node:test";
import assert from "node:assert/strict";
import { COLUMNS, DEFAULT_SORT, DEREG_LINE, HISTORY_KEYS, SPARK_AFTER, SPARK_LABEL, dirLabel, emissionCell, priceTau, sortRows } from "../lib/hub/screener.ts";
import { DEREG_WATCH } from "../lib/hub/bittensor.ts";
import { protectionDays, sharePct } from "../lib/hub/format.ts";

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
  assert.deepEqual(ids(sortRows(rows, "marketCapTao", "desc")), [1, 2, 3, 4]);
  assert.deepEqual(ids(sortRows(rows, "marketCapTao", "asc")), [2, 3, 1, 4], "n/a stays last both ways");
});

test("screener: every column sorts, both ways; one-line headers, τ for TAO", () => {
  const rows = [
    row(10, { name: "beta", priceTao: 0.2, marketCapTao: 5, poolTao: 900, emissionShare: 0.5, protectedDaysLeft: 3, ch30: -0.1, ch7: 0.3 }),
    row(2, { name: "Alpha", priceTao: 0.1, marketCapTao: 9, poolTao: 2000, emissionShare: 0, deregRank: 1, ch30: 0.2, ch7: -0.2 }),
    row(7, { name: "gamma", priceTao: 0.3, marketCapTao: 7, poolTao: 1500, emissionShare: 0.2, protectedDaysLeft: 40, started: false, ch30: 0.05, ch7: 0 }),
  ];
  const expect = {
    netuid: [2, 7, 10],
    name: [2, 10, 7],
    marketCapTao: [10, 7, 2],
    ch30: [10, 7, 2],
    ch7: [2, 7, 10],
    priceTao: [2, 10, 7],
    poolTao: [10, 7, 2],
    emissionShare: [2, 7, 10],
  };
  assert.deepEqual(COLUMNS.map((c) => c.key), Object.keys(expect));
  assert.deepEqual(COLUMNS.map((c) => c.label), ["SN", "Name", "Mcap τ", "30D", "7D", "Price τ", "Pool τ", "Emission"]);
  assert.equal(SPARK_LABEL, "Trend");
  for (const c of COLUMNS) assert.ok(c.label.split(" ").length <= 2, `${c.label}: a one-line header`);
  for (const c of COLUMNS) {
    assert.deepEqual(ids(sortRows(rows, c.key, "asc")), expect[c.key], `${c.key} asc`);
    assert.deepEqual(ids(sortRows(rows, c.key, "desc")), [...expect[c.key]].reverse(), `${c.key} desc`);
  }
});

test("screener: 30D and 7D (archive history) sort with new and n/a last both ways; the 30-day line follows 7D", () => {
  const rows = [row(1, { ch30: 0.1 }), row(2, { ch30: "new" }), row(3, { ch30: -0.2 }), row(4, { ch30: null }), row(5)];
  assert.deepEqual(ids(sortRows(rows, "ch30", "desc")), [1, 3, 2, 4, 5]);
  assert.deepEqual(ids(sortRows(rows, "ch30", "asc")), [3, 1, 2, 4, 5]);
  assert.deepEqual(HISTORY_KEYS, ["ch30", "ch7"]);
  assert.equal(SPARK_AFTER, "ch7");
  const keys = COLUMNS.map((c) => c.key);
  assert.equal(keys.indexOf("ch30"), keys.indexOf("marketCapTao") + 1, "30D right after market cap: on screen on phones");
  assert.equal(keys.indexOf("ch7"), keys.indexOf("ch30") + 1);
  for (const k of HISTORY_KEYS) assert.equal(COLUMNS.find((c) => c.key === k).first, "desc");
});

test("screener: cells, the dereg chip's line, the price in τ at one precision, the emission cell's words", () => {
  // the "Dereg #N" chip after the name marks the same ten the deregistration watch lists
  assert.equal(DEREG_LINE, DEREG_WATCH);
  assert.deepEqual([priceTau(0.03787), priceTau(0.0013939), priceTau(0.000694), priceTau(0), priceTau(null)], ["0.0379", "0.0014", "0.00069", "0.0000", "n/a"]);
  assert.equal(emissionCell(row(1, { emissionOn: false })), "off");
  assert.equal(emissionCell(row(1, { started: false })), "not started");
  assert.equal(emissionCell(row(1, { emissionShare: 0 })), "0%", "exactly none reads 0%, not 0.00%");
  assert.equal(emissionCell(row(1, { emissionShare: 0.14304876 })), "14.30%");
  assert.equal(emissionCell(row(1, { emissionShare: 0.00005459 })), "<0.01%");
});

test("screener: direction words", () => {
  assert.equal(dirLabel("name", "asc"), "A to Z");
  assert.equal(dirLabel("name", "desc"), "Z to A");
  assert.equal(dirLabel("poolTao", "desc"), "High to low");
  assert.equal(dirLabel("netuid", "asc"), "Low to high");
});

test("format: emission share, protection days", () => {
  assert.equal(sharePct(0.14304876), "14.30%");
  assert.equal(sharePct(0.00005459), "<0.01%");
  assert.equal(sharePct(0.0001), "0.01%");
  assert.equal(sharePct(0), "0.00%");
  assert.equal(sharePct(null), "n/a");
  // the screener shows the same 26.1 as the deregistration chart (it showed "27d", rounded up, before)
  assert.equal(protectionDays(26.07), "26.1");
  assert.equal(protectionDays(undefined), "n/a");
});
