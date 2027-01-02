// Every subnet's half hours, 90 days of them, are ours (Jan 1, 2027; Jesus: "a Zils chart only has the last day of info on
// the 30m and I'm expecting to be able to scroll past further back"): the packed rows, the three that meet, what a
// browser still asks the chain for, and the files themselves.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { STOOD } from "../lib/hub/blockTime.ts";
import * as F from "../lib/hub/fineCandles.ts";
import * as H from "../lib/hub/halfHours.ts";
import { DAY, foldCandles, HOUR, MINUTE, packVol } from "../lib/hub/subnetCandles.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const near = (a, b, part = 0.002) => assert.ok(Math.abs(a - b) <= Math.abs(b) * part, `${a} is not ${b}`);
const { HALF } = H;
const T0 = Date.UTC(2026, 11, 20);
const K0 = T0 / HALF;

test("half hours come back as they went in: three prices, the last a moment before the end, and what was traded", () => {
  const rows = [{ p: [], v: null }, { p: [0.01, 0.011, 0.012], v: 4 }, { p: [null, 0.013, 0.0131], v: 0 }, { p: [], v: null }, { p: [0.02, 0.02, 0.021], v: null }, { p: [null, null, null], v: 3 }];
  const h = H.packHalves(K0, rows);
  // blank at the ends is left out, a hole in between stays one
  assert.deepEqual([h.from, h.p.length, h.v.length], [K0 + 1, 9 * 4, 2 * 4]);
  const { points, sold } = H.unpackHalves(h);
  assert.deepEqual(points.map((x) => x.t - T0 - HALF), [10 * MINUTE, 20 * MINUTE, HALF - 6_000, HALF + 20 * MINUTE, 2 * HALF - 6_000, 3 * HALF + 10 * MINUTE, 3 * HALF + 20 * MINUTE, 4 * HALF - 6_000]);
  [0.01, 0.011, 0.012, 0.013, 0.0131, 0.02, 0.02, 0.021].forEach((p, i) => near(points[i].p, p));
  assert.deepEqual([...sold.keys()], [T0 + HALF, T0 + 2 * HALF]);
  near(sold.get(T0 + HALF), 4, 0.01);
  assert.equal(sold.get(T0 + 2 * HALF), 0);
  assert.equal(H.packHalves(K0, [{ p: [], v: 1 }]), null);
});

test("each candle opens where the one before it closed, and its bar is what was traded in it, in the chart's own unit", () => {
  const { points, sold } = H.unpackHalves(H.packHalves(K0, [{ p: [0.01, 0.012, 0.011], v: 5 }, { p: [0.013, 0.009, 0.01], v: 7 }, { p: [0.01, 0.01, 0.01], v: 0 }]));
  const c = F.fineCandles([], points, HALF, () => 200, sold);
  // what the first one opened at is not in the row
  assert.deepEqual(c.map((x) => x[0]), [T0 + HALF, T0 + 2 * HALF]);
  [0.011, 0.013, 0.009, 0.01].forEach((p, i) => near(c[0][i + 1], p * 200));
  near(c[0][5], 1400, 0.01);
  assert.equal(c[1][5], 0);
});

test("a whole day out of readings ten minutes apart and the last block of every half hour", () => {
  const prices = Array.from({ length: 144 }, (_, i) => ({ t: T0 + i * 10 * MINUTE + 3_000, p: 1 + i }));
  const edge = (end) => (end === T0 + 3 * HALF ? null : { p: 500 + (end - T0) / HALF, v: 1000 + ((end - T0) / HALF) * 2 });
  const rows = H.dayHalves(T0, prices, edge);
  assert.equal(rows.length, 48);
  assert.deepEqual(rows[0], { p: [1, 2, 501], v: 2 });
  // one end that was not read: the reading nearest it, and no amount on either side of it
  assert.deepEqual([rows[2], rows[3]], [{ p: [7, 8, 9], v: null }, { p: [10, 11, 504], v: null }]);
  assert.equal(rows[4].v, 2);
});

