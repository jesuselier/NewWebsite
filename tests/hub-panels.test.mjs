// The hub sends the panel on screen, not all seventeen (Dec 30, 2026; Jesus: "make sure loading times are crisp for
// members"): panelOpen.ts, PanelShell.tsx's Activity, and tables made when they are opened (charts/TableView.tsx).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import ts from "typescript";
import { PANEL_OF, PARTS } from "../lib/hub/hubParts.ts";

const DIR = "app/(swarm)/swarm/hub/_components/";
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup, renderToString } = require("react-dom/server");

function load(file, deps) {
  const { outputText } = ts.transpileModule(read(DIR + file), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
  const mod = { exports: {} };
  new Function("require", "module", "exports", outputText)((s) => (s in deps ? deps[s] : require(s)), mod, mod.exports);
  return mod.exports;
}
const panelOpen = () => load("panelOpen.ts", { "@/lib/hub/hubParts": { PANEL_OF } });

/** What usePanelOpen reads in a browser whose page is on `panel` (undefined: no panel named). */
function shown(id, panel) {
  let get;
  const was = globalThis.document;
  globalThis.document = { documentElement: { dataset: panel ? { panel } : {} } };
  try {
    const mod = load("panelOpen.ts", { "@/lib/hub/hubParts": { PANEL_OF }, react: { useState: (v) => [v, () => {}], useSyncExternalStore: (sub, g) => ((get = g), g()) } });
    mod.usePanelOpen(id);
    return get();
  } finally {
    globalThis.document = was;
  }
}

test("the server's page holds the inside of the first panel only; the others are frames with their titles", () => {
  const shell = load("PanelShell.tsx", {
    "../../terminal/_components/Safe": { __esModule: true, default: ({ children }) => children },
    "./clock": { pageLoadedAt: () => 0, useNow: () => null },
    "./liveStore": { useLiveAsOf: () => null, createPanelGate: () => null, PanelGateContext: React.createContext(null) },
    "./nearScreen": { watchNear: () => () => {} },
    "./panelOpen": panelOpen(),
    "@/lib/hub/freshness": { ageNote: () => "", showAgeNote: () => false },
  }).default;
  const html = (id) => renderToString(React.createElement(shell, { id, title: "A title", source: "bittensor", asOf: 1, renderedAt: 1, unavailableText: "Unavailable." }, React.createElement("p", null, "the inside")));
  const first = PARTS[0].panels[0].id;
  assert.equal(first, "rotation");
  assert.match(html(first), /the inside/);
  for (const p of PARTS.flatMap((x) => x.panels).filter((p) => p.id !== first)) {
    assert.doesNotMatch(html(p.id), /the inside/, p.id);
    assert.match(html(p.id), new RegExp(`<section[^>]* id="${p.id}"[^>]*>.*A title`), p.id);
  }
});

test("in the browser a panel is open when the page is on it, by its own name or an old link's", () => {
  for (const p of PARTS.flatMap((x) => x.panels)) {
    if (p.id === "us-macro") continue;
    assert.equal(shown(p.id, p.id), true, p.id);
    // the screener always: the bar's search takes its list from it, whichever panel the page was opened on
    assert.equal(shown(p.id, p.id === "tao" ? "screener" : "tao"), p.id === "screener", p.id);
  }
  // the macro table is inside the heatmap's panel
  assert.equal(shown("crypto-heatmap", "us-macro"), true);
  assert.equal(shown("crypto-heatmap", "screener"), false);
  // no panel named (the page's first script did not run): every panel shows, so every panel is there
  assert.equal(shown("dca", undefined), true);
  // once open it stays, with what the reader did in it
  assert.match(read(`${DIR}panelOpen.ts`), /if \(on && !was\) setWas\(true\);\s*return on \|\| was;/);
});

test("a chart's table is made when its icon is pressed, not before", () => {
  const Table = load("charts/TableView.tsx", { "./Icons": { TableIcon: () => null } }).default;
  const html = renderToStaticMarkup(React.createElement(Table, { caption: "Prices", columns: [{ label: "Day" }, { label: "Price", numeric: true }], rows: [["Dec 30, 2026", "$1.00"]] }));
  assert.equal(html, '<details class="tv"><summary class="p-tool" aria-label="Show as table" title="Show as table"></summary></details>');
  // by the press itself, so the table is there when the details opens (a key press is a click too)
  assert.match(read(`${DIR}charts/TableView.tsx`), /<summary className="p-tool"[^>]* onClick=\{make\}>/);
  // and nothing opens it another way: the phones' "Other" tile presses the same button
  assert.match(read(`${DIR}charts/Heatmap.tsx`), /if \(!details\.open\) details\.querySelector<HTMLElement>\("summary"\)\?\.click\(\);/);
  assert.doesNotMatch(read(`${DIR}charts/Heatmap.tsx`), /details\.open = /);
});
