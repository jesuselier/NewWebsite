// The shared chart foundation (BUILD-SPEC section 5): scales, ticks, axis formats, bar geometry, label placement and
// hit picking. Pure: no DOM.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DAY, axisNum, axisPct, axisUsd, linTicks, linear, niceStep, stepDecimals, tickCountFor, timeTicks } from "../lib/hub/viz/scale.ts";
import { areaPath, barPath, fitText, linePath, overlaps, placeLabels, textWidth } from "../lib/hub/viz/marks.ts";
import { emptyModel, pickHit, stepHit, tipText } from "../lib/hub/viz/model.ts";
import { pathKey } from "./hub-path-points.mjs";

test("niceStep rounds up to 1, 2, 2.5, 5 or 10 x 10^k", () => {
  assert.equal(niceStep(1492.7), 2000);
  assert.equal(niceStep(41.9), 50);
  assert.equal(niceStep(2), 2);
  assert.equal(niceStep(2.2), 2.5);
  assert.equal(niceStep(0.3), 0.5);
  assert.equal(niceStep(6), 10);
  assert.equal(niceStep(0.00013), 0.0002);
  assert.equal(niceStep(0), 1);
});

test("linTicks: a round domain that holds the data, at most maxCount ticks, symmetric steps", () => {
  const t = linTicks(-0.224, 0.178, 6);
  assert.ok(t.lo <= -0.224 && t.hi >= 0.178);
  assert.ok(t.ticks.length <= 6 && t.ticks.length >= 2);
  assert.ok(t.ticks.includes(0), "zero is a tick when the domain spans it");
  for (let i = 1; i < t.ticks.length; i++) assert.ok(Math.abs(t.ticks[i] - t.ticks[i - 1] - t.step) < 1e-12);
  const p = linTicks(28_000, 90_000, 7);
  assert.deepEqual([p.lo, p.hi, p.step], [20_000, 100_000, 20_000]);
  const flat = linTicks(5, 5, 4);
  assert.ok(flat.lo < 5 && flat.hi > 5);
  assert.deepEqual(linTicks(NaN, 1, 4).ticks, [0, 1]);
});

test("tickCountFor: how many ticks fit (230 px at 84 px apart gives 2 or 3)", () => {
  const n = tickCountFor(230, 84);
  assert.ok(n === 2 || n === 3);
  assert.equal(tickCountFor(1000, 84), 12);
  assert.equal(tickCountFor(10, 84), 2);
  assert.equal(tickCountFor(0, 84), 2);
});

test("timeTicks: UTC days on a month, months with the year on long ranges", () => {
  const t0 = Date.UTC(2026, 10, 2, 20);
  const t1 = Date.UTC(2026, 11, 2, 20);
  const days = timeTicks(t0, t1, 5);
  assert.ok(days.length <= 5 && days.length >= 2);
  assert.ok(days.every((d) => /^[A-Z][a-z]{2} \d{1,2}$/.test(d.label) && d.t % DAY === 0 && d.t >= t0 && d.t <= t1));
  const year = timeTicks(Date.UTC(2025, 11, 2), t1, 7);
  assert.ok(year.length <= 7);
  assert.match(year[0].label, /^[A-Z][a-z]{2} 20\d\d$/, "the first month tick carries its year");
  assert.ok(year.some((d) => d.label === "Jan 2026"), "January carries its year");
  const all = timeTicks(Date.UTC(2024, 1, 19), t1, 4);
  assert.ok(all.length >= 2 && all.length <= 4);
  assert.deepEqual(timeTicks(t1, t0, 5), []);
});

test("axis formats: decimals from the step, compact USD without .0, signed percent", () => {
  assert.equal(stepDecimals(2000), 0);
  assert.equal(stepDecimals(0.5), 1);
  assert.equal(stepDecimals(0.25), 2);
  assert.equal(stepDecimals(0.0002), 4);
  assert.equal(axisNum(60_000, 10_000), "60,000");
  assert.equal(axisNum(0.0012, 0.0002), "0.0012");
  assert.equal(axisUsd(0), "$0");
  assert.equal(axisUsd(20e6), "$20M");
  assert.equal(axisUsd(2.5e6), "$2.5M");
  assert.equal(axisUsd(500e3), "$500K");
  assert.equal(axisUsd(-40e6), "-$40M");
  assert.equal(axisPct(0.1, 0.1), "+10%");
  assert.equal(axisPct(-0.2, 0.1), "-20%");
  assert.equal(axisPct(0, 0.1), "0%");
  assert.equal(axisPct(0.025, 0.025), "+2.5%");
  assert.equal(linear(0, 10, 100, 200)(5), 150);
  assert.equal(linear(3, 3, 0, 10)(3), 5);
});

