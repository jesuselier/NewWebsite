// Deregistration watch (BUILD-SPEC 7.8): lib/hub/charts/dereg.ts on the chain snapshot of Dec 2, 2026 (block 9,636,512).
import test from "node:test";
import assert from "node:assert/strict";
import { DEREG_WATCH } from "../lib/hub/bittensor.ts";
import { DEREG_LABEL_SHARE, deregAnswer, deregAxis, deregCaption, deregRows, deregTable, deregTicks, deregTiles, freeSlots, layoutDereg, vsNext } from "../lib/hub/charts/dereg.ts";
import { num, signedPct } from "../lib/hub/format.ts";
import { overlaps, textWidth } from "../lib/hub/viz/marks.ts";
import { snapshotDec2 } from "./hub-bt-fixtures.mjs";

const { data } = snapshotDec2();
const dr = deregRows(data, DEREG_WATCH);

test("dereg rows: the ten first in line plus protected subnets already as low, sorted by EMA", () => {
  assert.equal(DEREG_WATCH, 10);
  assert.equal(dr.next.netuid, 40);
  assert.equal(dr.next.name, "Ralph");
  assert.equal(dr.next.emaTao.toPrecision(4), "0.001394");
  assert.equal(Math.round(dr.next.poolTao), 1089);
  const inLine = dr.rows.filter((r) => r.rank !== null);
  assert.deepEqual(inLine.map((r) => r.rank).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(
    dr.rows.filter((r) => r.rank === null).map((r) => r.netuid),
    [86, 16, 103],
  );
  for (let i = 1; i < dr.rows.length; i++) assert.ok(dr.rows[i - 1].emaTao <= dr.rows[i].emaTao);
  const tenth = inLine.find((r) => r.rank === 10);
  assert.equal(tenth.netuid, 45);
  for (const r of dr.rows.filter((x) => x.rank === null)) {
    assert.ok(r.protectedDaysLeft <= 30 && r.emaTao <= tenth.emaTao);
  }
  // the table lists every unprotected subnet, in line order
  assert.equal(dr.line.length, data.subnets.filter((r) => r.protectedDaysLeft === null).length);
  assert.deepEqual(dr.line.slice(0, 3).map((r) => r.rank), [1, 2, 3]);
});

test("dereg: EMA vs the next out (the Dec 2 values)", () => {
  const by = (n) => dr.rows.find((r) => r.netuid === n);
  assert.equal(vsNext(by(40), dr.next), "next");
  assert.equal(vsNext(by(86), dr.next), "-45.9%");
  assert.equal(by(86).protectedDaysLeft.toFixed(1), "11.8");
  assert.equal(vsNext(by(16), dr.next), "-31.1%");
  assert.equal(by(16).protectedDaysLeft.toFixed(1), "26.2");
  assert.equal(vsNext(by(103), dr.next), "+4.5%");
  assert.equal(by(103).protectedDaysLeft.toFixed(1), "16.3");
  assert.equal(by(98).rank, 2);
  assert.equal(vsNext(by(98), dr.next), "+4.5%");
  assert.equal(vsNext(by(45), dr.next), "+22.4%");
});

test("dereg tiles: Open slots 28, Next out SN40, #2 margin +4.5%; 132 of 160 used, SN86 and SN16 protected below (info)", () => {
  assert.equal(freeSlots(data.network), 28);
  const t = deregTiles(data.network, dr.rows, dr.next);
  assert.equal(`${num(t.used)} of ${num(t.limit)}`, "132 of 160");
  assert.deepEqual(t.next, { netuid: 40, name: "Ralph" });
  assert.equal(num(t.free), "28");
  assert.equal(t.full, false);
  assert.deepEqual(t.below, [86, 16]);
  // the #2 (SN98) sits 4.5% above the next out: its EMA over SN40's, less 1, the same number as its row's right column
  const second = dr.rows.find((r) => r.rank === 2);
  assert.equal(second.netuid, 98);
  assert.equal(signedPct(t.margin, 1), "+4.5%");
  assert.equal(signedPct(t.margin, 1), vsNext(second, dr.next));
  // every slot taken: none open, the next registration removes SN40
  const full = deregTiles({ ...data.network, subnetsUsed: 160, pruneRequiredNow: true }, dr.rows.filter((r) => r.rank !== null), dr.next);
  assert.deepEqual([full.used, full.free, full.full, full.below], [160, 0, true, []]);
  // nobody second: the margin is n/a (null), never a dash
  assert.equal(deregTiles(data.network, [dr.next], dr.next).margin, null);
});

test("dereg svg summary: one sentence, who is next, how many must register first, who is protected but below", () => {
  assert.equal(
    deregAnswer(data.network, dr.rows, dr.next),
    "Next out: SN40 Ralph, but not until 28 more subnets register; SN86 and SN16 sit lower but are still protected.",
  );
  const full = { ...data.network, subnetsUsed: 160, pruneRequiredNow: true };
  assert.equal(deregAnswer(full, dr.rows.filter((r) => r.rank !== null), dr.next), "Next out: SN40 Ralph, removed when the next subnet registers.");
});

test("dereg: when our line does not match the chain's answer, no rows and no ranks", () => {
  const bad = { ...data, network: { ...data.network, deregCheck: "mismatch" } };
  assert.equal(deregRows(bad, DEREG_WATCH), null);
  const empty = { ...data, subnets: data.subnets.map((r) => ({ ...r, deregRank: null })) };
  assert.equal(deregRows(empty, DEREG_WATCH), null);
});

test("dereg layout: inline labels from 480 px, label rows with a halo below it, a % axis with at least 3 ticks whose labels never touch", () => {
  for (const w of [760, 520, 480, 479, 358, 300]) {
    const m = layoutDereg(dr, w);
    assert.ok(!/NaN|Infinity/.test(JSON.stringify(m)));
    assert.equal(m.hits.length, dr.rows.length);
    for (const h of m.hits) assert.ok(h.h >= 24);
    const inline = w >= 480;
    // the axis is in the same unit as the right-hand column: % above or below the first in line, titled in 3 words
    const ticks = m.nodes.filter((n) => n.t === "text" && n.c === "t-tick" && n.a === "middle");
    for (const t of ticks) assert.match(t.s, /^([+-]\d+|0)%$/, `${w}: tick ${t.s}`);
    assert.ok(ticks.some((t) => t.s === "0%"), `${w}: the first in line's own value is a tick`);
    // a half-width panel (520 px) and every phone still read as a scale: 3 ticks or more, labels 14 px apart or more
    assert.ok(ticks.length >= 3, `${w}: ${ticks.length} ticks`);
    for (let i = 1; i < ticks.length; i++) {
      const gap = ticks[i].x - ticks[i - 1].x - (textWidth(ticks[i].s, 11) + textWidth(ticks[i - 1].s, 11)) / 2;
      assert.ok(gap >= 14 - 1e-9, `${w}: ticks ${ticks[i - 1].s} ${ticks[i].s} ${gap.toFixed(1)} px apart`);
    }
    for (const t of ticks) assert.ok(t.x - textWidth(t.s, 11) / 2 >= -1e-9 && t.x + textWidth(t.s, 11) / 2 <= w + 1e-9, `${w}: ${t.s} inside`);
    // the reference line is the first in line's own value (0%): no label on it, no header over the right column; one
    // axis caption under the plot, the same at every width
    const zero = ticks.find((t) => t.s === "0%");
    const ref = m.nodes.find((n) => n.t === "line" && n.c === "viz-ref");
    assert.ok(Math.abs(ref.x1 - zero.x) < 0.6, `${w}: the line at the 0% tick`);
    assert.ok(!m.nodes.some((n) => n.t === "text" && /^Next out|^VS /i.test(n.s)), `${w}: no line label, no column header`);
    const caps = m.nodes.filter((n) => n.t === "text" && n.c === "t-cap");
    assert.deepEqual(caps.map((n) => n.s), [deregCaption(dr.next)]);
    assert.equal(deregCaption(dr.next), "EMA vs SN40");
    assert.ok(caps[0].y > Math.max(...ticks.map((t) => t.y)), `${w}: the caption under the tick labels`);
    // every row's track ends before the right-hand columns (no day label on a line)
    const grid = m.nodes.filter((n) => n.t === "line" && n.c === "viz-grid");
    const right = m.nodes.filter((n) => n.t === "text" && n.c === "t-lab" && n.a === "end" && /^[+-]\d|^next$/.test(n.s));
    assert.equal(right.length, dr.rows.length, `${w}: one value per row in the right-hand column`);
    assert.ok(!m.nodes.some((n) => n.t === "text" && /^\d+\.\d days$/.test(n.s)), `${w}: no separate days column`);
    for (const g of grid) for (const t of right) assert.ok(g.x2 < t.x - textWidth(t.s, 12), `${w}: ${t.s} sits on a row's line`);
    // every protected subnet says how long, after a small ring (the protected dots are rings)
    const prot = m.nodes.filter((n) => n.t === "text" && /^\d+\.\dd$/.test(n.s));
    assert.equal(prot.length, 3, `${w}: every protected subnet says how long`);
    assert.ok(prot.some((n) => n.s === "11.8d"));
    for (const p of prot) assert.ok(m.nodes.some((n) => n.t === "circle" && n.r === 3 && n.k === p.k && n.cx < p.x), `${w}: ${p.s} after its ring`);
    // no sentences in the svg: every text is at most 3 words (names, numbers and dates aside)
    const words = (s) => s.split(/[\s,]+/).filter((x) => /[A-Za-z]/.test(x) && !/^[$+-]?[\d.,]+[KMBd%]?$/.test(x)).length;
    for (const n of m.nodes.filter((x) => x.t === "text" && !/t-name/.test(x.c))) assert.ok(words(n.s) <= 3, `${w}: "${n.s}"`);
    const names = m.nodes.filter((n) => n.t === "text" && /t-name/.test(n.c));
    assert.equal(names.length, dr.rows.length);
    // the label strip ends 18 px before the plot starts
    const x0 = grid[0].x1;
    assert.ok(x0 <= Math.round(w * DEREG_LABEL_SHARE) + 8 + 1e-9, `${w}: the strip stays within its share`);
    for (const n of names) {
      if (inline) assert.ok(n.x + textWidth(n.s, 13, "body") <= x0 - 18 + 1e-9, `${w}: ${n.s}`);
      else assert.match(n.c, /halo/);
    }
    if (inline) {
      // the fixture's names all fit in full from 480 px, now the days moved under the name
      assert.ok(!names.some((n) => /…$/.test(n.s)), `${w}: no name is cut`);
      // a protected row's days line sits under its own name (after its ring, 12 px in), clear of the row below
      for (const p of prot) {
        const name = names.find((n) => n.k === p.k);
        assert.equal(p.x, name.x + 12, `${w}: ${p.s} under its name`);
        assert.ok(p.y - 9 >= name.y + 2, `${w}: ${p.s} below its name`);
        assert.ok(p.x + textWidth(p.s, 11) <= x0 - 18 + 1e-9, `${w}: ${p.s} inside the strip`);
        const below = names.find((n) => n.y > name.y);
        if (below) assert.ok(below.y - 11 >= p.y + 3, `${w}: ${p.s} clear of the next name`);
      }
    }
    // no label row collides with another
    const boxes = m.nodes.filter((n) => n.t === "text" && /t-name|halo/.test(n.c)).map((n) => ({ x: n.a === "end" ? n.x - textWidth(n.s, 13, "body") : n.x, y: n.y - 11, w: textWidth(n.s, 13, "body"), h: 13, priority: 0, s: n.s }));
    for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) if (boxes[a].y !== boxes[b].y) assert.ok(!overlaps(boxes[a], boxes[b]), `${boxes[a].s} / ${boxes[b].s}`);
  }
  const m = layoutDereg(dr, 520);
  const ralph = m.hits.find((h) => h.key === "sn40");
  assert.equal(ralph.tip.value, "0.001394 TAO");
  assert.deepEqual(ralph.tip.rows.map((r) => r.b), ["price now", "first in line", "pool, paid out if removed", "place in line"]);
  assert.deepEqual(ralph.tip.rows.slice(1).map((r) => r.a), ["#1", "1,089 TAO", "#1"]);
  const onSale = m.hits.find((h) => h.key === "sn86");
  assert.equal(onSale.tip.rows[3].a, "11.8 days");
  // protected subnets are hollow rings, the rest filled dots (and a small ring before each one's days)
  assert.equal(m.nodes.filter((n) => n.t === "circle" && n.c === "m-ring-cat1" && n.r === 4.5).length, 3);
  assert.equal(m.nodes.filter((n) => n.t === "circle" && n.c === "m-ring-cat1" && n.r === 3).length, 3);
  assert.equal(m.nodes.filter((n) => n.t === "circle" && n.c === "m-cat1 ring2").length, 10);
  assert.deepEqual(deregTicks(0.000694, 0.001757, 2).ticks, [0.001, 0.0015]);
  // the axis widens to whole steps, so its ends are ticks too
  const ax = deregAxis(0.000694 * 0.92, 0.001757 * 1.03, 300);
  assert.equal(ax.ticks[0], ax.lo);
  assert.equal(ax.ticks.at(-1), ax.hi);
  assert.ok(ax.ticks.length >= 3 && ax.ticks.length <= 6);
});

test("dereg table: every unprotected subnet", () => {
  const rows = deregTable(dr.line, dr.next);
  assert.equal(rows.length, dr.line.length);
  assert.deepEqual(rows[0].slice(0, 2), ["#1", "SN40 Ralph"]);
  assert.equal(rows[0][4], "next");
});

test("dereg table: the protected subnets the chart draws come first, so the table is the chart's full equivalent", () => {
  const rows = deregTable(dr.line, dr.next, dr.rows);
  const watched = dr.rows.filter((r) => r.protectedDaysLeft !== null);
  assert.equal(watched.length, 3);
  assert.equal(rows.length, dr.line.length + 3);
  assert.deepEqual(rows.slice(0, 3).map((r) => r[1]), watched.map((r) => `SN${r.netuid} ${r.name}`));
  // their place is the days of protection left
  assert.ok(rows.slice(0, 3).every((r) => /^\d+\.\dd$/.test(r[0])));
  assert.ok(rows.some((r) => r[1] === "SN86 OnSale" && r[0] === "11.8d"));
  assert.deepEqual(rows[3].slice(0, 2), ["#1", "SN40 Ralph"]);
});
