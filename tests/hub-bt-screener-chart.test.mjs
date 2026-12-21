// Subnet screener, hub v3: the row detail's price chart (lib/hub/bittensorChart.ts) and the history route's answer.
// Readings: SN64's 1D blocks 9,643,200 to 9,644,100 as read from the archive on Dec 3, 2026.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathPoints, subpaths } from "./hub-path-points.mjs";
import { PRICE_RANGES, PRICE_UNIT, hourTicks, layoutSubnetPrice, parseRangeAnswer, priceAnswer, priceRows } from "../lib/hub/bittensorChart.ts";

const T = [1_796_322_576_001, 1_796_326_176_000, 1_796_329_776_000, 1_796_333_376_000];
const P = [0.058396169, 0.058393832, 0.058401561, 0.058402134];
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("chart: one price line in the range's direction (teal up, coral down) over its wash, a right price axis, one crosshair hit per reading", () => {
  const m = layoutSubnetPrice({ t: T, p: P, range: "1d" }, 1000);
  assert.equal(m.w, 1000);
  assert.equal(m.h, 240);
  assert.equal(m.hitMode, "x");
  assert.equal(m.hits.length, 4);
  const paths = m.nodes.filter((n) => n.t === "path");
  assert.deepEqual(paths.map((n) => n.c), ["w-long", "viz-line s-up"], "the last reading is above the first: teal");
  const lines = paths.filter((n) => n.c.startsWith("viz-line"));
  assert.equal(pathPoints(lines[0].d).length, 4);
  assert.equal(m.nodes.find((n) => n.t === "circle").c, "m-up ring2");
  // the same readings reversed in time end lower: coral
  const down = layoutSubnetPrice({ t: T, p: [...P].reverse(), range: "1d" }, 1000);
  assert.deepEqual(down.nodes.filter((n) => n.t === "path").map((n) => n.c), ["w-short", "viz-line s-down"]);
  assert.ok(!JSON.stringify(m).match(/gold|F5C542/i), "never gold");
  // the last hit: the price, the time, the change since the first reading
  const last = m.hits.at(-1);
  assert.equal(last.tip.value, "0.058402 TAO");
  assert.equal(last.tip.name, "Dec 3, 21:29 UTC");
  assert.deepEqual(last.tip.rows, [{ key: "up", a: "+0.01%", b: "since start" }]);
  // price ticks on round steps, printed with the decimals the step needs
  const ticks = m.nodes.filter((n) => n.t === "text" && n.c === "t-tick" && /^0\.0584/.test(n.s)).map((n) => n.s);
  assert.ok(ticks.length >= 2, ticks.join(" "));
  // phone width: shorter
  assert.equal(layoutSubnetPrice({ t: T, p: P, range: "1d" }, 324).h, 200);
});

test("chart: a missing reading or a long wait between readings is a gap, never bridged", () => {
  const line = (m) => m.nodes.find((n) => n.t === "path" && n.c.startsWith("viz-line")).d;
  const withNull = layoutSubnetPrice({ t: T, p: [P[0], null, P[2], P[3]], range: "1d" }, 800);
  assert.equal(subpaths(line(withNull)), 2, "the line restarts after the gap");
  assert.equal(withNull.hits[1].tip.value, "No reading");
  // the first reading has no neighbour: a dot, so it is never an invisible one-point line
  assert.equal(withNull.nodes.filter((n) => n.t === "circle" && n.r === 2.5).length, 1);
  // a block that did not load is absent from the route's answer: the 2-hour step breaks the hourly line
  const absent = layoutSubnetPrice({ t: [T[0], T[2], T[3]], p: [P[0], P[2], P[3]], range: "1d" }, 800);
  assert.equal(subpaths(line(absent)), 2);
  // the stretch without readings is a muted band (labelled "No data" when wide enough)
  assert.equal(absent.nodes.filter((n) => n.c === "viz-gap").length, 1);
  // the same spacing is fine for 1W (6-hourly)
  const week = layoutSubnetPrice({ t: [T[0], T[2], T[3]], p: [P[0], P[2], P[3]], range: "1w" }, 800);
  assert.equal(subpaths(line(week)), 1);
  assert.equal(week.nodes.filter((n) => n.c === "viz-gap").length, 0);
  // 1M: the 30D anchor read, then 9 days the archive read missed, then daily readings: the band says "No data"
  const day = 86_400_000;
  const mt = [0, 9, 10, 11, 12, 13].map((k) => T[0] + k * day);
  const month = layoutSubnetPrice({ t: mt, p: [0.06, 0.059, 0.058, 0.0585, 0.057, 0.0565], range: "1m" }, 900);
  assert.ok(month.nodes.some((n) => n.t === "text" && n.s === "No data"));
  assert.equal(month.nodes.filter((n) => n.t === "circle" && n.r === 2.5).length, 1, "the lone anchor reading is a dot");
  assert.equal(month.hits.length, 6);
  const empty = layoutSubnetPrice({ t: [], p: [], range: "1m" }, 600);
  assert.equal(empty.hits.length, 0);
  assert.equal(empty.nodes[0].s, "No readings");
});

