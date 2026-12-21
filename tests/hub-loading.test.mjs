// The hub's loading cuts (Dec 20, 2026; design-lab/landing/HUB-NOTES.md): the burns page without the Bubbles' code,
// lazy heatmap logos, the Bubbles chunk fetched on intent only, logo revalidation (ETag and 304), and a subnet's detail
// loaded on demand. No test here reaches the network.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import * as frame from "../lib/hub/charts/frameTiming.ts";
import * as gov from "../lib/hub/charts/bubbleGovernor.ts";
import * as fire from "../lib/hub/charts/fireGovernor.ts";
import { H_STEP } from "../lib/hub/charts/bubbles.ts";
import { etagOf, logoAnswer, missing, noLogo, noneMatch, revalidated } from "../app/(swarm)/swarm/api/hub/logo-response.ts";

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

test("If-None-Match: the tag alone, in a list, weak (W/) or *, is a 304 with no body and the same headers but the type", async () => {
  const b64 = Buffer.from("RIFF0000WEBPVP8 logo").toString("base64");
  const fresh = () => logoAnswer({ type: "image/webp", b64 });
  const tag = fresh().headers.get("etag");
  for (const h of [tag, `"x", ${tag}`, `W/${tag}`, `"a",W/${tag} , "b"`, "*", " * "]) {
    const r = revalidated(fresh(), h);
    assert.equal(r.status, 304, h);
    assert.equal((await bytesOf(r)).length, 0, `${h}: no body`);
    assert.equal(r.headers.get("etag"), tag);
    assert.equal(r.headers.get("cache-control"), FOUND);
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.equal(r.headers.get("content-security-policy"), "default-src 'none'; sandbox");
    assert.equal(r.headers.get("content-type"), null);
  }
  // anything else: the logo itself, untouched
  for (const h of [null, "", '"other"', tag.slice(1, -1), `W/"${tag.slice(1, -1)}x"`, '"a", "b"']) {
    const r = revalidated(fresh(), h);
    assert.equal(r.status, 200, String(h));
    assert.equal(r.headers.get("content-type"), "image/webp");
    assert.deepEqual(await bytesOf(r), new Uint8Array(Buffer.from(b64, "base64")));
  }
  // the no-logo answer revalidates too, keeping its own Cache-Control and X-Logo
  const n = revalidated(noLogo(), noLogo().headers.get("etag"));
  assert.equal(n.status, 304);
  assert.equal(n.headers.get("cache-control"), MISSING);
  assert.equal(n.headers.get("x-logo"), "none");
  assert.equal((await bytesOf(n)).length, 0);
  // a 404 never turns into a 304, even for *
  assert.equal(revalidated(missing(), "*").status, 404);
  assert.equal(noneMatch(null, tag), false);
  assert.equal(noneMatch(`W/${tag}`, `W/${tag}`), true);
});

