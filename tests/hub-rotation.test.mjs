// Where the money is moving (Dec 31, 2026): TAO that people take from one subnet straight to another, on the Terminal's
// Analytics and in its Money flow tile. HUB-NOTES.md "Dec 31, 2026".
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { REST, SHIFTS_MOST, SHIFT_MIN_TAO, flowShape, flowSpan, flowView, mergeShifts, netsOf, shiftsOf } from "../lib/hub/rotation.ts";
import { TILES } from "../lib/hub/terminal.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const W = "app/(swarm)/swarm/";
const [A, B] = ["aa".repeat(32), "bb".repeat(32)];
const trade = (at, n, buy, tao, w = A) => ({ id: `900-${at}-0`, block: 900, ts: 0, w, n, buy, tao });
const close = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);

test("a move: one wallet sells in a subnet and buys in another with the same TAO, in the same block", () => {
  assert.deepEqual(shiftsOf([trade(1, 64, false, 10), trade(2, 51, true, 9.95)]), [[900, 2, 64, 51, 9.95]]);
  // whatever order they come in
  assert.deepEqual(shiftsOf([trade(2, 51, true, 9.95), trade(1, 64, false, 10)]), [[900, 2, 64, 51, 9.95]]);
  // two in one block, each purchase with its own sale
  assert.deepEqual(shiftsOf([trade(1, 64, false, 10), trade(2, 51, true, 10), trade(3, 8, false, 4), trade(4, 4, true, 4)]).map((s) => [s[2], s[3], s[4]]), [[64, 51, 10], [8, 4, 4]]);
});

test("what is no move: another wallet, the same subnet, another amount, a purchase first, dust; a sale counts once", () => {
  assert.deepEqual(shiftsOf([trade(1, 64, false, 10), trade(2, 51, true, 10, B)]), []);
  assert.deepEqual(shiftsOf([trade(1, 64, false, 10), trade(2, 64, true, 10)]), []);
  assert.deepEqual(shiftsOf([trade(1, 64, false, 10), trade(2, 51, true, 9)]), []);
  assert.deepEqual(shiftsOf([trade(1, 51, true, 10), trade(2, 64, false, 10)]), []);
  assert.deepEqual(shiftsOf([trade(1, 64, false, 0.05), trade(2, 51, true, 0.05)]), []);
  assert.ok(SHIFT_MIN_TAO <= 0.1);
  assert.equal(shiftsOf([trade(1, 64, false, 10), trade(2, 51, true, 10), trade(3, 8, true, 10)]).length, 1);
});

test("the day's moves: the newest first, each once, the old ones out, never more than are kept", () => {
  const a = [[900, 2, 64, 51, 5], [890, 1, 8, 4, 1]];
  assert.deepEqual(mergeShifts(a, [[905, 1, 4, 8, 2], [900, 2, 64, 51, 5], [900, 7, 1, 2, 3]], 895), [[905, 1, 4, 8, 2], [900, 7, 1, 2, 3], [900, 2, 64, 51, 5]]);
  assert.equal(mergeShifts([], Array.from({ length: SHIFTS_MOST + 50 }, (_, i) => [i, 0, 1, 2, 1]), 0).length, SHIFTS_MOST);
});

const NAMED = new Map([64, 51, 8, 4].map((n) => [n, { n, name: `Net ${n}`, logo: null }]));
const at = { at: 1_000, from: 0, taoUsd: 200 };

test("the view: pairs added up, a subnet that is gone left out, and nothing that says who", () => {
  const v = flowView([[900, 2, 64, 51, 5], [890, 1, 64, 51, 2], [880, 1, 8, 4, 9], [870, 1, 8, 99, 50]], NAMED, at);
  assert.deepEqual(v.pairs, [[8, 4, 9], [64, 51, 7]]);
  assert.deepEqual([v.count, v.tao, v.taoUsd], [3, 16, 200]);
  assert.deepEqual(v.nets.map((x) => x.n).sort((a, b) => a - b), [4, 8, 51, 64]);
  assert.ok(!/"w"|wallet|[0-9a-f]{64}/i.test(JSON.stringify(v)));
});

