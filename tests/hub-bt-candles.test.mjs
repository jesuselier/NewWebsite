// TAO price (BUILD-SPEC 7.5): the render-time candle functions in lib/hub/candles.ts and the layout in
// lib/hub/charts/taoPrice.ts, on the real Dec 2, 2026 TAO daily candles (tests/fixtures/hub).
import test from "node:test";
import assert from "node:assert/strict";
import { DAY_MS, TAO_DEFAULT_RANGE, TAO_RANGES, candleMode, indexAtOrAfter, parseCandles, rangeStats, sliceRange } from "../lib/hub/candles.ts";
import { RANGE_WORDS, layoutTaoPrice, taoAnswer, taoRange, taoTableRows, triPct, volumeBinDays, volumeCaption } from "../lib/hub/charts/taoPrice.ts";
import { usdPrice } from "../lib/hub/format.ts";
import { FIRST_HALVING } from "../lib/hub/bittensor.ts";
import { overlaps, textWidth } from "../lib/hub/viz/marks.ts";
import { taoDec2 } from "./hub-bt-fixtures.mjs";

const { candles, markPx, prevDayPx } = taoDec2();
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const pct1 = (x) => (x * 100).toFixed(1);

test("candles: the TAO series parses (1,018 days from Feb 19, 2024) and bad candles throw", () => {
  assert.equal(candles.length, 1018);
  assert.equal(iso(candles[0][0]), "2024-02-19");
  assert.equal(iso(candles.at(-1)[0]), "2026-12-02");
  for (let i = 1; i < candles.length; i++) assert.equal(candles[i][0] - candles[i - 1][0], DAY_MS, "one candle a day, no gaps");
  assert.throws(() => parseCandles([{ t: 1, o: "10", h: "9", l: "8", c: "9.5", v: "1" }]), /high or low/);
});

test("ranges: the last N days by time, ending with today; 90D is the default", () => {
  assert.deepEqual(TAO_RANGES, ["30D", "90D", "1Y", "ALL"]);
  assert.equal(TAO_DEFAULT_RANGE, "90D");
  const n = { "30D": 30, "90D": 90, "1Y": 365, ALL: 1018 };
  for (const r of TAO_RANGES) {
    const s = sliceRange(candles, r);
    assert.equal(s.length, n[r], r);
    assert.deepEqual(s.at(-1), candles.at(-1));
  }
  assert.equal(iso(sliceRange(candles, "90D")[0][0]), "2026-09-04");
  // a missing day never pulls in an older candle
  const gappy = candles.slice(-40).filter((_, i) => i !== 30);
  assert.equal(sliceRange(gappy, "30D").length, 29);
  assert.deepEqual(sliceRange([], "90D"), []);
});

test("stats: range change (last close / first open - 1), high and low wicks with their days", () => {
  const s90 = rangeStats(sliceRange(candles, "90D"));
  assert.equal(pct1(s90.change), "-18.3");
  assert.equal(s90.high, 341.48);
  assert.equal(s90.low, 165.47);
  assert.equal(iso(s90.lowT), "2026-11-21");
  assert.equal(pct1(rangeStats(sliceRange(candles, "30D")).change), "-17.5");
  const all = rangeStats(candles);
  assert.equal(all.high, 786.61);
  assert.equal(all.low, 120.35);
  assert.throws(() => rangeStats([]));
  // Now and the 24h change come from the marks (hub-marks-v1), not from the candles
  assert.equal(markPx, 184.31);
  assert.equal(triPct(markPx / prevDayPx - 1, 2), "▼ -0.64%");
});

test("candle or line: candles only when a body (min(16, slot x 0.72)) is at least 7 px; the slot threshold is 9.72 px", () => {
  assert.equal(candleMode(9.72).mode, "line");
  assert.equal(candleMode(9.73).mode, "candles");
  assert.equal(candleMode(7 / 0.72).mode, "candles");
  assert.equal(candleMode(40).bodyW, 16);
  assert.equal(candleMode(0).mode, "line");
  // 90 days: candles from the 1,000 px design (a 10.4 px slot), the line at 760 and on phones
  const at = (w, range) => layoutTaoPrice({ candles, range, halving: FIRST_HALVING, partial: true }, w);
  const hasCandles = (m) => m.nodes.some((n) => n.c === "m-hollow-up" || n.c === "m-down");
  assert.ok(hasCandles(at(1000, "90D")));
  assert.ok(!hasCandles(at(760, "90D")));
  assert.ok(hasCandles(at(760, "30D")));
  assert.ok(!hasCandles(at(358, "30D")), "phones draw the close line at every range");
  assert.ok(!hasCandles(at(1040, "1Y")) && !hasCandles(at(1040, "ALL")));
});

