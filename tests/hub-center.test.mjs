// The hub's sections sit on the screen's centre on wide screens (Jesus, Dec 15, 2026: "can u make all the sections more
// centered on the site?"). From 1280 px the hub is three columns (the sidebar, the main column, an empty spacer as wide
// as the sidebar at most) capped at 2 x --side + --main-max = 2168 px and centred; up to 2168 px it renders as before.
// Like the hub's other guards this reads the sources: it cascades every .hub and .main rule of the stylesheets the hub
// page loads, in load order, at a set of widths, lays out the grid's tracks, and checks where the main column lands, so
// an edit to those rules that drops the centring, moves the content up to 2168 px or resizes a panel fails here. Its
// reach: only rules whose selector is exactly .hub or .main, and only (min-width) and (max-width) media; an override
// under another selector (.swarm .hub, body > .hub) or on .side or body is not seen.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const HUB = "app/(swarm)/swarm/hub/";

/** The stylesheets the hub page loads, in order: the Swarm layout's, then the page's own imports. */
function sheets() {
  const imports = (f, dir) => [...read(f).matchAll(/^import "\.\/([\w./-]+\.css)";$/gm)].map((m) => dir + m[1]);
  return [...imports("app/(swarm)/layout.tsx", "app/(swarm)/"), ...imports(`${HUB}HubPage.tsx`, HUB)];
}

/** Every style rule as { media, selectors, body }, comments stripped, @media nesting kept, other at-rules marked. */
function rules(src, media = [], out = []) {
  let i = 0;
  while (i < src.length) {
    const open = src.indexOf("{", i);
    if (open < 0) break;
    const prelude = src.slice(i, open).replace(/^[\s;]+/, "").trim();
    let depth = 1;
    let j = open + 1;
    for (; depth && j < src.length; j++) depth += src[j] === "{" ? 1 : src[j] === "}" ? -1 : 0;
    const body = src.slice(open + 1, j - 1);
    if (/^@media\b/.test(prelude)) rules(body, [...media, prelude.slice(6).trim()], out);
    else if (/^@(?:container|supports|layer|scope)\b/.test(prelude)) rules(body, [...media, prelude], out);
    else if (!prelude.startsWith("@")) out.push({ media, selectors: prelude.split(",").map((s) => s.trim()), body });
    i = j;
  }
  return out;
}

/** Whether a width-only media condition holds at viewport width w; anything else is not allowed on .hub or .main. */
function holds(cond, w) {
  return cond.split(/\s+and\s+/).every((part) => {
    const m = /^\((min|max)-width:\s*(\d+)px\)$/.exec(part.trim());
    assert.ok(m, `a .hub or .main rule sits under "${cond}": only (min-width) and (max-width) media are modelled here`);
    return m[1] === "min" ? w >= +m[2] : w <= +m[2];
  });
}

