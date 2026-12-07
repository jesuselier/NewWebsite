// The live endpoint's reads (lib/hub/liveReads.ts): each server instance asks each Data Cache entry at most once per
// window and never twice at once, answers by ANSWER_BY_MS with what it has, and keeps its last good read through a
// failing source. Driven with fakes: a clock, counted reads, failing and hanging sources.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { ANSWER_BY_MS, CHAIN_EVERY_MS, MIDS_EVERY_MS, MIDS_STALE_MS, answerBy, liveReads } from "../lib/hub/liveReads.ts";

const T0 = 1_796_000_000_000;
const flush = () => new Promise((r) => setImmediate(r));

/** A fake instance: a clock, reads that count their calls, and a source each test can make fail or hang. */
function rig(opts = {}) {
  const clock = { t: T0 };
  const calls = { midsCached: 0, readMids: 0, chainCached: 0 };
  const warnings = [];
  let block = 100;
  const src = {
    midsCached: opts.midsCached ?? (async () => ({ t: clock.t, mids: { BTC: 90_000 + calls.midsCached - 1 } })),
    readMids: opts.readMids ?? (async () => ({ t: clock.t, mids: { BTC: 1 } })),
    chainCached: opts.chainCached ?? (async () => ({ t: clock.t, block: block++, prices: [[51, 0.1]] })),
  };
  const reads = liveReads({
    midsCached: () => (calls.midsCached++, src.midsCached()),
    readMids: () => (calls.readMids++, src.readMids()),
    chainCached: () => (calls.chainCached++, src.chainCached()),
    now: () => clock.t,
    warn: (m) => warnings.push(m),
  });
  return { reads, clock, calls, warnings, src };
}

test("the windows: 5 s for the mids, 12 s (one block) for the chain; the answer deadline under the browser's 8 s", () => {
  assert.deepEqual([MIDS_EVERY_MS, CHAIN_EVERY_MS, MIDS_STALE_MS, ANSWER_BY_MS], [5_000, 12_000, 20_000, 5_500]);
  assert.ok(ANSWER_BY_MS < 8_000);
});

test("a crowd of requests: one ask of each entry at a time, at most once per window, the rest get the last read", async () => {
  const { reads, clock, calls } = rig();
  // 50 requests at once on a cold instance: one ask of each entry, every request gets its answer
  const first = await Promise.all(Array.from({ length: 50 }, () => reads.get()));
  assert.deepEqual(calls, { midsCached: 1, readMids: 0, chainCached: 1 });
  for (const [hl, bt] of first) {
    assert.equal(hl, first[0][0]);
    assert.equal(bt, first[0][1]);
  }
  assert.equal(first[0][1].block, 100);
  // within the windows: nothing asked, the same reads back
  clock.t += 4_999;
  for (let i = 0; i < 20; i++) assert.deepEqual(await reads.get(), first[0]);
  assert.deepEqual(calls, { midsCached: 1, readMids: 0, chainCached: 1 });
  // 5 s on: the mids again (once), the chain still in its window
  clock.t += 1;
  await Promise.all(Array.from({ length: 20 }, () => reads.get()));
  assert.deepEqual(calls, { midsCached: 2, readMids: 0, chainCached: 1 });
  // 12 s on: both
  clock.t = T0 + CHAIN_EVERY_MS;
  const [, bt] = await reads.get();
  assert.deepEqual(calls, { midsCached: 3, readMids: 0, chainCached: 2 });
  assert.equal(bt.block, 101);
  // an hour of requests every 100 ms: at most one ask per window
  const start = { ...calls };
  for (let i = 0; i < 36_000; i++) {
    clock.t += 100;
    await reads.get();
  }
  assert.ok(calls.midsCached - start.midsCached <= 720, `${calls.midsCached - start.midsCached} mids asks in an hour`);
  assert.ok(calls.chainCached - start.chainCached <= 300, `${calls.chainCached - start.chainCached} chain asks in an hour`);
  assert.equal(calls.readMids, 0, "the entry was never old");
});

test("a cold instance whose sources fail: nulls (the endpoint answers 503), one read each, no second mids read", async () => {
  const fail = async () => {
    throw new Error("down");
  };
  const { reads, calls, warnings } = rig({ midsCached: fail, readMids: fail, chainCached: fail });
  assert.deepEqual(await reads.get(), [null, null]);
  // the entry's read on a cold cache WAS the direct read: no second one in the same request
  assert.deepEqual(calls, { midsCached: 1, readMids: 0, chainCached: 1 });
  assert.deepEqual(warnings, ["live mids: down", "live alpha: down"]);
});

