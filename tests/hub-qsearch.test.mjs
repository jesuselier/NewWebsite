// The quick subnet search, Dec 16, 2026 (Jesus, with a reference screenshot of a subnet list's "/" search field: "is
// there a way we can like how a tab on the top so i can just search subnets really fast if I need to or on the side
// that takes me to the subnet screener"): the sidebar's field from 1,024 px, the top bar's search button and its sheet
// below, "/" from anywhere (app/(swarm)/swarm/hub/_components/QuickFind.tsx, quickFindStore.ts, ScreenerTable.tsx,
// app/(swarm)/swarm/hub/quick-find.css). Fixture: the Subnet heatmap's 132 items of Dec 4, 2026 (real names: Targon
// SN4 rank 3, 404-GEN SN17, hoτfloaτ SN29, lium.io SN51, Tag101 SN101, TAOstatus SN104).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import * as screener from "../lib/hub/bittensorScreener.ts";
import * as format from "../lib/hub/format.ts";
import * as screenerCells from "../lib/hub/screener.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const DIR = "app/(swarm)/swarm/hub/_components/";
const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const libs = { "@/lib/hub/bittensorScreener": screener, "@/lib/hub/format": format, "@/lib/hub/screener": screenerCells };

/** A component file compiled with TypeScript, its imports from `deps`, the hub's pure modules, or node_modules. */
function load(file, deps = {}) {
  const src = read(`${DIR}${file}`);
  const { outputText } = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
  const mod = { exports: {} };
  const req = (s) => (s in deps ? deps[s] : s in libs ? libs[s] : s.endsWith(".css") ? {} : require(s));
  new Function("require", "module", "exports", outputText)(req, mod, mod.exports);
  return mod.exports;
}

const store = load("quickFindStore.ts");
const { QUICK_MAX, isSlashKey, onQuickGo, parseQuick, publishQuickRows, quickGo, quickKey, quickMatches, typingIn } = store;
const fx = JSON.parse(read("tests/fixtures/hub/bt-heatmap-items-2026-12-04.json"));
const rows = fx.items.map((it) => ({ priceTao: null, ...it }));
const ids = (raw, list = rows) => quickMatches(list, raw).map((r) => r.netuid);

test("matching: a subnet number in any of its forms comes first", () => {
  for (const raw of ["64", "sn64", "SN64", "SN 64", "sn-64", "Sn.64", "#64", "# 64", "subnet 64", "Subnet64", "SN 064", "  64 ", "６４"]) {
    const got = ids(raw);
    assert.equal(got[0], 64, JSON.stringify(raw));
  }
  // a prefixed number names that subnet only (never a name, never SN164 or SN6)
  for (const raw of ["sn64", "SN 64", "sn-64", "#64", "subnet 64"]) assert.deepEqual(ids(raw), [64], raw);
  const made = [{ netuid: 164, name: "Alpha", rank: 1 }, { netuid: 64, name: "Beta", rank: 9 }, { netuid: 6, name: "Model 64", rank: 2 }, { netuid: 7, name: "64 Labs", rank: 50 }];
  assert.deepEqual(ids("sn6", made), [6]);
  assert.deepEqual(ids("sn64", made), [64]);
  // a bare number: the subnet first, then the names that start with it, then the names that contain it
  assert.deepEqual(ids("64", made), [64, 7, 6]);
  assert.deepEqual(parseQuick("64"), { key: "64", netuid: 64, inName: true });
  assert.deepEqual(parseQuick("#64"), { key: "64", netuid: 64, inName: false });
  assert.deepEqual(parseQuick("SN 64"), { key: "sn64", netuid: 64, inName: false });
  // no such subnet: nothing by number
  assert.deepEqual(ids("SN999"), []);
});

