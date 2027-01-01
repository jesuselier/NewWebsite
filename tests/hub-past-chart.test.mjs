// The Terminal's charts go back to a subnet's first day (Dec 29, 2026; Jesus: "I should be able to move around the chart
// to different timelines, we should have up to the yearly or when hte subnet was created in data"): the packed readings,
// the candles made of them, the window a member drags and zooms, and the files themselves.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import * as P from "../lib/hub/pastChart.ts";
import { DAY, foldCandles, HOUR, startOf } from "../lib/hub/subnetCandles.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const json = (f) => JSON.parse(read(f));
const near = (a, b, part = 0.001) => assert.ok(Math.abs(a - b) <= Math.abs(b) * part, `${a} is not ${b}`);
const T0 = Date.UTC(2026, 0, 5);

test("times, dollars and candles come back as they went in", () => {
  const ts = [T0, T0 + HOUR, T0 + 7 * HOUR + 12_000, T0 + 55 * HOUR];
  const { t0, t } = P.packTimes(ts);
  assert.deepEqual(P.unpackTimes(t0, t), ts);
  assert.equal(t.length, 3 * ts.length);
  const bars = [[T0, 254.31, 260.2, 250.05, 255], [T0 + 2 * HOUR, 255, 756.12, 88.4, 101.9]];
  const back = P.unpackBars(P.packBars(bars, HOUR), HOUR);
  // the hour in between stays a gap
  assert.deepEqual(back.map((b) => b[0]), [T0, T0 + 2 * HOUR]);
  back.forEach((b, i) => b.slice(1).forEach((x, k) => near(x, bars[i][k + 1])));
});

/** Hourly readings that rise a little, with 3 TAO traded in each hour, and one TAO at $200 and then $300. */
const hourly = (n, from = T0) => Array.from({ length: n }, (_, i) => [from + i * HOUR, 0.05 + i * 0.0001, i * 3]);
const pack = (points, from, rate) => ({ times: { ...P.packTimes(points.map((x) => x[0])), r: points.map((x) => P.packUsd(rate(x[0]))).join("") }, net: { from, ...(({ p, v2 }) => ({ p, v: v2 }))(P.packSince(points.slice(from), rate, 0, 0)) } });
const RATE = (t) => (t < T0 + 100 * HOUR ? 200 : 300);

test("the files and the server's readings after them are one row: nothing twice, nothing before the first day, volume carried on", () => {
  const all = hourly(200);
  const files = pack(all.slice(0, 150), 20, RATE);
  const since = { v: "1", first: T0 + 25 * HOUR, ...P.packSince(all, RATE, all[149][0], 50 * 60_000) };
  assert.equal(since.t.length / 3, 50);
  const past = P.joinPast(files, since);
  assert.equal(past.points.length, 175);
  assert.equal(past.points[0][0], T0 + 25 * HOUR);
  assert.ok(past.points.every((x, i) => !i || x[0] - past.points[i - 1][0] === HOUR));
  past.points.forEach((x) => near(x[1], 0.05 + ((x[0] - T0) / HOUR) * 0.0001));
  // what was traded goes on rising across the seam, by 3 an hour
  near(past.points[174][2] - past.points[100][2], 74 * 3, 0.02);
  // the same candles as from the readings themselves
  const tao = P.pastCandles(past, 4 * HOUR, "tao");
  const same = foldCandles(all.slice(25), 4 * HOUR, all[25][0], all[199][0]);
  assert.equal(tao.length, same.length);
  tao.forEach((c, i) => { assert.equal(c[0], same[i][0]); near(c[4], same[i][4]); });
  const usd = P.pastCandles(past, 4 * HOUR, "usd");
  near(usd.at(-1)[4], tao.at(-1)[4] * 300);
  near(usd[3][4], tao[3][4] * 200);
  // traded in dollars, at what one TAO cost then
  near(usd.at(-3)[5], 4 * 3 * 300, 0.03);
});

