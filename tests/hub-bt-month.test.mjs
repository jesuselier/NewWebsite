// 1M on every screener row (and the 30D of the small multiples and the sum): the 30D anchor H - 216,000, a 30 day old
// block, was read only by the hourly head read, under a 20 s call cap. Cold its price call took 2.4 to 23 s on its own
// (measured on the archive node, Dec 4, 2026); in the hours it ran past 20 s next to the other three, the hourly read
// kept a gap there for the hour and 1M was n/a on all 133 rows (14:37 UTC), in others it answered in time (16:18 UTC).
// lib/hub/btHistory.ts header and lib/hub/sources.ts (the history section).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { blockHashes, blockTimes, pricesAtHash, readBlockRaw, readHead } from "../lib/hub/bittensorReader.ts";
import { screenerItems } from "../lib/hub/bittensorScreener.ts";
import {
  BLOCKS_1D,
  BLOCKS_30D,
  BLOCKS_7D,
  assembleHistory,
  changesByNetuid,
  day1Of,
  historyFrame,
  historyPlan,
  missingAnchors,
  readHistoryHead,
  screenerRow,
  toSample,
  topSeries,
} from "../lib/hub/btHistory.ts";
import { HEAD_MARGIN, builderFromMetadata, createRpc, limitedPost } from "../lib/hub/chain.ts";
import { sumSeries } from "../lib/hub/charts/sumPrices.ts";
import { snapshotDec2 } from "./hub-bt-fixtures.mjs";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const gz = (name) => JSON.parse(gunzipSync(readFileSync(fx(name))).toString("utf8"));
const READER = { readHead, blockHashes, blockTimes, pricesAtHash };
const H = 9_636_512;

// What the archive node took on Dec 4, 2026 (probe scripts, one POST per price call, several at once as the hourly read
// sends them): the head 7.3 s, the 1D anchor 4.2 s, the 7D anchor 9.5 s, the 30D anchor cold 23 s (22.5 s measured on
// its own, over 20 s next to the others), and 0.4 to 0.7 s once the node has worked a block out, even for a call the
// client gave up on. Any other call about 0.5 s.
const COST = { [H]: 7_300, [H - BLOCKS_1D]: 4_200, [H - BLOCKS_7D]: 9_500, [H - BLOCKS_30D]: 23_000 };
const WARM_MS = 700;
const CALL_MS = 500;

/**
 * A fake archive node on a fake clock: real metadata (spec 497) and ONE recorded price answer (block 9,636,512) for
 * every block. POSTs sent together run side by side; the calls of one batch one after the other. A POST that needs
 * longer than the time it was given fails as a timeout, and the node still finishes it (the block is then warm).
 */
function slowArchive() {
  const rec = gz("bt-rpc.json.gz");
  const meta = rec.entries.find(([m, p]) => m === "state_call" && p[0] === "Metadata_metadata_at_version")[2];
  const priceHex = readFileSync(fx("bt-alpha-prices-9636512.hex"), "utf8").trim();
  const hashOf = (n) => "0x" + n.toString(16).padStart(64, "0");
  const blockOf = (h) => parseInt(h, 16);
  const le = (n) => "0x" + Buffer.from(BigInt(n).toString(16).padStart(16, "0"), "hex").reverse().toString("hex");
  const clock = { t: 0 };
  const warm = new Set();
  const priceBlock = (c) => (c.method === "state_call" && c.params[0] === "SwapRuntimeApi_current_alpha_price_all" ? blockOf(c.params[2]) : null);
  const cost = (c) => {
    const b = priceBlock(c);
    if (b === null) return CALL_MS;
    return warm.has(b) ? WARM_MS : (COST[b] ?? 2_000);
  };
  const answer = (c) => {
    const r = (result) => ({ jsonrpc: "2.0", id: c.id, result });
    switch (c.method) {
      case "chain_getFinalizedHead":
        return r(hashOf(H + HEAD_MARGIN));
      case "state_getRuntimeVersion":
        return r({ specVersion: 497 });
      case "chain_getHeader":
        return r({ number: "0x" + blockOf(c.params[0]).toString(16) });
      case "chain_getBlockHash":
        return r((Array.isArray(c.params[0]) ? c.params[0] : [c.params[0]]).map(hashOf));
      case "state_getStorage":
        return r(le(1_796_242_212_000 - (H - blockOf(c.params[1])) * 12_000));
      case "state_call":
        return r(priceHex);
      default:
        return { jsonrpc: "2.0", id: c.id, error: { code: -32601, message: c.method } };
    }
  };
  const post = async (url, body, timeoutMs) => {
    const start = clock.t;
    await null; // POSTs sent together all start now
    const calls = JSON.parse(body);
    const need = calls.reduce((ms, c) => ms + cost(c), 0);
    for (const c of calls) if (priceBlock(c) !== null) warm.add(priceBlock(c));
    if (need > timeoutMs) {
      clock.t = Math.max(clock.t, start + timeoutMs);
      throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    }
    clock.t = Math.max(clock.t, start + need);
    return { status: 200, text: JSON.stringify(calls.map(answer)) };
  };
  const rpc = (budgetMs, callTimeoutMs) => createRpc({ urls: ["https://archive.example"], post, gapMs: 0, deadline: clock.t + budgetMs, callTimeoutMs, now: () => clock.t });
  return { rpc, clock, warm, builder: builderFromMetadata(meta) };
}