test("matching: names, case aside, spaces and punctuation ignored, starts before contains, each by market cap", () => {
  assert.deepEqual(ids("chu").slice(0, 1), ids("Chutes").slice(0, 1));
  assert.ok(ids("CHUTES").includes(64));
  assert.deepEqual(ids("targon"), [4]);
  assert.deepEqual(ids("TARGON"), [4]);
  // punctuation and spaces never matter, in the query or in the name
  for (const raw of ["404-gen", "404gen", "404 gen", "404_GEN"]) assert.equal(ids(raw)[0], 17, raw);
  for (const raw of ["lium.io", "liumio", "lium io", "LIUM"]) assert.deepEqual(ids(raw), [51], raw);
  assert.deepEqual(ids("data universe"), [13]);
  assert.deepEqual(ids("datauniverse"), [13]);
  assert.equal(quickKey("  Data Universe! "), "datauniverse");
  // τ read as t, accents and full-width forms plain
  for (const raw of ["hotfloat", "HOTFLOAT", "hoτ", "floaτ"]) assert.deepEqual(ids(raw), [29], raw);
  assert.equal(quickKey("Café"), "cafe");
  // "ta": names that start with it first (by market cap: Targon 3, TAOstatus 48, Tag101 79), then names that contain it
  const ta = quickMatches(rows, "ta");
  assert.deepEqual(ta.slice(0, 3).map((r) => r.netuid), [4, 104, 101]);
  const at = (r) => quickKey(r.name).indexOf("ta");
  assert.ok(ta.slice(3).every((r) => at(r) > 0), "the rest contain it");
  const ranks = ta.slice(3).map((r) => r.rank);
  assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), "contains, by market cap");
  // a subnet without a rank goes last in its group
  const norank = [{ netuid: 2, name: "Tango", rank: null }, { netuid: 3, name: "Tauon", rank: 7 }];
  assert.deepEqual(ids("ta", norank), [3, 2]);
});

test("matching: at most 8, nothing for an empty or punctuation-only query, 'sn' alone is name text", () => {
  assert.equal(QUICK_MAX, 8);
  assert.equal(quickMatches(rows, "a").length, 8);
  assert.equal(quickMatches(rows, "e").length, 8);
  assert.equal(quickMatches(rows, "a", 3).length, 3);
  for (const raw of ["", "   ", "#", "-", " . "]) {
    assert.deepEqual(quickMatches(rows, raw), [], JSON.stringify(raw));
    assert.equal(parseQuick(raw), null, JSON.stringify(raw));
  }
  assert.deepEqual(parseQuick("sn"), { key: "sn", netuid: null, inName: true });
  assert.deepEqual(ids("sn", [{ netuid: 1, name: "Snowfall", rank: 5 }, { netuid: 2, name: "Other", rank: 1 }]), [1]);
  assert.deepEqual(ids("zqxw"), []);
  // every row is kept as given (the screener's own objects, nothing copied)
  const one = quickMatches(rows, "targon")[0];
  assert.equal(one, rows.find((r) => r.netuid === 4));
});

test("the / shortcut: only a bare / outside text fields", () => {
  const key = (o) => ({ key: "/", ctrlKey: false, altKey: false, metaKey: false, isComposing: false, defaultPrevented: false, target: { tagName: "BODY" }, ...o });
  assert.equal(isSlashKey(key({})), true);
  assert.equal(isSlashKey(key({ target: { tagName: "BUTTON" } })), true);
  assert.equal(isSlashKey(key({ target: { tagName: "A" } })), true);
  assert.equal(isSlashKey(key({ target: { tagName: "INPUT", type: "checkbox" } })), true);
  assert.equal(isSlashKey(key({ target: null })), true);
  // Shift is allowed (some keyboards need it for "/"); Ctrl, Alt and Meta are not
  assert.equal(isSlashKey(key({ shiftKey: true })), true);
  for (const m of ["ctrlKey", "altKey", "metaKey"]) assert.equal(isSlashKey(key({ [m]: true })), false, m);
  // not another key, not mid-composition, not a key the page already handled
  assert.equal(isSlashKey(key({ key: "?" })), false);
  assert.equal(isSlashKey(key({ isComposing: true })), false);
  assert.equal(isSlashKey(key({ defaultPrevented: true })), false);
  // never while typing
  for (const target of [{ tagName: "INPUT" }, { tagName: "INPUT", type: "search" }, { tagName: "INPUT", type: "number" }, { tagName: "TEXTAREA" }, { tagName: "SELECT" }, { tagName: "DIV", isContentEditable: true }]) {
    assert.equal(isSlashKey(key({ target })), false, JSON.stringify(target));
    assert.equal(typingIn(target), true, JSON.stringify(target));
  }
  assert.equal(typingIn({ tagName: "DIV", isContentEditable: false }), false);
  assert.equal(typingIn(undefined), false);
});

