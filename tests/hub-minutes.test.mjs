// Every subnet's minutes are ours (Jan 1, 2027; Jesus: "scrolling on the timeline takes some time to load on the 1m, etc."):
// what the clock reads from the public node, how an hour is kept, what a browser gets, and what it still asks the chain for.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KEY, subnetKey } from "../lib/hub/burnsLive.ts";
import * as F from "../lib/hub/fineCandles.ts";
import { PRICES_CALL } from "../lib/hub/live.ts";
import * as M from "../lib/hub/minutes.ts";
import { DAY, HOUR, MINUTE } from "../lib/hub/subnetCandles.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const near = (a, b, part = 2e-6) => assert.ok(Math.abs(a - b) <= Math.abs(b) * part, `${a} is not ${b}`);
const le = (x, size) => Array.from({ length: size }, (_, i) => Number((BigInt(x) >> BigInt(8 * i)) & 255n).toString(16).padStart(2, "0")).join("");
const T0 = Date.UTC(2027, 0, 1, 12);
const M0 = T0 / MINUTE;
const rao = (x) => Math.round(x * 1e9);

/** A chain of twelve second blocks: block 1000 is made at T0; `gone`: places without a block. Price and counter of subnet n in block b. */
function chain({ gone = [], price = (n, b) => n * (1 + (b - 1000) / 1e4), count = (n, b) => 1000 * n + (b - 1000) } = {}) {
  const times = new Map();
  for (let slot = -400, b = 600; slot <= 400; slot++) if (!gone.includes(slot)) times.set(b++, T0 + slot * 12_000);
  const shift = [...times].find(([, t]) => t === T0)[0] - 1000;
  const at = (b) => times.get(b + shift);
  const asked = { calls: 0, requests: 0, most: 0 };
  const ask = async (calls) => {
    asked.requests++;
    asked.calls += calls.length;
    asked.most = Math.max(asked.most, calls.length);
    return calls.map(([method, params]) => {
      if (method === "chain_getBlockHash") return params[0].map((b) => `0x${b}`);
      const b = Number(params.at(-1).slice(2));
      if (method === "state_getStorage") return assert.equal(params[0], KEY.now), `0x${le(at(b), 8)}`;
      if (method === "state_call") return assert.equal(params[0], PRICES_CALL), `0x${le(3 << 2, 1)}${[0, 1, 2].map((n) => le(n, 2) + le(rao(n ? price(n, b) : 1), 8)).join("")}`;
      assert.equal(method, "state_queryStorageAt");
      return [{ block: params[1], changes: params[0].map((k) => [k, `0x${le(rao(count([1, 2].find((n) => subnetKey(F.VOLUME, n) === k), b)), 8)}`]) }];
    });
  };
  return { ask, asked };
}

test("the clock reads whole minutes only, each with its five prices and the counters at its last block", async () => {
  const c = chain();
  // from the last block of 11:59 on, up to a block in the middle of 12:04
  const got = await M.readMinutes(c.ask, { b: 999, c: [[1, 999], [2, 1999]] }, 1022, 225);
  assert.deepEqual(got.reads.map((r) => r.m - M0), [0, 1, 2, 3]);
  assert.equal(got.mark.b, 1019, "the next turn begins after the last whole minute");
  assert.deepEqual(got.before, [[1, 999], [2, 1999]]);
  for (const r of got.reads) assert.ok(r.p.length === 5 && r.p.every((x) => x.length === 2), "root has no price of its own");
  near(got.reads[1].p[2][0][1], 1 + 7 / 1e4);
  assert.deepEqual(got.reads[3].c, [[1, 1019], [2, 2019]]);
  const on = await M.readMinutes(c.ask, got.mark, 1032, 225);
  assert.deepEqual(on.reads.map((r) => r.m - M0), [4, 5]);
  // nothing new yet
  assert.equal(await M.readMinutes(c.ask, on.mark, 1032, 225), null);
});

test("without a mark, or from one the node has forgotten, it begins at the first whole minute the node has", async () => {
  const c = chain();
  for (const mark of [null, { b: 700, c: [[1, 0]] }]) {
    const got = await M.readMinutes(c.ask, mark, 1032, 60);
    // blocks 973 to 1032: 11:54:36 on, so 11:55 is the first whole one
    assert.deepEqual([got.reads[0].m - M0, got.reads.length], [-5, 11]);
    assert.deepEqual(got.before, [[1, 974], [2, 1974]]);
  }
  assert.ok(c.asked.most <= 48, "small requests");
});