test("the logo route answers through revalidated with the request's If-None-Match, reading nothing else from it", () => {
  const route = code("app/(swarm)/swarm/api/hub/logo/[netuid]/route.ts");
  assert.match(route, /import \{ failures, logoAnswer, missing, noLogo, revalidated \} from "\.\.\/\.\.\/logo-response";/);
  assert.match(route, /export async function GET\(request: Request, ctx: \{ params: Promise<\{ netuid: string \}> \}\): Promise<Response> \{\s*const \{ netuid \} = await ctx\.params;\s*return revalidated\(await answer\(netuid\), request\.headers\.get\("if-none-match"\)\);\s*\}/);
  assert.equal((route.match(/request\./g) || []).length, 1, "only the validator is read from the request");
  assert.ok(!/request\.url|searchParams|nextUrl/.test(route));
  // every way out of the answer is one of the three answers (each with its own headers)
  const answer = route.slice(route.indexOf("async function answer("));
  assert.deepEqual([...new Set([...answer.matchAll(/return (\w+)\(/g)].map((m) => m[1]))].sort(), ["logoAnswer", "missing", "noLogo"]);
});

// ---------- the Bubbles chunk on intent

test("the Bubbles chunk is fetched on intent only: a mouse, press, touch or focus on the switch, or a stored Bubbles choice", () => {
  const hm = code(`${C}charts/Heatmap.tsx`);
  const sw = hm.slice(hm.indexOf("function ViewSwitch("), hm.indexOf("function HeatLogo("));
  // nothing after the load any more (an observer, then a timer a second after the load event)
  assert.ok(!/IntersectionObserver|setTimeout|addEventListener|useRef/.test(sw), "no observer, timer or load listener");
  assert.ok(!/setTimeout\(warm/.test(hm) && !/IntersectionObserver/.test(hm.slice(0, hm.indexOf("function HeatLogo("))));
  assert.ok(sw.includes('<div className="hm-view" onMouseEnter={warm} onPointerDown={warm} onTouchStart={warm} onFocus={warm}>'));
  assert.match(sw, /useEffect\(\(\) => \{\s*if \(view === "bubbles"\) warm\(\);\s*\}, \[view\]\);/);
  assert.equal((sw.match(/\bwarm\b/g) || []).length, 5, "the stored choice and the four intents");
  // warm is the one loader; the lazy view, its Suspense fallback (the tiles) and the boundary stay as they were
  assert.match(hm, /const warm = \(\) => \{\s*loadField\(\)\.catch\(/);
  assert.equal((hm.match(/(?<!typeof )import\("\.\/BubbleField"\)/g) || []).length, 1, "one fetch of the chunk");
  assert.ok(hm.includes("const field = { View: lazy(loadField) };"));
  assert.match(hm, /<FieldBoundary fallback=\{tilesFigure\} onFail=\{\(\) => dropHeatView\(bubbles\.kind\)\}>\s*<Suspense fallback=\{tilesFigure\}>\s*<field\.View /);
  // both heatmaps' switches are this one
  assert.equal((hm.match(/<ViewSwitch view=\{view\} onChange=\{\(v\) => setHeatView\("(mkt|sn)", v\)\} \/>/g) || []).length, 2);
  // the BubbleField chunk is never in the hub's static graph
  assert.ok(!reach("app/(swarm)/swarm/hub/page.tsx").has(`${C}charts/BubbleField.tsx`));
});

// ---------- a subnet's detail on demand

/** LazySubnetDetail.tsx compiled with TypeScript, its import("./SubnetDetail") answered by `detail` (a function: the
 * module, or a throw), with a count of the times it was asked. */
function lazyDetail(detail) {
  const require = createRequire(import.meta.url);
  const { outputText } = ts.transpileModule(read(`${C}LazySubnetDetail.tsx`), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const mod = { exports: {} };
  const asked = { n: 0 };
  const req = (s) => {
    if (s !== "./SubnetDetail") return require(s);
    asked.n++;
    return detail(asked.n);
  };
  new Function("require", "module", "exports", outputText)(req, mod, mod.exports);
  return { mod: mod.exports, asked };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test("a subnet's detail: the empty blocks under the detail's id while the code loads, the detail itself once it is here", async () => {
  const require = createRequire(import.meta.url);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const View = ({ item }) => React.createElement("div", { className: "the-detail" }, `detail ${item.netuid}`);
  const { mod, asked } = lazyDetail(() => ({ __esModule: true, default: View }));
  const props = { item: { netuid: 64, name: "Chutes" }, monthT: null, recentGone: false, monthGone: false };
  const render = () => renderToStaticMarkup(React.createElement(mod.default, props));
  // not here yet: the detail's box (its class, id and name, busy) holding the hub's empty blocks
  assert.equal(
    render(),
    '<div class="scr-d" id="scr-d-64" role="region" aria-label="SN64 Chutes" aria-busy="true"><div class="sh-wsk" aria-hidden="true"><div class="sh-wsk-t"></div><div class="sh-wsk-x"></div></div></div>',
  );
  await tick();
  assert.equal(asked.n, 1, "the render asked for the code once");
  // here: the detail at once, with no fallback first
  assert.equal(render(), '<div class="the-detail">detail 64</div>');
  mod.prefetchSubnetDetail();
  await tick();
  assert.equal(asked.n, 1, "asked once per page");
});

test("a subnet's detail: a failed fetch is asked again by the next prefetch or open", async () => {
  const View = () => null;
  const { mod, asked } = lazyDetail((n) => {
    if (n === 1) throw new Error("chunk failed");
    return { __esModule: true, default: View };
  });
  mod.prefetchSubnetDetail(); // the failure is caught (no unhandled rejection)
  await tick();
  assert.equal(asked.n, 1);
  mod.prefetchSubnetDetail();
  await tick();
  assert.equal(asked.n, 2, "asked again after the failure");
  mod.prefetchSubnetDetail();
  await tick();
  assert.equal(asked.n, 2, "and not again once here");
});

test("a subnet's detail is its own chunk: only the loader's import() reaches SubnetDetail; prefetched near the view and on intent", () => {
  const lazyFile = `${C}LazySubnetDetail.tsx`;
  const src = code(lazyFile);
  assert.ok(read(lazyFile).startsWith('"use client";'));
  assert.match(src, /import type SubnetDetailView from "\.\/SubnetDetail";/);
  assert.equal((src.match(/(?<!typeof )import\("\.\/SubnetDetail"\)/g) || []).length, 1, "one fetch of the chunk");
  assert.match(src, /const Detail = \{ View: lazy\(loadDetail\) \};/);
  // chosen once per open: the code already here is the detail itself, else the lazy view
  assert.match(src, /const \[here\] = useState\(\(\) => loaded\);\s*const View = here \? here\.default : Detail\.View;/);
  assert.match(src, /static getDerivedStateFromError\(\)/);
  assert.match(src, /componentDidCatch\(\) \{\s*Detail\.View = lazy\(loadDetail\);/);
  // near the view: within a screen, then when the browser is idle
  assert.match(src, /new IntersectionObserver\([\s\S]*requestIdleCallback\(prefetchSubnetDetail, \{ timeout: 2000 \}\)[\s\S]*\{ rootMargin: "100% 0px" \}/);
  // nothing in the hub's static graph imports SubnetDetail's code (its types only)
  const files = [...reach("app/(swarm)/swarm/hub/page.tsx")];
  assert.ok(files.includes(lazyFile));
  assert.deepEqual(files.filter((f) => valueImports(join(ROOT, f)).some((s) => /(^|\/)SubnetDetail$/.test(s))), []);
  for (const f of [`${C}SubnetDetail.tsx`, "lib/hub/bittensorChart.ts"]) assert.ok(!files.includes(f), `${f} is in the static graph`);
  // the two places a detail opens: the loader, the observer on their own element, and the intents
  const table = code(`${C}ScreenerTable.tsx`);
  assert.match(table, /import SubnetDetail, \{ prefetchSubnetDetail, usePrefetchNear \} from "\.\/LazySubnetDetail";/);
  assert.match(table, /usePrefetchNear\(tableRef\);/);
  assert.match(table, /className="scr-wrap"[\s\S]*?onFocus=\{\(e\) => \{\s*prefetchSubnetDetail\(\);\s*keepHeaderInView\(e\);\s*\}\}\s*onPointerDown=\{prefetchSubnetDetail\}\s*onTouchStart=\{prefetchSubnetDetail\}\s*onMouseEnter=\{prefetchSubnetDetail\}/);
  const hm = code(`${C}charts/Heatmap.tsx`);
  assert.match(hm, /import SubnetDetail, \{ prefetchSubnetDetail, usePrefetchNear \} from "\.\.\/LazySubnetDetail";/);
  assert.match(hm, /usePrefetchNear\(wrap\);/);
  assert.match(hm, /className="hm-body"\s*ref=\{wrap\}\s*onPointerDown=\{prefetchSubnetDetail\}\s*onTouchStart=\{prefetchSubnetDetail\}\s*onMouseEnter=\{prefetchSubnetDetail\}\s*onFocus=\{prefetchSubnetDetail\}/);
  // the quick search asks when it opens (a choice opens a detail): the sheet and the sidebar field
  assert.equal((code(`${C}QuickFind.tsx`).match(/prefetchSubnetDetail\(\);/g) || []).length, 2);
  // the visible text it adds is the hub's existing failure line
  assert.ok(src.includes("Unavailable. Reload the page."));
  assert.ok(read(`${C}charts/ShortWallet.tsx`).includes("Unavailable. Reload the page."), "the line the shorter wallets use");
});
