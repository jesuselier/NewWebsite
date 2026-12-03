// Emission share (BUILD-SPEC 7.7): lib/hub/charts/emission.ts on the chain snapshot of Dec 2, 2026 (block 9,636,512).
import test from "node:test";
import assert from "node:assert/strict";
import { EMISSION_TOP, compactEmission, emissionAnswer, emissionHow, emissionInput, emissionTable, emissionTiles, layoutEmission } from "../lib/hub/charts/emission.ts";
import { num, sharePct } from "../lib/hub/format.ts";
import { overlaps, textWidth } from "../lib/hub/viz/marks.ts";
import { snapshotDec2 } from "./hub-bt-fixtures.mjs";

const { data } = snapshotDec2();
const input = emissionInput(data, 184.31);

test("emission: top 15 by share plus Other, which together are every subnet's share (100%)", () => {
  assert.equal(EMISSION_TOP, 15);
  assert.equal(input.rows.length, 15);
  const sum = input.rows.reduce((s, r) => s + r.share, 0) + input.other.share;
  assert.ok(Math.abs(sum - 1) < 1e-9, String(sum));
  assert.equal(input.other.count, 117);
  assert.equal((input.other.share * 100).toFixed(2), "34.85");
  assert.equal(input.earning, 104);
  assert.equal(input.zero, 28);
  assert.equal(input.other.zero, 28, "every subnet that earns nothing is in Other");
  for (let i = 1; i < input.rows.length; i++) assert.ok(input.rows[i - 1].share >= input.rows[i].share);
});

test("emission: the Dec 2 values (SN51 lium.io 14.24%, 512.5 TAO a day; SN3 last at 2.17%)", () => {
  const [first, second, third] = input.rows;
  assert.equal(first.netuid, 51);
  assert.equal(first.name, "lium.io");
  assert.equal((first.share * 100).toFixed(2), "14.24");
  assert.equal(first.taoPerDay.toFixed(1), "512.5");
  assert.equal((second.share * 100).toFixed(2), "7.48");
  assert.equal(second.netuid, 64);
  assert.equal((third.share * 100).toFixed(2), "6.57");
  assert.equal(input.rows.at(-1).netuid, 3);
  assert.equal((input.rows.at(-1).share * 100).toFixed(2), "2.17");
  assert.equal(input.perDayTao.toFixed(0), "3600");
  // the stat tiles: Top 15 share 65.15%, Top 15 daily 2,345 TAO, Earning zero 28 of 132; the top earner (SN51 14.24%)
  // is the first bar
  const t = emissionTiles(input);
  assert.deepEqual([`SN${t.top.netuid}`, t.top.name, sharePct(t.top.share)], ["SN51", "lium.io", "14.24%"]);
  assert.deepEqual([`Top ${t.count}`, sharePct(t.topShare)], ["Top 15", "65.15%"]);
  assert.equal(num(Math.round(t.topTao)), "2,345");
  assert.ok(Math.abs(t.topTao - input.rows.reduce((s, r) => s + r.taoPerDay, 0)) < 1e-6, "the 15 bars' own TAO a day");
  assert.equal(`${num(t.zero)} of ${num(t.total)}`, "28 of 132");
  // the page sends the compacted input: the same tiles
  const tc = emissionTiles(compactEmission(input));
  assert.deepEqual([sharePct(tc.top.share), sharePct(tc.topShare), tc.zero, tc.total], ["14.24%", "65.15%", 28, 132]);
  // no earner at all: n/a on the first two tiles
  const none = emissionTiles(emissionInput({ ...data, subnets: data.subnets.map((r) => ({ ...r, emissionShare: 0 })) }, null));
  assert.deepEqual([none.top, none.count, none.zero, none.total], [null, 0, 132, 132]);
  // the svg's <desc> (never shown) from the same numbers; the chain's totals are in "How to read this", as data lines
  assert.equal(emissionAnswer(input), "SN51 lium.io earns the most, 14.24% of all subnet emission; the top 15 take 65.15%.");
  const how = Object.fromEntries(emissionHow(input, data.network.paidToSubnetsPerBlockTao).map((h) => [h.dt, h.dd]));
  assert.deepEqual(how, { "Per block": "0.50 TAO", "Per day": "3,600 TAO", Earning: "104 of 132 subnets" });
  for (const dd of Object.values(how)) {
    assert.ok(dd.split(/\s+/).length <= 6 && !/[.!?]$/.test(dd), dd);
    assert.ok(!/[–—]/.test(dd));
  }
  const slim = compactEmission(input);
  assert.equal(slim.rows[0].taoPerDay, 512.5);
  assert.ok(JSON.stringify(slim).length < 3000);
});

