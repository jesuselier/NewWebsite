// The squarified treemap (lib/hub/viz/treemap.ts) under both heatmaps: every value's rectangle has its share of the
// box (within 1%), no two overlap, all stay inside the box, and the same input always gives the same layout. Checked on
// the real sizes the heatmaps draw (the 179 Hyperliquid perps' 24h volumes and open interest of Dec 4, 2026, 05:28 UTC,
// and the 132 subnets' market caps of block 9,645,845) and on edge cases.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseMarks } from "../lib/hub/hyperliquid.ts";
import { marketCoins } from "../lib/hub/market.ts";
import { squarify } from "../lib/hub/viz/treemap.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const COINS = marketCoins(parseMarks(JSON.parse(gunzipSync(readFileSync(fx("hl-meta-ctxs-2026-12-04.json.gz"))).toString("utf8"))).coins);
const SUBNETS = JSON.parse(readFileSync(fx("bt-heatmap-items-2026-12-04.json"), "utf8")).items;

const VOLUMES = COINS.map((c) => c.vol);
const OIS = COINS.map((c) => c.oi);
const SUBNET_CAPS = SUBNETS.map((s) => s.marketCapTao ?? 0);
const BOXES = [
  { x: 0, y: 0, w: 1000, h: 384 },
  { x: 0, y: 0, w: 760, h: 384 },
  { x: 0, y: 0, w: 324, h: 472 },
  { x: 12, y: 30, w: 333.3, h: 91.7 },
];

/** Overlap area of two rectangles (0 when they only touch). */
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

function check(values, box, what, last) {
  const rects = squarify(values, box, last);
  const kept = values.map((v, i) => ({ v, i })).filter((o) => Number.isFinite(o.v) && o.v > 0);
  assert.equal(rects.length, kept.length, `${what}: one rectangle per positive value`);
  assert.deepEqual(rects.map((r) => r.i).sort((a, b) => a - b), kept.map((o) => o.i), `${what}: each value once`);
  const total = kept.reduce((s, o) => s + o.v, 0);
  const eps = 1e-6;
  let area = 0;
  for (const r of rects) {
    const want = (values[r.i] / total) * box.w * box.h;
    assert.ok(Math.abs(r.w * r.h - want) <= want * 0.01 + 1e-9, `${what}: value ${r.i} has area ${r.w * r.h}, wants ${want}`);
    assert.ok(r.w >= 0 && r.h >= 0, `${what}: no negative side`);
    assert.ok(r.x >= box.x - eps && r.y >= box.y - eps && r.x + r.w <= box.x + box.w + eps && r.y + r.h <= box.y + box.h + eps, `${what}: ${r.i} inside`);
    area += r.w * r.h;
  }
  assert.ok(Math.abs(area - box.w * box.h) < 1e-6 * box.w * box.h, `${what}: the rectangles fill the box`);
  for (let a = 0; a < rects.length; a++) {
    for (let b = a + 1; b < rects.length; b++) assert.ok(overlap(rects[a], rects[b]) < 1e-6, `${what}: ${rects[a].i} and ${rects[b].i} overlap`);
  }
  return rects;
}

test("real sizes: areas within 1%, no overlaps, inside the box, the box filled", () => {
  for (const box of BOXES) {
    check(VOLUMES, box, `volume ${box.w}x${box.h}`);
    check(OIS, box, `open interest ${box.w}x${box.h}`);
    check(SUBNET_CAPS, box, `subnets ${box.w}x${box.h}`);
  }
});

