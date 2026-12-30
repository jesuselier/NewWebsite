// The quick subnet search, Dec 16, 2026 (Jesus, with a reference screenshot of a subnet list's "/" search field: "is
// there a way we can like how a tab on the top so i can just search subnets really fast if I need to or on the side
// that takes me to the subnet screener"): the sidebar's field from 1,024 px, the top bar's search button and its sheet
// below, "/" from anywhere (app/(swarm)/swarm/hub/_components/QuickFind.tsx, quickFindStore.ts, ScreenerTable.tsx,
// app/(swarm)/swarm/hub/quick-find.css). Fixture: the Subnet heatmap's 132 items of Dec 4, 2026 (real names: Targon
// SN4 rank 3, 404-GEN SN17, hoτfloaτ SN29, lium.io SN51, Tag101 SN101, TAOstatus SN104).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import * as screener from "../lib/hub/bittensorScreener.ts";
import * as format from "../lib/hub/format.ts";
import * as screenerCells from "../lib/hub/screener.ts";
import * as walletLook from "../lib/hub/walletLook.ts";
import { NO_HUB, builtHub } from "./built-hub.mjs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const DIR = "app/(swarm)/swarm/hub/_components/";
const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const libs = { "@/lib/hub/bittensorScreener": screener, "@/lib/hub/format": format, "@/lib/hub/screener": screenerCells, "@/lib/hub/walletLook": walletLook, "../../_member/walletAsk": { WalletLook: () => null, warmLook: () => {} } };

/** A component file compiled with TypeScript, its imports from `deps`, the hub's pure modules, or node_modules. */
function load(file, deps = {}) {
  const src = read(`${DIR}${file}`);
  const { outputText } = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
  const mod = { exports: {} };
  const req = (s) => (s in deps ? deps[s] : s in libs ? libs[s] : s.endsWith(".css") ? {} : require(s));
  new Function("require", "module", "exports", outputText)(req, mod, mod.exports);
  return mod.exports;
}

// the live store (liveStore.ts): the quick search reads the newest chain read from it (Dec 20, 2026)
const liveStore = load("liveStore.ts");
const store = load("quickFindStore.ts", { "./liveStore": liveStore });
const { LAND_DETAIL, LAND_ROOM, QUICK_MAX, goFind, isSlashKey, landPlan, onQuickGo, parseQuick, publishQuickRows, quickGo, quickKey, quickMatches, quickRowsNow, quickStep, subscribeRows, typingIn } = store;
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
  assert.deepEqual(parseQuick("64"), { text: "64", key: "64", netuid: 64, inName: true });
  assert.deepEqual(parseQuick("#64"), { text: "#64", key: "64", netuid: 64, inName: false });
  assert.deepEqual(parseQuick("SN 64"), { text: "sn 64", key: "sn64", netuid: 64, inName: false });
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
  // with spaces and punctuation set aside a match starts where a word starts: "tar" never finds agent-arena (SN59)
  // through "agen-t ar-ena", nor "ai" Terza Inference (SN103)
  assert.deepEqual(ids("tar"), [4]);
  assert.ok(!quickMatches(rows, "ai", 999).some((r) => r.netuid === 103));
  assert.deepEqual(ids("arena"), [59]);
});

