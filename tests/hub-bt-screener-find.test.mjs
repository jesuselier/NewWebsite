// Subnet screener, Dec 16, 2026 (Jesus: "Subnet screener is a really long scroll to get to the bottom on mobile. We
// might need a way to condense it to the top performing on the metric they want to track and then a show more button
// for the rest? Maybe a little search bar if they wanna lookup a specific subnet"): the top 10 by the chosen sort at
// every width, "Show all", and a search by subnet number or name (lib/hub/bittensorScreener.ts parseFind, findMatch,
// findItems, findWords, findFold, screenerFold, rowOnScreen, findCaption; app/(swarm)/swarm/hub/_components/
// ScreenerTable.tsx; hub.css). Fixture: the Subnet heatmap's 132 items of Dec 4, 2026 (real names: "404-GEN" SN17,
// "rec4ll" SN31, "Tag101" SN101, "Chutes" SN64, "Targon" SN4, "hoτfloaτ" SN29).
// Review fixes (Dec 16, 2026): rows a search sets aside are hidden with a class (never unmounted) and memoized; τ, accents
// and full-width digits fold; "SN", "#" and "subnet" alone are no search (no flash of "No subnet matches" on the way
// to "SN64"); "subnet 64" and "sn-64" name a number; the field follows the switch in the markup and on screen.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import * as screener from "../lib/hub/bittensorScreener.ts";
import * as format from "../lib/hub/format.ts";
import * as live from "../lib/hub/live.ts";
import * as screenerCells from "../lib/hub/screener.ts";

const { SCR_FIRST, findCaption, findFold, findItems, findKey, findMatch, findWords, moreWords, parseFind, rowOnScreen, rowsDrawn, SCR_STEP, screenerFold, sortItems } = screener;

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const fx = JSON.parse(read("tests/fixtures/hub/bt-heatmap-items-2026-12-04.json"));
// in the screener's default order (market cap, high to low), as the table lists them
const rows = sortItems(fx.items, "marketCapTao", "desc");
const ids = (raw) => findItems(rows, raw).map((r) => r.netuid);

test("fold: the top 10 by the chosen sort first, then Show all; the button's words", () => {
  assert.equal(SCR_FIRST, 10);
  assert.equal(moreWords(false, 139), "Show all 139 subnets");
  assert.equal(moreWords(true, 139), "Show top 10");
  assert.equal(rows.length, 132);
  // a sort's top 10 are its first ten rows (1D, high to low, differs from market cap's)
  const d1 = sortItems(fx.items, "d1", "desc").slice(0, SCR_FIRST).map((r) => r.netuid);
  assert.equal(d1.length, 10);
  assert.notDeepEqual(d1, rows.slice(0, SCR_FIRST).map((r) => r.netuid));
});

test("search: a subnet number in any of its forms matches that netuid exactly", () => {
  for (const raw of ["64", "SN64", "sn64", "sn 64", "SN 64", "#64", "# 64", "  64  ", " Sn64\t", "sn-64", "SN.64", "subnet 64", "Subnet64", "SN 064", "\uff16\uff14"]) {
    const bare = /^\s*(64|\uff16\uff14)\s*$/.test(raw);
    assert.deepEqual(parseFind(raw), { text: findFold(raw), netuid: 64, inName: bare }, JSON.stringify(raw));
    assert.deepEqual(ids(raw), [64], JSON.stringify(raw));
  }
  // by number, never by a longer number that contains it
  const pair = [{ netuid: 164, name: "Alpha" }, { netuid: 64, name: "Beta" }, { netuid: 6, name: "Gamma" }];
  assert.deepEqual(findItems(pair, "64").map((r) => r.netuid), [64]);
  assert.deepEqual(findItems(pair, "sn6").map((r) => r.netuid), [6]);
  assert.equal(findMatch({ netuid: 64, name: "Chutes" }, parseFind("SN 64")), true);
  assert.equal(findMatch({ netuid: 65, name: "Chutes" }, parseFind("SN 64")), false);
});