test("a block the chain missed leaves its place blank; minutes without any are not there", async () => {
  const c = chain({ gone: [7, 10, 11, 12, 13, 14] });
  const got = await M.readMinutes(c.ask, { b: 999, c: [[1, 999], [2, 1999]] }, 1015, 225);
  assert.deepEqual(got.reads.map((r) => r.m - M0), [0, 1, 3]);
  assert.deepEqual(got.reads[1].p.map((x) => x !== null), [true, true, false, true, true]);
});

test("a node that does not answer for one block loses the turn, not the block", async () => {
  const c = chain();
  const without = (i) => (calls) => c.ask(calls).then((all) => (calls[0][0] === "state_call" ? all.with(i, null) : all));
  // the second block's prices, then its time
  for (const i of [2, 3]) await assert.rejects(M.readMinutes(without(i), null, 1032, 60), /did not read/);
  await assert.rejects(M.readMinutes((calls) => c.ask(calls).then((x) => (calls[0][0] === "state_queryStorageAt" ? [null, ...x.slice(1)] : x)), null, 1032, 60));
});

const turn = async (rows, c, mark, tip) => {
  const got = await M.readMinutes(c.ask, mark, tip, 225);
  for (const [name, row] of M.putIn((name) => rows.get(name), got.reads, got.before)) rows.set(name, row);
  return got.mark;
};
test("turn after turn goes into the same hours, and comes back as candles that meet, with what was traded in each", async () => {
  const c = chain({ price: (n, b) => n * (1 + ((b * 7) % 11) / 1e5), count: (n, b) => 1000 * n + 0.5 * (b - 900) });
  const rows = new Map();
  let mark = { b: 849, c: [[1, 974.5], [2, 1974.5]] };
  for (const tip of [893, 960, 1031, 1100]) mark = await turn(rows, c, mark, tip);
  // 11:30 to 12:20, two hours of two subnets
  assert.deepEqual([...rows.keys()].sort(), ["1", "2"].flatMap((n) => [M0 / 60 - 1, M0 / 60].map((h) => `${n}:${h}`)).sort());
  const h0 = M0 / 60 - 3;
  const got = M.joinHours(h0, Array.from({ length: 5 }, (_, i) => rows.get(M.rowName(2, h0 + i))));
  assert.equal(got.from, M0 - 30);
  const { points, sold } = M.unpackMinutes(got, 0);
  assert.equal(points.length, 250);
  assert.ok(points.every((x, i) => !i || x.t === points[i - 1].t + 12_000));
  const row = F.fineCandles([], points, MINUTE, () => 200, sold);
  assert.equal(row.length, 49, "the first has nothing to open from");
  for (let i = 1; i < row.length; i++) assert.equal(row[i][1], row[i - 1][4]);
  for (const k of row) {
    const b = 1000 + (k[0] - T0) / 12_000;
    const own = [-1, 0, 1, 2, 3, 4].map((i) => 400 * (1 + (((b + i) * 7) % 11) / 1e5));
    [own[0], Math.max(...own), Math.min(...own), own[5]].forEach((x, i) => near(k[i + 1], x));
    near(k[5], 2.5 * 200, 0.004);
  }
  // none from before the subnet could be traded
  assert.equal(M.unpackMinutes(got, T0).points.length, 100);
  assert.equal(Math.min(...M.unpackMinutes(got, T0).sold.keys()), T0);
});

test("a quiet pool's candles do not go up in steps: a price is exact to a few millionths", () => {
  for (const p of [0.0000123456, 0.0571829, 0.9999999, 42.123456]) {
    const rows = M.putIn(() => null, [{ m: M0, p: [[[1, p]], [[1, p * 1.00001]], null, null, null], c: [[1, 5]] }], [[1, 5]]);
    const { points, sold } = M.unpackMinutes(M.joinHours(M0 / 60, [...rows.values()]), 0);
    near(points[0].p, p);
    assert.ok(points[1].p > points[0].p);
    assert.equal(sold.get(T0), 0);
  }
});