test("halving: the candle whose UTC day holds block 7,103,975 (Dec 15, 2025), drawn at 1Y and ALL only", () => {
  const i = indexAtOrAfter(candles, FIRST_HALVING.ts);
  assert.equal(i, 665);
  assert.equal(iso(candles[i][0]), "2025-12-15");
  assert.equal(indexAtOrAfter(candles, candles[0][0] - 1), -1);
  assert.equal(indexAtOrAfter(candles, candles.at(-1)[0] + DAY_MS), -1);
  assert.equal(indexAtOrAfter([], 5), -1);
  const label = (range) => layoutTaoPrice({ candles, range, halving: FIRST_HALVING, partial: true }, 1000).nodes.find((n) => n.t === "text" && /First halving/.test(n.s));
  assert.equal(label("1Y").s, "First halving, Dec 15, 2025");
  assert.ok(label("ALL"));
  assert.equal(label("90D"), undefined);
  assert.equal(label("30D"), undefined);
});

test("layout: no NaN, one hit a day snapping in x, today's candle in progress, labels inside and apart", () => {
  for (const w of [1000, 1040, 760, 520, 358, 300]) {
    for (const range of TAO_RANGES) {
      const m = layoutTaoPrice({ candles, range, halving: FIRST_HALVING, partial: true }, w);
      assert.ok(!/NaN|Infinity/.test(JSON.stringify(m)), `${w} ${range}`);
      assert.equal(m.hitMode, "x");
      assert.equal(m.hits.length, sliceRange(candles, range).length);
      const texts = m.nodes.filter((n) => n.t === "text" && /^(Sep|Oct|Nov|Dec|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug)( \d+)?( \d{4})?$|^\d{4}$/.test(n.s));
      const boxes = texts.map((n) => ({ x: n.x - n.s.length * 3.3, y: n.y - 11, w: n.s.length * 6.6, h: 12, priority: 0 }));
      for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) assert.ok(!overlaps(boxes[a], boxes[b]), `${w} ${range}: x ticks collide`);
      for (const b of boxes) assert.ok(b.x >= 0 && b.x + b.w <= m.w + 1, `${w} ${range}: an x tick leaves the plot`);
      assert.ok(m.h === (w < 600 ? 328 : 472));
      // the price pane names what it draws (the line is each day's close), above the halving's row
      const line = m.nodes.some((n) => n.t === "path" && n.c === "viz-price");
      const cap = m.nodes.find((n) => n.t === "text" && n.c === "t-cap");
      assert.equal(cap && cap.s, line ? "DAILY CLOSE, USD" : "DAILY CANDLES, USD", `${w} ${range}: the price caption`);
      const halving = m.nodes.find((n) => n.t === "text" && /^First halving/.test(n.s));
      if (halving) assert.ok(halving.y - 11 > cap.y + 2, `${w} ${range}: the halving label sits under the caption`);
    }
  }
  const m = layoutTaoPrice({ candles, range: "90D", halving: FIRST_HALVING, partial: true }, 1000);
  const last = m.hits.at(-1);
  assert.equal(last.tip.value, "$184.25");
  assert.match(last.tip.name, /Dec 2, 2026, in progress/);
  assert.deepEqual(
    last.tip.rows.map((r) => r.b),
    ["vs previous close", "open", "high", "low", "volume"],
  );
  assert.equal(last.tip.rows[4].a, "17,290 TAO");
  assert.match(m.hits[0].tip.name, /Sep 4, 2026, close/);
  assert.ok(m.hits[0].tip.rows[0].b === "vs previous close", "the first day of a range still compares with the day before it");
  // the price axis says its unit, the volume pane names itself
  assert.ok(m.nodes.some((n) => n.t === "text" && /^\$\d/.test(n.s)));
  assert.ok(m.nodes.some((n) => n.t === "text" && n.s === "Volume, TAO a day"));
  assert.ok(m.nodes.some((n) => n.t === "text" && /^[\d.]+K TAO$/.test(n.s)), "the volume tick says its unit, so it never reads as a price");
});

