import test from "node:test";
import assert from "node:assert/strict";
import { BANDS, expiredMessage, freshnessState } from "../lib/hub/freshness.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;

test("bands follow the data spec", () => {
  assert.deepEqual(BANDS.pulse, { stale: 3 * MIN, expired: 15 * MIN });
  assert.deepEqual(BANDS.whales, { stale: 3 * MIN, expired: 15 * MIN });
  assert.deepEqual(BANDS.bittensor, { stale: 15 * MIN, expired: 60 * MIN });
  assert.deepEqual(BANDS.fng, { stale: 36 * HOUR, expired: 72 * HOUR });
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
  assert.equal(freshnessState("pulse", 2_000_000, 1_000_000), "fresh");
  assert.equal(freshnessState("pulse", NaN, 1_000_000), "fresh");
});

test("expired messages say how old", () => {
  assert.equal(expiredMessage("pulse"), "Unavailable. This data is more than 15 minutes old.");
  assert.equal(expiredMessage("bittensor"), "Unavailable. This data is more than 60 minutes old.");
  assert.equal(expiredMessage("fng"), "Unavailable. This data is more than 72 hours old.");
});
