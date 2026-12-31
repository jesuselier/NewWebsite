// The hub's sections sit on the screen's centre on wide screens (Jesus, Dec 15, 2026: "can u make all the sections more
// centered on the site?"). Since Dec 31, 2026 the hub is the Terminal's other side, so nothing stands at its left: one
// column, as wide as the screen up to --main-max (1624 px) and centred from there.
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
  assert.deepEqual(list.map((t) => /^minmax\(0,\s*.+\)$/.test(t)), [true], `one capped column at ${w}: ${hub["grid-template-columns"]}`);
  const sizes = list.map((t) => Math.min(px(/^minmax\(0,\s*(.+)\)$/.exec(t)[1], vars), hubW));
  const pad = px(vars["--pad"], vars);
  const mainW = Math.min(sizes[0], "max-width" in main ? px(main["max-width"], vars) : Infinity);
  // the one column is centred in the screen
  const mainLeft = hubLeft + (hub["justify-content"] === "center" ? (hubW - sizes[0]) / 2 : 0);
  return { hub, list, pad, mainLeft, mainW, content: [mainLeft + pad, mainLeft + mainW - pad] };
}

const PHONES_TO_1920 = [320, 390, 640, 641, 768, 1023, 1024, 1279, 1280, 1440, 1512, 1728, 1919, 1920];
const WIDE = [1921, 2048, 2133, 2167, 2168, 2169, 2240, 2400, 2545, 2560, 2866, 3440, 3840, 5120];

test("the stylesheets the hub loads are found, and .hub and .main are only under width media queries", () => {
  const files = sheets();
  assert.ok(files.includes("app/(swarm)/swarm.css") && files.includes(`${HUB}hub.css`), files.join(", "));
  const hubRules = css.filter((r) => r.selectors.includes(".hub") || r.selectors.includes(".main"));
  assert.ok(hubRules.length >= 4, "the hub's grid and main column rules are read");
  for (const r of hubRules) for (const c of r.media) holds(c, 1440);
});

test("the panels are as wide as the screen up to 1560 px of content, and sit on its centre at every width", () => {
  for (const w of [...PHONES_TO_1920, ...WIDE]) {
    const now = layout(w);
    assert.equal(now.pad, w <= 640 ? 16 : 32, `--pad at ${w}: the Terminal's own, so both sides start at the same line`);
    assert.equal(now.mainW, Math.min(w, 1560 + 2 * now.pad), `the main column at ${w}`);
    const centre = (now.content[0] + now.content[1]) / 2;
    assert.ok(Math.abs(centre - w / 2) < 1e-9, `the content's centre is ${centre} at ${w}, the screen's ${w / 2}`);
    assert.ok(now.mainLeft >= 0 && now.mainLeft + now.mainW <= w, `nothing past an edge at ${w}`);
  }
});

test("one source for the column's cap, no 100vw, and one child: nothing stands beside the panels", () => {
  const hub = read(`${HUB}hub.css`);
  assert.match(hub, /^\.hub \{ --pad: 32px; --main-max: calc\(1560px \+ 2 \* var\(--pad\)\);[^}]*grid-template-columns: minmax\(0, var\(--main-max\)\); justify-content: center;/m);
  assert.match(hub, /^\.main \{ min-width: 0; max-width: var\(--main-max\);/m);
  const shell = css.filter((r) => r.selectors.some((s) => [".hub", ".main"].includes(s))).map((r) => r.body).join("\n");
  assert.equal(shell.match(/\b1560px\b/g).length, 1, "1560 px is written once");
  assert.ok(!/\d+(?:d|s|l)?vw\b/.test(shell), "no viewport width in the hub's shell");
  assert.match(read(`${HUB}HubPage.tsx`), /<div className="hub kit" id="top">\s*<main className="main"[^>]*>[\s\S]*?<\/main>\s*<\/div>/);
});
