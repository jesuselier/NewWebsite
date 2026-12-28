// The live endpoint's reads (lib/hub/liveReads.ts): each server instance asks each source at most once per window
// and never twice at once, answers by ANSWER_BY_MS with what it has, and keeps its last good read through a
// failing source. Driven with fakes: a clock, counted reads, failing and hanging sources.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { ANSWER_BY_MS, CHAIN_EVERY_MS, HOURS_EVERY_MS, MIDS_EVERY_MS, answerBy, keptRead, liveReads } from "../lib/hub/liveReads.ts";

const T0 = 1_796_000_000_000;
const flush = () => new Promise((r) => setImmediate(r));

/** A fake instance: a clock, reads that count their calls, and a source each test can make fail or hang. */
function rig(opts = {}) {
  const clock = { t: T0 };
  const calls = { readMids: 0, readChain: 0 };
  const warnings = [];
  let block = 100;
  const src = {
    readMids: opts.readMids ?? (async () => ({ t: clock.t, mids: { BTC: 90_000 + calls.readMids - 1 } })),
    readChain: opts.readChain ?? (async () => ({ t: clock.t, block: block++, prices: [[51, 0.1]] })),
  };
  const reads = liveReads({
    readMids: () => (calls.readMids++, src.readMids()),
    readChain: () => (calls.readChain++, src.readChain()),
    now: () => clock.t,
    warn: (m) => warnings.push(m),
  });
  return { reads, clock, calls, warnings, src };
}

test("the windows: 5 s for the mids, 12 s (one block) for the chain; the answer deadline under the browser's 8 s", () => {
  assert.deepEqual([MIDS_EVERY_MS, CHAIN_EVERY_MS, ANSWER_BY_MS], [5_000, 12_000, 5_500]);
  assert.ok(ANSWER_BY_MS < 8_000);
});

test("a crowd of requests: one ask of each source at a time, at most once per window, the rest get the last read", async () => {
  const { reads, clock, calls } = rig();
  // 50 requests at once on a cold instance: one ask of each source, every request gets its answer
  const first = await Promise.all(Array.from({ length: 50 }, () => reads.get()));
  assert.deepEqual(calls, { readMids: 1, readChain: 1 });
  for (const [hl, bt] of first) {
    assert.equal(hl, first[0][0]);
    assert.equal(bt, first[0][1]);
  }
  assert.equal(first[0][1].block, 100);
  // within the windows: nothing asked, the same reads back
  clock.t += 4_999;
  for (let i = 0; i < 20; i++) assert.deepEqual(await reads.get(), first[0]);
  assert.deepEqual(calls, { readMids: 1, readChain: 1 });
  // 5 s on: the mids again (once), the chain still in its window
  clock.t += 1;
  await Promise.all(Array.from({ length: 20 }, () => reads.get()));
  assert.deepEqual(calls, { readMids: 2, readChain: 1 });
  // 12 s on: both
  clock.t = T0 + CHAIN_EVERY_MS;
  const [, bt] = await reads.get();
  assert.deepEqual(calls, { readMids: 3, readChain: 2 });
  assert.equal(bt.block, 101);
  // an hour of requests every 100 ms: at most one ask per window
  const start = { ...calls };
  for (let i = 0; i < 36_000; i++) {
    clock.t += 100;
    await reads.get();
  }
  assert.ok(calls.readMids - start.readMids <= 720, `${calls.readMids - start.readMids} mids asks in an hour`);
  assert.ok(calls.readChain - start.readChain <= 300, `${calls.readChain - start.readChain} chain asks in an hour`);
});

test("a cold instance whose sources fail: nulls (the endpoint answers 503), one read each", async () => {
  const fail = async () => {
    throw new Error("down");
  };
  const { reads, calls, warnings } = rig({ readMids: fail, readChain: fail });
  assert.deepEqual(await reads.get(), [null, null]);
  assert.deepEqual(calls, { readMids: 1, readChain: 1 });
  assert.deepEqual(warnings, ["live mids: down", "live alpha: down"]);
});

test("one part failing: the other part still answers", async () => {
  const { reads } = rig({
    readMids: async () => {
      throw new Error("429");
    },
  });
  const [hl, bt] = await reads.get();
  assert.equal(hl, null);
  assert.equal(bt.block, 100);
  const other = rig({
    readChain: async () => {
      throw new Error("timeout");
    },
  });
  const [hl2, bt2] = await other.reads.get();
  assert.equal(hl2.mids.BTC, 90_000);
  assert.equal(bt2, null);
});