test("the file up to where it ends, then the days since; none from before the subnet could be traded", () => {
  const row = (from, n, p) => H.packHalves(from, Array.from({ length: n }, () => ({ p: [p, p, p], v: p })));
  const { points, sold } = H.joinHalves(row(K0, 10, 1), row(K0 + 4, 48, 2), T0 + 2 * HALF);
  assert.equal(points.length, 3 * 50);
  assert.ok(points.every((x, i) => !i || x.t > points[i - 1].t));
  assert.ok(points[0].t >= T0 + 2 * HALF);
  near(points[23].p, 1);
  near(points[24].p, 2);
  assert.equal(sold.size, 50);
  near(sold.get(T0 + 9 * HALF), 1, 0.01);
  assert.equal(H.joinHalves(null, null, 0).points.length, 0);
  assert.equal(H.joinHalves(null, row(K0, 2, 1), 0).points.length, 6);
});

test("older candles and the chart's own meet without a gap, nothing twice, and no amount is lost", () => {
  const k = (i, c, v) => [T0 + i * HALF, c, c, c, c, v];
  const old = [0, 1, 2, 3].map((i) => k(i, 1, 10));
  const now = [k(2, 2, null), k(3, 2, 20), k(4, 2, null)];
  assert.deepEqual(H.joinRows(old, now, T0 + 2 * HALF), [k(0, 1, 10), k(1, 1, 10), k(2, 1, 10), k(3, 2, 20), k(4, 2, null)]);
  assert.deepEqual(H.joinRows(old, now, T0 + 4 * HALF).map((x) => x[1]), [1, 1, 1, 1, 2]);
  assert.deepEqual(H.joinRows([], now, 0), now);
  assert.deepEqual(H.joinRows(old, [], Infinity), old);
  const sold = H.soldOf({ s0: K0, s: packVol(3) + packVol(null) + packVol(0) });
  assert.deepEqual([...sold.keys()], [T0, T0 + 2 * HALF]);
  assert.equal(H.soldOf({}).size, 0);
});

test("an hour's bar is what was traded in that hour, though the hourly counters are read twenty minutes past it", () => {
  // 90 TAO in one go at 2:40, which the counter twenty minutes past the hour only knows at 3:20
  const counted = Array.from({ length: 7 }, (_, i) => T0 - 40 * MINUTE + i * HOUR).map((t) => [t, 1, t >= T0 + 2 * HOUR + 40 * MINUTE ? 1090 : 1000]);
  const row = foldCandles(counted, HOUR, T0, T0 + 5 * HOUR + 35 * MINUTE);
  assert.deepEqual(row.map((c) => c[5]), [0, 0, 0, 90, 0, 0]);
  const sold = new Map(Array.from({ length: 11 }, (_, i) => [T0 + i * HALF, i === 5 ? 90 : i === 10 ? 2 : 0]));
  assert.deepEqual(H.ownBars(row, sold, () => 200).map((c) => c[5]), [0, 0, 18_000, 0, 0, 400]);
  assert.deepEqual(H.ownBars(row, sold, () => 1).map((c) => c.slice(0, 5)), row.map((c) => c.slice(0, 5)));
  // where a half is not known the counter's bar stays; the hour that has just begun has none yet
  assert.deepEqual(H.ownBars(row, new Map([[T0 + 2 * HALF, 7], [T0 + 9 * HALF, 1]]), () => 1).map((c) => c[5]), [0, 0, 0, 90, 0, null]);
});