/** The hourly read (HEAD_BUDGET_MS 30 s) with a given call cap. */
const hourly = (a, callTimeoutMs) => readHistoryHead(a.rpc(30_000, callTimeoutMs), READER, async () => a.builder, HEAD_MARGIN);

/** One block read as getBtHistory reads a day or a missed anchor (DAY_BUDGET_MS 25 s), as a sample, or null. */
async function oneBlock(a, block, callTimeoutMs) {
  try {
    return toSample({ block, ...(await readBlockRaw(a.rpc(25_000, callTimeoutMs), a.builder, block)) });
  } catch {
    return null;
  }
}

/** Every day block of the plan, read once (they are cached for good on the server). */
async function days(a, top) {
  const out = [];
  for (const b of historyPlan(top.head).days) out.push(await oneBlock(a, b, 25_000));
  return out.filter(Boolean);
}

/** 1M per screener row, as the screener prints it: a number, "new", or n/a. */
function monthColumn(history, snapshot) {
  const byNetuid = changesByNetuid(history, snapshot);
  const rows = snapshot.data.subnets.map((r) => screenerRow(r, byNetuid.get(r.netuid)));
  const items = screenerItems({ rows, registeredAt: null, recent: null, ids: null, month: null });
  const na = items.filter((i) => i.m1 === null).length;
  return { rows: items.length, na, values: items.filter((i) => typeof i.m1 === "number").length, isNew: items.filter((i) => i.m1 === "new").length };
}

test("reproduced: under the 20 s call cap the cold 30D anchor times out, the hourly read keeps the gap, 1M is n/a on every row", async () => {
  const a = slowArchive();
  const top = await hourly(a, 20_000);
  assert.ok(!top.fresh.some((s) => s.block === H - BLOCKS_30D), "no sample at H - 216,000");
  assert.ok(top.fresh.some((s) => s.block === H - BLOCKS_7D), "the 7D anchor answered in time: 1W has values");
  // what production served in such an hour: the history without the 30D anchor (enough samples to pass its checks)
  const { data } = assembleHistory(top, await days(a, top));
  const snap = snapshotDec2();
  assert.equal(historyFrame(data, snap).anchor30, null);
  const m = monthColumn(data, snap);
  assert.equal(m.na, m.rows, "1M n/a on every row");
  assert.equal(m.rows, 132, "the Dec 2 snapshot's subnets");
  assert.equal(sumSeries(data, snap).ch30, null, "the sum's 30D: n/a");
  assert.ok(topSeries(data, snap).series.every((s) => s.ch30 === null), "the small multiples' 30D: n/a");
});

test("fixed: a call may take the read's whole budget, so the hourly read keeps the cold 30D anchor (23 s)", async () => {
  const a = slowArchive();
  const top = await hourly(a, 30_000);
  assert.deepEqual(top.fresh.map((s) => s.block), historyPlan(H).fresh, "the head and all three anchors");
  assert.deepEqual(missingAnchors(top), []);
  assert.ok(a.clock.t <= 30_000, `the hourly read stays inside HEAD_BUDGET_MS (${a.clock.t} ms)`);
  const { data } = assembleHistory(top, await days(a, top));
  const snap = snapshotDec2();
  assert.equal(historyFrame(data, snap).anchor30.block, H - BLOCKS_30D);
  const m = monthColumn(data, snap);
  assert.equal(m.na, 0, "no n/a");
  assert.deepEqual([m.values, m.isNew], [117, 15], "a change for each subnet, \"new\" for the 15 registered after Nov 2");
});