test("barPath: rounded data end, square baseline, radius min(4, len / 2, thick / 2); nothing for an empty bar", () => {
  const right = barPath(10, 50, 100, 12, 1);
  assert.equal(right, "M10,44H106A4,4 0 0 1 110,48V52A4,4 0 0 1 106,56H10Z");
  const left = barPath(200, 50, 100, 12, -1);
  assert.equal(left, "M200,44H104A4,4 0 0 0 100,48V52A4,4 0 0 0 104,56H200Z");
  assert.match(barPath(0, 10, 3, 12, 1), /A1.5,1.5/, "a short bar keeps a half-length radius");
  assert.match(barPath(0, 10, 100, 2, 1), /A1,1/, "a thin bar keeps a half-thickness radius");
  assert.equal(barPath(0, 10, 0, 12, 1), "");
  assert.equal(barPath(0, 10, -5, 12, 1), "");
});

test("line and area paths: gaps stay gaps, never interpolated", () => {
  // written short since Dec 20, 2026 (each run's first point absolute, the rest relative to the rounded point before),
  // drawing exactly the points of the absolute form it replaced
  const line = linePath([[0, 1], [10, 2.04], null, [20, 3], [30, 4]]);
  assert.equal(line, "M0,1l10 1M20,3l10 1");
  assert.equal(pathKey(line), pathKey("M0,1L10,2M20,3L30,4"));
  const area = areaPath([[0, 1], [10, 2], null, [20, 3]], 10);
  assert.equal(area, "M0,10v-9l10 1v8z");
  assert.equal(pathKey(area), pathKey("M0,10L0,1L10,2L10,10Z"));
});

test("textWidth and fitText: mono 0.6 em, body 0.56 em (digits 0.65, dots and spaces 0.3), rounded up; an ellipsis when too long", () => {
  assert.equal(textWidth("$51.9M", 11), 40);
  assert.equal(textWidth("lium.io", 13, "body"), 48);
  assert.equal(textWidth("1,234", 10, "body"), 29);
  const s = fitText("A very long subnet name that will not fit", 80, 13, "body");
  assert.ok(s.endsWith("…") && textWidth(s, 13, "body") <= 80);
  assert.equal(fitText("SN51", 80, 12), "SN51");
});

test("placeLabels: never overlaps, keeps the highest priority, at most maxCount, input order out", () => {
  const boxes = [];
  for (let i = 0; i < 40; i++) boxes.push({ id: i, x: (i * 37) % 300, y: (i * 13) % 120, w: 48, h: 14, priority: (i * 7919) % 100 });
  for (const max of [4, 8, 40]) {
    const kept = placeLabels(boxes, max, 2);
    assert.ok(kept.length <= max && kept.length > 0);
    for (let i = 0; i < kept.length; i++) for (let j = i + 1; j < kept.length; j++) assert.ok(!overlaps(kept[i], kept[j], 2), `${kept[i].id} ${kept[j].id}`);
    for (let i = 1; i < kept.length; i++) assert.ok(kept[i - 1].id < kept[i].id);
  }
  const top = boxes.reduce((a, b) => (b.priority > a.priority ? b : a));
  assert.ok(placeLabels(boxes, 1).includes(top));
});

test("pickHit: x snaps to the nearest crosshair; y takes the row or the nearest within reach; box likewise", () => {
  const xs = { hitMode: "x", hits: [0, 10, 20].map((cx) => ({ key: String(cx), x: cx - 5, y: 0, w: 10, h: 100, cx, tip: { value: "" } })) };
  assert.equal(pickHit(xs, 13, 50), 1);
  assert.equal(pickHit(xs, 16, 999), 2);
  const rows = { hitMode: "y", reach: 12, hits: [0, 30].map((y) => ({ key: String(y), x: 0, y, w: 300, h: 24, tip: { value: "" } })) };
  assert.equal(pickHit(rows, 100, 10), 0);
  assert.equal(pickHit(rows, 100, 26), 0, "between rows: the nearer one");
  assert.equal(pickHit(rows, 100, 28), 1);
  assert.equal(pickHit(rows, 100, 66), 1, "within 12 px below the last row");
  assert.equal(pickHit(rows, 100, 67), null, "out of reach");
  const dots = { hitMode: "box", reach: 6, hits: [{ key: "a", x: 10, y: 10, w: 24, h: 24, tip: { value: "" } }] };
  assert.equal(pickHit(dots, 20, 20), 0);
  assert.equal(pickHit(dots, 38, 20), 0);
  assert.equal(pickHit(dots, 41, 20), null);
  assert.equal(pickHit({ hitMode: "x", hits: [] }, 1, 1), null);
});

