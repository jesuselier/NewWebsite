// The Bittensor section's order and TAO price's USD or BTC switch (Jesus, Dec 16, 2026):
// "Tao vs btc on mobile and desktop should be a toggle in Tao price section instead of having its own section."
// "Tao DCA should be lower" / "Subnet heat map should be under Tao price section" / "Subnet screener should be under
// subnet heatmap" / "Staking should be lower" / "Bittensor announcements at top of Bittensor section imo" / "Sum of
// subnets under subnet screener" / "Tao DCA should be last".
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import * as candles from "../lib/hub/candles.ts";
import * as taoBtc from "../lib/hub/charts/taoBtc.ts";
import { ANNOUNCE_DEFINITIONS, bittensorDefinitions } from "../lib/hub/definitions.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const HUB = "app/(swarm)/swarm/hub/";
const C = `${HUB}_components/`;
const section = read(`${C}BittensorSection.tsx`);

/** The section's panels, top to bottom, as Jesus ordered them: each id and the element that renders it. */
const ORDER = [
  ["announcements", "<Announcements ", "Announcements.tsx"],
  ["tao", "<TaoPanel ", "BittensorSection.tsx"],
  ["subnet-heatmap", "<SubnetHeatmap ", "SubnetHeatmap.tsx"],
  ["screener", 'id="screener"', "BittensorSection.tsx"],
  ["sumprices", "<SumPanel ", "BittensorSection.tsx"],
  ["supply", "<SupplyPanel ", "SupplyPanel.tsx"],
  ["flows", "<StakeFlowPanel ", "StakeFlowPanel.tsx"],
  ["shorts", "<ShortsPanel ", "ShortsPanel.tsx"],
  ["staking", "<StakingPanel ", "StakingPanel.tsx"],
  ["subnets30d", "<SubnetsPanel ", "BittensorSection.tsx"],
  ["emission", "<EmissionPanel ", "BittensorSection.tsx"],
  ["dereg", "<DeregPanel ", "BittensorSection.tsx"],
  ["dca", "<DcaPanel ", "BittensorSection.tsx"],
];

test("the order: announcements, TAO price, heatmap, screener, Sum of prices, the chain's panels, Staking lower, DCA last", () => {
  let prev = -1;
  for (const [id, el, file] of ORDER) {
    const at = section.indexOf(el);
    assert.ok(at > prev, `${id} (${el.trim()}) comes after the one before`);
    prev = at;
    // that element is the panel with this id
    assert.match(read(`${C}${file}`), new RegExp(`\\bid="${id}"`), `#${id} is rendered by ${file}`);
  }
  // each panel rendered once, nothing after TAO DCA but the section's end
  for (const [, el] of ORDER) assert.equal(section.split(el).length, 2, `${el.trim()} once`);
  assert.match(section, /<DcaPanel tao=\{props\.tao\} marks=\{props\.marks\} renderedAt=\{renderedAt\} \/>\n {4}<\/Section>/);
  // the jump bar first, the announcements the first panel
  assert.ok(section.indexOf("<BtJump ") < section.indexOf("<Announcements "));
});

test("no TAO vs BTC section left: no component, no id, no panel title", () => {
  assert.ok(!existsSync(new URL(`../${C}TaoBtcPanel.tsx`, import.meta.url)));
  assert.ok(!/TaoBtcPanel|id="taobtc"|title="TAO vs BTC"/.test(section));
  assert.ok(!/"taobtc"/.test(read(`${C}BtJump.tsx`)), "no chip for it");
});

