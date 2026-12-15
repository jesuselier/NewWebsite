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

// ---------- chain track, B1 (Dec 14, 2026): the registration cost tile, the new-subnet count and the window, on the
// extended snapshot of block 9,722,076 (probe P1) replayed through the real reader

import { readFileSync } from "node:fs";
import { BT_RPC as V3_RPC, createRpc as v3Rpc, readSnapshot as v3Read, resetBuilders as v3Reset } from "../lib/hub/chain.ts";
import { buildBittensor as v3Build } from "../lib/hub/bittensor.ts";
import { lockCost, newSubnets, windowBlocks } from "../lib/hub/staking.ts";
import { blockHours, registrationText } from "../lib/hub/charts/staking.ts";
import { SNAP_V3, replayV3 } from "./hub-bt-fixtures.mjs";

v3Reset();
const v3raw = await v3Read(v3Rpc({ urls: [V3_RPC], post: replayV3(), gapMs: 0, deadline: Date.now() + 60_000 }));
const v3 = v3Build(v3raw);
const reg = v3.data.staking.registration;

test("registration cost: root.rs's formula equals the chain's own answer to the rao", () => {
  const f = lockCost({
    last: v3raw.lastLock,
    min: v3raw.minLock,
    lastReg: v3raw.lastReg,
    lockInterval: v3raw.lockInterval,
    blockEmission: v3raw.blockEmission,
    block: BigInt(v3raw.block),
  });
  assert.equal(v3raw.regCost, 271_438_175_592n);
  assert.equal(f.cost, v3raw.regCost);
  assert.equal(String(f.cost), SNAP_V3.expected.registrationCostRao);
  // by hand: 181.64 τ last cost, doubled, less last / 14,400 a block for the 7,281 blocks since the last registration
  const interval = (v3raw.lockInterval * v3raw.blockEmission) / 1_000_000_000n;
  assert.equal(interval, 14_400n);
  assert.equal(v3raw.lastLock * 2n - (v3raw.lastLock / interval) * (BigInt(v3raw.block) - v3raw.lastReg), v3raw.regCost);
  assert.equal(reg.formulaMatches, true);
  assert.equal(reg.costTao, 271.438175592);
  assert.equal(reg.decayPerBlockTao.toFixed(7), "0.0126139");
  assert.equal(reg.decayIntervalBlocks, 14_400);
});

test("registration cost: the floor in 21,440 blocks (71.5 hours), the next window at block 9,725,595 (11.7 hours)", () => {
  assert.equal(reg.minTao, 1);
  assert.equal(reg.floorBlocks, SNAP_V3.expected.floorBlocks);
  assert.equal(reg.floorBlocks, 21_440);
  assert.equal(((reg.floorBlocks * 12) / 3600).toFixed(2), "71.47");
  assert.equal(reg.nextWindowBlock, SNAP_V3.expected.nextWindowBlock);
  assert.equal(reg.lastRegBlock + reg.rateLimitBlocks, 9_725_595);
  const wait = windowBlocks(reg, v3raw.block);
  assert.equal(wait, 3_519);
  assert.equal(((wait * 12) / 3600).toFixed(1), "11.7");
  assert.equal(windowBlocks(reg, 9_800_000), 0, "open once the window has passed");
});

test("open slots: 16 subnets registered in 30 days (216,000 blocks)", () => {
  assert.equal(newSubnets(v3.data.subnets, v3raw.block), SNAP_V3.expected.newIn30D);
  assert.equal(newSubnets(v3.data.subnets, v3raw.block), 16);
  assert.equal(newSubnets([{ registeredAt: 1000 }, { registeredAt: 216_999 }, { registeredAt: 217_000 }], 433_000), 1, "216,000 blocks back counts, one more does not");
});

