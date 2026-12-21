// The Bittensor section's order and TAO price's USD or BTC switch (Jesus, Dec 16, 2026):
// "Tao vs btc on mobile and desktop should be a toggle in Tao price section instead of having its own section."
// "Tao DCA should be lower" / "Subnet heat map should be under Tao price section" / "Subnet screener should be under
// subnet heatmap" / "Staking should be lower" / "Bittensor announcements at top of Bittensor section imo" / "Sum of
// subnets under subnet screener" / "Tao DCA should be last"; then "stakeflow should be under sum of subnets" and "staking
// should be under supply and halving" (Subnet shorts stays right under Stake flow, whose pool moves it explains).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import * as candles from "../lib/hub/candles.ts";
import * as taoBtc from "../lib/hub/charts/taoBtc.ts";
import * as freshness from "../lib/hub/freshness.ts";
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
  ["flows", "<StakeFlowPanel ", "StakeFlowPanel.tsx"],
  ["shorts", "<ShortsPanel ", "ShortsPanel.tsx"],
  ["supply", "<SupplyPanel ", "SupplyPanel.tsx"],
  ["staking", "<StakingPanel ", "StakingPanel.tsx"],
  ["subnets30d", "<SubnetsPanel ", "BittensorSection.tsx"],
  ["emission", "<EmissionPanel ", "BittensorSection.tsx"],
  ["dereg", "<DeregPanel ", "BittensorSection.tsx"],
  ["dca", "<DcaPanel ", "BittensorSection.tsx"],
];

test("the order: announcements, TAO price, heatmap, screener, Sum of prices, Stake flow and shorts, Supply then Staking, DCA last", () => {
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
  assert.match(section, /<DcaPanel tao=\{props\.tao\} rows=\{taoDays\} marks=\{props\.marks\} renderedAt=\{renderedAt\} \/>\n {4}<\/Section>/);
  // the jump bar first, the announcements the first panel
  assert.ok(section.indexOf("<BtJump ") < section.indexOf("<Announcements "));
});