test("what each subnet gained or lost adds up to nothing: what one loses another gets", () => {
  const nets = netsOf([[64, 51, 7], [51, 8, 2], [8, 64, 1]]);
  assert.deepEqual(nets.map((x) => [x.n, x.came, x.left, x.net]), [[51, 7, 2, 5], [8, 2, 1, 1], [64, 1, 7, -6]]);
  close(nets.reduce((sum, x) => sum + x.net, 0), 0);
});

test("how long it was gathered over is said while the first day fills", () => {
  const H = 3_600_000;
  assert.deepEqual([0.2, 1.2, 5.4, 22.6, 24].map((h) => flowSpan({ at: h * H, from: 0 })), ["1 hour", "1 hour", "5 hours", "24 hours", "24 hours"]);
});

test("the picture: as much on the left as on the right, a bar as tall as its TAO, each band as thick at both ends", () => {
  const pairs = [[64, 51, 40], [64, 8, 20], [4, 51, 20], [1, 2, 12], [2, 3, 5], [3, 9, 3]];
  const s = flowShape(pairs, { most: 4, row: 24, gap: 4, tall: 300 });
  const sum = (list, key) => list.reduce((x, y) => x + y[key], 0);
  for (const side of [s.left, s.right]) {
    close(sum(side, "tao"), 100);
    assert.ok(side.length <= 4);
    // the most at the top, the rest together at the foot
    const own = side.filter((x) => x.n !== REST);
    assert.deepEqual(own.map((x) => x.tao), own.map((x) => x.tao).sort((a, b) => b - a));
    assert.ok(side.findIndex((x) => x.n === REST) === -1 || side.at(-1).n === REST);
    // rows never touch, and none is lower than its name
    side.forEach((x, i) => assert.ok(x.row >= 24 && x.top >= 0 && x.top + x.row <= s.height + 1e-6 && (!i || x.top >= side[i - 1].top + side[i - 1].row + 4 - 1e-6), `${x.n}`));
  }
  close(sum(s.bands, "tao"), 100);
  for (const x of s.left) close(sum(s.bands.filter((b) => b.from === x.n), "h"), x.h);
  for (const b of s.bands) {
    const [f, t] = [s.left.find((x) => x.n === b.from), s.right.find((x) => x.n === b.to)];
    assert.ok(b.y0 >= f.y - 1e-6 && b.y0 + b.h <= f.y + f.h + 1e-6 && b.y1 >= t.y - 1e-6 && b.y1 <= t.y + t.h + 1e-6);
  }
  assert.deepEqual(flowShape([], { most: 4, row: 24, gap: 4, tall: 300 }), { left: [], right: [], bands: [], height: 0 });
});

test("where it is: first in Analytics, and a tile a member can add; no panel or tile says how often it is read", () => {
  assert.match(read("lib/hub/hubParts.ts"), /id: "rotation"/);
  assert.equal(TILES.flow.name, "Money flow");
  const tile = read(`${W}terminal/_components/FlowTile.tsx`);
  assert.match(tile, /useDesk<FlowView>\("flow"\)/);
  assert.match(tile, /onClick=\{\(\) => desk\.focus\(x\.n\)\}/, "a tap puts the subnet on the chart");
  // the sign is there beside the colour
  assert.match(tile, /\{x\.net < 0 \? "-" : "\+"\}/);
  // read with the trades, never by a member's browser from the chain
  assert.match(read("lib/hub/sources-trades.ts"), /shiftsOf\(b\.trades\)/);
  for (const f of ["hub/_components/charts/MoneyFlow.tsx", "terminal/_components/FlowTile.tsx"]) assert.ok(!/new WebSocket|fetch\(/.test(read(W + f)), f);
  assert.match(read(`${W}hub/charts-flow.css`), /prefers-reduced-motion/);
});