test("agreement: the screener's own search, given the quick search's text, shows the same subnets (Open the screener)", () => {
  // Dec 16, 2026 review: "lium io", "404gen" and "datauniverse" listed a subnet here but left the screener empty
  const asked = new Set(["lium io", "liumio", "404gen", "404 gen", "datauniverse", "data universe", "hotfloat", "chu", "ta", "tar", "ai", "a", "e", "64", "sn64", "sn-64", "#64", "4", "  Ta "]);
  for (const r of rows) {
    const f = screener.findFold(r.name);
    for (let n = 1; n <= Math.min(5, f.length); n++) asked.add(f.slice(0, n));
    asked.add(f);
    asked.add(quickKey(r.name));
    asked.add(f.replace(/[^\p{L}\p{N}]+/gu, " "));
    for (const w of f.split(/[^\p{L}\p{N}]+/u).filter(Boolean)) asked.add(w.slice(0, 3));
    asked.add(`sn${r.netuid}`);
    asked.add(String(r.netuid));
  }
  let checked = 0;
  for (const q of asked) {
    if (!screener.parseFind(q) || !parseQuick(q)) continue;
    const here = quickMatches(rows, q, 999).map((r) => r.netuid).sort((a, b) => a - b);
    const there = screener.findItems(rows, q).map((r) => r.netuid).sort((a, b) => a - b);
    assert.deepEqual(here, there, JSON.stringify(q));
    checked++;
  }
  assert.ok(checked > 400, `${checked} queries`);
  for (const [q, n] of [["lium io", 51], ["404gen", 17], ["datauniverse", 13]]) assert.deepEqual(screener.findItems(rows, q).map((r) => r.netuid), [n], q);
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
  assert.deepEqual(parseQuick("sn"), { text: "sn", key: "sn", netuid: null, inName: true });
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

test("the store: the screener's own array, each new one told once; choices reach the screener only while it listens", () => {
  let told = 0;
  const off = subscribeRows(() => told++);
  publishQuickRows(rows);
  assert.equal(quickRowsNow(), rows, "the screener's array itself, never a copy");
  assert.equal(told, 1);
  publishQuickRows(rows);
  assert.equal(told, 1, "the same array again tells nobody");
  const few = rows.slice(0, 3);
  publishQuickRows(few);
  assert.equal(told, 2);
  assert.equal(quickRowsNow(), few);
  off();
  publishQuickRows([]);
  assert.equal(told, 2, "no longer told once unsubscribed");
  assert.deepEqual(quickRowsNow(), []);
  // choices
  const got = [];
  assert.equal(quickGo({ netuid: 64, text: "" }), false, "no screener: the search scrolls to the panel itself");
  const stop = onQuickGo((g) => got.push(g));
  assert.equal(quickGo({ netuid: 64, text: "", pointer: true }), true);
  assert.equal(quickGo({ netuid: null, text: "chu", pointer: false }), true);
  stop();
  assert.equal(quickGo({ netuid: 4, text: "" }), false);
  assert.deepEqual(got, [{ netuid: 64, text: "", pointer: true }, { netuid: null, text: "chu", pointer: false }]);
});

test("the screener's search after a choice (goFind): shows the row, clears a filter in the way, never sticks", () => {
  // the fixture is in market cap order, the table's default: the first 10 on screen, the rest behind Show all
  const now = (find = "", all = false) => ({ rows, find, all });
  const top = rows[2].netuid;
  const far = rows[40].netuid;
  // a subnet on screen as the table stands: nothing changes
  assert.equal(goFind({ netuid: top, text: "" }, now(), null), null);
  assert.equal(goFind({ netuid: far, text: "" }, now("", true), null), null, "Show all open");
  assert.equal(goFind({ netuid: top, text: "" }, now(rows[2].name.slice(0, 3)), null), null, "the reader's filter shows it");
  assert.equal(goFind({ netuid: far, text: "" }, now(`SN${far}`), `SN${far}`), null, "the same choice again");
  // past the top 10: the screener's search set to it
  assert.equal(goFind({ netuid: far, text: "" }, now(), null), `SN${far}`);
  assert.equal(goFind({ netuid: far, text: "" }, now("zzz"), null), `SN${far}`);
  // a filter that hides a row in the top 10 (left by an earlier choice, or typed): cleared, the normal list back
  assert.equal(goFind({ netuid: top, text: "" }, now(`SN${far}`), `SN${far}`), "");
  assert.equal(goFind({ netuid: top, text: "" }, now("lium"), null), "");
  // "Open the screener" with text: that text, 40 characters at most
  assert.equal(goFind({ netuid: null, text: "chu" }, now(), null), "chu");
  assert.equal(goFind({ netuid: null, text: "x".repeat(50) }, now(), null), "x".repeat(40));
  // with nothing typed: a filter this search left is cleared, the reader's own is kept, no filter stays none
  assert.equal(goFind({ netuid: null, text: "" }, now(`SN${far}`), `SN${far}`), "");
  assert.equal(goFind({ netuid: null, text: "" }, now("chu"), "chu"), "");
  assert.equal(goFind({ netuid: null, text: "" }, now("lium"), null), null);
  assert.equal(goFind({ netuid: null, text: "" }, now("lium"), "chu"), null);
  assert.equal(goFind({ netuid: null, text: "" }, now(""), null), null);
});

test("the combobox's keys (quickStep): arrows that open and wrap, Enter, Escape, nothing during a composition", () => {
  const k = (key, o = {}) => ({ key, ...o });
  // closed: an arrow opens the results on the first row; Enter is the field's own
  assert.deepEqual(quickStep(k("ArrowDown"), false, 0, 3), { do: "open" });
  assert.deepEqual(quickStep(k("ArrowUp"), false, 2, 3), { do: "open" });
  assert.equal(quickStep(k("Enter"), false, 0, 3), null);
  // open with 3 subnets (rows 0 to 2, "Open the screener" row 3): down and up, wrapping both ways
  assert.deepEqual(quickStep(k("ArrowDown"), true, 0, 3), { do: "move", to: 1 });
  assert.deepEqual(quickStep(k("ArrowDown"), true, 3, 3), { do: "move", to: 0 });
  assert.deepEqual(quickStep(k("ArrowUp"), true, 0, 3), { do: "move", to: 3 });
  assert.deepEqual(quickStep(k("ArrowUp"), true, 2, 3), { do: "move", to: 1 });
  assert.deepEqual(quickStep(k("ArrowDown"), true, 0, 0), { do: "move", to: 0 }, "Open the screener alone");
  // Enter takes the highlighted row (never past the last); Escape clears and closes
  assert.deepEqual(quickStep(k("Enter"), true, 2, 3), { do: "pick", at: 2 });
  assert.deepEqual(quickStep(k("Enter"), true, 9, 3), { do: "pick", at: 3 });
  assert.deepEqual(quickStep(k("Escape"), true, 1, 3), { do: "close" });
  assert.deepEqual(quickStep(k("Escape"), false, 0, 0), { do: "close" });
  // other keys are the field's; an IME composition's Enter or Escape is the composition's
  for (const key of ["a", "/", "Tab", " "]) assert.equal(quickStep(k(key), true, 0, 3), null, key);
  for (const key of ["Enter", "Escape", "ArrowDown", "ArrowUp"]) {
    assert.equal(quickStep(k(key, { isComposing: true }), true, 0, 3), null, key);
    assert.equal(quickStep(k(key, { keyCode: 229 }), true, 0, 3), null, key);
  }
});

test("landing (landPlan): the panel's head with the row when both fit, else the row 12 px under the sticky bars", () => {
  assert.equal(LAND_ROOM, 12);
  assert.equal(LAND_DETAIL, 160);
  // 1,440 x 900: the panel 2,000 px down the window, the row 87 px into it; the panel lands at its 56 px margin, so its
  // title, the screener's search and the column labels show with the row
  const desk = { scrollY: 1000, vh: 900, panelTop: 2000, margin: 56, rowTop: 2087, rowH: 49, detailH: 460, cover: 44 };
  assert.equal(landPlan(desk), 1000 + 2000 - 56);
  // a row far down the panel: it lands 12 px under the Bittensor tabs (44 px), never flush
  assert.equal(landPlan({ ...desk, rowTop: 2900 }), 1000 + 2900 - 44 - 12);
  // a phone, 440 x 956: the top bar and the tabs are 100 px; the panel's margin 112
  const phone = { scrollY: 0, vh: 956, panelTop: 3000, margin: 112, rowTop: 3170, rowH: 52, detailH: 700, cover: 100 };
  assert.equal(landPlan(phone), 3000 - 112);
  // the edge: the row and 160 px of its detail end 16 px above the window's bottom
  const edge = { ...phone, rowTop: 3000 - 112 + (956 - 16 - 52 - 160) };
  assert.equal(landPlan(edge), 3000 - 112);
  assert.equal(landPlan({ ...edge, rowTop: edge.rowTop + 1 }), edge.rowTop + 1 - 100 - 12);
  // a short detail needs only its own height
  assert.equal(landPlan({ ...edge, rowTop: edge.rowTop + 100, detailH: 60 }), 3000 - 112);
  // never above the page's top
  assert.equal(landPlan({ ...phone, scrollY: 0, panelTop: 50, rowTop: 2000 }), 2000 - 112);
  assert.equal(landPlan({ ...phone, scrollY: 0, panelTop: 50, rowTop: 60 }), 0);
});

test("the screener's wiring: its live rows to the store, choices back, the row shown, opened, landed and marked", () => {
  const src = read(`${DIR}ScreenerTable.tsx`);
  assert.match(src, /import \{ goFind, landRow, markRow, onQuickGo, publishQuickRows, type QuickGo \} from "\.\/quickFindStore";/);
  // the same live array the table draws, on each change (an effect: never per key press of the quick search), with the
  // chain read it is at and the table's own derivation for a newer read (Dec 20, 2026: the panel keeps its last read
  // far from the screen while the quick search stays live)
  assert.match(src, /useEffect\(\(\) => publishQuickRows\(items, bt, rowsAt, rate\), \[items, bt, rowsAt, rate\]\);/);
  assert.match(src, /const items = useMemo\(\(\) => rowsAt\(bt\), \[rowsAt, bt\]\);/);
  assert.match(src, /const at = liveRanks\(liveScreenerItems\(served, block, now, anchorTs\)\);\s*return rate === null \? at : inDollars\(at, rate, then, liveHour\(block, now, anchorTs\)\);/);
  assert.match(src, /useEffect\(\(\) => \(\) => publishQuickRows\(\[\]\), \[\]\);/);
  // a choice: the screener's search as goFind says, from the table as drawn and the text the quick search last set
  assert.match(src, /drawn\.current = \{ rows: sorted, find, all \};/);
  assert.match(src, /const next = goFind\(go, drawn\.current, quickSet\.current\);\s*if \(next !== null\) \{\s*setFind\(next\);\s*quickSet\.current = next \|\| null;\s*\}\s*if \(go\.netuid !== null\) setOpenId\(go\.netuid\);/);
  // the reader typing in the screener's own field: its text is the reader's, never cleared by an empty choice
  assert.match(src, /onChange=\{\(e\) => \{\s*quickSet\.current = null;\s*setFind\(e\.target\.value\);/);
  // landing waits for the deferred search, then lands the row with its panel's head (landRow), focuses the row's
  // button (no ring after a tap or a click) and marks it
  assert.match(src, /if \(!go \|\| !table \|\| query !== find\) return;/);
  assert.match(src, /landRow\(tr, table\.closest\("\.panel"\), document\.getElementById\(`scr-d-\$\{go\.netuid\}`\)\);/);
  assert.match(src, /go\.pointer \? \{ preventScroll: true, focusVisible: false \} : \{ preventScroll: true \}/);
  assert.match(src, /btn\.focus\(quiet\);\s*markRow\(tr\);/);
  assert.match(src, /scrollIntoView\(\{ behavior: "instant", block: "start" \}\)/);
  // its own field and landmark are named apart from the quick search's "Subnet or wallet"
  assert.match(src, /<div className="scr-find" role="search" aria-label="Subnet screener">/);
  // the address never changes
  assert.ok(!/history\.(?:push|replace)State|location\.hash\s*=/.test(src.replace(/\/\/.*$/gm, "")));
  const st = read(`${DIR}quickFindStore.ts`);
  assert.match(st, /window\.scrollTo\(\{ top, behavior: "instant" \}\);/);
  // the sticky bars over a landed row: the part's row of panels, and under 1,024 px the top bar (Dec 28 and 29, 2026)
  assert.match(st, /for \(const el of document\.querySelectorAll\(window\.matchMedia\("\(max-width: 1023px\)"\)\.matches \? "\.side, \.pb" : "\.pb"\)\) \{\s*if \(el\.getClientRects\(\)\.length\) bottom \+= el\.getBoundingClientRect\(\)\.height;/);
  assert.match(st, /margin: panel \? parseFloat\(getComputedStyle\(panel\)\.scrollMarginTop\) \|\| 0 : 0,/);
  assert.ok(!/fetch\(|localStorage|sessionStorage|history\.|location\.(?:hash|search)\s*=/.test(st), "no request, no storage, no address change");
  // the matching is the screener's own (one reading of names for both searches)
  assert.match(st, /const at = findAt\(r\.name, q\.text\);/);
  assert.match(read("lib/hub/bittensorScreener.ts"), /return q\.inName && findAt\(item\.name, q\.text\) >= 0;/);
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
  // the keys go through the tested rule (quickStep), with the composition state
  assert.match(src, /const step = quickStep\(\{ key: e\.key, keyCode: e\.keyCode, isComposing: e\.nativeEvent\.isComposing \}, where === place, active, last\);\s*if \(!step\) return;/);
  // the sheet's scrim is inside the sheet (a tap on it closes the sheet and never reaches the page under it); its
  // close button and scrim say whether a pointer closed it (the button then takes the focus without a ring)
  assert.match(src, /<\/div>\s*\{\/\*[^*]*\*\/\}\s*<div className="qf-scrim" aria-hidden="true" onClick=\{\(\) => closeSheet\(true\)\} \/>\s*<\/div>/);
  assert.match(src, /className="qf-x" aria-label="Close search" onClick=\{\(e\) => closeSheet\(e\.detail > 0\)\}/);
  assert.match(src, /if \(!chose\.current\) button\.current\?\.focus\(focusAfter\(closedByPointer\.current\)\);/);
  assert.match(src, /pointer \? \{ preventScroll: true, focusVisible: false \} : \{ preventScroll: true \}/);
  assert.match(src, /onPick=\{\(i\) => choose\(i, true\)\}/);
  assert.match(src, /choose\(step\.at, false\);/);
  // a touch screen from 1,024 px: the sidebar field lets go of the focus on a choice (its keyboard closes)
  assert.match(src, /where === "desk" && window\.matchMedia\("\(pointer: coarse\)"\)\.matches\) \{[\s\S]{0,240}deskIn\.current\?\.blur\(\);/);
  // a whole address opens the wallet's window and never reaches the table's own search; the field lets go first
  assert.match(src, /const typed = \(value: string, place: Where\) => \{\s*if \(isWallet\(value\)\) \{[\s\S]{0,200}setText\(""\);\s*setWallet\(value\.trim\(\)\);\s*return;/);
  assert.equal(src.match(/maxLength=\{64\}/g).length, 2, "an address is 48 letters");
  // the landmark is named apart from the screener's own
  assert.match(src, /<div className="qf-field" role="search" aria-label="Subnet or wallet">/);
  // labels and numbers only
  for (const t of ["Open the screener", "No subnet matches", "Subnet or wallet", "Close search"]) assert.ok(src.includes(t), t);
  assert.ok(!/[\u2013\u2014]/.test(src));
});

test("the results (Results): subnets, then Open the screener always last, one highlighted row, the screener's formats", () => {
  const { Results } = load("QuickFind.tsx", { "./quickFindStore": store, "./ScreenerLogo": load("ScreenerLogo.tsx") });
  const render = (found, active, none) =>
    renderToStaticMarkup(React.createElement(Results, { list: "L", found, active, none, optId: (i) => `L-${i}`, onPick: () => {}, onHover: () => {} }));
  const options = (html) => [...html.matchAll(/<li id="(L-\d+)" role="option" aria-selected="(true|false)" class="([^"]+)"/g)].map((m) => [m[1], m[2], m[3]]);
  // nothing typed: "Open the screener" alone, highlighted, no "No subnet matches"
  let html = render([], 0, false);
  assert.deepEqual(options(html), [["L-0", "true", "qf-opt qf-all"]]);
  assert.match(html, /^<ul class="qf-list" role="listbox" id="L" aria-label="Subnets"><li id="L-0" role="option" aria-selected="true" class="qf-opt qf-all">Open the screener<\/li><\/ul>$/);
  // nothing matches: the line over it
  html = render([], 0, true);
  assert.match(html, /^<div class="qf-none">No subnet matches<\/div><ul class="qf-list" role="listbox" id="L" aria-label="Subnets">/);
  assert.equal(options(html).length, 1);
  // three subnets, the second highlighted: one selected option, "Open the screener" last
  const three = [
    { netuid: 64, name: "Chutes", rank: 2, logo: "abc", priceTao: 0.056492, d1: 0.002 },
    { netuid: 4, name: "Targon", rank: 3, logo: null, priceTao: 0.049288, d1: -0.0111 },
    { netuid: 120, name: "Affine", rank: 5, logo: null, priceTao: null, d1: "new" },
  ];
  html = render(three, 1, false);
  assert.deepEqual(options(html), [["L-0", "false", "qf-opt"], ["L-1", "true", "qf-opt"], ["L-2", "false", "qf-opt"], ["L-3", "false", "qf-opt qf-all"]]);
  assert.ok(html.endsWith('class="qf-opt qf-all">Open the screener</li></ul>'));
  assert.ok(!html.includes("qf-none"));
  // name, SN and number, the price in τ, the 1D change green up and red down in the screener's formats
  assert.match(html, /<span class="qf-name">Chutes<\/span><span class="qf-sn">SN64<\/span>/);
  const px = (v) => screener.moneyText("priceTao", v, null);
  assert.ok(html.includes(`<span class="qf-px">${px(0.056492)} τ</span><span class="qf-d1"><span class="qf-k">1D</span> <span class="chg up">${screener.changeCell(0.002).text}</span></span>`));
  assert.ok(html.includes(`<span class="qf-px">${px(0.049288)} τ</span><span class="qf-d1"><span class="qf-k">1D</span> <span class="chg down">${screener.changeCell(-0.0111).text}</span></span>`));
  assert.equal(screener.changeCell(0.002).text, "+0.20%");
  assert.match(html, /<span class="qf-d1 scr-new">1D new<\/span>/);
  // no price without one (no placeholder in its place); outside a page the screener's logos are not loaded: the monogram, no image
  assert.equal((html.match(/class="qf-px"/g) || []).length, 2);
  assert.ok(!/n\/a|<img/.test(html));
  assert.ok(!/[\u2013\u2014]/.test(html));
});

test("the server's markup: a field and links that work without JavaScript, no subnet in it, nothing open", () => {
  const QuickFind = load("QuickFind.tsx", { "./quickFindStore": store, "./ScreenerLogo": load("ScreenerLogo.tsx") }).default;
  publishQuickRows(rows);
  const html = renderToStaticMarkup(React.createElement(QuickFind, { base: "/swarm/subnets" }));
  publishQuickRows([]);
  // the sidebar field: a labelled combobox, collapsed, empty, with the "/" hint
  const id = (html.match(/<label class="sr-only" for="([^"]+)">Subnet or wallet<\/label><input id="\1" type="search" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-keyshortcuts="\/"/) || [])[1];
  assert.ok(id, "the field");
  assert.match(html, /placeholder="Subnet or wallet" value=""\/><kbd class="qf-kbd" aria-hidden="true">\/<\/kbd><\/div>/);
  // without JavaScript (and before the page runs): plain links to the screener, never dead controls
  assert.ok(html.includes('<a class="qf-link" href="#screener">Search subnets</a>'));
  assert.match(html, /<a class="qf-btn" href="#screener" aria-label="Search" aria-keyshortcuts="\/"><\/a>/);
  assert.ok(!/role="button"/.test(html), "a link until the page runs");
  // the sheet: a closed auto popover with its field and close button in a panel, then its scrim, no results
  assert.match(html, /<div id="[^"]+" class="qf-sheet" popover="auto" role="dialog" aria-label="Search"><div class="qf-panel"><div class="qf-bar">/);
  assert.ok(html.includes('<button type="button" class="qf-x" aria-label="Close search"></button></div></div><div class="qf-scrim" aria-hidden="true"></div></div>'));
  assert.ok(html.includes('<div class="qf-field" role="search" aria-label="Subnet or wallet">'));
  assert.ok(!/role="listbox"|role="option"|qf-drop|qf-res/.test(html), "no results on the server");
  // not one subnet in the markup (the rows stay in the screener's own props)
  assert.ok(!/SN\d|Targon|Chutes|qf-opt/.test(html), "no subnet list");
  assert.ok(html.endsWith('<span class="sr-only" role="status"></span>'));
  assert.ok(!/[\u2013\u2014]/.test(html));
  assert.ok(html.length < 1550, `${html.length} B of markup`);
});

test("the sidebar: the logo, the parts' switch (phones), the search, the members' pages with the hub among them, the free pages", () => {
  const side = read(`${DIR}Sidebar.tsx`);
  assert.match(side, /import QuickFind from "\.\/QuickFind";/);
  assert.match(side, /<\/a>\s*<PartSwitch \/>\s*<QuickFind base=\{links\.subnets\} \/>\s*<MoreButton \/>\s*<nav className="mem-nav" aria-label="Members' pages">\s*<a className="side-term" href=\{links\.terminal\}>Terminal<\/a>\s*<a href=\{links\.portfolio\}>Portfolio<\/a>\s*<a href="#top" aria-current="page">Hub<\/a>/);
  const order = ['href={links.trending}', 'href={links.whales}', 'href={links.crypto}', 'href={`${links.subnets}/scores`}', '<nav className="pg"', 'href={links.burns}', 'href={links.gamma}', 'href={links.venice}', 'href={links.subnets}', 'href={links.tierlist}', '<div className="side-soc">'].map((x) => side.indexOf(x));
  assert.ok(order.every((x, i) => x > (i ? order[i - 1] : 0)), order.join());
});

test("the tier list is the last of the free pages, with no heading of its own (Jesus, Dec 30, 2026: \"Quiz is bloat imo. We should probably just take it off\", which left the fun corner one link)", () => {
  const side = read(`${DIR}Sidebar.tsx`);
  assert.match(side, /<a className="pg-subs" href=\{links\.subnets\}>\s*Subnets\s*<\/a>\s*<a className="pg-tiers" href=\{links\.tierlist\}>\s*Tier List\s*<\/a>\s*<\/nav>/);
  assert.equal((side.match(/links\.tierlist/g) || []).length, 1, "nowhere else on the hub");
  for (const f of [`${DIR}Sidebar.tsx`, "app/(swarm)/swarm/_member/TabBar.tsx", "app/(swarm)/swarm/_member/SiteFoot.tsx"]) assert.doesNotMatch(read(f).replace(/\/\*[\s\S]*?\*\//g, ""), /Fun Corner|Quiz|links\.smart/, f);
  // the free pages keep the tier list's tab; a member sees it only on the tier list itself
  assert.match(read("app/(swarm)/swarm/hub/page-tabs.css"), /html\[data-in\] \.pt-tiers:not\(\[aria-current\]\) \{ display: none; \}/);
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
  // the sheet only shows while open (the browser's display: none for a closed popover is never overridden), and never
  // in a browser without popovers (the button stays a link there)
  assert.ok(!/(^|\n)\.qf-sheet \{[^}]*display:/.test(code));
  assert.match(code, /\.qf-sheet:popover-open \{ display: flex;/);
  assert.match(code, /@supports not selector\(:popover-open\) \{ \.qf-sheet \{ display: none; \} \}/);
  // the sheet covers the window and dims the page with its own scrim (a tap there never reaches the page); the popover's
  // ::backdrop, which lets taps through, is not drawn on
  assert.match(code, /\.qf-sheet \{\s*position: fixed; inset: 0;/);
  assert.match(code, /\.qf-scrim \{ flex: 1 1 auto; min-height: 0; background: color-mix\(in srgb, var\(--swarm-ground\) 72%, transparent\); touch-action: none; \}/);
  assert.ok(!/::backdrop/.test(code), "no ::backdrop");
  assert.match(code, /\.qf-panel \{[^}]*max-height: var\(--qf-vh, 100dvh\);/);
  // the page under an open sheet does not scroll (and does not move: the scrollbar's room is kept)
  assert.match(code, /html:has\(\.qf-sheet:popover-open\) \{ overflow: hidden; scrollbar-gutter: stable; \}/);
  // tablets: the field and results a compact column
  assert.match(code, /@media \(min-width: 641px\) \{ \.qf-bar, \.qf-res \{ width: 100%; max-width: 672px; margin-inline: auto; \} \}/);
  // the top bar holds three things since Dec 28, 2026 (the logo's hex, the parts' switch, the search): no fitting rules
  assert.ok(!/side-logo|join-side|header\.side/.test(code));
  // the "/" key: a filled cap with a visible edge, gone on touch screens with no keyboard
  assert.match(code, /\.qf-kbd \{[^}]*border: 1px solid var\(--swarm-hive\); border-radius: 6px; background: var\(--swarm-line\);[^}]*color: var\(--swarm-text\);/);
  assert.match(code, /@media \(hover: none\) and \(pointer: coarse\) \{ \.qf-kbd \{ display: none; \} \}/);
  // each icon drawn once, in a custom property; no hard-coded colour outside the icons' mask data
  for (const icon of ["--qf-glass", "--qf-close", "--qf-go"]) assert.equal((code.match(new RegExp(`${icon}:`, "g")) || []).length, 1, icon);
  assert.equal((code.match(/data:image\/svg\+xml/g) || []).length, 3, "three icons");
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(code.replace(/url\("data:[^"]*"\)/g, "")), "colours from tokens only");
  // the field shows with JavaScript, its link without; neither changes the top bar (the field is hidden under 1,024 px)
  assert.match(code, /html\[data-js\] \.qf-field, html:not\(\[data-js\]\) \.qf-link \{ display: flex; \}/);
  // the landed row's mark: an animation only without reduced motion, in token colours
  assert.match(code, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.scr \.scr-wrap \.scr-x tbody tr\[data-hit\] > \* \{ animation: qf-hit/);
  assert.match(code, /tr\[data-hit\] > \* \{ background: color-mix\(in srgb, var\(--swarm-hive\) 32%, var\(--swarm-surface-raised\)\); \}/);
  // the component imports its own styles
  assert.match(read(`${DIR}QuickFind.tsx`), /import "\.\.\/quick-find\.css";/);
});

test("built page: the search adds no subnet list to the HTML or the RSC payload, and the hub stays static", (t) => {
  const dir = builtHub();
  if (!dir) {
    t.skip(NO_HUB);
    return;
  }
  const rsc = readFileSync(new URL("hub.rsc", dir), "utf8");
  const html = readFileSync(new URL("hub.html", dir), "utf8");
  // in the payload the search is one client reference with the subnets' address alone, after the logo and the parts' switch
  const m = rsc.match(/"className":"ps"[^]*?\]\}\],\["\$","\$L([0-9a-f]+)",null,(\{[^}]*\})\]/);
  assert.ok(m, "the search after the switch");
  assert.match(m[2], /^\{"base":"\/(?:swarm\/)?subnets"\}$/, "no rows");
  assert.match(rsc, new RegExp(`(^|\\n)${m[1]}:I\\[`), "its client reference");
  // the sidebar's HTML holds no subnet
  const side = html.slice(html.indexOf('<header class="side">'), html.indexOf("</header>", html.indexOf('<header class="side">')));
  assert.ok(side.includes('class="qf-field"') && side.includes('class="qf-sheet"'));
  assert.ok(!/SN\d|qf-opt|role="option"/.test(side), "no subnet in the sidebar");
  // 8.6 KB since the section drop downs (Dec 27, 2026): 18 links, in the sidebar and in the Menu; 9.3 KB with the
  // members' pages (Dec 28, 2026)
  assert.ok(side.length < 9600, `${side.length} B`);
  // still static ISR at 600 s
  const manifest = JSON.parse(readFileSync(new URL("../.next/prerender-manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.routes[`/swarm/m/${dir.pathname.split("/").at(-2)}/hub`].initialRevalidateSeconds, 600);
});