test("readings closer than asked for are left out, and a subnet newer than the files needs none", () => {
  const ten = Array.from({ length: 60 }, (_, i) => [T0 + i * 600_000, 0.02, null]);
  const since = { v: null, first: T0, ...P.packSince(ten, RATE, 0, 50 * 60_000) };
  assert.equal(since.t.length / 3, 12);
  const past = P.joinPast(null, since);
  assert.equal(past.points.length, 12);
  assert.ok(past.points.every((x) => x[2] === null));
});

test("short candles end where the readings are too far apart for them, a missed hour or two does not", () => {
  const c = (t) => [t, 1, 1, 1, 1, null];
  const row = [...Array.from({ length: 10 }, (_, i) => c(T0 + i * 6 * HOUR)), ...Array.from({ length: 50 }, (_, i) => c(T0 + 60 * HOUR + i * HOUR))];
  assert.equal(P.solid(row, HOUR)[0][0], T0 + 60 * HOUR);
  const holes = Array.from({ length: 60 }, (_, i) => c(T0 + i * HOUR)).filter((_, i) => ![20, 21, 40].includes(i));
  assert.equal(P.solid(holes, HOUR).length, 57);
});

test("a hole just behind the newest hours hides nothing before it (Vanta's 1h was two candles after a deploy)", () => {
  const c = (h) => [T0 + h * HOUR, 1, 1, 1, 1, null];
  const row = [...Array.from({ length: 100 }, (_, i) => c(i)), c(113), c(116), c(117)];
  assert.equal(P.solid(row, HOUR).length, 103);
  // the older end still counts: readings six hours apart are no candles of an hour, hole or not
  const sparse = [...Array.from({ length: 30 }, (_, i) => c(i * 6)), ...Array.from({ length: 40 }, (_, i) => c(200 + i)), c(260), c(261)];
  assert.equal(P.solid(sparse, HOUR)[0][0], T0 + 200 * HOUR);
  // and with nothing whole behind the hole the newest ones stay all there is
  assert.equal(P.solid([...Array.from({ length: 30 }, (_, i) => c(i * 6)), c(200), c(201)], HOUR).length, 2);
});

test("the files' candles stand before the server's and where it missed one, never in place of it", () => {
  const c = (h, p) => [T0 + h * HOUR, p, p, p, p, null];
  assert.deepEqual(P.withPast([c(0, 1), c(1, 1), c(2, 1), c(3, 1)], [c(1, 2), c(3, 2), c(4, 2)]), [c(0, 1), c(1, 2), c(2, 1), c(3, 2), c(4, 2)]);
});

test("TAO: hours, four hours and days meet without a day counted twice", () => {
  const bars = (step, from, n) => Array.from({ length: n }, (_, i) => [from + i * step, 100, 101, 99, 100]);
  const [d, q, h] = [bars(DAY, T0, 60), bars(4 * HOUR, T0 + 20 * DAY, 240), bars(HOUR, T0 + 50 * DAY + 8 * HOUR, 200)];
  const since = bars(HOUR, h.at(-1)[0], 5);
  for (const [step, first] of [[HOUR, h[0][0]], [4 * HOUR, q[0][0]], [DAY, T0], [7 * DAY, T0]]) {
    const row = P.taoPast({ h, q, d }, since, step);
    assert.equal(row[0][0], startOf(first, step));
    assert.ok(row.every((c, i) => !i || c[0] - row[i - 1][0] === step), `${step / HOUR} hours: no gap and none twice`);
    assert.equal(row.at(-1)[0], startOf(since.at(-1)[0], step));
  }
});

const track = { first: T0, end: T0 + 500 * HOUR, step: HOUR };
test("the window: it follows the price at the newest candle, stands still in the past, and never leaves the chart", () => {
  const now = P.windowOf({ n: 25, end: null }, track);
  assert.deepEqual(now, { t0: track.end - 25 * HOUR, n: 25, live: true });
  const back = P.moved({ n: 25, end: null }, 100, track);
  assert.equal(back.end, track.end - 100 * HOUR);
  // a new candle came: the window in the past did not move
  assert.equal(P.windowOf(back, { ...track, end: track.end + HOUR }).t0, P.windowOf(back, track).t0);
  assert.equal(P.windowOf(back, track).live, false);
  assert.equal(P.moved(back, -99.99, track).end, null, "all the way forward: it follows again");
  assert.equal(P.windowOf(P.moved(back, 9999, track), track).t0, track.first);
  // wider than there is
  assert.deepEqual(P.windowOf({ n: 900, end: null }, track), { t0: track.first, n: 500, live: true });
});