test("chart: hour ticks on the UTC clock for 1D, the day's date at midnight", () => {
  const t0 = Date.UTC(2026, 11, 2, 22, 12);
  const t1 = Date.UTC(2026, 11, 3, 22, 12);
  const ticks = hourTicks(t0, t1, 9);
  assert.deepEqual(ticks.map((k) => k.label), ["Dec 3", "03:00", "06:00", "09:00", "12:00", "15:00", "18:00", "21:00"]);
  assert.ok(hourTicks(t0, t1, 4).length <= 4);
  assert.deepEqual(hourTicks(t1, t0, 5), []);
});

test("chart text: the hidden summary and the table rows (newest first) say the same numbers", () => {
  const input = { t: T, p: [P[0], null, P[2], P[3]], range: "1d" };
  assert.equal(
    priceAnswer(input, "SN64 Chutes alpha price in TAO, 1D"),
    "SN64 Chutes alpha price in TAO, 1D: 0.058396 TAO at Dec 3, 18:29 UTC, 0.058402 TAO at Dec 3, 21:29 UTC (+0.01%).",
  );
  assert.deepEqual(priceRows(input), [
    ["Dec 3, 21:29 UTC", "0.0584021"],
    ["Dec 3, 20:29 UTC", "0.0584016"],
    ["Dec 3, 19:29 UTC", "No reading"],
    ["Dec 3, 18:29 UTC", "0.0583962"],
  ]);
  assert.deepEqual(PRICE_RANGES.map((r) => r.label), ["1D", "1W", "1M"]);
  assert.equal(PRICE_UNIT, "Price in TAO");
});

test("history route answer: checked before it is drawn (the subnet and range asked for, times ascending)", () => {
  const ok = { netuid: 64, range: "1d", complete: true, points: 25, t: T, p: P, b: [1, 2, 3, 4] };
  assert.deepEqual(parseRangeAnswer(ok, 64, "1d"), { t: T, p: P, complete: true });
  assert.equal(parseRangeAnswer({ ...ok, complete: false }, 64, "1d").complete, false);
  assert.equal(parseRangeAnswer(ok, 51, "1d"), null, "another subnet");
  assert.equal(parseRangeAnswer(ok, 64, "1w"), null, "another range");
  assert.equal(parseRangeAnswer({ ...ok, t: [...T].reverse() }, 64, "1d"), null);
  assert.equal(parseRangeAnswer({ ...ok, p: [1, 2, 3] }, 64, "1d"), null);
  assert.equal(parseRangeAnswer({ ...ok, p: [1, "2", 3, 4] }, 64, "1d"), null);
  assert.equal(parseRangeAnswer({ ...ok, p: [1, 2, -3, 4] }, 64, "1d"), null);
  assert.equal(parseRangeAnswer(null, 64, "1d"), null);
});

test("history route: validated netuid and range, cached per subnet and range, partial answers kept briefly", () => {
  const src = read("app/(swarm)/swarm/api/hub/subnet/[netuid]/history/route.ts");
  assert.match(src, /if \(!\/\^\[1-9\]\\d\{0,4\}\$\/\.test\(raw\) \|\| \(range !== "1d" && range !== "1w"\)\) return json\(400/);
  assert.match(src, /const KEEP: Record<ChartRange, number> = \{ "1d": 300, "1w": 1800 \};/);
  assert.match(src, /public, s-maxage=\$\{keep\}, stale-while-revalidate=\$\{keep \* 2\}/);
  assert.match(src, /"public, s-maxage=180"/);
  assert.match(src, /const BUDGET_MS = 9_000;/);
  assert.match(src, /after\(\(\) => got\.rest\)/);
  // the browser asks our route only, never a node
  const detail = read("app/(swarm)/swarm/hub/_components/SubnetDetail.tsx");
  assert.match(detail, /fetch\(`\/swarm\/api\/hub\/subnet\/\$\{netuid\}\/history\?range=\$\{range\}`/);
  assert.ok(!/opentensor|archive\.chain/.test(detail));
  assert.match(detail, /rel="noopener nofollow"/);
  assert.match(detail, /target="_blank"/);
});