test("emission: a chain with fewer earners than 15 keeps only the earners as bars", () => {
  const few = { ...data, subnets: data.subnets.map((r, i) => ({ ...r, emissionShare: i < 3 ? 1 / 3 : 0 })) };
  const x = emissionInput(few, null);
  assert.equal(x.rows.length, 3);
  assert.equal(x.other.count, 129);
  assert.equal(x.other.share, 0);
  assert.equal(x.zero, 129);
});

test("emission layout: inline labels from 440 px, own line below it; bars, tips and hits per row", () => {
  for (const w of [760, 520, 440, 439, 358, 300]) {
    const m = layoutEmission(input, w);
    assert.ok(!/NaN|Infinity/.test(JSON.stringify(m)));
    assert.equal(m.hits.length, 16);
    assert.equal(m.hitMode, "y");
    for (const h of m.hits) assert.ok(h.h >= 24);
    const inline = w >= 440;
    const names = m.nodes.filter((n) => n.t === "text" && n.c === "t-name");
    assert.equal(names.length, 16);
    const bars = m.nodes.filter((n) => n.t === "path" && /m-cat1|m-other/.test(n.c));
    assert.equal(bars.length, 16);
    // a label never runs into its bar or past the plot
    for (const n of names) {
      const right = n.x + textWidth(n.s, 13, "body");
      if (inline) assert.ok(right <= Math.min(172, Math.round(w * 0.34)) - 8, `${w}: ${n.s}`);
      else assert.ok(n.x >= 10 && right <= w, `${w}: ${n.s}`);
    }
    // the share at each bar's tip stays inside
    const tips = m.nodes.filter((n) => n.t === "text" && /%$/.test(n.s));
    assert.equal(tips.length, 16);
    for (const t of tips) assert.ok(t.x + textWidth(t.s, 12) <= w + 1, `${w}: ${t.s}`);
    const boxes = tips.map((t) => ({ x: t.x, y: t.y - 10, w: textWidth(t.s, 12), h: 12, priority: 0 }));
    for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) assert.ok(!overlaps(boxes[a], boxes[b]));
  }
  const m = layoutEmission(input, 520);
  assert.equal(m.hits[0].tip.value, "14.24%");
  assert.equal(m.hits[0].tip.name, "SN51 lium.io");
  assert.deepEqual(m.hits[0].tip.rows.map((r) => r.b), ["a day", "in its pool", "market cap", "market cap in USD"]);
  assert.equal(m.hits.at(-1).tip.name, "Other, 117 subnets");
  assert.equal(m.hits.at(-1).tip.rows[1].a, "28");
  // Other is last, with extra air above it
  assert.ok(m.hits.at(-1).y - (m.hits.at(-2).y + m.hits.at(-2).h) === 10);
  assert.equal(layoutEmission(emissionInput(data, null), 520).hits[0].tip.rows.length, 3, "no TAO price: no USD row");
});

test("emission svg: labels are subnet numbers, names and shares (no captions, no sentences)", () => {
  for (const w of [760, 520, 324]) {
    const m = layoutEmission(input, w);
    for (const n of m.nodes.filter((x) => x.t === "text")) {
      if (n.c === "t-tick") assert.match(n.s, /^SN\d+$/);
      else if (n.c === "t-lab") assert.match(n.s, /^(?:<?\d+\.\d+%)$/);
      else assert.equal(n.c, "t-name", n.s);
    }
    // the only non-name words: "Other, 117 subnets"
    assert.ok(m.nodes.some((n) => n.t === "text" && n.s === "Other, 117 subnets"));
  }
});

test("emission table: all 132 subnets by share", () => {
  const rows = emissionTable(data);
  assert.equal(rows.length, 132);
  // SN, name, share, TAO a day (one decimal)
  assert.deepEqual(rows[0], ["SN51", "lium.io", "14.24%", "512.5"]);
  assert.equal(rows.filter((r) => r[2] === "0.00%").length, 28);
});