test("what the store has not counted of the past day, the files' last half hours say", () => {
  const end = 1_000_000 * HALF;
  const tail = [1, 2, null, 4].map(packVol).join("");
  const row = H.soldOf({ s0: 999_994, s: H.soldRow(999_994, [null, null, null, null, null, 30, null, null, 50], tail, end) });
  const say = [...row].map(([t, v]) => [t / HALF, Math.round(v)]);
  // nothing from before the tail, a count of its own first, and nothing made up after the end
  assert.deepEqual(say, [[999_996, 1], [999_997, 2], [999_999, 30], [1_000_002, 50]]);
  const source = read("lib/hub/sources-half.ts");
  assert.match(source, /if \(edges\.has\(end\) \|\| end < INDEX\.end\) continue;/, "the archive is not asked for what the files know");
});

test("of half hours that are ours nothing is asked from the chain; of a hole only what is in it; of the hours it stood still one block", () => {
  const head = { b: STOOD.block + 9_000, t: Date.UTC(2026, 11, 31, 16) };
  const from = head.t - DAY;
  const starts = Array.from({ length: 48 }, (_, i) => from + i * HALF);
  const had = (gone) => {
    const own = starts.filter((t) => !gone.includes(t));
    return F.hadOf(own.flatMap((t) => [t + 10 * MINUTE, t + 20 * MINUTE, t + HALF - 6_000]), new Map(own.map((t) => [t, 1])), HALF);
  };
  const reads = new Map([[head.b, { t: head.t, p: 1, v: 1 }]]);
  const ask = (h, r = reads) => F.needs(r, head, HALF, from, h).map((x) => x.b);
  // where the running candle opens, and the oldest one's open, which no row of ours may have
  const ends = [F.blockBefore(head, head.t), F.blockBefore(head, from)];
  assert.deepEqual(ask(had([])).filter((b) => !ends.includes(b)), []);
  const hole = starts[20];
  const two = [F.blockBefore(head, hole + HALF), F.blockBefore(head, hole)];
  assert.deepEqual(ask(had([hole])).filter((b) => !ends.includes(b)), two);
  const then = new Map([...reads, ...two.map((b) => [b, { t: head.t - (head.b - b) * F.BLOCK, p: 1, v: 1 }])]);
  assert.deepEqual(ask(had([hole]), then).filter((b) => !ends.includes(b)), [two[0] - 50, two[0] - 100]);
  // Dec 30 as our files have it: nothing while it stood still, and one price in each of the two half hours after that
  const day = { b: STOOD.block + 9_000, t: Date.UTC(2026, 11, 31, 16) };
  const all = Array.from({ length: 24 }, (_, i) => Date.UTC(2026, 11, 30, 2) + i * HALF);
  const prices = all.flatMap((t) => (t >= Date.UTC(2026, 11, 30, 6, 30) && t < Date.UTC(2026, 11, 30, 9, 30) ? [] : t >= Date.UTC(2026, 11, 30, 9, 30) && t < Date.UTC(2026, 11, 30, 10, 30) ? [t + HALF - 6_000] : [t + 10 * MINUTE, t + 20 * MINUTE, t + HALF - 6_000]));
  const then30 = F.hadOf(prices, new Map(all.map((t) => [t, 1])), HALF);
  assert.ok(all.every((t) => then30.whole.has(t)));
  const old = F.needs(new Map(), day, HALF, all[0] + HALF, then30).map((x) => x.b);
  assert.deepEqual(old.filter((b) => b < F.blockBefore(day, all.at(-1) + HALF)), [], "nothing of that day");
  // and read by the browser itself: seven half hours without a block
  const late = { b: STOOD.block + 300, t: Date.UTC(2026, 11, 30, 11, 9, 0) };
  const still = F.needs(new Map(), late, HALF, Date.UTC(2026, 11, 30, 6), F.NONE_HAD).map((x) => x.b);
  assert.equal(new Set(still).size, still.length);
  assert.equal(still.filter((b) => b === STOOD.block - 1).length, 1);
});

