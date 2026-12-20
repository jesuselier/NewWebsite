// The hub's loading cuts (Dec 20, 2026; design-lab/landing/HUB-NOTES.md): the burns page without the Bubbles' code
// and lazy heatmap logos. No test here reaches the network.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import * as frame from "../lib/hub/charts/frameTiming.ts";
import * as gov from "../lib/hub/charts/bubbleGovernor.ts";
import * as fire from "../lib/hub/charts/fireGovernor.ts";
import { H_STEP } from "../lib/hub/charts/bubbles.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const HUB = "app/(swarm)/swarm/hub/";
const C = `${HUB}_components/`;
/** Code without its comments (a comment may name what the code no longer does). */
const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

// ---------- the static import graph (value imports only: `import type` and dynamic import() are left out)

function resolve(from, spec) {
  let base;
  if (spec.startsWith("@/")) base = join(ROOT, spec.slice(2));
  else if (spec.startsWith(".")) base = join(dirname(from), spec);
  else return null; // a package
  for (const f of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    if (/\.(tsx?|mjs|js)$/.test(f) && existsSync(f)) return f;
  }
  return null; // css, json and the like
}

function valueImports(file) {
  const src = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  const out = [];
  for (const m of src.matchAll(/^\s*(?:import|export)\s+(type\s+)?(?:[^;'"]*?\s+from\s+)?["']([^"']+)["']/gm)) if (!m[1]) out.push(m[2]);
  return out;
}

function reach(entry) {
  const seen = new Set();
  const todo = [join(ROOT, entry)];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    for (const spec of valueImports(f)) {
      const r = resolve(f, spec);
      if (r && !seen.has(r)) todo.push(r);
    }
  }
  return new Set([...seen].map((f) => relative(ROOT, f).replace(/\\/g, "/")));
}

// ---------- the burns page without the Bubbles' code

test("frame timing: one module with no imports; bubbleGovernor and bubbles export the same values as before", () => {
  const src = code("lib/hub/charts/frameTiming.ts");
  assert.ok(!/^\s*import\b/m.test(src), "frameTiming.ts imports nothing");
  assert.equal(frame.H_STEP, 1 / 120);
  assert.equal(H_STEP, frame.H_STEP, "bubbles.ts H_STEP");
  assert.deepEqual([...frame.DISPLAY_MS], [1000 / 120, 1000 / 60, 1000 / 30]);
  assert.equal(frame.FULL_DRAW_GAP_MS, 1000 / 60 + 0.5);
  // the old names, from the old places, are the same functions and values
  for (const k of ["DISPLAY_MS", "FULL_DRAW_GAP_MS", "frameInterval", "pingCost"]) assert.equal(gov[k], frame[k], `bubbleGovernor ${k}`);
  for (const k of ["frameInterval", "pingCost"]) assert.equal(fire[k], frame[k], `fireGovernor ${k}`);
  assert.equal(gov.stepPlan(1000 / 60, 1000 / 60).h, 1 / 120, "stepPlan's step is still H_STEP");
  assert.equal(frame.median([3, 1, 2]), 2);
  assert.ok(Number.isNaN(frame.median([])));
  // the fire's imports: frameTiming, never bubbleGovernor (which imports nothing of the Bubbles' engine either)
  assert.match(code("lib/hub/charts/fireGovernor.ts"), /import \{ FULL_DRAW_GAP_MS, frameInterval, pingCost \} from "\.\/frameTiming\.ts";/);
  assert.ok(!/bubbleGovernor|bubbles\.ts/.test(code("lib/hub/charts/fireGovernor.ts")));
  assert.ok(!/from "\.\/bubbles\.ts"/.test(code("lib/hub/charts/bubbleGovernor.ts")), "bubbleGovernor.ts no longer imports bubbles.ts");
});

test("the burns page's import graph holds none of the Bubbles' engine, the heatmap or the coin logos", () => {
  const g = reach("app/(swarm)/swarm/burns/page.tsx");
  assert.ok(g.has("lib/hub/charts/fireGovernor.ts") && g.has("lib/hub/charts/frameTiming.ts"), "the fire and its timing are in it");
  for (const f of ["lib/hub/charts/bubbles.ts", "lib/hub/charts/bubbleGovernor.ts", "lib/hub/charts/heatmap.ts", "lib/hub/coinLogos.ts", "lib/hub/charts/bubbleView.ts"]) {
    assert.ok(!g.has(f), `${f} reaches the burns page`);
  }
  // and the hub still has them (the walker sees through to them)
  const hub = reach("app/(swarm)/swarm/hub/page.tsx");
  for (const f of ["lib/hub/charts/heatmap.ts", "lib/hub/charts/bubbleView.ts"]) assert.ok(hub.has(f), f);
});
// ---------- lazy heatmap logos

test("heatmap logos are lazy, with the hydration check that a deferred lazy image is not taken as loaded", () => {
  const hm = read(`${C}charts/Heatmap.tsx`);
  const fn = hm.slice(hm.indexOf("function HeatLogo("), hm.indexOf("function LogoLayer("));
  const img = fn.slice(fn.indexOf("<img"), fn.indexOf("/>", fn.indexOf("<img")));
  for (const a of ['loading="lazy"', 'decoding="async"', "width={64}", "height={64}", "alt={mark.alt}", "src={mark.src}"]) assert.ok(img.includes(a), a);
  assert.ok(img.indexOf('loading="lazy"') > 0);
  assert.match(fn, /if \(img && img\.complete && img\.currentSrc\) setState\(img\.naturalWidth > 1 \? "on" : "none"\);/);
  assert.ok(!/Loaded at once, not lazily/.test(hm), "the old comment is gone");
  // the shorts heatmap reuses the same logos (HeatFigure's LogoLayer)
  assert.match(read(`${C}charts/ShortsHeatmap.tsx`), /import \{ HeatFigure, PHONE_W, openTable, type Mark \} from "\.\/Heatmap";/);
  // without JavaScript the logos show at once (the browser loads lazy images when scripting is off)
  assert.ok(read(`${HUB}charts-heatmap.css`).includes("html:not([data-js]) .hm .hm-img { opacity: 1; }"));
});

// ---------- logo revalidation