test("deterministic: the same input gives the same rectangles, and input order only breaks ties", () => {
  for (const box of BOXES) assert.deepEqual(squarify(VOLUMES, box), squarify([...VOLUMES], box));
  // a shuffled copy: each value gets the same rectangle (no ties among the real volumes)
  const order = VOLUMES.map((_, i) => i).sort((a, b) => ((a * 7919) % 101) - ((b * 7919) % 101));
  const shuffled = order.map((i) => VOLUMES[i]);
  const a = squarify(VOLUMES, BOXES[0]);
  const b = squarify(shuffled, BOXES[0]);
  for (const r of a) {
    const s = b.find((x) => order[x.i] === r.i);
    assert.deepEqual({ x: s.x, y: s.y, w: s.w, h: s.h }, { x: r.x, y: r.y, w: r.w, h: r.h });
  }
  // ties: the lower index first
  const tie = squarify([5, 5, 5, 5], { x: 0, y: 0, w: 100, h: 100 });
  assert.deepEqual(tie.map((r) => r.i), [0, 1, 2, 3]);
});

test("largest first, squarish: four equal values in a square make a 2 by 2 grid; the largest volume is laid out first", () => {
  const four = squarify([1, 1, 1, 1], { x: 0, y: 0, w: 200, h: 200 });
  for (const r of four) {
    assert.ok(Math.abs(r.w - 100) < 1e-9 && Math.abs(r.h - 100) < 1e-9, JSON.stringify(r));
  }
  const rects = squarify(VOLUMES, BOXES[0]);
  assert.equal(rects[0].i, VOLUMES.indexOf(Math.max(...VOLUMES)));
  assert.deepEqual({ x: rects[0].x, y: rects[0].y }, { x: 0, y: 0 });
  // the ten largest tiles of the real volumes are no worse than 1:6 (slice-and-dice gives slivers of 1:100 and more)
  for (const r of rects.slice(0, 10)) assert.ok(Math.max(r.w / r.h, r.h / r.w) < 6, JSON.stringify(r));
});

test("edge cases: zero, negative and non-finite values get no rectangle; an empty box or list gives none", () => {
  const rects = check([3, 0, -2, Number.NaN, Number.POSITIVE_INFINITY, 1], { x: 0, y: 0, w: 40, h: 20 }, "edge");
  assert.deepEqual(rects.map((r) => r.i), [0, 5]);
  assert.deepEqual(squarify([], { x: 0, y: 0, w: 10, h: 10 }), []);
  assert.deepEqual(squarify([0, 0], { x: 0, y: 0, w: 10, h: 10 }), []);
  assert.deepEqual(squarify([1, 2], { x: 0, y: 0, w: 0, h: 10 }), []);
  assert.deepEqual(squarify([7], { x: 5, y: 6, w: 10, h: 4 }), [{ i: 0, x: 5, y: 6, w: 10, h: 4 }]);
  // one huge value and many tiny ones (the market's 24h volume shape): still within 1% each
  check([1e12, ...Array.from({ length: 150 }, (_, i) => 1e6 + i)], { x: 0, y: 0, w: 324, h: 472 }, "skewed");
});

test("last: the index given is laid out after every other value (the phones' Other tile), the rest still largest first", () => {
  const box = { x: 0, y: 0, w: 324, h: 472 };
  const vals = [...VOLUMES.slice(0, 30), VOLUMES.slice(30).reduce((s, v) => s + v, 0)];
  const rects = check(vals, box, "last", 30);
  assert.equal(rects.at(-1).i, 30, "laid out last");
  // laid out last, it ends in the bottom right corner
  const o = rects.at(-1);
  assert.ok(Math.abs(o.x + o.w - 324) < 1e-6 && Math.abs(o.y + o.h - 472) < 1e-6, JSON.stringify(o));
  const rest = rects.slice(0, -1).map((r) => vals[r.i]);
  for (let i = 1; i < rest.length; i++) assert.ok(rest[i] <= rest[i - 1]);
  // without it, the merged value is placed by its size, well before the end
  const plain = squarify(vals, box);
  assert.ok(plain.findIndex((r) => r.i === 30) < 10, "by size");
  assert.ok(vals[30] > [...vals.slice(0, 30)].sort((a, b) => b - a)[9], "the merged value is among the ten largest");
  // an index that is not there changes nothing
  assert.deepEqual(squarify([3, 2, 1], box, 7), squarify([3, 2, 1], box));
});