test("the files: one for every subnet in the index, to the same end, small, and read once by a browser", () => {
  const index = JSON.parse(read("lib/hub/halfIndex.json"));
  const past = JSON.parse(read("lib/hub/pastIndex.json"));
  const dir = new URL("../public/swarm/half/", import.meta.url);
  assert.deepEqual(readdirSync(dir), [index.v], "one version, the one the index names");
  const files = readdirSync(new URL(`${index.v}/`, dir));
  assert.deepEqual(files.map((f) => f.replace(".json", "")).sort(), Object.keys(index.nets).sort());
  assert.ok(files.length >= 135);
  assert.equal(index.end % HALF, 0);
  const span = index.end - Math.min(...Object.values(index.nets).map((x) => x[1]));
  assert.ok(span > 46 * DAY, `${span / DAY} days`);
  let whole = 0;
  let all = 0;
  for (const [n, [reg, first]] of Object.entries(index.nets)) {
    const at = new URL(`${index.v}/${n}.json`, dir);
    assert.ok(statSync(at).size < 60_000, `SN${n}`);
    const h = JSON.parse(readFileSync(at, "utf8"));
    assert.equal(reg, past.nets[n][0]);
    assert.equal(h.from * HALF, first);
    assert.equal(h.p.length * 2, h.v.length * 9, `SN${n}: three prices and one amount for each`);
    const end = (h.from + h.v.length / 2) * HALF;
    assert.ok(end <= index.end && first >= past.nets[n][1] - HALF, `SN${n}`);
    const { points, sold } = H.unpackHalves(h);
    assert.ok(points.every((x) => x.p > 0 && x.p < 1_000));
    // all of the days, or every one since its project took the subnet
    if (index.end - first > span - DAY) whole++;
    else assert.ok(first - past.nets[n][1] <= HALF, `SN${n} starts at ${new Date(first).toISOString()}`);
    all += points.length;
    // the index has what was traded in the last 28 hours of it, for the chart's own answer
    assert.equal(index.sold[n].length, 112, `SN${n}`);
    if (end === index.end && h.v.length >= 112) assert.equal(index.sold[n], h.v.slice(-112), `SN${n}`);
    // nine in ten of its half hours have all three, and the amount
    assert.ok(points.length > h.p.length / 3 * 0.9 && sold.size > (h.v.length / 2) * 0.9, `SN${n}`);
    // and no price while the chain stood still
    assert.ok(!points.some((x) => x.t > Date.UTC(2026, 11, 30, 6, 30) && x.t < Date.UTC(2026, 11, 30, 9, 30)), `SN${n}`);
  }
  assert.ok(whole >= 100, `${whole} subnets with all of them`);
  assert.ok(all > (span / (10 * MINUTE)) * 110 * 0.9);
});

test("they are kept as they end, by the clock, and handed out without a word about who asks", () => {
  assert.match(read("app/(swarm)/swarm/api/hub/whales/tick/route.ts"), /after\(\(\) => halfTick\(\)\.catch\(/);
  const route = read("app/(swarm)/swarm/api/hub/half/[n]/route.ts");
  assert.match(route, /public, s-maxage=/);
  assert.ok(!/cookies|headers\(\)|searchParams|request/i.test(route.replace(/_: Request/, "")));
  const source = read("lib/hub/sources-half.ts");
  // the store counts commands: one lookup for all of them, and not again within five minutes
  assert.equal(source.match(/takeReady\(/g).length, 1);
  assert.match(source, /Date\.now\(\) - asked < ASK_MS/);
  assert.match(read("app/(swarm)/swarm/api/hub/tao/[frame]/route.ts"), /frame\.endsWith\("-old"\) \? packBars\(.*\(frame === "1m-old" \? 1 : 30\) \* MINUTE\)/);
  const travel = read("app/(swarm)/swarm/terminal/_components/useTravel.ts");
  assert.match(travel, /const ours = halfOn \? halves : minutes;[\s\S]+ours !== "wait" &&/, "the chain is asked for what is missing only once it is known what that is");
});