test("the chips: five at most, in page order, each landing on what it says", () => {
  const jump = read(`${C}BtJump.tsx`);
  const groups = [...jump.matchAll(/\{ id: "([a-z0-9-]+)", label: "([A-Za-z]+)" \}/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(groups, [
    ["announcements", "News"],
    ["tao", "Price"],
    ["subnet-heatmap", "Subnets"],
    ["supply", "Supply"],
    ["dca", "DCA"],
  ]);
  assert.ok(groups.length <= 5);
  const pos = ORDER.map(([id]) => id);
  for (let i = 1; i < groups.length; i++) assert.ok(pos.indexOf(groups[i - 1][0]) < pos.indexOf(groups[i][0]), `${groups[i][1]} after ${groups[i - 1][1]}`);
  for (const [id] of groups) assert.ok(pos.includes(id), `#${id} is a panel of the section`);
});

test("the switch's place: in TAO price's header, only with the chart, BTC disabled without BTC's closes", () => {
  assert.match(section, /head=\{candles && last \? <TaoSwitch btc=\{series !== null\} \/> : undefined\}/);
  assert.match(section, /<TaoShell\s+id="tao"\s+title="TAO price"\s+source="tao"/);
  assert.match(section, /btc=\{series \? \{ series, now: pair, title: "TAO price in BTC" \} : null\}/);
  // the header slot: right after the title, in the panel's own head
  assert.match(read(`${C}PanelShell.tsx`), /<\/h3>\s*\{props\.head\}/);
  assert.match(read(`${C}charts/ChartPanel.tsx`), /head=\{props\.head\}/);
  // the BTC view's CSS is still scoped by its own class, and the switch's rules are the panel's
  const css = read(`${HUB}charts-bittensor.css`);
  assert.match(css, /\.tao-v \{ display: contents; \}/);
  assert.match(css, /#bittensor \.bt-tao > \.p-head/);
  // without JavaScript a switch shows its selected option alone (USD): the section's rule
  assert.match(css, /html:not\(\[data-js\]\) #bittensor \.seg button\[aria-checked="false"\] \{ display: none; \}/);
});

// ---------- the switch and the views, rendered on the server with stand-ins for the two charts

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function load(file, deps) {
  const { outputText } = ts.transpileModule(read(`${C}${file}`), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const mod = { exports: {} };
  new Function("require", "module", "exports", outputText)((s) => (s in deps ? deps[s] : require(s)), mod, mod.exports);
  return mod.exports;
}

/** A stand-in that renders its props (functions as their names) for the test to read back. */
const stub = (name) => ({
  __esModule: true,
  default: (props) => {
    const { children, ...rest } = props;
    const data = JSON.stringify(rest, (k, v) => (typeof v === "function" ? `fn:${v.name || "anon"}` : v));
    return React.createElement("div", { "data-stub": name, "data-props": data }, children);
  },
});
const propsOf = (html, name) => {
  const m = new RegExp(`data-stub="${name}" data-props="([^"]*)"`).exec(html);
  return m ? JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#x27;/g, "'")) : null;
};

function views({ view, range }) {
  function setRange() {}
  const react = { ...React, useState: (init) => [range ?? init, setRange] };
  const store = { pickTaoView: function pickTaoView() {}, useTaoView: () => view };
  return load("charts/TaoView.tsx", {
    react,
    "@/lib/hub/candles": candles,
    "@/lib/hub/charts/taoBtc": taoBtc,
    "../taoViewStore": store,
    "./ChartPanel": stub("ChartPanel"),
    "./Seg": stub("Seg"),
    "./TaoBtc": stub("TaoBtc"),
    "./TaoPrice": stub("TaoPrice"),
  });
}

const USD = { t0: 1, days: [[0, 1, 2, 0.5, 1.5, 10]], asOf: 2, partial: false, halving: { ts: 3, block: 4 }, mark: null, title: "TAO price" };
const BTC = { series: { days: [[0, 0.003]], d0: 5 }, now: { tao: 300, btc: 100000, at: 6, taoPrev: null, btcPrev: null }, title: "TAO price in BTC" };

test("the views: USD by default with TAO's candles; BTC with the TAO/BTC series and the mids, what TAO vs BTC's panel had", () => {
  const usd = renderToStaticMarkup(React.createElement(views({ view: "usd" }).default, { usd: USD, btc: BTC }));
  assert.ok(propsOf(usd, "TaoPrice") && !propsOf(usd, "TaoBtc"), "USD: the TAO price chart alone");
  assert.match(usd, /class="tao-v tao-p" data-v="usd"/);
  const p = propsOf(usd, "TaoPrice");
  assert.deepEqual({ ...p, range: undefined, onRange: undefined }, { ...USD, range: undefined, onRange: undefined });
  assert.equal(p.range, "1Y", "the default range");
  const btc = renderToStaticMarkup(React.createElement(views({ view: "btc" }).default, { usd: USD, btc: BTC }));
  assert.ok(propsOf(btc, "TaoBtc") && !propsOf(btc, "TaoPrice"), "BTC: the TAO/BTC chart alone");
  assert.match(btc, /class="tao-v tb-p" data-v="btc"/);
  const b = propsOf(btc, "TaoBtc");
  assert.deepEqual(b.series, BTC.series);
  assert.deepEqual(b.now, BTC.now);
  assert.equal(b.title, "TAO price in BTC");
  // without BTC's closes the BTC view cannot show: USD stays
  const none = renderToStaticMarkup(React.createElement(views({ view: "btc" }).default, { usd: USD, btc: null }));
  assert.ok(propsOf(none, "TaoPrice") && !propsOf(none, "TaoBtc"));
});

test("the range carries across the switch: one range, the same setter, for both views", () => {
  for (const range of candles.TAO_RANGES) {
    const usd = propsOf(renderToStaticMarkup(React.createElement(views({ view: "usd", range }).default, { usd: USD, btc: BTC })), "TaoPrice");
    const btc = propsOf(renderToStaticMarkup(React.createElement(views({ view: "btc", range }).default, { usd: USD, btc: BTC })), "TaoBtc");
    assert.equal(usd.range, range);
    assert.equal(btc.range, range);
    assert.equal(usd.onRange, "fn:setRange");
    assert.equal(btc.onRange, "fn:setRange");
  }
  // both views have the same ranges, so a pick always carries
  assert.deepEqual([...taoBtc.TAO_BTC_RANGES], [...candles.TAO_RANGES]);
});

test("the switch: Price in, USD and BTC, USD by default; BTC disabled with the reason without BTC's closes", () => {
  for (const [view, btcOk, value] of [
    ["usd", true, "usd"],
    ["btc", true, "btc"],
    ["btc", false, "usd"],
  ]) {
    const html = renderToStaticMarkup(React.createElement(views({ view }).TaoSwitch, { btc: btcOk }));
    const seg = propsOf(html, "Seg");
    assert.equal(seg.label, "Price in");
    assert.deepEqual(seg.options, [
      { value: "usd", label: "USD" },
      { value: "btc", label: "BTC", disabled: !btcOk },
    ]);
    assert.equal(seg.value, value);
    assert.equal(seg.onChange, "fn:pickTaoView");
    assert.match(html, /^<div class="tao-sw"/);
    const title = /^<div class="tao-sw" title="([^"]*)"/.exec(html);
    if (btcOk) assert.equal(title, null, "no title while BTC can be picked");
    else assert.equal(title[1].replace(/&#x27;/g, "'"), taoBtc.taoBtcDown(true, false));
  }
});

test("the age note follows the view: TAO's candles in USD, the older of TAO's candles and BTC's closes in BTC", () => {
  const age = { source: "btc", asOf: 42 };
  const at = (view) => propsOf(renderToStaticMarkup(React.createElement(views({ view }).TaoShell, { id: "tao", title: "TAO price", source: "tao", asOf: 7, btcAge: age })), "ChartPanel");
  assert.deepEqual([at("usd").source, at("usd").asOf], ["tao", 7]);
  assert.deepEqual([at("btc").source, at("btc").asOf], ["btc", 42]);
  assert.equal(at("btc").btcAge, undefined, "not passed on to the panel");
});

test("the store: USD on the server; a pick tells every reader; USD again names #tao when the address named the BTC view", () => {
  const src = read(`${C}taoViewStore.ts`);
  let snap = null;
  const react = { useSyncExternalStore: (sub, get, server) => (snap = { sub, get, server }) && get() };
  const store = load("taoViewStore.ts", { react });
  assert.deepEqual([...store.BTC_ANCHORS], ["taobtc", "taoperp"]);
  assert.equal(store.BTC_ANCHOR, "taobtc");
  assert.equal(store.useTaoView(), "usd");
  assert.equal(snap.server(), "usd", "server and hydration: USD");
  let calls = 0;
  const off = snap.sub(() => calls++);
  const replaced = [];
  globalThis.location = { hash: "#taobtc" };
  globalThis.history = { replaceState: (_s, _t, url) => replaced.push(url) };
  try {
    store.setTaoView("btc");
    assert.equal(snap.get(), "btc");
    store.setTaoView("btc");
    assert.equal(calls, 1, "no change, no update");
    store.pickTaoView("usd");
    assert.equal(snap.get(), "usd");
    assert.deepEqual(replaced, ["#tao"]);
    globalThis.location = { hash: "#tao" };
    store.pickTaoView("btc");
    store.pickTaoView("usd");
    assert.deepEqual(replaced, ["#tao"], "only an address that named the BTC view");
  } finally {
    off();
    delete globalThis.location;
    delete globalThis.history;
  }
  assert.match(src, /^"use client";/);
});

test("old anchors: #taobtc and #taoperp land on #tao with the BTC view (HashLanding.tsx)", () => {
  const land = read(`${C}HashLanding.tsx`);
  assert.match(land, /\["taobtc", "tao"\],\s*\["taoperp", "tao"\],/);
  assert.match(land, /import \{ BTC_ANCHOR, BTC_ANCHORS, setTaoView \} from "\.\/taoViewStore";/);
  assert.match(land, /if \(btc\) setTaoView\("btc"\);/);
  // one HashLanding, after TAO price, inside the section
  assert.equal(section.split("<HashLanding />").length, 2);
  assert.ok(section.indexOf("<TaoPanel ") < section.indexOf("<HashLanding />"));
});

test("the definitions: in page order, both views' lines under TAO price, none twice, DCA's last", () => {
  const on = bittensorDefinitions({ announcements: true }).map((d) => d.term);
  assert.equal(new Set(on).size, on.length, "no line twice");
  const first = ["Source", "History", "Live", ANNOUNCE_DEFINITIONS[0].term, "TAO this month", "TAO record close", "50D and 200D avg", "TAO/BTC", "Ratio change", "TAO/BTC 200D avg", "Correlation 30D", "Volatility 30D", "Subnet heatmap"];
  assert.deepEqual(on.slice(0, first.length), first);
  // then the screener's columns, Sum of prices, Supply, the flows, the shorts, Staking, the emission and registration
  const marks = ["Subnet heatmap", "Alpha price", "Sum of prices", "TAO issued", "Stake flow", "Subnet shorts", "Root yield", "Emission share", "Registration cost", "TAO DCA"];
  for (let i = 1; i < marks.length; i++) assert.ok(on.indexOf(marks[i - 1]) < on.indexOf(marks[i]), `${marks[i]} after ${marks[i - 1]}`);
  assert.deepEqual(on.slice(-3), ["TAO DCA", "DCA value", "Lump sum"]);
  for (const t of ["TAO vs BTC", "TAO perp source"]) assert.ok(!on.includes(t), t);
});
