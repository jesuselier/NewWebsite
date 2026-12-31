// The site's look since Dec 22, 2026 (Jesus: "make the website look sleeker", "make it look slicker"): brighter small
// words, grey chips, panels with one light from above, the fire that goes on into the page, bars that grow in once, dark
// glass bars and the fade between pages. Each is CSS or a few lines of script, and each leaves the page whole without it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FIRE_FOOT, FIRE_FS, FIRE_RAMP, FIRE_RAMP_AT } from "../lib/hub/charts/fireShader.ts";
import { growIn } from "../app/(swarm)/swarm/hub/_components/growIn.ts";

const root = new URL("../", import.meta.url);
const SW = "app/(swarm)/swarm/";
const read = (f) => readFileSync(new URL(f, root), "utf8");
const css = (f) => read(SW + f).replace(/\/\*[\s\S]*?\*\//g, "");
const hub = css("hub/hub.css");
const tokens = css("hub/viz-tokens.css");
const burns = css("burns/_components/burns.css");
const gamma = css("gamma/_components/gamma.css");
const venice = css("venice/_components/venice.css");
const fire = css("burns/_components/fire.css");

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
const token = (name) => new RegExp(`${name}: (#[0-9A-Fa-f]{6});`).exec(tokens)?.[1];

test("small words: the labels and the ticks are one brighter grey, 7:1 or more on a panel and on its lit header", () => {
  const muted = token("--swarm-text-muted");
  assert.equal(muted, "#A9A498");
  assert.equal(token("--viz-tick"), muted);
  for (const bg of ["#111114", "#19191D", "#0B0B0D"]) assert.ok(contrast(muted, bg) >= 6.9, `${bg}: ${contrast(muted, bg).toFixed(2)}`);
  // the join page keeps the kit's own token
  assert.doesNotMatch(read("public/brand/swarm/swarm-tokens.css"), /#A9A498/i);
});

test("chips: a selected button and an open icon are grey with the cream label; the icons have no box", () => {
  assert.ok(contrast("#EEEBE4", token("--swarm-chip")) >= 7);
  assert.match(hub, /\.seg button\[aria-checked="true"\] \{ background: var\(--swarm-chip\); color: var\(--swarm-text\); \}/);
  assert.match(hub, /details\[open\] > \.p-tool \{ background: var\(--swarm-chip\); color: var\(--swarm-text\); \}/);
  assert.match(hub, /\.p-tool \{[^}]*border: 0;[^}]*background: transparent;/);
});

test("no box inside a panel's box: a stat tile has no background, border or padding of its own", () => {
  const tiles = css("hub/stat-tiles.css");
  for (const [, body] of tiles.replace(/@media \(forced-colors[\s\S]*$/, "").matchAll(/(?:^|[\s}])\.tile \{([^}]*)\}/g)) assert.doesNotMatch(body, /background|border|padding/);
});