test("search: other text matches part of the name, case and outer spaces aside", () => {
  assert.deepEqual(ids("Chutes"), [64]);
  assert.deepEqual(ids("CHUTES"), [64]);
  assert.deepEqual(ids("  chutes "), [64]);
  assert.deepEqual(ids("chut"), [64], "part of a name");
  assert.deepEqual(ids("tar"), [4]);
  assert.deepEqual(ids("Data Universe"), [13]);
  assert.deepEqual(ids("data   universe"), [13], "spaces inside collapse to one");
  // several matches keep the table's order (market cap, high to low)
  const ai = ids("ai");
  assert.deepEqual([...ai].sort((a, b) => a - b), [32, 33, 45, 60, 83, 85, 102, 111, 115]);
  assert.deepEqual(ai, rows.filter((r) => ai.includes(r.netuid)).map((r) => r.netuid));
  assert.deepEqual(parseFind("Chutes"), { text: "chutes", netuid: null, inName: true });
});

test("search: spaces and punctuation set aside when the text itself is not in a name (as the quick subnet search)", () => {
  // Dec 16, 2026 review: "Open the screener" copies the quick search's text here, so this search finds what it listed
  for (const raw of ["lium io", "liumio", "LIUM IO", "lium-io"]) assert.deepEqual(ids(raw), [51], raw);
  for (const raw of ["404gen", "404 gen", "404_GEN"]) assert.deepEqual(ids(raw), [17], raw);
  assert.deepEqual(ids("datauniverse"), [13]);
  assert.deepEqual(ids("data universe"), [13]);
  assert.equal(findKey("  lium.io "), "liumio");
  assert.equal(findKey("404-GEN"), "404gen");
  assert.equal(findKey("ho\u03c4floa\u03c4"), "hotfloat");
  // the plain text still matches first, and punctuation alone never matches every name
  assert.equal(findMatch({ netuid: 1, name: "a-b" }, parseFind("-")), true);
  assert.equal(findMatch({ netuid: 2, name: "ab" }, parseFind("-")), false);
  assert.equal(findMatch({ netuid: 3, name: "Alpha" }, parseFind(" . ")), false);
  // a prefixed number still names a number only
  assert.deepEqual(findItems([{ netuid: 17, name: "404-GEN" }, { netuid: 9, name: "SN 17 labs" }], "sn-17").map((r) => r.netuid), [17]);
});

test("search: a number also finds the names that contain it", () => {
  // "4": SN4 by its number, 404-GEN and rec4ll by their names, in the table's order
  assert.deepEqual([...ids("4")].sort((a, b) => a - b), [4, 17, 31]);
  // "404": no SN404, so 404-GEN alone; "101": Tag101 is SN101, listed once
  assert.deepEqual(ids("404"), [17]);
  assert.deepEqual(ids("101"), [101]);
  // "SN17", "sn 17" and "#17" name a number only: SN17 (404-GEN), never a name with "sn17" or "17" in it
  const named = [{ netuid: 17, name: "404-GEN" }, { netuid: 33, name: "SN33" }, { netuid: 3, name: "Model 17" }];
  for (const raw of ["SN17", "sn 17", "#17"]) assert.deepEqual(findItems(named, raw).map((r) => r.netuid), [17], raw);
  assert.deepEqual(findItems(named, "17").map((r) => r.netuid), [17, 3], "a bare number: the netuid and the names");
  // a name that is itself a subnet number ("SN33" was SN33's name on Dec 16): "sn3" is SN3
  assert.deepEqual(findItems(named, "sn3").map((r) => r.netuid), [3]);
});

test("search: a number's prefix alone is no search, so typing SN64 never flashes an empty table", () => {
  for (const raw of ["SN", "sn", "sn ", "Sn-", "#", "# ", "subnet", "Subnet ", "SUBNET:"]) {
    assert.equal(parseFind(raw), null, JSON.stringify(raw));
    assert.equal(findItems(rows, raw), rows, JSON.stringify(raw));
    assert.equal(screenerFold(rows, raw).searching, false, JSON.stringify(raw));
  }
  // every step of typing "SN64" and "#64" shows rows: the fold, then SN6 (by its number), then SN64
  for (const typed of ["S", "SN", "SN6", "SN64", "#", "#6", "#64", "subnet 6"]) {
    const v = screenerFold(rows, typed);
    assert.ok(!v.searching || v.count > 0, `${typed}: ${v.count} matches`);
  }
  // a partial "subnet" is name text: "sub" finds names with "sub" in them, if any
  assert.deepEqual(parseFind("sub"), { text: "sub", netuid: null, inName: true });
});