test("one part failing: the other part still answers", async () => {
  const { reads } = rig({
    midsCached: async () => {
      throw new Error("429");
    },
  });
  const [hl, bt] = await reads.get();
  assert.equal(hl, null);
  assert.equal(bt.block, 100);
  const other = rig({
    chainCached: async () => {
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
  src.midsCached = async () => {
    throw new Error("down");
  };
  src.chainCached = async () => {
    throw new Error("down");
  };
  clock.t += CHAIN_EVERY_MS;
  assert.deepEqual(await reads.get(), [hl, bt]);
  assert.deepEqual(calls, { midsCached: 2, readMids: 0, chainCached: 2 });
});

test("an old mids entry (a quiet spell): one direct read before answering; the newer read wins either way", async () => {
  const { reads, clock, src, calls } = rig();
  // a cold instance finds an entry 30 s old: one direct read, and that newer read is the answer
  src.midsCached = async () => ({ t: clock.t - 30_000, mids: { BTC: 1 } });
  src.readMids = async () => ({ t: clock.t, mids: { BTC: 2 } });
  const [hl] = await reads.get();
  assert.deepEqual([hl.mids.BTC, calls.readMids], [2, 1]);
  // 5 s on, the entry hands back an older value: the last good read stays (and it is young: no direct read)
  clock.t += MIDS_EVERY_MS;
  src.midsCached = async () => ({ t: clock.t - 25_000, mids: { BTC: 3 } });
  assert.equal((await reads.get())[0].mids.BTC, 2, "an entry older than the last good read never replaces it");
  assert.equal(calls.readMids, 1);
  // 35 s after the last good read, the entry (25 s old) is newer but still old: one direct read again
  clock.t += 30_000;
  assert.equal((await reads.get())[0].mids.BTC, 2);
  assert.equal(calls.readMids, 2);
  // a newer entry: it is the answer, with no direct read; one under MIDS_STALE_MS old after a quiet minute neither
  clock.t += MIDS_EVERY_MS;
  src.midsCached = async () => ({ t: clock.t - 1_000, mids: { BTC: 4 } });
  assert.equal((await reads.get())[0].mids.BTC, 4);
  assert.equal(calls.readMids, 2);
  clock.t += 60_000;
  src.midsCached = async () => ({ t: clock.t - MIDS_STALE_MS + 1, mids: { BTC: 4 } });
  assert.equal((await reads.get())[0].mids.BTC, 4);
  assert.equal(calls.readMids, 2);
});

test("an old mids entry and a failing direct read: the old entry is still the answer (never nothing)", async () => {
  const { reads, clock, calls, warnings } = rig({
    readMids: async () => {
      throw new Error("429");
    },
  });
  const old = { t: clock.t - 30_000, mids: { BTC: 1 } };
  const o = rig({ midsCached: async () => old, readMids: async () => Promise.reject(new Error("429")) });
  const [hl] = await o.reads.get();
  assert.equal(hl, old);
  assert.deepEqual([o.calls.readMids, o.warnings], [1, ["live mids: 429"]]);
  // the default rig's entry is fresh: its failing direct read is never asked
  await reads.get();
  assert.deepEqual([calls.readMids, warnings], [0, []]);
});

test("the chain never goes back to an older block (an entry written from a node a block behind)", async () => {
  const { reads, clock, src } = rig();
  src.chainCached = async () => ({ t: clock.t, block: 200, prices: [] });
  assert.equal((await reads.get())[1].block, 200);
  clock.t += CHAIN_EVERY_MS;
  src.chainCached = async () => ({ t: clock.t, block: 199, prices: [] });
  assert.equal((await reads.get())[1].block, 200);
  clock.t += CHAIN_EVERY_MS;
  src.chainCached = async () => ({ t: clock.t, block: 201, prices: [] });
  assert.equal((await reads.get())[1].block, 201);
});

test("a hanging source: the endpoint answers by ANSWER_BY_MS with the other part; the slow read serves the next request", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let release;
    const { reads, clock, calls } = rig({ chainCached: () => new Promise((r) => (release = r)) });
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
    assert.equal(calls.chainCached, 1);
    // the slow read lands: the next request gets it at once
    release({ t: clock.t, block: 300, prices: [] });
    await flush();
    const [, late] = await reads.get();
    assert.equal(late.block, 300);
    assert.equal(calls.chainCached, 1);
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
