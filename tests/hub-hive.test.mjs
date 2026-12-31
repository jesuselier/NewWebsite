// The members' door's art (Dec 28, 2026): each subnet's mark on one tile only, nothing under the words, sparks that always
// come in to the core, one loop that stops off screen and stands still under reduced motion.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { HIVE_BOTTOM, HIVE_BOX, HIVE_FS, HIVE_IMAGE, HIVE_MARKS, HIVE_TAIL, HIVE_TOP, HIVE_UNIFORMS, HiveSparks, hiveTable, SPARK_FS, SPARK_VS } from "../lib/hub/charts/hiveShader.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const M = "app/(swarm)/swarm/_member/";

test("every mark stands on one tile at most, the nearest tiles first, none on the core", () => {
  for (const half of [130, 170, 424, 560]) {
    const t = hiveTable(half);
    const on = [...t].filter(Boolean);
    assert.equal(new Set(on).size, on.length, `half ${half}`);
    assert.ok(on.length <= HIVE_MARKS && Math.max(...on) === on.length);
    assert.equal(t[16 * 32 + 16], 0, "the core is TAO's");
    // the six tiles round the core carry the first six
    const six = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]].map(([q, r]) => t[(r + 16) * 32 + q + 16]);
    assert.deepEqual(six.sort((a, b) => a - b), [1, 2, 3, 4, 5, 6]);
    // no mark is cut: not by the words under the art, where it goes out to black, nor by its top or its sides
    const [, dark] = HIVE_FS.match(/smoothstep\(uBot,uBot-(\d+)\.,y\)/);
    t.forEach((slot, at) => {
      if (!slot) return;
      const r = Math.floor(at / 32) - 16;
      const [x, y] = [39 * ((at % 32) - 16 + r / 2), 33.775 * r];
      assert.ok(y + 12.6 <= HIVE_BOTTOM - Number(dark) && y - 12.6 >= HIVE_TOP && Math.abs(x) + 12.6 <= half, `half ${half}: a mark at ${x}, ${y} is cut`);
    });
  }
});

test("the sparks run in to the core and start again; no number is ever lost", () => {
  let seed = 7;
  const s = new HiveSparks(170, 46, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
  const far = [];
  for (let i = 0; i < 1200; i++) {
    s.step(i % 3 ? 1 / 60 : 0.1);
    const p = s.fill();
    assert.equal(p.length, 46 * HIVE_TAIL * 4);
    assert.ok(p.every(Number.isFinite));
    if (i % 100 === 0) far.push(Math.min(...Array.from({ length: 46 }, (_, k) => Math.hypot(p[k * HIVE_TAIL * 4], p[k * HIVE_TAIL * 4 + 1]))));
  }
  assert.ok(Math.min(...far) < 40, "some are at the core");
});

test("the art: black and white, over before the words, its uniforms real, its picture small", () => {
  const css = read(`${M}member.css`);
  assert.equal(HIVE_BOX, HIVE_BOTTOM - HIVE_TOP);
  assert.match(css, new RegExp(`\\.mp-hive \\{[^}]*height: calc\\(${HIVE_BOX} \\* var\\(--u\\)\\)`));
  assert.match(css, new RegExp(`\\.mp-door \\{[^}]*padding: calc\\(${HIVE_BOX} \\* var\\(--u\\) \\+ 12px\\)`));
  assert.match(css, new RegExp(`\\.mp-mark \\{[^}]*top: calc\\(${-HIVE_TOP} \\* var\\(--u\\)\\)`));
  // both drawings lie over the page: neither may take the sign-in's taps (it did on Dec 28, 2026)
  for (const art of ["mp-mark", "mp-hive"]) assert.match(css, new RegExp(`\\.${art} \\{[^}]*pointer-events: none;`), art);
  const glsl = HIVE_FS + SPARK_FS + SPARK_VS;
  for (const u of HIVE_UNIFORMS) assert.ok(glsl.includes(u), u);
  assert.ok(statSync(new URL(`public${HIVE_IMAGE}`, root)).size < 120_000);
  const field = read(`${M}HiveField.tsx`);
  for (const must of ["prefers-reduced-motion: reduce", "IntersectionObserver", "visibilitychange", "webglcontextlost", "fireGovFrame"]) assert.ok(field.includes(must), must);
  assert.match(field, /className="mp-hive" aria-hidden="true"/);
});

test("the reel: finished pictures that are there, small, each with a name; still under reduced motion", () => {
  const src = read(`${M}Reel.tsx`);
  const all = [...src.matchAll(/\{ file: "([a-z]+)", name: "([^"]+)" \}/g)];
  assert.ok(all.length >= 6);
  let sum = 0;
  for (const [, file, name] of all) {
    const f = new URL(`public/brand/swarm/reel/${file}.webp`, root);
    assert.ok(existsSync(f), file);
    sum += statSync(f).size;
    assert.ok(name.split(" ").length <= 4, name);
  }
  assert.ok(sum < 250_000, `${sum} bytes`);
  assert.match(read(`${M}member.css`), /@media \(prefers-reduced-motion: reduce\) \{ \.mp-reel \{ overflow-x: auto; \} \.mp-run \{ animation: none; \}/);
});