test("search: the folded text (τ as t, accents, full-width forms, zero-width characters)", () => {
  assert.equal(findFold("ho\u03c4floa\u03c4"), "hotfloat");
  assert.equal(findFold("\u03a4AO"), "tao", "capital tau");
  assert.equal(findFold("Caf\u00e9"), "cafe");
  assert.equal(findFold("\uff16\uff14"), "64");
  assert.equal(findFold("Re\u200bliquary\ufeff"), "reliquary");
  assert.equal(findFold("  Data\u00a0\t Universe "), "data universe");
  // the live name "hoτfloaτ" (SN29) by its Latin spelling, in full and in part, and by its own spelling
  assert.ok(rows.some((r) => r.netuid === 29 && r.name === "ho\u03c4floa\u03c4"));
  for (const raw of ["hotfloat", "HOTFLOAT", "hot", "ho\u03c4", "floa\u03c4"]) assert.deepEqual(ids(raw), [29], raw);
});

test("the fold and the search, as the table draws them (screenerFold): every row kept, hidden by class", () => {
  // no search: the first 10 on screen, the rest behind Show all; every row counted
  const plain = screenerFold(rows, "");
  assert.equal(plain.searching, false);
  assert.equal(plain.count, rows.length);
  assert.equal(plain.fold.length, rows.length);
  assert.deepEqual(plain.fold.slice(0, SCR_FIRST), Array(SCR_FIRST).fill(""));
  assert.ok(plain.fold.slice(SCR_FIRST).every((c) => c === "r-more"));
  assert.equal(screenerFold(rows, "   ").searching, false, "spaces only: no search");
  // a search: the matches from all rows on screen (none behind Show all), the rest set aside, the table's order kept
  const ai = screenerFold(rows, "ai");
  assert.equal(ai.searching, true);
  assert.equal(ai.count, 9);
  assert.equal(ai.fold.length, rows.length, "no row unmounted");
  assert.ok(ai.fold.every((c) => c === "" || c === "r-out"), "no r-more while searching");
  assert.deepEqual(rows.filter((_, i) => ai.fold[i] === "").map((r) => r.netuid), ids("ai"));
  // a match past the top 10 shows too (Reliquary-like: rank 41 here)
  const deep = rows[40];
  const one = screenerFold(rows, deep.name);
  assert.equal(one.fold[40], "");
  // no match: every row set aside, count 0
  const none = screenerFold(rows, "zqxw");
  assert.deepEqual([none.searching, none.count], [true, 0]);
  assert.ok(none.fold.every((c) => c === "r-out"));
  // a new sort: the search's rows follow the new order
  const byD1 = sortItems(fx.items, "d1", "desc");
  const d1 = screenerFold(byD1, "ai");
  assert.deepEqual(byD1.filter((_, i) => d1.fold[i] === "").map((r) => r.netuid), findItems(byD1, "ai").map((r) => r.netuid));
  // an open detail is on screen only with its row (rowOnScreen: How to read this lists its costs only then)
  const top = rows[0].netuid;
  const late = rows[20].netuid;
  assert.equal(rowOnScreen(rows, plain.fold, top, false), true);
  assert.equal(rowOnScreen(rows, plain.fold, late, false), false, "behind a closed Show all");
  assert.equal(rowOnScreen(rows, plain.fold, late, true), true, "Show all open");
  assert.equal(rowOnScreen(rows, ai.fold, top, true), ai.fold[0] === "", "a search sets it aside");
  assert.equal(rowOnScreen(rows, plain.fold, null, true), false);
  assert.equal(rowOnScreen(rows, plain.fold, 99999, true), false);
  // the caption's words while searching (screen readers), none without a search
  assert.equal(findCaption(false, 132), "");
  assert.equal(findCaption(true, 3), ", 3 subnets match the search");
  assert.equal(findCaption(true, 1), ", 1 subnet matches the search");
  assert.equal(findCaption(true, 0), ", no subnet matches the search");
});