test("the fire goes on into the page under its foot, and the flames themselves are never cooled", () => {
  assert.equal(FIRE_RAMP[1], "#5C1608");
  // the shader cools only the rows under the foot (px.y below 0), down to the ramp at exactly that stop; with no room
  // under it (uFoot 0, the share image) the fire is whole
  assert.ok(FIRE_FS.includes("vec2 px=vec2(v.x*uCss.x,v.y*uCss.y-uFoot);"));
  assert.ok(FIRE_FS.includes(`if(px.y<0.)c=mix(${String(FIRE_RAMP_AT[1]).replace(/^0/, "")},c,smoothstep(0.,1.,v.y*uCss.y/uFoot));\nvec3 col=ramp(c);`));
  assert.equal(FIRE_FS.split("mix(.26").length, 2);
  // the room is the same in the engine and the page: the hero is that much taller and the panels come up by as much
  assert.match(burns, new RegExp(`--fire-foot: ${FIRE_FOOT}px;`));
  assert.match(burns, /\.bh-spill \+ \.bs-wrap \{ position: relative; margin-top: calc\(-1 \* var\(--fire-foot\)\); \}/);
  assert.equal(burns.match(/clamp\([^;]*\) \+ var\(--fire-foot\)\);/g)?.length, 2);
  assert.equal(fire.match(/height: calc\(\(100% - var\(--fire-foot\)\) \* 0\.(?:64|76) \+ var\(--fire-foot\)\);/g)?.length, 2);
  // the hero's last row and the glow under it are that one red; the overlay stays under the foot
  const over = /\.fire-fx::after \{([^}]*)\}/.exec(fire)[1];
  assert.match(over, /linear-gradient\(180deg, rgba\(92, 22, 8, 0\), [^;]*, #5C1608\);/);
  assert.ok(Number(/height: (\d+)px/.exec(over)[1]) < FIRE_FOOT);
  assert.match(burns, /\.bh-spill::before \{[^}]*linear-gradient\(180deg, #5C1608, [^;]*, rgba\(92, 22, 8, 0\)\);/);
});

test("one light: gradients on a panel sit in its header and its edge, so the plots keep the flat surface", () => {
  const panel = /\.panel \{([^}]*)\}/.exec(hub)[1];
  assert.match(panel, /linear-gradient\(180deg, #19191D, var\(--swarm-surface\) 88px\) padding-box/);
  assert.match(panel, /border: 1px solid transparent;/);
  assert.doesNotMatch(hub, /box-shadow: 0 [1-9]/, "no drop shadows");
});

test("the sticky bars: solid by default, glass only where the browser can blur and the reader has not asked for less", () => {
  assert.match(hub, /^\.bb, \.ga-bar \{ background: var\(--swarm-ground\); \}/m);
  const at = hub.indexOf("@media (prefers-reduced-transparency: no-preference)");
  assert.ok(at > 0);
  for (const m of hub.matchAll(/(?:-webkit-)?backdrop-filter: blur\(16px\)/g)) assert.ok(m.index > at);
  // the members' menu at the side is not over anything, so it is not glass
  const nav = readFileSync(new URL("../app/(swarm)/swarm/_member/nav.css", import.meta.url), "utf8");
  assert.match(nav, /border-bottom: 0; background: var\(--swarm-ground\); -webkit-backdrop-filter: none; backdrop-filter: none;/);
});

test("the fade between pages: CSS only, and off for a reader who asked for less motion", () => {
  assert.match(hub, /@media \(prefers-reduced-motion: no-preference\) \{ @view-transition \{ navigation: auto; \} \}/);
  assert.equal(hub.split("@view-transition").length, 2);
});

test("bars that grow in: held at zero only while marked, so without the script every bar is there", () => {
  for (const [name, text] of [["burns.css", burns], ["gamma.css", gamma], ["venice.css", venice]]) {
    for (const [, sel, body] of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/scale: (?:0 1|1 0)/.test(body)) assert.match(sel, /\[data-grow="wait"\]/, `${name}: ${sel.trim()}`);
    }
    assert.match(text, /\[data-grow="go"\]/, name);
  }
  for (const f of ["burns/_components/", "gamma/_components/"]) assert.doesNotMatch(read(`${SW}${f}${f.startsWith("burns") ? "BurnsClient" : "GammaPageLife"}.tsx`).replace(/\/\*[\s\S]*?\*\//g, ""), /data-grow/);
});

test("growIn: marks only what is under the first screen, plays each once, and leaves the page alone when asked for less motion", () => {
  const el = (top, height = 10) => ({ dataset: {}, getBoundingClientRect: () => ({ top, height }) });
  const world = (els, reduce = false) => {
    const io = { seen: new Set(), cb: null, off: false };
    globalThis.innerHeight = 800;
    globalThis.matchMedia = () => ({ matches: reduce });
    globalThis.document = { querySelectorAll: () => els };
    globalThis.IntersectionObserver = class {
      constructor(cb) {
        io.cb = cb;
      }
      observe(e) {
        io.seen.add(e);
      }
      unobserve(e) {
        io.seen.delete(e);
      }
      disconnect() {
        io.off = true;
      }
    };
    return io;
  };
  try {
    const [shown, below, hidden] = [el(100), el(900), el(0, 0)];
    let io = world([shown, below, hidden]);
    const stop = growIn(".x");
    assert.deepEqual([shown, below, hidden].map((e) => e.dataset.grow), [undefined, "wait", "wait"], "a list in a hidden tab waits for its first showing");
    io.cb([{ isIntersecting: false, target: below }]);
    assert.equal(below.dataset.grow, "wait");
    io.cb([{ isIntersecting: true, target: below }]);
    assert.equal(below.dataset.grow, "go");
    assert.ok(!io.seen.has(below), "once");
    stop();
    assert.ok(io.off);
    assert.equal(hidden.dataset.grow, undefined, "the cleanup shows what never came into view");
    const still = el(900);
    io = world([still], true);
    growIn(".x")();
    assert.equal(still.dataset.grow, undefined);
    assert.equal(io.cb, null);
  } finally {
    for (const k of ["innerHeight", "matchMedia", "document", "IntersectionObserver"]) delete globalThis[k];
  }
});

test("burned by subnet: one panel, a switch and two lists; both show without JavaScript, each under its own name", () => {
  const src = read(`${SW}burns/_components/BySubnet.tsx`);
  assert.match(src, /<Seg\s+label="What was burned"/);
  assert.match(src, /label: "Pool tax"/);
  assert.match(src, /label: "Alpha"/);
  assert.equal(src.match(/<h3 className="bs-pane-t no-js">/g)?.length, 2);
  // not the hidden attribute: the reset's own [hidden] rule would keep the second list off the page without JavaScript
  assert.match(burns, /html\[data-js\] \.bs-pane\[data-off\] \{ display: none; \}/);
  assert.doesNotMatch(src, /\shidden=/);
});

test("the ledger opens filled: its older blocks are read once its panel is near, over HTTP, never more than once a minute", () => {
  const store = read(`${SW}burns/_components/burnsStore.ts`);
  assert.match(store, /if \(!st\.on \|\| !ledgerNear \|\| !alive \|\| !visible\(\) \|\| Date\.now\(\) - ledgerAt < LEDGER_AGAIN_MS\) return;/);
  assert.match(store, /const LEDGER_AGAIN_MS = 60_000;/);
  assert.match(read(`${SW}burns/_components/BurnsClient.tsx`), /watch\("\.bs-ledger", chain\.ledgerNear\)/);
});
