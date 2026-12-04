import test from "node:test";
import assert from "node:assert/strict";
import { BANDS, expiredMessage, freshnessState } from "../lib/hub/freshness.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;

test("bands follow the build spec (section 6), one per cached source", () => {
  assert.deepEqual(Object.keys(BANDS).sort(), ["bittensor", "bthist", "market", "marks", "sentiment", "tao", "whales"]);
  assert.deepEqual(BANDS.marks, { stale: 3 * MIN, expired: 15 * MIN });
  assert.deepEqual(BANDS.whales, { stale: 3 * MIN, expired: 15 * MIN });
  assert.deepEqual(BANDS.tao, { stale: 15 * MIN, expired: 6 * HOUR });
  assert.deepEqual(BANDS.bittensor, { stale: 15 * MIN, expired: 60 * MIN });
  assert.deepEqual(BANDS.bthist, { stale: 3 * HOUR, expired: 30 * HOUR });
  assert.deepEqual(BANDS.sentiment, { stale: 3 * HOUR, expired: 30 * HOUR });
  assert.deepEqual(BANDS.market, { stale: 15 * MIN, expired: 60 * MIN });
});

test("fresh under the stale age, stale through the expired age, expired after", () => {
  const t = 1_796_000_000_000;
  for (const [id, b] of Object.entries(BANDS)) {
    assert.equal(freshnessState(id, t, t), "fresh", id);
    assert.equal(freshnessState(id, t, t + b.stale - 1), "fresh", id);
    assert.equal(freshnessState(id, t, t + b.stale), "stale", id);
    assert.equal(freshnessState(id, t, t + b.expired), "stale", id);
    assert.equal(freshnessState(id, t, t + b.expired + 1), "expired", id);
  }
});

test("a clock behind the server's reads fresh, never negative", () => {
  assert.equal(freshnessState("marks", 2_000_000, 1_000_000), "fresh");
  assert.equal(freshnessState("marks", NaN, 1_000_000), "fresh");
});

test("expired messages say how old", () => {
  assert.equal(expiredMessage("marks"), "Unavailable. This data is more than 15 minutes old.");
  assert.equal(expiredMessage("whales"), "Unavailable. This data is more than 15 minutes old.");
  assert.equal(expiredMessage("bittensor"), "Unavailable. This data is more than 60 minutes old.");
  assert.equal(expiredMessage("bittensor"), "Unavailable. This data is more than 60 minutes old.");
  assert.equal(expiredMessage("tao"), "Unavailable. This data is more than 6 hours old.");
  assert.equal(expiredMessage("bthist"), "Unavailable. This data is more than 30 hours old.");
  assert.equal(expiredMessage("sentiment"), "Unavailable. This data is more than 30 hours old.");
});