test("zooming holds what is under the pointer and never changes how long a candle is", () => {
  const at = (v, x) => { const w = P.windowOf(v, track); return w.t0 + x * w.n * track.step; };
  const start = { n: 60, end: track.end - 100 * HOUR };
  const closer = P.zoomed(start, 0.8, 0.25, track, 120);
  near(at(closer, 0.25), at(start, 0.25), 1e-3);
  near(closer.n, 48, 1e-9);
  // out and out again: as many as fit, and there it stops
  let cur = { n: 25, end: null };
  for (let i = 0; i < 60; i++) {
    const next = P.zoomed(cur, 1.2, 0.5, track, 120);
    assert.ok(next.n >= cur.n && next.n <= 120);
    cur = next;
  }
  assert.deepEqual(cur, { n: 120, end: null });
  // and in again at the newest candle: a dozen, and it follows the price
  for (let i = 0; i < 80; i++) cur = P.zoomed(cur, 0.85, 1, track, 120);
  assert.deepEqual(cur, { n: P.LEAST, end: null });
  // at its very beginning it stays inside the chart
  const old = P.zoomed(P.moved({ n: 40, end: null }, 9999, track), 1.5, 0, track, 120);
  assert.equal(P.windowOf(old, track).t0, track.first);
  // a narrower screen than the one it opened on: nothing jumps closer by itself; and a short row is all there is
  assert.equal(P.zoomed({ n: 91, end: null }, 1.1, 0.5, track, 90).n, 91);
  assert.equal(P.zoomed({ n: 20, end: null }, 3, 0.5, { ...track, end: track.first + 30 * HOUR }, 120).n, 30);
});

test("the dates under it belong to their own times, so they move with the candles, and there are a few at every width", () => {
  const marks = (t0, n, step) => P.dateMarks(t0, n, step, 5).map((m) => ({ t: Math.round((t0 + m.i * step) / 1000) * 1000, text: m.text }));
  for (const [n, step] of [[25, HOUR], [43, 4 * HOUR], [61, 12 * HOUR], [91, DAY], [122, 3 * DAY], [98, 7 * DAY], [12, HOUR], [240, DAY]]) {
    const t0 = Date.UTC(2026, 5, 3) - (Date.UTC(2026, 5, 3) % step);
    const a = marks(t0, n, step);
    assert.ok(a.length >= 1 && a.length <= 6, `${n} of ${step / HOUR} hours: ${a.map((m) => m.text)}`);
    // dragged by a third of a candle: every date that is still there says the same of the same time
    const b = new Map(marks(t0 + step / 3, n, step).map((m) => [m.t, m.text]));
    assert.ok(a.filter((m) => b.has(m.t)).length >= a.length - 1);
    for (const m of a) if (b.has(m.t)) assert.equal(b.get(m.t), m.text);
  }
  assert.deepEqual(P.dateMarks(Date.UTC(2025, 1, 17), 98, 7 * DAY, 5).map((m) => m.text).filter((x) => /\d{4}/.test(x)).length >= 1, true, "a year is said once it matters");
});

// ---------- the files