const css = sheets().map((f) => rules(read(f).replace(/\/\*[\s\S]*?\*\//g, ""))).flat();

/** The cascaded declarations of `.hub` or `.main` (one class, same specificity: the last one wins) at width w. */
function cascade(sel, w) {
  const got = {};
  for (const r of css.filter((x) => x.selectors.includes(sel))) {
    if (!r.media.every((c) => holds(c, w))) continue;
    for (const d of r.body.split(";")) {
      const k = d.indexOf(":");
      if (k < 0) continue;
      const prop = d.slice(0, k).trim();
      const val = d.slice(k + 1).trim();
      assert.ok(!/!important/.test(val), `${sel} { ${prop} } is !important`);
      got[prop] = val;
    }
  }
  return got;
}

/** A value with var() substituted from `vars` and calc() worked out, in px (a plain number for a bare number). */
function px(value, vars) {
  let v = value;
  for (let n = 0; /var\(/.test(v); n++) {
    assert.ok(n < 20, `var() loop in ${value}`);
    v = v.replace(/var\((--[\w-]+)\)/g, (_, name) => {
      assert.ok(name in vars, `${name} is not set where ${value} reads it`);
      return vars[name];
    });
  }
  const expr = v.replace(/calc\(/g, "(").replace(/(\d)px\b/g, "$1");
  assert.match(expr, /^[\d\s.+\-*/()]+$/, `not a px length: ${value} (${v})`);
  return Function(`"use strict"; return (${expr});`)();
}

/** Splits a track list at its top-level spaces: "a minmax(0, b) c" gives three tracks. */
function tracks(list) {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const ch of list.trim()) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (/\s/.test(ch) && !depth) {
      if (cur) out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Where the sidebar and main column land at viewport width w, as the browser sizes a grid with these tracks: fixed
 * tracks first, then each minmax(0, fixed) track grows to its maximum (in order, from the free space left), and the
 * single minmax(0, 1fr) track takes the rest. The hub is centred by auto inline margins when it has a max-width.
 */
function layout(w) {
  const hub = cascade(".hub", w);
  const main = cascade(".main", w);
  const vars = Object.fromEntries(Object.entries(hub).filter(([k]) => k.startsWith("--")));
  for (const [k, v] of Object.entries(main)) if (k.startsWith("--")) vars[k] = v;
  const capped = "max-width" in hub;
  if (capped) assert.equal(hub["margin-inline"], "auto", `the capped hub is centred at ${w}`);
  const hubW = capped ? Math.min(w, px(hub["max-width"], vars)) : w;
  const hubLeft = capped ? (w - hubW) / 2 : 0;
  const list = tracks(hub["grid-template-columns"]);
  const kind = list.map((t) => (/^minmax\(0,\s*1fr\)$/.test(t) ? "fr" : /^minmax\(0,\s*.+\)$/.test(t) ? "grow" : "fixed"));
  assert.equal(kind.filter((k) => k === "fr").length, 1, `one minmax(0, 1fr) track at ${w}: ${hub["grid-template-columns"]}`);
  assert.ok(kind.filter((k) => k === "grow").length <= 1, `at most one capped track at ${w}`);
  const sizes = list.map((t, i) => (kind[i] === "fixed" ? px(t, vars) : 0));
  let free = hubW - sizes.reduce((a, b) => a + b, 0);
  list.forEach((t, i) => {
    if (kind[i] !== "grow") return;
    sizes[i] = Math.min(px(/^minmax\(0,\s*(.+)\)$/.exec(t)[1], vars), Math.max(free, 0));
    free -= sizes[i];
  });
  sizes[kind.indexOf("fr")] = Math.max(free, 0);
  const pad = px(vars["--pad"], vars);
  const mainTrack = list.length === 1 ? 0 : 1;
  const side = mainTrack ? sizes[0] : 0;
  const mainLeft = hubLeft + side;
  const mainW = Math.min(sizes[mainTrack], "max-width" in main ? px(main["max-width"], vars) : Infinity);
  const spacer = list.length === 3 ? sizes[2] : 0;
  return { hub, list, sizes, pad, hubLeft, side, mainLeft, mainW, spacer, content: [mainLeft + pad, mainLeft + mainW - pad] };
}

/** Today's layout before Dec 15, 2026: the sidebar at the left edge, the main column next to it up to 1672 px. */
function before(w) {
  const side = w >= 1280 ? 248 : w >= 1024 ? 216 : 0;
  const pad = w <= 640 ? 16 : w <= 1023 ? 32 : 56;
  const mainW = Math.min(w - side, 1560 + 2 * pad);
  return { side, pad, mainLeft: side, mainW };
}

const PHONES_TO_1920 = [320, 390, 640, 641, 768, 1023, 1024, 1279, 1280, 1440, 1512, 1728, 1919, 1920];
const WIDE = [1921, 2048, 2133, 2167, 2168, 2169, 2240, 2400, 2545, 2560, 2866, 3440, 3840, 5120];

test("the stylesheets the hub loads are found, and .hub and .main are only under width media queries", () => {
  const files = sheets();
  assert.ok(files.includes("app/(swarm)/swarm.css") && files.includes(`${HUB}hub.css`), files.join(", "));
  const hubRules = css.filter((r) => r.selectors.includes(".hub") || r.selectors.includes(".main"));
  assert.ok(hubRules.length >= 6, "the hub's grid and main column rules are read");
  for (const r of hubRules) for (const c of r.media) holds(c, 1440);
});

test("the main column (hubmain) and its content are exactly as before at every width", () => {
  for (const w of [...PHONES_TO_1920, ...WIDE]) {
    const now = layout(w);
    const was = before(w);
    assert.equal(now.mainW, was.mainW, `the main column (hubmain) is ${was.mainW} px wide at ${w}, so no panel changes size`);
    assert.equal(now.pad, was.pad, `--pad at ${w}`);
    assert.equal(now.side, was.side, `the sidebar's width at ${w}`);
  }
});

test("at 1920 px and below, and up to 2168 px, nothing moves: the sidebar at the left edge, the main column beside it", () => {
  for (const w of [...PHONES_TO_1920, 1921, 2048, 2133, 2167, 2168]) {
    const now = layout(w);
    assert.equal(now.hubLeft, 0, `the hub starts at the left edge at ${w}`);
    assert.equal(now.mainLeft, before(w).mainLeft, `the main column starts where it did at ${w}`);
  }
  // the phones' and the top bar's grid is still one column, and 1024 to 1279 two, with no cap below 1280
  for (const w of [320, 390, 768, 1023]) assert.deepEqual(layout(w).list, ["minmax(0, 1fr)"], `one column at ${w}`);
  for (const w of [1024, 1279]) assert.deepEqual(layout(w).list, ["var(--side)", "minmax(0, 1fr)"], `two columns at ${w}`);
  for (const w of [320, 1023, 1024, 1279]) assert.ok(!("max-width" in layout(w).hub), `no cap at ${w}`);
});

test("from 2168 px up the sections sit on the screen's centre, with the sidebar right beside them", () => {
  for (const w of WIDE.filter((x) => x >= 2168)) {
    const now = layout(w);
    const centre = (now.content[0] + now.content[1]) / 2;
    assert.ok(Math.abs(centre - w / 2) < 1e-9, `the content's centre is ${centre} at ${w}, the screen's ${w / 2}`);
    assert.equal(now.content[1] - now.content[0], 1560, `the content is 1560 px wide at ${w}`);
    assert.equal(now.content[0] - (now.hubLeft + now.side), 56, `56 px from the sidebar's rule to the content at ${w}`);
    assert.ok(now.mainLeft + now.mainW + now.spacer <= w, `nothing past the right edge at ${w}`);
  }
  // between 1920 and 2168 the content moves towards the centre and never past it
  for (const w of [1921, 2048, 2133, 2167]) {
    const now = layout(w);
    const off = (now.content[0] + now.content[1]) / 2 - w / 2;
    assert.ok(off > 0 && off < 124, `the content is ${off} px right of centre at ${w}`);
  }
  // the spacer is never wider than the sidebar, so the hub's cap is what centres it
  for (const w of [1280, 1920, 2048, 2168, 2560, 3840]) assert.ok(layout(w).spacer <= 248, `spacer at ${w}`);
  assert.equal(layout(1920).spacer, 0);
  assert.equal(layout(2048).spacer, 128);
});

test("the centring rule: one source for the sidebar's width and the main column's cap, no 100vw", () => {
  const hub = read(`${HUB}hub.css`);
  assert.match(hub, /^\.hub \{ --pad: 56px; --main-max: calc\(1560px \+ 2 \* var\(--pad\)\);/m);
  assert.match(hub, /@media \(min-width: 1280px\) \{\s*\.hub \{\s*--side: 248px;\s*grid-template-columns: var\(--side\) minmax\(0, var\(--main-max\)\) minmax\(0, 1fr\);\s*max-width: calc\(2 \* var\(--side\) \+ var\(--main-max\)\); margin-inline: auto;\s*\}\s*\}/);
  assert.match(hub, /^\.main \{ min-width: 0; max-width: var\(--main-max\);/m);
  assert.match(hub, /Jesus, Dec 15, 2026: "can u make all the sections more centered on the site\?"/);
  // the shell's own rules (.hub, .side, .main): each width written once, and no viewport width to centre by
  const shell = css.filter((r) => r.selectors.some((s) => [".hub", ".side", ".main"].includes(s))).map((r) => r.body).join("\n");
  assert.equal(shell.match(/\b1560px\b/g).length, 1, "1560 px is written once");
  assert.equal(shell.match(/\b248px\b/g).length, 1, "248 px is written once");
  assert.ok(!/\d+(?:d|s|l)?vw\b/.test(shell), "no viewport width in the hub's shell");
});

test("the hub has exactly two children, the sidebar and the main column, so nothing lands in the spacer", () => {
  const page = read(`${HUB}HubPage.tsx`);
  assert.match(page, /<div className="hub" id="top">\s*<Sidebar links=\{links\} \/>\s*<main className="main"[^>]*>[\s\S]*?<\/main>\s*<\/div>/);
  assert.match(read(`${HUB}_components/Sidebar.tsx`), /return \(\s*<header className="side">/);
});