test("fixed: an anchor the hourly read missed is read again as its own block, so an entry cached with the gap recovers at once", async () => {
  const a = slowArchive();
  // the hourly entry production holds now: read under the old cap, the 30D anchor missing
  const top = await hourly(a, 20_000);
  assert.deepEqual(missingAnchors(top), [H - BLOCKS_30D]);
  // the node finished the call the hourly read gave up on: the second ask is quick
  const before = a.clock.t;
  const anchor = await oneBlock(a, H - BLOCKS_30D, 25_000);
  assert.ok(anchor, "read again");
  assert.ok(a.clock.t - before < 2_000, `the second ask took ${a.clock.t - before} ms`);
  const { data } = assembleHistory(top, [...(await days(a, top)), anchor]);
  assert.equal(monthColumn(data, snapshotDec2()).na, 0);
  // and a cold one (never asked before) still fits the day read's 25 s, but not the old 20 s cap
  const cold = slowArchive();
  assert.equal(await oneBlock(cold, H - BLOCKS_30D, 20_000), null, "old cap: 23 s is past 20 s");
  const cold2 = slowArchive();
  assert.ok(await oneBlock(cold2, H - BLOCKS_30D, 25_000), "a call may use the read's 25 s");
});

test("missingAnchors: the 30D, 7D and 1D anchors without a sample, never a day block or the head", () => {
  const p = historyPlan(H);
  const sample = (block) => ({ block, ts: 1_796_242_212_000 - (H - block) * 12_000, prices: [[1, 0.01]] });
  const all = { head: H, headTs: 1_796_242_212_000, specVersion: 497, fresh: p.fresh.map(sample) };
  assert.deepEqual(missingAnchors(all), []);
  assert.deepEqual(missingAnchors({ ...all, fresh: [sample(H)] }), [H - BLOCKS_30D, H - BLOCKS_7D, H - BLOCKS_1D]);
  // H on a day boundary: every anchor is a day block, read (and kept) with the days, so none is ever "missing"
  const D = 9_640_800;
  assert.deepEqual(missingAnchors({ head: D, headTs: 0, specVersion: 497, fresh: [sample(D)] }), []);
  assert.ok(historyPlan(D).days.includes(D - BLOCKS_30D));
});

test("Dec 4 real data: with the missed anchors read again, 1M, the 30D tiles and the sum's 1D and 30D are what a full read gives", () => {
  const DEC4 = gz("bt-sum-2026-12-04.json.gz");
  const h = DEC4.history;
  const plan = historyPlan(h.head);
  const all = [...h.samples, h.day1];
  const byBlock = new Map(all.map((s) => [s.block, s]));
  const full = { head: h.head, headTs: h.headTs, specVersion: h.specVersion, fresh: plan.fresh.map((b) => byBlock.get(b)) };
  const dayList = plan.days.map((b) => byBlock.get(b));
  // the hourly read kept only the head and the 7D anchor (the 30D and 1D calls timed out)
  const gapped = { ...full, fresh: full.fresh.filter((s) => s.block === h.head || s.block === h.head - BLOCKS_7D) };
  const missed = missingAnchors(gapped);
  assert.deepEqual(missed, [h.head - BLOCKS_30D, h.head - BLOCKS_1D]);
  const snap = {
    data: { network: { block: DEC4.snapshot.block }, subnets: DEC4.snapshot.prices.map(([netuid, priceTao]) => ({ netuid, name: `SN${netuid}`, priceTao, marketCapTao: 1, registeredAt: 0 })) },
    ts: DEC4.snapshot.ts,
  };
  const broken = assembleHistory(gapped, dayList).data;
  assert.equal(sumSeries(broken, snap).ch30, null);
  assert.equal(sumSeries(broken, snap).ch1, null);
  assert.ok([...changesByNetuid(broken, snap).values()].every((s) => s.ch30 === null));

  const fixed = assembleHistory(gapped, [...dayList, ...missed.map((b) => byBlock.get(b))]).data;
  assert.deepEqual(fixed, assembleHistory(full, dayList).data, "the same history as a full hourly read");
  assert.equal(day1Of(fixed).block, h.head - BLOCKS_1D);
  const s = sumSeries(fixed, snap);
  assert.equal((s.ch30 * 100).toFixed(1), "-8.8");
  assert.equal((s.ch1 * 100).toFixed(1), "-0.5");
  // 1M per subnet: the snapshot's price over the price at H - 216,000 (Nov 3), for every subnet that block lists
  const anchor = byBlock.get(h.head - BLOCKS_30D);
  const changes = changesByNetuid(fixed, snap);
  const listed = snap.data.subnets.filter((r) => anchor.prices.some(([n]) => n === r.netuid));
  assert.equal(listed.length, 128);
  for (const r of listed) {
    const then = anchor.prices.find(([n]) => n === r.netuid)[1];
    assert.equal(changes.get(r.netuid).ch30, r.priceTao / then - 1, `SN${r.netuid}`);
  }
  assert.equal((changes.get(51).ch30 * 100).toFixed(2), ((snap.data.subnets.find((r) => r.netuid === 51).priceTao / anchor.prices.find(([n]) => n === 51)[1] - 1) * 100).toFixed(2));
  // the subnet detail's 1M chart starts at the anchor
  assert.equal(historyFrame(fixed, snap).blocks[0], h.head - BLOCKS_30D);
  assert.ok(changes.get(51).prices[0] !== null);
});