test("no TAO vs BTC section left: no component, no panel of that id, no panel title", () => {
  assert.ok(!existsSync(new URL(`../${C}TaoBtcPanel.tsx`, import.meta.url)));
  assert.ok(!/TaoBtcPanel|id="taobtc"|title="TAO vs BTC"/.test(section));
  assert.ok(!/"taobtc"/.test(read(`${C}BtJump.tsx`)), "no chip for it");
  // its id lives on only as TAO price's alias (an empty box at the panel's top, below), never as a panel
  assert.ok(!ORDER.some(([id]) => id === "taobtc"));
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
  assert.match(section, /btc=\{series \? \{ series: taoBtcWire\(series, rows\.t0, rows\.days\), now: pair, title: "TAO price in BTC" \} : null\}/);
  // the header slot: right after the title, in the panel's own head
  assert.match(read(`${C}PanelShell.tsx`), /<\/h3>\s*\{props\.head\}/);
  assert.match(read(`${C}charts/ChartPanel.tsx`), /head=\{props\.head\}/);
  // the BTC view's CSS is still scoped by its own class, and the switch's rules are the panel's
  const css = read(`${HUB}charts-bittensor.css`);
  assert.match(css, /\.tao-v \{ display: contents; \}/);
  assert.match(css, /#bittensor \.bt-tao > \.p-head/);
  // on phones the header keeps the info and table icons' room (two 44 px icons and their gaps), so the switch never
  // runs under them; the title's own margin, which kept it before, goes
  assert.match(css, /@media \(max-width: 640px\) \{\s*#bittensor \.bt-tao > \.p-head \{ padding-right: 112px; \}\s*#bittensor \.bt-tao > \.p-head > \.p-title \{ margin-right: 0; \}\s*\}/);
  // under 380 px the switch's buttons narrow (44 px still, the touch size) and the gap after the title too, so it keeps
  // the title's row at 360 px
  assert.match(css, /@media \(max-width: 379px\) \{\s*#bittensor \.bt-tao > \.p-head \{ column-gap: 10px; \}\s*#bittensor \.bt-tao \.tao-sw \.seg button \{ min-width: 44px; padding: 0 9px; \}\s*\}/);
  // the BTC chart sits in TAO price's wrapper, which an open table hides (the view's box is between the figure and the
  // panel's body, so a child rule could not reach it)
  assert.match(read(`${C}charts/TaoBtc.tsx`), /<div className="tao-wrap">\s*<ChartFigure id="tb-f" /);
  assert.match(read(`${HUB}hub.css`), /\.c-body:has\(details\.tv\[open\]\) :is\(\.sm, \.tao-wrap, \.c-bar\),/);
  assert.match(read(`${C}charts/TaoPrice.tsx`), /<div className="tao-wrap">/);
  // without JavaScript a switch shows its selected option alone (USD): the section's rule
  assert.match(css, /html:not\(\[data-js\]\) #bittensor \.seg button\[aria-checked="false"\] \{ display: none; \}/);
});

// ---------- the switch and the views, rendered on the server with stand-ins for the two charts

const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

/** A module of the hub, transpiled, its imports from `deps` (else Node's), and `globals` in place of the browser's. */
function load(file, deps, globals = {}) {
  const { outputText } = ts.transpileModule(read(`${C}${file}`), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const mod = { exports: {} };
  const names = Object.keys(globals);
  new Function("require", "module", "exports", ...names, outputText)((s) => (s in deps ? deps[s] : require(s)), mod, mod.exports, ...names.map((n) => globals[n]));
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
  const store = { BTC_ANCHORS: ["taobtc", "taoperp"], pickTaoView: function pickTaoView() {}, useTaoView: () => view };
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
const BTC = { series: { d0: 5, tao: [300], btc: [100000] }, now: { tao: 300, btc: 100000, at: 6, taoPrev: null, btcPrev: null }, title: "TAO price in BTC" };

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
  // a series sent without TAO's closes (lib/hub/charts/taoBtc.ts taoBtcWire, Dec 20, 2026) takes them from the USD
  // view's own days: the row opening at each day's UTC midnight, on the days BTC has a close
  const day = candles.DAY_MS;
  const usd2 = { ...USD, t0: 5 * day, days: [[0, 1, 2, 0.5, 1.5, 10], [1, 1.5, 2, 1, 1.75, 10], [2, 1.75, 2, 1, 1.9, 10]] };
  const wire = { d0: 5, btc: [100000, null, 90000] };
  const derived = propsOf(renderToStaticMarkup(React.createElement(views({ view: "btc" }).default, { usd: usd2, btc: { ...BTC, series: wire } })), "TaoBtc");
  assert.deepEqual(derived.series, { d0: 5, tao: [1.5, null, 1.9], btc: [100000, null, 90000] });
  assert.equal(p.btcDown, undefined, "no note while the BTC view can show");
  // without BTC's closes the BTC view cannot show: USD stays, and its How to read this says why (the disabled BTC
  // option's reason, which is otherwise only the switch's title, a pointer's)
  const none = renderToStaticMarkup(React.createElement(views({ view: "btc" }).default, { usd: USD, btc: null }));
  assert.ok(propsOf(none, "TaoPrice") && !propsOf(none, "TaoBtc"));
  assert.equal(propsOf(none, "TaoPrice").btcDown, taoBtc.taoBtcDown(true, false));
  assert.match(read(`${C}charts/TaoPrice.tsx`), /\.\.\.\(props\.btcDown \? \[\{ term: "BTC view", text: props\.btcDown \}\] : \[\]\),\n {2}\];/);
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
  // in either view the panel keeps TAO vs BTC's and TAO perp's old anchors at its top (PanelShell aliases)
  assert.deepEqual(at("usd").aliases, ["taobtc", "taoperp"]);
  assert.deepEqual(at("btc").aliases, ["taobtc", "taoperp"]);
});

test("the old anchors are on the page as TAO price's aliases: empty hidden boxes at its top, landed as the panel", () => {
  const shell = load("PanelShell.tsx", {
    "./clock": { pageLoadedAt: () => 0, useNow: () => null },
    // the panel's live gate (Dec 20, 2026): a context with no gate, and no screen to watch on the server
    "./liveStore": { useLiveAsOf: () => null, createPanelGate: () => null, PanelGateContext: React.createContext(null) },
    "./nearScreen": { watchNear: () => () => {} },
    "@/lib/hub/freshness": freshness,
  });
  const base = { id: "tao", title: "TAO price", source: "tao", asOf: 1, renderedAt: 1, unavailableText: "Unavailable.", children: "body" };
  const html = renderToStaticMarkup(React.createElement(shell.default, { ...base, aliases: ["taobtc", "taoperp"] }));
  assert.match(
    html,
    /^<section class="panel" id="tao" data-state="ok" aria-labelledby="tao-t"><span id="taobtc" class="p-alias" aria-hidden="true"><\/span><span id="taoperp" class="p-alias" aria-hidden="true"><\/span><div class="p-head">/,
  );
  // a panel without them has none
  assert.ok(!/p-alias/.test(renderToStaticMarkup(React.createElement(shell.default, base))));
  // with no data the aliases stay, so an old link still lands on TAO price's Unavailable line
  assert.match(renderToStaticMarkup(React.createElement(shell.default, { ...base, asOf: null, aliases: ["taobtc"] })), /<span id="taobtc" class="p-alias"/);
  // the box: at the panel's top edge, no size, and the panel's own scroll margin under the jump bar
  assert.match(read(`${HUB}hub.css`), /^\.p-alias \{ position: absolute; top: 0; left: 0; width: 0; height: 0; \}$/m);
  assert.match(read(`${HUB}hub.css`), /^\.panel \{ position: relative;/m);
  const css = read(`${HUB}charts-bittensor.css`);
  assert.match(css, /#bittensor \.panel, #bittensor \.p-alias, #bittensor details\.tv \{ scroll-margin-top: 56px; \}/);
  assert.match(css, /@media \(max-width: 1023px\) \{ #bittensor \.panel, #bittensor \.p-alias, #bittensor details\.tv \{ scroll-margin-top: 112px; \} \}/);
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

/**
 * HashLanding run once, as a browser would run it: the fragment, the time since navigation (ms), the TAO price panel's
 * top in the window when the effect runs (the browser's own landing put it there, or not), the window's height and
 * whether the panel offers its BTC view; `within` is the part of the page the anchors are in. Returns the views set, the addresses written, the scrolls made.
 */
function landing({ hash, now, top, offered = true, height = 956, within = "#bittensor" }) {
  const out = { views: [], addresses: [], scrolls: 0 };
  const el = {
    closest: (sel) => (sel.split(", ").includes(within) ? {} : null),
    getBoundingClientRect: () => ({ top }),
    scrollIntoView: () => {
      out.scrolls++;
      top = 112;
    },
  };
  // TAO price and its two aliases, Trending subnets with its own, and the two sections under Bittensor; anything else is not on the page
  const ids = new Map([
    ["trending", el],
    ["sentiment-btc", el],
    ["attention", el],
    ["exchanges", el],
    ["tao", el],
    ["taobtc", { closest: el.closest, getBoundingClientRect: el.getBoundingClientRect }],
    ["taoperp", { closest: el.closest, getBoundingClientRect: el.getBoundingClientRect }],
  ]);
  let effect = null;
  const timers = [];
  const store = load("taoViewStore.ts", { react: { useSyncExternalStore: () => "usd" } });
  const mod = load(
    "HashLanding.tsx",
    {
      react: { useEffect: (fn) => (effect = fn), useState: (init) => [init, () => {}] },
      "./taoViewStore": { BTC_ANCHOR: store.BTC_ANCHOR, BTC_ANCHORS: store.BTC_ANCHORS, setTaoView: (v) => out.views.push(v) },
    },
    {
      location: { hash },
      document: { getElementById: (id) => ids.get(id) ?? null, fonts: { ready: new Promise(() => {}) }, readyState: "loading" },
      performance: { now: () => now },
      innerHeight: height,
      window: { setTimeout: (fn) => timers.push(fn) },
      history: { replaceState: (_s, _t, url) => out.addresses.push(url) },
      getComputedStyle: () => ({ scrollMarginTop: "112px" }),
      addEventListener: () => {},
      removeEventListener: () => {},
      requestAnimationFrame: () => 0,
      cancelAnimationFrame: () => {},
      clearTimeout: () => {},
    },
  );
  assert.equal(mod.default({ btc: offered }), null);
  const cleanup = effect();
  for (const t of timers) t();
  if (cleanup) cleanup();
  return out;
}

test("old anchors: #taobtc and #taoperp land on #tao with the BTC view, on a slow phone too (HashLanding.tsx)", () => {
  const land = read(`${C}HashLanding.tsx`);
  assert.match(land, /\["taobtc", "tao"\],\s*\["taoperp", "tao"\],/);
  assert.match(land, /import \{ BTC_ANCHOR, BTC_ANCHORS, setTaoView \} from "\.\/taoViewStore";/);
  // one HashLanding, after TAO price, inside the section, told whether TAO price offers its BTC view
  assert.equal(section.split("<HashLanding ").length, 2);
  assert.ok(section.indexOf("<TaoPanel ") < section.indexOf("<HashLanding "));
  assert.match(section, /<HashLanding btc=\{taoBtc !== null\} \/>/);
  assert.match(section, /<TaoPanel tao=\{props\.tao\} btc=\{props\.btc\} series=\{taoBtc\} /);
  // the page runs in time (1 s): the BTC view, the landing, and the address names the view
  assert.deepEqual(landing({ hash: "#taobtc", now: 1_000, top: 2_498 }), { views: ["btc"], addresses: [], scrolls: 1 });
  assert.deepEqual(landing({ hash: "#taoperp", now: 1_000, top: 2_498 }), { views: ["btc"], addresses: ["#taobtc"], scrolls: 1 });
  // a slow phone (the fix review of Dec 16, 2026: ready at about 7 s at 6x CPU throttling): the browser has landed
  // the link on the alias itself, the panel's head at its margin; the view and the address follow, nothing scrolls
  assert.deepEqual(landing({ hash: "#taobtc", now: 7_000, top: 112 }), { views: ["btc"], addresses: [], scrolls: 0 });
  assert.deepEqual(landing({ hash: "#taoperp", now: 7_000, top: 112 }), { views: ["btc"], addresses: ["#taobtc"], scrolls: 0 });
  assert.deepEqual(landing({ hash: "#taobtc", now: 7_000, top: 0 }), { views: ["btc"], addresses: [], scrolls: 0 }, "the top edge counts");
  // late and the reader has moved on (above or below the panel): nothing changes, the page never moves
  for (const top of [-400, 956, 2_498]) {
    assert.deepEqual(landing({ hash: "#taoperp", now: 7_000, top }), { views: [], addresses: [], scrolls: 0 }, `top ${top}`);
  }
  // no BTC view (BTC's closes missing, the switch's BTC option disabled): TAO price in USD, and the address names it
  assert.deepEqual(landing({ hash: "#taobtc", now: 1_000, top: 2_498, offered: false }), { views: [], addresses: ["#tao"], scrolls: 1 });
  assert.deepEqual(landing({ hash: "#taoperp", now: 7_000, top: 112, offered: false }), { views: [], addresses: ["#tao"], scrolls: 0 });
  // TAO price's own anchor: USD, landed in time, untouched late
  assert.deepEqual(landing({ hash: "#tao", now: 1_000, top: 2_498 }), { views: [], addresses: [], scrolls: 1 });
  assert.deepEqual(landing({ hash: "#tao", now: 7_000, top: 2_498 }), { views: [], addresses: [], scrolls: 0 });
  // Trending subnets, above the section (the sidebar's shortcut, Dec 21, 2026), and its old anchor: the same landing,
  // the address untouched; a panel anywhere else on the page is left to the browser
  for (const hash of ["#trending", "#sentiment-btc"]) {
    assert.deepEqual(landing({ hash, now: 1_000, top: 264, within: "#trending" }), { views: [], addresses: [], scrolls: 1 }, hash);
    assert.deepEqual(landing({ hash, now: 7_000, top: 264, within: "#trending" }), { views: [], addresses: [], scrolls: 0 }, hash);
    assert.deepEqual(landing({ hash, now: 1_000, top: 264, within: "#sentiment" }), { views: [], addresses: [], scrolls: 0 }, hash);
  }
  // the two sections under it (Dec 21, 2026: /#attention ended 420 to 730 px low, the whole Bittensor section settling
  // above it): the same landing
  for (const hash of ["#attention", "#exchanges"]) {
    assert.deepEqual(landing({ hash, now: 1_000, top: -656, within: hash }), { views: [], addresses: [], scrolls: 1 }, hash);
    assert.deepEqual(landing({ hash, now: 7_000, top: -656, within: hash }), { views: [], addresses: [], scrolls: 0 }, hash);
  }
  // an anchor not on the page, or none
  assert.deepEqual(landing({ hash: "#whales", now: 1_000, top: 2_498 }), { views: [], addresses: [], scrolls: 0 });
  assert.deepEqual(landing({ hash: "", now: 1_000, top: 2_498 }), { views: [], addresses: [], scrolls: 0 });
});

test("the definitions: in page order, both views' lines under TAO price, none twice, DCA's last", () => {
  const on = bittensorDefinitions({ announcements: true }).map((d) => d.term);
  assert.equal(new Set(on).size, on.length, "no line twice");
  // Covers first (Dec 16, 2026: the section's panels by name, for "Bittensor subnet analytics"), then the sources
  const first = ["Covers", "Source", "History", "Live", ANNOUNCE_DEFINITIONS[0].term, "TAO this month", "TAO record close", "50D and 200D avg", "TAO/BTC", "Ratio change", "TAO/BTC 200D avg", "Correlation 30D", "Volatility 30D", "Subnet heatmap"];
  assert.deepEqual(on.slice(0, first.length), first);
  // then the screener's columns, Sum of prices, the flows, the shorts, Supply, Staking, the emission and registration
  const marks = ["Subnet heatmap", "Alpha price", "Sum of prices", "Stake flow", "Subnet shorts", "TAO issued", "Root yield", "Emission share", "Registration cost", "TAO DCA"];
  for (let i = 1; i < marks.length; i++) assert.ok(on.indexOf(marks[i - 1]) < on.indexOf(marks[i]), `${marks[i]} after ${marks[i - 1]}`);
  assert.deepEqual(on.slice(-3), ["TAO DCA", "DCA value", "Lump sum"]);
  for (const t of ["TAO vs BTC", "TAO perp source"]) assert.ok(!on.includes(t), t);
});
