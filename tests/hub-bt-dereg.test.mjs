// Deregistration watch (BUILD-SPEC 7.8): lib/hub/charts/dereg.ts on the chain snapshot of Dec 2, 2026 (block 9,636,512).
import test from "node:test";
import assert from "node:assert/strict";
import { DEREG_WATCH } from "../lib/hub/bittensor.ts";
import { deregAnswer, deregRows, deregTable, deregTicks, freeSlots, layoutDereg, vsNext } from "../lib/hub/charts/dereg.ts";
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

test("dereg answer: slots used, how many must register first, who is next, who is protected but below", () => {
  assert.equal(freeSlots(data.network), 28);
  assert.equal(
    deregAnswer(data.network, dr.rows, dr.next),
    "132 of 160 slots are used, so none can go until 28 more register. Next out: SN40 Ralph. SN86 OnSale and SN16 bitads are still protected but already below it.",
  );
  const full = { ...data.network, subnetsUsed: 160, pruneRequiredNow: true };
  assert.equal(deregAnswer(full, dr.rows.filter((r) => r.rank !== null), dr.next), "All 160 slots are used: the next subnet to register removes SN40 Ralph.");
});

test("dereg: when our line does not match the chain's answer, no rows and no ranks", () => {
  const bad = { ...data, network: { ...data.network, deregCheck: "mismatch" } };
  assert.equal(deregRows(bad, DEREG_WATCH), null);
  const empty = { ...data, subnets: data.subnets.map((r) => ({ ...r, deregRank: null })) };
  assert.equal(deregRows(empty, DEREG_WATCH), null);
});

test("dereg layout: inline labels from 480 px, label rows with a halo below it, ticks at least 84 px apart", () => {
  for (const w of [760, 520, 480, 479, 358, 300]) {
    const m = layoutDereg(dr, w);
    assert.ok(!/NaN|Infinity/.test(JSON.stringify(m)));
    assert.equal(m.hits.length, dr.rows.length);
    for (const h of m.hits) assert.ok(h.h >= 24);
    const inline = w >= 480;
    const ticks = m.nodes.filter((n) => n.t === "text" && /^0\.\d+$/.test(n.s));
    assert.ok(ticks.length >= 1);
    for (let i = 1; i < ticks.length; i++) assert.ok(ticks[i].x - ticks[i - 1].x >= 84 - 1e-9, `${w}: ticks ${ticks[i - 1].s} ${ticks[i].s}`);
    const ref = m.nodes.find((n) => n.t === "text" && /^Next out/.test(n.s));
    assert.equal(ref.s, "Next out if a slot is needed", "the same words on phones and desktops");
    assert.ok(ref.x >= 0 && ref.x + textWidth(ref.s, 12) <= w);
    // the right side has column headers: EMA against the first in line, and (wide plots) days of protection
    const caps = m.nodes.filter((n) => n.t === "text" && n.c === "t-cap").map((n) => n.s);
    assert.deepEqual(caps, inline ? ["EMA VS", "SN40", "PROTECTION", "LEFT"] : ["EMA VS SN40"]);
    // the headers never overlap each other or the line's label below them
    const heads = m.nodes.filter((n) => n.t === "text" && (n.c === "t-cap" || /^Next out/.test(n.s)));
    const hb = heads.map((n) => {
      const tw = n.c === "t-cap" ? Math.ceil(Array.from(n.s).length * 11 * 0.66) : textWidth(n.s, 12);
      return { x: n.a === "end" ? n.x - tw : n.x, y: n.y - 10, w: tw, h: 11, priority: 0, s: n.s };
    });
    for (let a = 0; a < hb.length; a++) for (let b = a + 1; b < hb.length; b++) assert.ok(!overlaps(hb[a], hb[b]), `${w}: ${hb[a].s} / ${hb[b].s}`);
    // every row's track ends before the right-hand columns (no day label on a line)
    const grid = m.nodes.filter((n) => n.t === "line" && n.c === "viz-grid");
    const right = m.nodes.filter((n) => n.t === "text" && (/^\d+\.\d days$/.test(n.s) || /^[+-]\d|^next$/.test(n.s)));
    for (const g of grid) for (const t of right) assert.ok(g.x2 < t.x - textWidth(t.s, 12), `${w}: ${t.s} sits on a row's line`);
    if (!inline) assert.ok(m.nodes.some((n) => n.t === "text" && n.s === "protected 11.8 days"));
    const names = m.nodes.filter((n) => n.t === "text" && /t-name/.test(n.c));
    assert.equal(names.length, dr.rows.length);
    for (const n of names) {
      if (inline) assert.ok(n.x + textWidth(n.s, 13, "body") <= Math.min(196, Math.round(w * 0.36)) - 9, `${w}: ${n.s}`);
      else assert.match(n.c, /halo/);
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
  // protected subnets are hollow rings, the rest filled dots
  assert.equal(m.nodes.filter((n) => n.t === "circle" && n.c === "m-ring-cat1").length, 3);
  assert.deepEqual(deregTicks(0.000694, 0.001757, 2).ticks, [0.001, 0.0015]);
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
  assert.ok(rows.slice(0, 3).every((r) => /^Protected, \d+\.\d days left$/.test(r[0])));
  assert.ok(rows.some((r) => r[1] === "SN86 OnSale" && r[0] === "Protected, 11.8 days left"));
  assert.deepEqual(rows[3].slice(0, 2), ["#1", "SN40 Ralph"]);
});