test("registration cost formula: the branches the live chain does not show", () => {
  const at = (o) => lockCost({ last: 100_000_000_000n, min: 1_000_000_000n, lastReg: 1_000n, lockInterval: 28_800n, blockEmission: 500_000_000n, block: 1_000n, ...o });
  // just registered: twice the last cost
  assert.equal(at({}).cost, 200_000_000_000n);
  // never registered (lastReg 0): no doubling
  assert.equal(at({ lastReg: 0n, block: 0n }).cost, 100_000_000_000n);
  // long after: the floor, and 0 blocks to it
  const low = at({ block: 1_000_000n });
  assert.equal(low.cost, 1_000_000_000n);
  assert.equal(low.floorBlocks, 0);
  // the floor time rounds up to a whole block
  const mid = at({ block: 2_000n });
  assert.equal(mid.floorBlocks, Number((mid.cost - 1_000_000_000n + mid.perBlock - 1n) / mid.perBlock));
  // a cost the formula does not reproduce: the chain's cost still shows, without a floor time
  const off = v3Build({ ...v3raw, regCost: v3raw.regCost + 1n }).data.staking.registration;
  assert.equal(off.formulaMatches, false);
  assert.equal(off.floorBlocks, null);
  assert.equal(off.costTao, 271.438175593);
  // nor the formula's decay and interval (Dec 14, 2026 review): only the chain's cost and the window stay
  assert.equal(off.decayPerBlockTao, null);
  assert.equal(off.decayIntervalBlocks, null);
  const text = registrationText(off, v3raw.block, v3.data.subnets);
  assert.equal(text.cost, "271.44 τ");
  assert.equal(text.floorSub, undefined);
  assert.deepEqual(text.how.map((i) => i.term), ["Next window", "Last registered"]);
});

test("registration text at block 9,722,076: the tile, its floor sub, 16 new in 30D and the How lines", () => {
  const t = registrationText(reg, v3raw.block, v3.data.subnets);
  assert.equal(t.cost, "271.44 τ");
  assert.equal(t.floorSub, "1 τ floor in 71 h");
  assert.equal(t.freshSub, "16 new in 30D");
  assert.deepEqual(t.how, [
    { term: "Next window", text: "11.7 h, block 9,725,595" },
    { term: "Cost decay", text: "0.0126 τ a block" },
    { term: "Decay interval", text: "14,400 blocks" },
    { term: "Floor", text: "1 τ at block 9,743,516, 71.5 h" },
    { term: "Last registered", text: "block 9,714,795" },
  ]);
  assert.equal(blockHours(300), "1 h");
  assert.equal(blockHours(3_519, 1), "11.7 h");
  // the window passed and the floor reached
  const later = registrationText({ ...reg, floorBlocks: 0 }, 9_800_000, v3.data.subnets);
  assert.equal(later.floorSub, "at the 1 τ floor");
  assert.equal(later.how.find((i) => i.term === "Next window").text, "open since block 9,725,595");
  assert.equal(later.how.find((i) => i.term === "Floor").text, "1 τ, reached");
  // no cost read: n/a on the tile, no registration lines
  const none = registrationText(null, v3raw.block, v3.data.subnets);
  assert.deepEqual([none.cost, none.floorSub, none.how], [null, undefined, []]);
  assert.equal(none.freshSub, "16 new in 30D");
  for (const x of [t.floorSub, t.freshSub, ...t.how.map((i) => i.text)]) assert.ok(!/[–—]/.test(x));
});

test("Deregistration watch wiring: four tiles, the cost and its floor, 16 new in 30D, the window and decay in How", () => {
  const src = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/BittensorSection.tsx", import.meta.url), "utf8");
  assert.match(src, /const reg = d && n \? registrationText\(d\.staking \? d\.staking\.registration : null, n\.block, d\.subnets\) : null;/);
  assert.match(src, /\{ label: "Open slots", value: num\(tiles\.free\), sub: reg \? reg\.freshSub : undefined \}/);
  assert.match(src, /\{ label: "Registration cost", short: "Reg\. cost", value: reg \? reg\.cost : null, sub: reg \? reg\.floorSub : undefined \}/);
  assert.match(src, /\.\.\.\(reg \? reg\.how : \[\]\),/);
  assert.ok(!/function blockHours/.test(src), "the numbers are worked out in the pure module, where they are tested");
  assert.match(src, /className="bt-dereg"/);
  const css = readFileSync(new URL("../app/(swarm)/swarm/hub/charts-bittensor.css", import.meta.url), "utf8");
  assert.match(css, /\.bt-dereg \.tiles\[data-n="4"\] \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); \}/);
});