test("search: no match, an empty field and the screen reader's count", () => {
  assert.deepEqual(ids("zzzz"), []);
  assert.deepEqual(ids("SN999"), []);
  assert.equal(parseFind(""), null);
  assert.equal(parseFind("   "), null);
  // no query: the very same rows (the fold applies, not a search)
  assert.equal(findItems(rows, ""), rows);
  assert.equal(findItems(rows, " \t "), rows);
  assert.equal(findWords(0), "No subnet matches");
  assert.equal(findWords(1), "1 subnet matches");
  assert.equal(findWords(12), "12 subnets match");
  for (const t of [findWords(0), findWords(1), findWords(12), moreWords(false, 139), moreWords(true, 139), findCaption(true, 0), findCaption(true, 2)]) {
    assert.ok(!/[\u2013\u2014]/.test(t), `no en or em dash: ${t}`);
  }
});

test("the table: rows kept and memoized, the field labelled, typed search, no autocomplete, a live count", () => {
  const src = read("app/(swarm)/swarm/hub/_components/ScreenerTable.tsx");
  // the server and hydration render the field empty: the same markup on both; text typed before hydration is taken up
  assert.match(src, /const \[find, setFind\] = useState\(""\);/);
  assert.match(src, /useEffect\(\(\) => \{\s*const typed = findRef\.current\?\.value;\s*if \(typed\) setFind\(typed\);\s*\}, \[\]\);/);
  // the filter on a deferred copy; only the rows to be seen in the page, each with its fold class, memoized, and more of
  // them as the reader comes near their end (Dec 30, 2026)
  assert.match(src, /rowsDrawn\(sorted, fold, all, most, openId\)/);
  assert.match(src, /startTransition\(\(\) => setMost\(\(m\) => m \+ Math\.max\(SCR_STEP, need\)\)\)/);
  assert.match(src, /const query = useDeferredValue\(find\);/);
  assert.match(src, /const \{ searching, count, fold \} = useMemo\(\(\) => screenerFold\(sorted, query\), \[sorted, query\]\);/);
  assert.match(src, /\{drawnAt\.map\(\(i\) => \{[\s\S]*?<Row[\s\S]*?fold=\{fold\[i\]\}/);
  assert.match(src, /const Row = memo\(function Row\(/);
  assert.match(src, /<tr className=\{`\$\{fold\}\$\{open \? " scr-on" : ""\}`\.trim\(\) \|\| undefined\}>/);
  assert.match(src, /<tr className=\{`scr-dr\$\{fold \? ` \$\{fold\}` : ""\}`\}>/);
  assert.match(src, /span=\{open \? span : 0\}/);
  assert.match(src, /detail=\{open \? detail : null\}/);
  assert.match(src, /const toggleRow = useCallback\(/);
  // the fold's button: only with no search
  assert.match(src, /\{!searching && items\.length > SCR_FIRST \? \(/);
  assert.match(src, /\{moreWords\(all, items\.length\)\}/);
  assert.match(src, /aria-expanded=\{all\}/);
  // its own names (Dec 16, 2026 review): the quick subnet search in the sidebar and the top bar takes a subnet or a
  // wallet, so
  // this field is "Filter the screener" and its search landmark "Subnet screener" (no two fields or landmarks alike)
  assert.match(src, /<div className="scr-find" role="search" aria-label="Subnet screener">/);
  assert.match(src, /<label className="sr-only" htmlFor=\{findId\}>\s*Filter the screener\s*<\/label>/);
  for (const attr of ['type="search"', 'enterKeyHint="search"', 'autoComplete="off"', "id={findId}", 'role="search"']) assert.ok(src.includes(attr), attr);
  assert.match(src, /<span className="sr-only" role="status">\s*\{searching \? findWords\(count\) : ""\}\s*<\/span>/);
  // Escape clears; Enter closes the keyboard on touch screens only; the clear button shows for text, never for spaces,
  // and keeps the focus in the field (no blur on press)
  assert.match(src, /if \(e\.key === "Escape" && find\) \{\s*e\.preventDefault\(\);\s*setFind\(""\);/);
  assert.match(src, /e\.key === "Enter" && window\.matchMedia\("\(pointer: coarse\)"\)\.matches\) e\.currentTarget\.blur\(\)/);
  assert.match(src, /\{find\.trim\(\) \? \(\s*<button\s+type="button"\s+className="scr-clear"\s+aria-label="Clear search"\s+onMouseDown=\{\(e\) => e\.preventDefault\(\)\}/);
  assert.match(src, /\{searching && count === 0 \? <div className="scr-none">\{findWords\(0\)\}<\/div> : null\}/);
  // an open detail follows its row (drawn in the row, with its class) and its costs only while it is on screen
  assert.match(src, /const openSeen = rowOnScreen\(sorted, fold, openId, all\);/);
  assert.match(src, /openId === null \|\| !openSeen \? undefined/);
  assert.match(src, /\$\{findCaption\(searching, count\)\}`\}<\/caption>/);
  // the markup's order is the screen's: Sort by, the direction, the switch, then the search
  const at = (cls) => src.indexOf(`className="${cls}"`);
  assert.ok(at("scr-sort") < at("btn-out scr-dir") && at("btn-out scr-dir") < at("scr-unit") && at("scr-unit") < at("scr-find"));
});

test("the field's CSS: hidden without JavaScript like the fold's button, 16 px text or more, its own line on phones", () => {
  const css = read("app/(swarm)/swarm/hub/hub.css");
  assert.ok(css.includes("html:not([data-js]) .more-btn { display: none; }"));
  assert.ok(css.includes("html:not([data-js]) .scr-find { display: none; }"));
  // every rule in the hub's styles that can reach the field's input sets 16 px or more (iOS Safari zooms in under 16)
  const all = ["app/(swarm)/swarm/hub/hub.css", "app/(swarm)/swarm/hub/charts-bittensor.css", "app/globals.css"]
    .map((f) => {
      try {
        return read(f);
      } catch {
        return "";
      }
    })
    .join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  const reach = /(^|[\s,>~+(])(\.scr(-find|-tools)?\b[^{,]*\binput\b|input(\[type=["']?search["']?\])?\s*$)/;
  const sizes = [];
  for (const [, sel, body] of all.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!sel.split(",").some((one) => reach.test(one.trim()))) continue;
    for (const [, v] of body.matchAll(/font(?:-size)?:\s*([^;]+);/g)) {
      const px = v.match(/(\d+(?:\.\d+)?)px/);
      if (px) sizes.push([sel.trim(), Number(px[1])]);
    }
  }
  assert.ok(sizes.some(([sel]) => sel === ".scr-find input"), "the input's own size is read");
  for (const [sel, px] of sizes) assert.ok(px >= 16, `${sel}: ${px}px`);
  // under 1,024 px a full line after Sort by, the direction and the switch; from 1,024 px right of the switch; no CSS
  // order anywhere on the field, so Tab follows the screen
  assert.match(css, /\.scr-find \{\s*position: relative; display: flex; align-items: center; flex: 1 1 100%; min-width: 0; height: 44px;/);
  assert.match(css, /@media \(min-width: 1024px\) \{\s*\.scr-find \{ flex: 0 0 220px; height: 38px;/);
  assert.match(css, /html\[data-js\] \.scr-tools \{ position: absolute; z-index: 2; top: 9px; right: 56px; flex-wrap: nowrap;/);
  for (const [, body] of css.matchAll(/\.scr-(?:find|unit|sort)[^{]*\{([^}]*)\}/g)) assert.ok(!/\border:/.test(body), `no order: ${body}`);
  // a screener under 350 px (a 360 px phone): the select and the switch share one line, "Sort by" for screen readers
  assert.match(css, /@container scr \(max-width: 349px\) \{\s*\.scr-sort \{ flex: 1 1 0; min-width: 0; \}\s*\.scr-sort span \{ position: absolute; width: 1px; height: 1px;/);
  // a row a search sets aside is hidden; the rows a search shows keep the space under them
  assert.ok(css.includes(".scr .r-out { display: none; }"));
  assert.ok(css.includes(".scr.finding { padding-bottom: 20px; }"));
  // the same 20 px under the no-match line (finding is on for any search, rows or none; the line adds none below it)
  assert.match(read("app/(swarm)/swarm/hub/_components/ScreenerTable.tsx"), /\$\{searching \? " finding" : ""\}/);
  for (const [, body] of css.matchAll(/\.scr-none \{([^}]*)\}/g)) assert.match(body, /padding: 14px (?:20|16)px 0;/);
  // touch screens from 1,024 px: the search as tall as the switch beside it (52 px)
  assert.match(css, /@media \(min-width: 1024px\) and \(pointer: coarse\) \{\s*\.scr-find \{ flex-basis: 232px; height: 52px;/);
  // the browser's own clear icon is hidden: one clear button
  assert.match(css, /\.scr-find input::-webkit-search-cancel-button/);
  // never the brand gold in the control
  const block = css.slice(css.indexOf("/* the search (Dec 16, 2026)"), css.indexOf(".scr-none {"));
  assert.ok(block.length > 500);
  assert.ok(!/F5C542|swarm-gold/i.test(block), "no gold");
});

// ---------- the table, rendered on the server (as the prerendered page and hydration draw it)

/** ScreenerTable.tsx compiled with TypeScript and rendered with react-dom/server, with the real lib modules, Seg, Num,
 * ScreenerLogo and the unit's store; the live store, the detail and the cost store stubbed (no live data on the server). */
function table() {
  const require = createRequire(import.meta.url);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const libs = {
    "@/lib/hub/bittensorScreener": screener,
    "@/lib/hub/format": format,
    "@/lib/hub/live": live,
    "@/lib/hub/screener": screenerCells,
  };
  const load = (file, deps) => {
    const src = read(`app/(swarm)/swarm/hub/_components/${file}`);
    const { outputText } = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
    const mod = { exports: {} };
    const req = (s) => (s in deps ? deps[s] : s in libs ? libs[s] : require(s));
    new Function("require", "module", "exports", outputText)(req, mod, mod.exports);
    return mod.exports;
  };
  const Table = load("ScreenerTable.tsx", {
    "./charts/Seg": load("charts/Seg.tsx", {}),
    "./liveData": { useLiveChain: () => null, useLiveMids: () => null, useStill: () => null },
    "./Num": load("Num.tsx", {}),
    "./ScreenerLogo": load("ScreenerLogo.tsx", {}),
    "./SubnetDetail": { default: () => null },
    // the comparison on top of the table (Dec 28, 2026; its finder opens the subnet pages' own list) and the week's
    // candles, drawn once the row is on screen, so the server's rows hold none
    "./CompareBar": { __esModule: true, default: () => React.createElement("div", { className: "cmp" }) },
    "../../subnets/_components/Shape": { __esModule: true, default: () => null },
    "../../_member/back": load("../../_member/back.ts", {}),
    "./costStore": { setOpenCost: () => {} },
    // the quick search's store (Dec 16, 2026): the real one, so the table's wiring to it renders as on the server (it
    // reads the live store's newest chain read for the quick search, Dec 20, 2026: the real one too, empty here)
    "./quickFindStore": load("quickFindStore.ts", { "./liveStore": load("liveStore.ts", {}) }),
    "../../subnets/_components/unit": load("../../subnets/_components/unit.ts", {}),
  }).default;
  const items = fx.items.map((it) => ({
    priceTao: null, poolTao: null, emissionShare: null, emissionOn: true, started: true, h4: null, m1: null, vol24h: null,
    volCap: null, rootProp: null, flow1d: null, flow7d: null, ...it, logo: it.logo ? "0a1b2c3d" : null,
  }));
  const props = { items, block: fx.block, base: "/subnets", recent: null, monthAnchors: null, histAsOf: null, daily: null, taoUsd: null, hide: [] };
  return renderToStaticMarkup(React.createElement(Table, props));
}

test("the server's table: the 10 rows on screen, the rest made later behind Show all, the field empty, no clear button, a quiet count", () => {
  const html = table();
  assert.match(html, /^<div class="scr more" data-phone="d1" data-unit="tao"><div class="cmp"><\/div><div class="scr-tools">/, "the comparison, then the tools");
  const body = html.slice(html.indexOf("<tbody>"), html.indexOf("</tbody>"));
  const trs = [...body.matchAll(/<tr( class="([^"]*)")?>/g)].map((m) => m[2] ?? "");
  assert.deepEqual(trs, Array(SCR_FIRST).fill(""), "the top 10, and nothing the reader cannot see (Dec 30, 2026)");
  assert.ok(!html.includes("r-out") && !html.includes("finding") && !html.includes("scr-none"), "no search on the server");
  // the default order: market cap, high to low (the fixture's own order)
  const first = [...body.matchAll(/<span class="scr-sn"><span>SN(\d+)<\/span><\/span>/g)].map((m) => Number(m[1]));
  assert.deepEqual(first, rows.slice(0, SCR_FIRST).map((r) => r.netuid));
  // the field: labelled, typed search, empty, no clear button, an empty live region; after the switch
  const tools = html.slice(html.indexOf('<div class="scr-tools">'), html.indexOf('<div class="scr-wrap"'));
  const id = (tools.match(/<label class="sr-only" for="([^"]+)">Filter the screener<\/label>/) || [])[1];
  assert.ok(id, "a label for the field");
  assert.match(tools, new RegExp(`<input id="${id.replace(/[^\w]/g, "\\$&")}" type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck="false" maxLength="40" placeholder="Search name or SN" value=""/>`));
  assert.ok(!tools.includes("scr-clear"), "no clear button for an empty field");
  assert.ok(tools.includes('<span class="sr-only" role="status"></span>'));
  assert.ok(tools.indexOf('class="scr-unit"') < tools.indexOf('class="scr-find"'), "the switch, then the search");
  assert.match(html, /<button type="button" class="btn-out more-btn" aria-expanded="false">Show all 132 subnets<\/button><\/div>$/);
  assert.match(html, /<caption class="sr-only">Bittensor subnets, sorted by Market cap, high to low<\/caption>/);
  assert.ok(!/[\u2013\u2014]/.test(html), "no en or em dash");
});

test("only the rows to be seen are in the page, more of them as the reader goes on, and the open one always (Dec 30, 2026)", () => {
  const plain = screenerFold(rows, "").fold;
  const upTo = (n) => Array.from({ length: n }, (_, i) => i);
  assert.deepEqual(rowsDrawn(rows, plain, false, SCR_STEP, null), { at: upTo(SCR_FIRST), left: 0 }, "folded: the top 10, and nothing to come");
  assert.deepEqual(rowsDrawn(rows, plain, true, SCR_STEP, null), { at: upTo(SCR_STEP), left: rows.length - SCR_STEP });
  assert.deepEqual(rowsDrawn(rows, plain, true, 9999, null), { at: upTo(rows.length), left: 0 });
  // details open far down: every row down to it; set aside by the fold or a search: it alone, hidden by its class
  assert.deepEqual(rowsDrawn(rows, plain, true, SCR_STEP, rows[60].netuid), { at: upTo(61), left: rows.length - 61 });
  assert.deepEqual(rowsDrawn(rows, plain, false, SCR_STEP, rows[60].netuid), { at: [...upTo(SCR_FIRST), 60], left: 0 });
  assert.equal(plain[60], "r-more");
  const ai = screenerFold(rows, "ai").fold;
  const hits = ai.flatMap((c, i) => (c === "" ? [i] : []));
  assert.deepEqual(rowsDrawn(rows, ai, true, 9999, null), { at: hits, left: 0 });
  assert.deepEqual(rowsDrawn(rows, ai, false, 1, null), { at: hits.slice(0, 1), left: hits.length - 1 });
  assert.deepEqual(rowsDrawn(rows, plain, true, 9999, 99999).left, 0, "a subnet that is not listed");
});