test("the range's highest and lowest trade are labelled at every width; on the close line, a dot at the wick joined to the close", () => {
  for (const w of [1000, 760, 520, 358, 324, 300]) {
    for (const range of TAO_RANGES) {
      const m = layoutTaoPrice({ candles, range, halving: FIRST_HALVING, partial: true }, w);
      const r = taoRange(candles, range);
      // "trade" at every width, phones too: it says why the dot sits off the close line
      const hi = m.nodes.find((n) => n.t === "text" && /^Highest trade \$/.test(n.s));
      const lo = m.nodes.find((n) => n.t === "text" && /^Lowest trade \$/.test(n.s));
      assert.ok(hi && lo, `${w} ${range}: both labelled`);
      assert.ok(hi.s.includes(usdPrice(r.stats.high)) && lo.s.includes(usdPrice(r.stats.low)), `${w} ${range}: the numbers of the stat row`);
      for (const t of [hi, lo]) assert.ok(t.x >= 0 && t.x + textWidth(t.s, 12) <= m.w, `${w} ${range}: ${t.s} stays inside`);
      const line = m.nodes.some((n) => n.t === "path" && n.c === "viz-price");
      const dots = m.nodes.filter((n) => n.t === "circle" && n.k === "extremes");
      assert.equal(dots.length, line ? 2 : 0, `${w} ${range}: dots only on the close line`);
      if (line) assert.ok(dots[0].cy < dots[1].cy, "the high's dot above the low's");
    }
  }
  const phone = layoutTaoPrice({ candles, range: "ALL", halving: FIRST_HALVING, partial: true }, 324);
  assert.ok(phone.nodes.some((n) => n.t === "text" && n.s === "First halving, Dec 15, 2025"), "the halving label keeps its year on phones");
  assert.ok(phone.nodes.some((n) => n.t === "text" && /^Lowest trade \$120\.35, Oct 2025$/.test(n.s)), "a phone's long-range label gives the month and year");
  assert.ok(layoutTaoPrice({ candles, range: "ALL", halving: FIRST_HALVING, partial: true }, 1000).nodes.some((n) => n.t === "text" && n.s === "Lowest trade $120.35, Oct 10, 2025"));
});

test("the price axis carries at least 3 labelled prices at every range and width, phones included", () => {
  for (const w of [1000, 760, 520, 358, 324, 300]) {
    for (const range of TAO_RANGES) {
      const m = layoutTaoPrice({ candles, range, halving: FIRST_HALVING, partial: true }, w);
      const labels = m.nodes.filter((n) => n.t === "text" && n.c === "t-tick" && /^\$\d/.test(n.s));
      assert.ok(labels.length >= 3, `${w} ${range}: ${labels.length} price labels`);
      const ys = labels.map((n) => n.y).sort((a, b) => a - b);
      for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] >= 14, `${w} ${range}: price labels clear of each other`);
    }
  }
});

test("volume: one bar a day while a day is 2.5 px or wider, else weekly or wider bins (far fewer marks on phones)", () => {
  assert.equal(volumeBinDays(10), 1);
  assert.equal(volumeBinDays(2.5), 1);
  assert.equal(volumeBinDays(0.75), 7);
  assert.equal(volumeBinDays(0.27), 14);
  assert.equal(volumeBinDays(0.05), 30);
  assert.equal(volumeCaption(7), "Volume, TAO a day, weekly average");
  const all = layoutTaoPrice({ candles, range: "ALL", halving: FIRST_HALVING, partial: true }, 324);
  const bars = all.nodes.filter((n) => n.t === "rect" && /tao-vol/.test(n.c));
  assert.ok(bars.length <= 80, `${bars.length} volume bars at ALL on a phone`);
  assert.ok(bars.every((b) => b.w >= 1));
  assert.equal(all.hits.length, candles.length, "the crosshair still reads every day");
});

test("answer and table: plain words from the range's own numbers", () => {
  // one sentence above the plot
  assert.equal(taoAnswer(candles, "90D"), "Down 18.3% over 90 days; highest trade $341.48 on Sep 26, lowest $165.47 on Nov 21.");
  assert.equal(taoAnswer(candles, "30D"), "Down 17.5% over 30 days; highest trade $239.98 on Nov 4, lowest $165.47 on Nov 21.");
  assert.match(taoAnswer(candles, "ALL"), /^Down 71\.5% since it listed on Hyperliquid on Feb 19, 2024; highest trade \$786\.61 on .+, lowest \$120\.35 on .+\.$/);
  for (const r of TAO_RANGES) assert.equal(taoAnswer(candles, r).split(". ").length, 1, `${r}: one sentence`);
  assert.deepEqual(TAO_RANGES.map((r) => RANGE_WORDS[r].table), ["the last 30 days", "the last 90 days", "the past year", "since listing"]);
  const rows = taoTableRows(candles, "90D", true);
  assert.equal(rows.length, 90);
  assert.deepEqual(rows[0], ["Dec 2, 2026, in progress", "$181.81", "$185.15", "$179.89", "$184.25", "17,290"]);
  assert.equal(rows.at(-1)[0], "Sep 4, 2026");
  for (const s of [taoAnswer(candles, "1Y"), ...rows.flat()]) assert.ok(!/[–—]/.test(s));
});