test("stepHit: arrows step, PageUp / PageDown step 10, Home / End jump, other keys do nothing", () => {
  assert.equal(stepHit(null, "ArrowRight", 30), 0);
  assert.equal(stepHit(null, "ArrowLeft", 30), 29);
  assert.equal(stepHit(5, "ArrowDown", 30), 6);
  assert.equal(stepHit(0, "ArrowUp", 30), 0);
  assert.equal(stepHit(29, "ArrowRight", 30), 29);
  assert.equal(stepHit(5, "PageDown", 30), 15);
  assert.equal(stepHit(25, "PageDown", 30), 29);
  assert.equal(stepHit(5, "PageUp", 30), 0);
  assert.equal(stepHit(5, "Home", 30), 0);
  assert.equal(stepHit(5, "End", 30), 29);
  assert.equal(stepHit(5, "a", 30), null);
  assert.equal(stepHit(5, "ArrowRight", 0), null);
});

test("tooltip words and the empty model", () => {
  assert.equal(tipText({ value: "$51.9M", name: "70,000 to 72,000", rows: [{ key: "short", a: "1 short", b: "+17%" }, { a: "Largest" }] }), "$51.9M. 70,000 to 72,000. 1 short +17%. Largest");
  const e = emptyModel(300, 120, "Price path unavailable");
  assert.deepEqual([e.w, e.h, e.hits.length, e.nodes[0].s, e.nodes[0].c], [300, 120, 0, "Price path unavailable", "t-empty"]);
});

test("every class a chart layout names has a rule in the hub's CSS (an unstyled svg text is black on the dark panel)", () => {
  // Each `c: "..."` literal under lib/hub/charts and lib/hub/viz is an SvgNode's class list (lib/hub/viz/model.ts).
  // rel7 deleted .t-coin with the long vs short chart while hub-fng's Perps view still names it: the merge would have
  // drawn its coin names black (Dec 15, 2026 review). Classes built from a key at run time (m-${k}) are not literals.
  // A conditional's branches count too (`c: v > 0 ? "m-long" : "m-short"`, the Perps bars; the merge review, Dec 15,
  // 2026): every quoted literal that starts the value or follows its `?` or `:`, never a compared value ("up" in
  // `dir === "up" ? ...`), up to the node's next field.
  const root = new URL("../", import.meta.url);
  const tsIn = (dir) => readdirSync(new URL(dir, root)).filter((f) => f.endsWith(".ts")).map((f) => `${dir}${f}`);
  const hub = "app/(swarm)/swarm/hub/";
  const css = readdirSync(new URL(hub, root))
    .filter((f) => f.endsWith(".css"))
    .map((f) => readFileSync(new URL(`${hub}${f}`, root), "utf8"))
    .join("\n");
  const named = new Map();
  for (const f of [...tsIn("lib/hub/charts/"), ...tsIn("lib/hub/viz/")]) {
    for (const m of readFileSync(new URL(f, root), "utf8").matchAll(/\bc: ([^\n]*)/g)) {
      const value = m[1].split(/, [a-z]{1,2}: | \}|;/)[0];
      for (const q of value.matchAll(/(?:^|[?:] )"([^"]+)"/g)) {
        for (const cls of q[1].split(" ").filter(Boolean)) if (!named.has(cls)) named.set(cls, f);
      }
    }
  }
  assert.ok(named.size >= 50 && named.has("t-tick") && named.has("t-empty"), `only ${named.size} classes found: the scan is broken`);
  // the branches of a conditional are read (the Perps bars, Stake flow's bars and values, the candle wicks)
  for (const cls of ["m-long", "m-short", "t-pos", "t-neg", "m-wick-up", "m-wick-down"]) assert.ok(named.has(cls), `${cls} not read`);
  assert.ok(!named.has("up") && !named.has("start"), "a compared value or a type is not a class");
  const missing = [...named].filter(([cls]) => !new RegExp(`\\.${cls.replace(/[^\w-]/g, "\\$&")}(?![\\w-])`).test(css));
  assert.deepEqual(missing.map(([cls, f]) => `${cls} (${f})`), []);
  assert.match(css, /\.c-svg \.t-coin \{ font-size: 13px; font-weight: 600; fill: var\(--viz-label\); \}/);
});