test("the store: choices reach the screener only while it listens; rows are handed over, never copied", () => {
  const got = [];
  assert.equal(quickGo({ netuid: 64, text: "" }), false, "no screener: the search scrolls to the panel itself");
  const off = onQuickGo((g) => got.push(g));
  assert.equal(quickGo({ netuid: 64, text: "" }), true);
  assert.equal(quickGo({ netuid: null, text: "chu" }), true);
  off();
  assert.equal(quickGo({ netuid: 4, text: "" }), false);
  assert.deepEqual(got, [{ netuid: 64, text: "" }, { netuid: null, text: "chu" }]);
  // publishing the same array again tells nobody; the store holds the screener's array itself
  publishQuickRows(rows);
  publishQuickRows(rows);
  publishQuickRows([]);
});

test("the screener's wiring: its live rows to the store, choices back, the row shown, opened, landed and marked", () => {
  const src = read(`${DIR}ScreenerTable.tsx`);
  assert.match(src, /import \{ landOn, markRow, onQuickGo, publishQuickRows, type QuickGo \} from "\.\/quickFindStore";/);
  // the same live array the table draws, on each change (an effect: never per key press of the quick search)
  assert.match(src, /useEffect\(\(\) => publishQuickRows\(items\), \[items\]\);/);
  assert.match(src, /useEffect\(\(\) => \(\) => publishQuickRows\(\[\]\), \[\]\);/);
  // a subnet not on screen: the screener's own search set to it (a row past the top 10 shows); its detail opened
  assert.match(src, /if \(!rowOnScreen\(now\.sorted, now\.fold, go\.netuid, now\.all\)\) setFind\(`SN\$\{go\.netuid\}`\);\s*setOpenId\(go\.netuid\);/);
  // "Open the screener": the screener's search set to the text, if any (its 40 characters)
  assert.match(src, /if \(go\.text\) setFind\(go\.text\.slice\(0, 40\)\);/);
  // landing waits for the deferred search, then scrolls under the top bar, focuses the row's button and marks it
  assert.match(src, /if \(!go \|\| !table \|\| query !== find\) return;/);
  assert.match(src, /landOn\(tr\);\s*btn\.focus\(\{ preventScroll: true \}\);\s*markRow\(tr\);/);
  assert.match(src, /scrollIntoView\(\{ behavior: "instant", block: "start" \}\)/);
  // the address never changes
  assert.ok(!/history\.(?:push|replace)State|location\.hash\s*=/.test(src.replace(/\/\/.*$/gm, "")));
  const st = read(`${DIR}quickFindStore.ts`);
  assert.match(st, /window\.scrollTo\(\{ top: Math\.max\(0, Math\.round\(top\)\), behavior: "instant" \}\);/);
  assert.match(st, /matchMedia\("\(max-width: 1023px\)"\)/, "the top bar's height counted under 1,024 px");
  assert.ok(!/fetch\(|localStorage|sessionStorage|history\.|location\.(?:hash|search)\s*=/.test(st), "no request, no storage, no address change");
});

test("the search: results only while open, from the store, nothing fetched or stored, the ARIA combobox", () => {
  const src = read(`${DIR}QuickFind.tsx`);
  assert.match(src, /^"use client";/);
  // the rows are followed only while the results show; the matching runs on them, never on a list of its own
  assert.match(src, /const rows = useQuickRows\(where !== null\);/);
  assert.match(src, /quickMatches\(rows, text\)/);
  assert.ok(!/fetch\(|localStorage|sessionStorage|history\.|location\.(?:hash|search)\s*=|useSearchParams|searchParams/.test(src), "no request, no storage, no address change");
  // the sheet opens and its field takes the focus in the tap's own handler
  assert.match(src, /el\.showPopover\(\);[\s\S]{0,200}input\.focus\(\{ preventScroll: true \}\);/);
  assert.match(src, /onClick=\{\(e: MouseEvent<HTMLAnchorElement>\) => \{\s*if \(openSheet\(\)\) e\.preventDefault\(\);/);
  // "/" from anywhere, through the tested rule
  assert.match(src, /if \(!isSlashKey\(e\)\) return;/);
  // the combobox pattern on both fields
  for (const a of ['role="combobox"', 'aria-autocomplete="list"', 'role="listbox"', 'role="option"', "aria-activedescendant=", "aria-selected=", 'role="status"', 'aria-keyshortcuts="/"']) assert.ok(src.includes(a), a);
  assert.equal(src.match(/role="combobox"/g).length, 2);
  // labels and numbers only
  for (const t of ["Open the screener", "No subnet matches", "Search subnets", "Close search"]) assert.ok(src.includes(t), t);
  assert.ok(!/[\u2013\u2014]/.test(src));
});

test("the server's markup: a field and links that work without JavaScript, no subnet in it, nothing open", () => {
  const QuickFind = load("QuickFind.tsx", { "./quickFindStore": store, "./ScreenerLogo": load("ScreenerLogo.tsx") }).default;
  publishQuickRows(rows);
  const html = renderToStaticMarkup(React.createElement(QuickFind));
  publishQuickRows([]);
  // the sidebar field: a labelled combobox, collapsed, empty, with the "/" hint
  const id = (html.match(/<label class="sr-only" for="([^"]+)">Search subnets<\/label><input id="\1" type="search" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-keyshortcuts="\/"/) || [])[1];
  assert.ok(id, "the field");
  assert.match(html, /placeholder="Search subnets" value=""\/><kbd class="qf-kbd" aria-hidden="true">\/<\/kbd><\/div>/);
  // without JavaScript (and before the page runs): plain links to the screener, never dead controls
  assert.ok(html.includes('<a class="qf-link" href="#screener">Search subnets</a>'));
  assert.match(html, /<a class="qf-btn" href="#screener" aria-label="Search subnets" aria-keyshortcuts="\/"><\/a>/);
  assert.ok(!/role="button"/.test(html), "a link until the page runs");
  // the sheet: a closed auto popover with its field and close button, no results
  assert.match(html, /<div id="[^"]+" class="qf-sheet" popover="auto" role="dialog" aria-label="Search subnets">/);
  assert.ok(html.includes('<button type="button" class="qf-x" aria-label="Close search"></button>'));
  assert.ok(!/role="listbox"|role="option"|qf-drop|qf-res/.test(html), "no results on the server");
  // not one subnet in the markup (the rows stay in the screener's own props)
  assert.ok(!/SN\d|Targon|Chutes|qf-opt/.test(html), "no subnet list");
  assert.ok(html.endsWith('<span class="sr-only" role="status"></span>'));
  assert.ok(!/[\u2013\u2014]/.test(html));
  assert.ok(html.length < 1400, `${html.length} B of markup`);
});

test("the sidebar: the search right after the logo, before the sections", () => {
  const side = read(`${DIR}Sidebar.tsx`);
  assert.match(side, /import QuickFind from "\.\/QuickFind";/);
  assert.match(side, /<\/a>\s*<QuickFind \/>\s*<nav className="side-nav"/);
});

test("the styles: no gold, 16 px fields, 44 px targets on phones, the top bar's height kept, reduced motion", () => {
  const css = read("app/(swarm)/swarm/hub/quick-find.css");
  const code = css.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/--swarm-gold|#F5C542|#D99A1E|#FFF7CF/i.test(code), "no gold");
  assert.ok(!/--swarm-gold|#F5C542|#D99A1E/i.test(read(`${DIR}QuickFind.tsx`)), "no gold");
  assert.ok(!/box-shadow/.test(code), "no shadows");
  assert.ok(!/[\u2013\u2014]/.test(css));
  // every rule that styles a text field's font sets 16 px or more (iOS Safari zooms in under 16)
  const sizes = [];
  for (const [, sel, body] of code.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/input(?![\w-])(?!::)/.test(sel)) continue;
    for (const [, v] of body.matchAll(/font(?:-size)?:\s*([^;]+);/g)) {
      const px = v.match(/(\d+(?:\.\d+)?)px/);
      if (px) sizes.push([sel.trim(), Number(px[1])]);
    }
  }
  assert.ok(sizes.length >= 2, JSON.stringify(sizes));
  for (const [sel, px] of sizes) assert.ok(px >= 16, `${sel}: ${px}px`);
  // the button, the close button and the sheet's field: 44 px; result rows 52 px under 1,024 px
  assert.match(code, /\.qf-btn \{\s*display: inline-flex; flex: none; align-items: center; justify-content: center; width: 44px; height: 44px;/);
  assert.match(code, /\.qf-x \{\s*position: relative; flex: none; width: 44px; height: 44px;/);
  assert.match(code, /\.qf-opt \{ min-height: 52px;/);
  // the sheet only shows while open (the browser's display: none for a closed popover is never overridden)
  assert.ok(!/\.qf-sheet \{[^}]*display:/.test(code));
  assert.match(code, /\.qf-sheet:popover-open \{ display: flex;/);
  // the field shows with JavaScript, its link without; neither changes the top bar (the field is hidden under 1,024 px)
  assert.match(code, /html\[data-js\] \.qf-field, html:not\(\[data-js\]\) \.qf-link \{ display: flex; \}/);
  // the landed row's mark: an animation only without reduced motion
  assert.match(code, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.scr \.scr-wrap \.scr-x tbody tr\[data-hit\] > \* \{ animation: qf-hit/);
  // the component imports its own styles
  assert.match(read(`${DIR}QuickFind.tsx`), /import "\.\.\/quick-find\.css";/);
});

test("built page: the search adds no subnet list to the HTML or the RSC payload, and the hub stays static", (t) => {
  const dir = new URL("../.next/server/app/swarm/", import.meta.url);
  if (!existsSync(new URL("hub.rsc", dir))) {
    t.skip("no build output (.next/server/app/swarm/hub.rsc): run npm run build first");
    return;
  }
  const rsc = readFileSync(new URL("hub.rsc", dir), "utf8");
  const html = readFileSync(new URL("hub.html", dir), "utf8");
  // in the payload the search is one client reference with no props, right after the logo
  const m = rsc.match(/"className":"side-logo"[^\]]*\]\}\],\["\$","\$L([0-9a-f]+)",null,(\{[^}]*\})\]/);
  assert.ok(m, "the search after the logo");
  assert.equal(m[2], "{}", "no props: no rows");
  assert.match(rsc, new RegExp(`(^|\\n)${m[1]}:I\\[`), "its client reference");
  // the sidebar's HTML holds no subnet
  const side = html.slice(html.indexOf('<header class="side">'), html.indexOf("</header>", html.indexOf('<header class="side">')));
  assert.ok(side.includes('class="qf-field"') && side.includes('class="qf-sheet"'));
  assert.ok(!/SN\d|qf-opt|role="option"/.test(side), "no subnet in the sidebar");
  assert.ok(side.length < 6000, `${side.length} B`);
  // still static ISR at 600 s
  const manifest = JSON.parse(readFileSync(new URL("../../../prerender-manifest.json", dir), "utf8"));
  assert.equal(manifest.routes["/swarm/hub"].initialRevalidateSeconds, 600);
});
