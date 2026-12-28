// The hub's loading cuts (Dec 20, 2026; design-lab/landing/HUB-NOTES.md): the burns page without the Bubbles' code,
// lazy heatmap logos, the Bubbles chunk fetched on intent only, logo ETags. No test here reaches the network.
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
import { etagOf, logoAnswer, missing, noLogo } from "../app/(swarm)/swarm/api/hub/logo-response.ts";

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
  const hub = reach("app/(swarm)/swarm/hub/HubPage.tsx");
  for (const f of ["lib/hub/charts/heatmap.ts", "lib/hub/charts/bubbleView.ts"]) assert.ok(hub.has(f), f);
});
// ---------- lazy heatmap logos

test("heatmap logos are lazy, with the hydration check that a deferred lazy image is not taken as loaded", () => {
  const hm = read(`${C}charts/Heatmap.tsx`);
  const fn = hm.slice(hm.indexOf("function HeatLogo("), hm.indexOf("function LogoLayer("));
  const img = fn.slice(fn.indexOf("<img"), fn.indexOf("/>", fn.indexOf("<img")));
  for (const a of ['loading="lazy"', 'fetchPriority="low"', 'decoding="async"', "width={64}", "height={64}", "alt={mark.alt}", "src={mark.src}"]) assert.ok(img.includes(a), a);
  assert.ok(img.indexOf('loading="lazy"') > 0);
  assert.match(fn, /if \(img && img\.complete && img\.currentSrc\) setState\(img\.naturalWidth > 1 \? "on" : "none"\);/);
  assert.ok(!/Loaded at once, not lazily/.test(hm), "the old comment is gone");
  // the shorts heatmap reuses the same logos (HeatFigure's LogoLayer)
  assert.match(read(`${C}charts/ShortsHeatmap.tsx`), /import \{ HeatFigure, PHONE_W, openTable, type Mark \} from "\.\/Heatmap";/);
  // without JavaScript the logos show at once (the browser loads lazy images when scripting is off)
  assert.ok(read(`${HUB}charts-heatmap.css`).includes("html:not([data-js]) .hm .hm-img { opacity: 1; }"));
});

// ---------- logo revalidation

const FOUND = "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800";
const MISSING = "public, max-age=600, s-maxage=3600";
const bytesOf = async (r) => new Uint8Array(await r.arrayBuffer());

test("logo ETag: strong, from the bytes, on a logo and on the 1 x 1 no-logo answer; the cache times as they were", async () => {
  const webp = Buffer.from("RIFF0000WEBPVP8 some bytes");
  const ok = logoAnswer({ type: "image/webp", b64: webp.toString("base64") });
  const tag = ok.headers.get("etag");
  assert.match(tag, /^"[A-Za-z0-9_-]{22}"$/, "strong (no W/), quoted");
  assert.equal(tag, `"${createHash("sha256").update(webp).digest("base64url").slice(0, 22)}"`);
  assert.equal(tag, etagOf(await bytesOf(ok)), "the hash of the bytes served");
  assert.equal(ok.headers.get("cache-control"), FOUND);
  // the same bytes, the same tag; other bytes, another
  assert.equal(logoAnswer({ type: "image/webp", b64: webp.toString("base64") }).headers.get("etag"), tag);
  assert.notEqual(logoAnswer({ type: "image/webp", b64: Buffer.from("RIFF0000WEBPother").toString("base64") }).headers.get("etag"), tag);
  const none = noLogo();
  assert.equal(none.headers.get("etag"), etagOf(await bytesOf(noLogo())));
  assert.equal(none.headers.get("cache-control"), MISSING);
  assert.equal(none.headers.get("x-logo"), "none");
  // a type the route does not serve is the no-logo answer, its tag with it; a 404 has none
  assert.equal(logoAnswer({ type: "text/html", b64: "AAAA" }).headers.get("etag"), none.headers.get("etag"));
  assert.equal(missing().headers.get("etag"), null);
  // never immutable, never longer: ?v= is a hash of the logo's URL on chain, not of its bytes
  const src = read("app/(swarm)/swarm/api/hub/logo-response.ts");
  assert.ok(!/immutable/.test(src.replace(/\/\/[^\n]*/g, "")), "no immutable answer");
  assert.match(src, /const FOUND = "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800";/);
  assert.match(src, /const MISSING = "public, max-age=600, s-maxage=3600";/);
});

// ---------- the Bubbles chunk on intent

test("the Bubbles chunk is fetched on intent only: a mouse, press, touch or focus on the switch, or a heatmap that opens on Bubbles", () => {
  const hm = code(`${C}charts/Heatmap.tsx`);
  const sw = hm.slice(hm.indexOf("function ViewSwitch("), hm.indexOf("function HeatLogo("));
  // nothing after the load any more (an observer, then a timer a second after the load event)
  assert.ok(!/IntersectionObserver|setTimeout|addEventListener|useRef/.test(sw), "no observer, timer or load listener");
  assert.ok(!/setTimeout\(warm/.test(hm) && !/IntersectionObserver/.test(hm.slice(0, hm.indexOf("function HeatLogo("))));
  assert.ok(sw.includes('<div className="hm-view" onMouseEnter={warm} onPointerDown={warm} onTouchStart={warm} onFocus={warm}>'));
  assert.match(sw, /useEffect\(\(\) => \{\s*if \(view === "bubbles"\) warm\(\);\s*\}, \[view\]\);/);
  assert.equal((sw.match(/\bwarm\b/g) || []).length, 5, "the view it opens on and the four intents");
  // warm is the one loader; the lazy view, its Suspense fallback (the tiles) and the boundary stay as they were
  assert.match(hm, /const warm = \(\) => \{\s*loadField\(\)\.catch\(/);
  assert.equal((hm.match(/(?<!typeof )import\("\.\/BubbleField"\)/g) || []).length, 1, "one fetch of the chunk");
  assert.ok(hm.includes("const field = { View: lazy(loadField) };"));
  assert.match(hm, /<FieldBoundary fallback=\{tilesFigure\} onFail=\{\(\) => dropHeatView\(bubbles\.kind\)\}>\s*<Suspense fallback=\{tilesFigure\}>\s*<field\.View /);
  // both heatmaps' switches are this one
  assert.equal((hm.match(/<ViewSwitch view=\{view\} onChange=\{\(v\) => setHeatView\("(mkt|sn)", v\)\} \/>/g) || []).length, 2);
  // the BubbleField chunk is never in the hub's static graph
  assert.ok(!reach("app/(swarm)/swarm/hub/HubPage.tsx").has(`${C}charts/BubbleField.tsx`));
});