test("a source that fails after a good read: the instance keeps answering with its last good read", async () => {
  const { reads, clock, src, calls } = rig();
  const [hl, bt] = await reads.get();
  src.readMids = async () => {
    throw new Error("down");
  };
  src.readChain = async () => {
    throw new Error("down");
  };
  clock.t += CHAIN_EVERY_MS;
  assert.deepEqual(await reads.get(), [hl, bt]);
  assert.deepEqual(calls, { readMids: 2, readChain: 2 });
});

test("an answer read earlier than the last good one never replaces it", async () => {
  const { reads, clock, src } = rig();
  const [hl] = await reads.get();
  clock.t += MIDS_EVERY_MS;
  src.readMids = async () => ({ t: hl.t - 1, mids: { BTC: 3 } });
  assert.equal((await reads.get())[0], hl);
  clock.t += MIDS_EVERY_MS;
  src.readMids = async () => ({ t: clock.t, mids: { BTC: 4 } });
  assert.equal((await reads.get())[0].mids.BTC, 4);
});

test("the chain never goes back to an older block (the second node can be a block behind)", async () => {
  const { reads, clock, src } = rig();
  src.readChain = async () => ({ t: clock.t, block: 200, prices: [] });
  assert.equal((await reads.get())[1].block, 200);
  clock.t += CHAIN_EVERY_MS;
  src.readChain = async () => ({ t: clock.t, block: 199, prices: [] });
  assert.equal((await reads.get())[1].block, 200);
  clock.t += CHAIN_EVERY_MS;
  src.readChain = async () => ({ t: clock.t, block: 201, prices: [] });
  assert.equal((await reads.get())[1].block, 201);
});

test("a hanging source: the endpoint answers by ANSWER_BY_MS with the other part; the slow read serves the next request", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let release;
    const { reads, clock, calls } = rig({ readChain: () => new Promise((r) => (release = r)) });
    const answer = reads.get();
    await flush();
    mock.timers.tick(ANSWER_BY_MS - 1);
    let done = false;
    answer.then(() => (done = true));
    await flush();
    assert.equal(done, false, "still waiting just before the deadline");
    mock.timers.tick(1);
    const [hl, bt] = await answer;
    assert.equal(hl.mids.BTC, 90_000);
    assert.equal(bt, null, "no chain read yet on this instance");
    // a request while the read still hangs: no second ask, answered by the deadline too
    const second = reads.get();
    await flush();
    mock.timers.tick(ANSWER_BY_MS);
    assert.equal((await second)[1], null);
    assert.equal(calls.readChain, 1);
    // the slow read lands: the next request gets it at once
    release({ t: clock.t, block: 300, prices: [] });
    await flush();
    const [, late] = await reads.get();
    assert.equal(late.block, 300);
    assert.equal(calls.readChain, 1);
  } finally {
    mock.timers.reset();
  }
});

test("answerBy: the promise when it is in time, the fallback at the deadline, and the timer cleared after", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    assert.equal(await answerBy(Promise.resolve(1), 100, () => 2), 1);
    const slow = answerBy(new Promise(() => {}), 100, () => 2);
    mock.timers.tick(100);
    assert.equal(await slow, 2);
    // a rejection is the caller's (liveReads never rejects: its reads catch)
    await assert.rejects(answerBy(Promise.reject(new Error("x")), 100, () => 2), /x/);
  } finally {
    mock.timers.reset();
  }
});

test("TAO's hourly candles: asked once a minute at most, never twice at once, the last good list kept through a failure", async () => {
  let t = T0;
  let calls = 0;
  let fail = false;
  const warnings = [];
  const kept = keptRead(async () => { calls++; if (fail) throw new Error("busy"); return [calls]; }, HOURS_EVERY_MS, (m) => warnings.push(m), () => t);
  assert.equal(kept.last(), null);
  assert.deepEqual(await Promise.all([kept.get(), kept.get(), kept.get()]), [[1], [1], [1]]);
  t += HOURS_EVERY_MS - 1;
  assert.deepEqual(await kept.get(), [1]);
  assert.equal(calls, 1);
  t += 1;
  fail = true;
  assert.deepEqual(await kept.get(), [1]);
  assert.deepEqual([calls, warnings], [2, ["busy"]]);
  t += HOURS_EVERY_MS;
  fail = false;
  assert.deepEqual(await kept.get(), [3]);
  assert.deepEqual(kept.last(), [3]);
});