test("where the store has a blank minute, the files' stand in, whole: never one's price with the other's amount", () => {
  const one = (m, p, c) => ({ m, p: Array.from({ length: 5 }, () => [[1, p]]), c: [[1, c]] });
  const files = [...M.putIn(() => null, [one(M0, 1, 10), one(M0 + 1, 1, 20), one(M0 + 2, 1, 30)], [[1, 0]]).values()];
  const store = [...M.putIn(() => null, [one(M0 + 2, 2, 31), one(M0 + 3, 2, 32)], []).values()];
  const { points, sold } = M.unpackMinutes(M.joinHours(M0 / 60, store, files), 0);
  assert.deepEqual([0, 5, 10, 15].map((i) => Math.round(points[i].p)), [1, 1, 2, 2]);
  assert.deepEqual([...sold].map(([t, v]) => [(t - T0) / MINUTE, Math.round(v)]), [[0, 10], [1, 10], [3, 1]]);
  assert.equal(M.joinHours(M0 / 60, [null, undefined, ""]), null);
});

test("of minutes that are ours the browser asks nothing; of a hole only what is in it; and always the newest", () => {
  const head = { b: 5000, t: T0 + 30_000 };
  const from = T0 - 6 * HOUR;
  const end = T0 - 20 * MINUTE;
  const hole = T0 - 3 * HOUR;
  const points = [];
  const sold = new Map();
  for (let t = from; t < end; t += MINUTE) {
    if (t === hole) continue;
    sold.set(t, 1);
    for (let k = 0; k < 5; k++) points.push(t + k * 12_000);
  }
  const had = F.hadOf(points, sold, MINUTE);
  const asked = F.needs(new Map(), head, MINUTE, from + MINUTE, had).map((x) => x.b);
  const before = (t) => F.blockBefore(head, t);
  const newest = Array.from({ length: 21 }, (_, i) => before(T0 - i * MINUTE));
  assert.deepEqual(asked, [...newest, before(hole + MINUTE), before(hole)]);
});

test("a price list that is anything else is no price list", () => {
  for (const x of [null, "0x", "0x0c", `0x0c${"00".repeat(29)}`, 5]) assert.equal(M.pricesOf(x), null);
});

test("the chart: ours first, no archive before it is known what is ours, and TAO's two days beside them", () => {
  const travel = read("app/(swarm)/swarm/terminal/_components/useTravel.ts");
  assert.match(travel, /const minutes = useMinutes\(n, first, short === MINUTE && since !== undefined\);/);
  assert.match(travel, /const ahead = since && short && row\.length && ours !== "wait" &&/);
  assert.match(travel, /if \(short === MINUTE\) return joinRows\(oldRow, fineCandles\(reads, \[\], short, rate\), Infinity\);/);
  assert.match(travel, /useEffect\(\(\) => weHave\(n, short, had\), \[n, short, had\]\);/);
  assert.match(travel, /const kept = halfOn \|\| !!old\?\.points\.length;[\s\S]+since && !kept && short \? MOST_READ : MOST/, "as far out as any other frame, now that they are ours");
  assert.match(travel, /\.\.\.near\.filter\(\(x\) => !exact\.length \|\| x\.t < exact\[0\]\[0\]\)/, "in dollars without the exchange's minutes too");
  const fine = read("app/(swarm)/swarm/terminal/_components/fine.ts");
  assert.match(fine, /if \(step === MINUTE\) short\.then\(\(now\) => put\(now, \[\], true\), \(\) => undefined\);/, "the last two hours are drawn before the two days are there");
  assert.match(read("lib/hub/sources-live.ts"), /"1m-old": \{ interval: "1m", back: KEEP_H \* 3_600_000, keep: 600 \}/);
});

test("the clock's turn and the answer: few commands, kept a quarter of an hour at most, no member's data", () => {
  assert.ok(M.KEEP_H * HOUR >= 2 * DAY);
  const source = read("lib/hub/sources-minutes.ts");
  assert.equal(source.match(/storeRun\(/g).length, 4);
  assert.match(source, /const PUBLIC = 225;/);
  assert.match(source, /\["HDEL", BOOK, \.\.\.old\], \["EXPIRE", BOOK, KEEP_S\]/, "what is too old goes");
  assert.match(read("app/(swarm)/swarm/api/hub/whales/tick/route.ts"), /after\(\(\) => minuteTick\(\)\.catch\(/);
  const route = read("app/(swarm)/swarm/api/hub/minutes/[n]/route.ts");
  // the clock's twelve minutes and these fifteen are less than the 47 the browser reads itself
  assert.match(route, /"public, s-maxage=600, stale-while-revalidate=300"/);
  assert.match(read("next.config.ts"), /"\/swarm\/api\/hub\/minutes\/\*": \["\.\/data\/minutes\/\*"\]/);
});
