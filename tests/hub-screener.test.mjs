import test from "node:test";
import assert from "node:assert/strict";
import { emissionCell, priceTau } from "../lib/hub/screener.ts";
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
// The columns, the sort and the change cells of the hub v3 screener are tested in hub-bt-screener.test.mjs.
test("screener: the price in τ at one precision, the emission cell's words", () => {
  assert.deepEqual([priceTau(0.03787), priceTau(0.0013939), priceTau(0.000694), priceTau(0), priceTau(null)], ["0.0379", "0.0014", "0.00069", "0.0000", "n/a"]);
  assert.equal(emissionCell(row(1, { emissionOn: false })), "0% off");
  assert.equal(emissionCell(row(1, { started: false })), "not started");
  assert.equal(emissionCell(row(1, { emissionShare: 0 })), "0%", "exactly none reads 0%, not 0.00%");
  assert.equal(emissionCell(row(1, { emissionShare: 0.14304876 })), "14.30%");
  assert.equal(emissionCell(row(1, { emissionShare: 0.00005459 })), "<0.01%");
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