// Real timers, small numbers: a node that takes `need` ms and gives up at the POST's timeout, one slot.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function slotNode(sent) {
  return async (url, body, timeoutMs) => {
    sent.push({ url, timeoutMs });
    const need = url.endsWith("/hold") ? 150 : 400;
    if (need > timeoutMs) {
      await sleep(timeoutMs);
      throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    }
    await sleep(need);
    return { status: 200, text: "[]" };
  };
}
/** A read with a 300 ms budget (its calls may take all of it, as histRpc's do) asked while the only slot is held 150 ms. */
async function readBehindHold(post) {
  const hold = post("https://archive.example/hold", "[]", 1_000);
  const t0 = Date.now();
  const rpc = createRpc({ urls: ["https://archive.example/read"], post, gapMs: 0, deadline: t0 + 300, callTimeoutMs: 300 });
  const read = await rpc.batch([["chain_getHeader", []]]).then(
    () => "answered",
    (e) => e.name,
  );
  await hold;
  return { read, ms: Date.now() - t0 };
}

test("reproduced: a history POST that waited for a slot still got its whole timeout, so its read ran past its deadline", async () => {
  const sent = [];
  const { read, ms } = await readBehindHold(limitedPost(1, 0, slotNode(sent)));
  assert.equal(read, "ChainUnreachable");
  // deadline - now() at the call: 300 ms, or a few less if the clock ticked before the POST; the 150 ms wait is not taken off
  const t = sent.find((s) => s.url.endsWith("/read")).timeoutMs;
  assert.ok(t > 200 && t <= 300, `the timeout was worked out before the wait, ${t} ms`);
  assert.ok(ms >= 420, `the read ended ${ms} ms after it started, past its 300 ms budget`);
});

test("fixed: with countWait a POST's wait for a slot counts against its timeout, so the read ends by its deadline", async () => {
  const sent = [];
  const { read, ms } = await readBehindHold(limitedPost(1, 0, slotNode(sent), { countWait: true }));
  assert.equal(read, "ChainUnreachable");
  const t = sent.find((s) => s.url.endsWith("/read")).timeoutMs;
  assert.ok(t > 0 && t <= 160, `the POST was sent with what was left, ${t} ms`);
  assert.ok(ms < 400, `the read ended ${ms} ms after it started (budget 300 ms; 450 ms without countWait)`);
  // a POST whose whole time went in the queue is not sent, fails as a timeout, and frees its slot
  const sent2 = [];
  const post = limitedPost(1, 0, slotNode(sent2), { countWait: true });
  const [, late, next] = await Promise.allSettled([
    post("https://archive.example/hold", "[]", 1_000),
    post("https://archive.example/late", "[]", 50),
    post("https://archive.example/hold", "[]", 1_000),
  ]);
  assert.equal(late.status, "rejected");
  assert.equal(late.reason.name, "TimeoutError");
  assert.ok(!sent2.some((s) => s.url.endsWith("/late")), "never sent");
  assert.equal(next.status, "fulfilled");
});

test("lib/hub/sources.ts: history calls get what is left of the read's budget, and getBtHistory reads the missed anchors with the days", () => {
  const src = readFileSync(new URL("../lib/hub/sources.ts", import.meta.url), "utf8");
  assert.match(src, /function histRpc\(budgetMs: number\)[\s\S]{0,400}callTimeoutMs: budgetMs \}/);
  assert.match(src, /const histPost = limitedPost\(HIST_PARALLEL, HIST_GAP_MS, fetchPost, \{ countWait: true \}\);/);
  assert.match(src, /loadDays\(historyPlan\(top\.head\)\.days, missingAnchors\(top\), DAY_WAIT_MS\)/);
  assert.match(src, /\["hub-bt-anchor-v1"\]/);
  // the budgets the page's 60 s maxDuration is planned around are unchanged
  assert.match(src, /const HEAD_BUDGET_MS = 30_000;/);
  assert.match(src, /const DAY_BUDGET_MS = 25_000;/);
  assert.match(src, /const DAY_WAIT_MS = 15_000;/);
});