const INDEX = json("lib/hub/pastIndex.json");
test("the files: one folder, named after their newest block; every subnet's readings fit the times", () => {
  const dir = new URL("../public/swarm/past/", import.meta.url);
  assert.deepEqual(readdirSync(dir), [INDEX.v]);
  const files = readdirSync(new URL(`${INDEX.v}/`, dir));
  assert.equal(files.length, Object.keys(INDEX.nets).length + 2);
  assert.ok(files.every((f) => /^(times|tao|[1-9]\d{0,2})\.json$/.test(f)));
  const times = json(`public/swarm/past/${INDEX.v}/times.json`);
  const ts = P.unpackTimes(times.t0, times.t);
  assert.ok(ts.every((t, i) => !i || t > ts[i - 1]));
  near(ts.at(-1), INDEX.end, 1e-9);
  assert.equal(times.r.length, 3 * ts.length);
  assert.ok(!times.r.includes(" "), "what one TAO cost is known at every reading");
  for (const [n, [reg, first]] of Object.entries(INDEX.nets)) {
    const net = json(`public/swarm/past/${INDEX.v}/${n}.json`);
    assert.equal(net.from + net.p.length / 3, ts.length, n);
    assert.equal(net.v.length / 2, net.p.length / 3, n);
    assert.ok(reg > 0 && ts[net.from] >= first - 1000, `SN${n} starts at its own first day`);
    assert.ok(statSync(new URL(`${INDEX.v}/${n}.json`, dir)).size < 40_000, n);
    assert.ok(existsSync(new URL(`${INDEX.v}/${n}.json`, dir)));
  }
});

test("the files go back to February 2025, and a subnet older than its token starts there", () => {
  const times = json(`public/swarm/past/${INDEX.v}/times.json`);
  const ts = P.unpackTimes(times.t0, times.t);
  assert.equal(new Date(ts[0]).toISOString().slice(0, 10), "2025-02-14");
  // block 5,228,683 (Mar 28, 2025) was written as the opening of every subnet there was; they had traded for weeks by then
  const old = Object.entries(INDEX.nets).filter(([, [reg]]) => reg < 4_900_000);
  assert.ok(old.length >= 40);
  for (const [n] of old) assert.equal(json(`public/swarm/past/${INDEX.v}/${n}.json`).from, 0, `SN${n}`);
});

test("TAO's file: hours, four hours and days, whole, from March 2023", () => {
  const f = json(`public/swarm/past/${INDEX.v}/tao.json`);
  const [h, q, d] = ["h", "q", "d"].map((k) => P.unpackBars(f[k], P.TAO_STEPS[k]));
  assert.equal(d[0][0], INDEX.tao);
  assert.equal(new Date(d[0][0]).toISOString().slice(0, 10), "2023-03-04");
  for (const [b, step] of [[h, HOUR], [q, 4 * HOUR], [d, DAY]]) {
    assert.ok(b.every((x, i) => (!i || x[0] > b[i - 1][0]) && x[2] >= x[3] && x[0] % step === 0));
    assert.ok(b.at(-1)[0] + step <= INDEX.end + 1000 && INDEX.end - b.at(-1)[0] < 2.1 * step, "only candles that had ended");
  }
  // the three agree where they meet
  const day = new Map(d.map((x) => [x[0], x]));
  for (const x of P.taoPast({ h, q, d: [] }, [], DAY).slice(1, -1)) near(x[4], day.get(x[0])[4], 0.004);
});

test("a member's browser asks for them from our own site, once, and only when a chart is there", () => {
  const t = read("app/(swarm)/swarm/terminal/_components/useTravel.ts");
  assert.match(t, /fetch\(url\)/);
  assert.equal(P.pastFile("1", "64"), "/swarm/past/1/64.json");
  assert.ok(!/https?:|sendBeacon|no-store/.test(t));
  // the free pages' charts are what they were: only the Terminal's hand CandleView a window
  for (const f of ["subnets/_components/CandleChart.tsx", "price/_components/TaoChart.tsx"]) assert.ok(!/roam=|pastChart|useTravel/.test(read(`app/(swarm)/swarm/${f}`)), f);
  assert.match(read("app/(swarm)/swarm/subnets/_components/subnets.css"), /\.cc-plot \{[^}]*touch-action: pan-y/, "up and down still scrolls the page");
  // the index and its files are read on the server and by the browser each: never both in one bundle
  assert.ok(!/pastIndex/.test(t));
});
