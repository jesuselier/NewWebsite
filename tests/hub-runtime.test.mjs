// The hub's work after load, Dec 20, 2026 (speed audit, items 12, 8 and 9): panels far from the screen keep their
// last live numbers instead of redrawing on every answer of the live poll (liveStore.ts PanelGate, nearScreen.ts,
// PanelShell.tsx) while the quick search stays live (quickFindStore.ts, ScreenerTable.tsx); the subnet multiples'
// columns come from the width the chart measures, by the stylesheet's rule, never read back from the page
// (SubnetMultiples.tsx smCols); the heatmaps keep their tiles' places between live prices and only fill and label
// them again (lib/hub/charts/heatmap.ts heatGeometry). Fixtures: Hyperliquid's 179 perps of Dec 4, 2026 and the 132
// subnets of block 9,645,845 (the heatmap layout tests' own).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createRequire } from "node:module";
import ts from "typescript";
import * as screener from "../lib/hub/bittensorScreener.ts";
import { parseMarks } from "../lib/hub/hyperliquid.ts";
import { marketCoins } from "../lib/hub/market.ts";
import {
  MARKET_STEPS,
  SUBNET_STEPS,
  heatGeometry,
  heatGeometryCache,
  heatHeights,
  layoutHeatmap,
  marketOtherWords,
  marketTiles,
  subnetOtherWords,
  subnetTiles,
} from "../lib/hub/charts/heatmap.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const DIR = "app/(swarm)/swarm/hub/_components/";
const require = createRequire(import.meta.url);
const React = require("react");
const libs = { "@/lib/hub/bittensorScreener": screener };

/**
 * A component file compiled with TypeScript, its imports from `deps` (else the hub's pure modules, node_modules, a
 * stylesheet as nothing), and
 * the browser's globals it reads from `globals` (a stand-in window for nearScreen.ts).
 */
function load(file, deps = {}, globals = {}) {
  const src = read(`${DIR}${file}`);
  const { outputText } = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
  const mod = { exports: {} };
  const req = (s) => (s in deps ? deps[s] : s in libs ? libs[s] : s.endsWith(".css") ? {} : require(s));
  new Function("require", "module", "exports", ...Object.keys(globals), outputText)(req, mod, mod.exports, ...Object.values(globals));
  return mod.exports;
}

/** React with the hooks the stores use recorded: each useSyncExternalStore call keeps its three functions. */
function hookReact() {
  const seen = { gate: null, calls: [] };
  const react = {
    ...React,
    useContext: () => seen.gate,
    useSyncExternalStore: (subscribe, snapshot, server) => {
      seen.calls.push({ subscribe, snapshot, server });
      return snapshot();
    },
  };
  return { react, seen };
}

const answer = (bt, t) => ({ asOf: { hyperliquid: t, bittensor: t }, data: { hl: { t, mids: {} }, bt } });

// ---------- the panel's gate (liveStore.ts) ----------

test("a panel's gate: near, each live answer at once; far, the one it showed; back near, the newest in one update", () => {
  const live = load("liveStore.ts");
  const a0 = answer({ block: 1 }, 1_766_000_000_000);
  live.publishLive(a0);
  const gate = live.createPanelGate();
  // a new gate is near and shows the store's state
  assert.equal(gate.shown(), a0);
  let told = 0;
  const off = gate.subscribe(() => told++);
  assert.equal(told, 0);
  const a1 = answer({ block: 2 }, 1_766_000_012_000);
  live.publishLive(a1);
  assert.equal(told, 1);
  assert.equal(gate.shown(), a1);
  // far: nothing is told and the panel keeps what it showed, however many answers come
  gate.setNear(false);
  const a2 = answer({ block: 3 }, 1_766_000_024_000);
  const a3 = answer({ block: 4 }, 1_766_000_036_000);
  live.publishLive(a2);
  live.publishLive(a3);
  gate.setNear(false);
  assert.equal(told, 1);
  assert.equal(gate.shown(), a1);
  assert.equal(live.readLive(), a3);
  // near again: one update, straight to the newest answer (never through the ones in between)
  gate.setNear(true);
  assert.equal(told, 2);
  assert.equal(gate.shown(), a3);
  gate.setNear(true);
  assert.equal(told, 2);
  // two readers in one panel are told together, from one state
  const seen = [];
  const off2 = gate.subscribe(() => seen.push(gate.shown()));
  const a4 = answer({ block: 5 }, 1_766_000_048_000);
  live.publishLive(a4);
  assert.equal(told, 3);
  assert.deepEqual(seen, [a4]);
  off();
  off2();
  // without readers the gate follows nothing; a reader that comes after a newer answer gets it at once
  const a5 = answer({ block: 6 }, 1_766_000_060_000);
  live.publishLive(a5);
  assert.equal(gate.shown(), a4);
  let late = 0;
  const off3 = gate.subscribe(() => late++);
  assert.equal(late, 1);
  assert.equal(gate.shown(), a5);
  off3();
});

test("the hooks: inside a panel its gate (numbers and age note from one answer), outside it the store itself", () => {
  const { react, seen } = hookReact();
  const live = load("liveStore.ts", { react });
  const a0 = answer({ block: 10 }, 1_766_100_000_000);
  live.publishLive(a0);
  const gate = live.createPanelGate();
  const off = gate.subscribe(() => {});
  gate.setNear(false);
  const a1 = answer({ block: 11 }, 1_766_100_012_000);
  live.publishLive(a1);
  const chain = (s) => s.data.bt;
  // a reader in a far panel (PanelGateContext gives its gate): the answer the panel showed, for its part and its time
  seen.gate = gate;
  assert.equal(live.useLiveSelect(chain), a0.data.bt);
  assert.equal(live.useLive(), a0);
  assert.equal(live.useLiveAsOf("bittensor"), 1_766_100_000_000);
  // PanelShell's own age note reads through the same gate it hands down
  seen.gate = null;
  assert.equal(live.useLiveAsOf("bittensor", gate), 1_766_100_000_000);
  for (const c of seen.calls) assert.equal(c.subscribe, gate.subscribe);
  // outside the panels (the sections' Updated stamps, the quick search): the newest answer
  seen.calls.length = 0;
  assert.equal(live.useLiveSelect(chain), a1.data.bt);
  assert.equal(live.useLiveAsOf("bittensor"), 1_766_100_012_000);
  // null asks the store itself, even inside a panel
  seen.gate = gate;
  assert.equal(live.useLive(null), a1);
  for (const c of seen.calls) assert.equal(c.subscribe, live.subscribeLive);
  // the server and hydration read nothing live (the server's numbers), wherever the reader is
  for (const c of seen.calls) assert.equal(c.server(), null);
  // the panel comes near: every reader in it reads the newest answer
  seen.gate = gate;
  gate.setNear(true);
  assert.equal(live.useLiveSelect(chain), a1.data.bt);
  assert.equal(live.useLiveAsOf("bittensor"), 1_766_100_012_000);
  off();
});

test("the wiring: PanelShell hands its gate to everything inside it and reads its age note through it", () => {
  const shell = read(`${DIR}PanelShell.tsx`);
  assert.match(shell, /const \[gate\] = useState\(createPanelGate\);/);
  assert.match(shell, /return el \? watchNear\(el, gate\.setNear\) : undefined;/);
  assert.match(shell, /const liveAt = useLiveAsOf\(props\.source, gate\);/);
  assert.match(shell, /<PanelGateContext value=\{gate\}>\s*<section\s+ref=\{ref\}/);
  assert.match(shell, /<\/section>\s*<\/PanelGateContext>/);
  // the readers inside the panels take the panel's gate from the context: none names a gate of its own
  const files = ["liveData.ts", "ScreenerTable.tsx", "LiveClock.tsx", "charts/Heatmap.tsx", "SubnetDetail.tsx"];
  for (const f of files) {
    const src = read(`${DIR}${f}`);
    assert.doesNotMatch(src, /useLive(Select|AsOf)?\([^()]*(\([^()]*\)[^()]*)*,\s*(gate|null)\)/, f);
  }
  // the live poll and the server's markup are untouched: the store is still filled by publishLive alone
  assert.match(read(`${DIR}livePoll.ts`), /publishLive\(/);
});

// ---------- near the screen (nearScreen.ts) ----------

/** nearScreen.ts in a stand-in window: an IntersectionObserver and a ResizeObserver to drive by hand, event listeners. */
function nearWindow({ io = true, height = 800 } = {}) {
  const w = { ios: [], ros: [], on: new Map(), now: 0 };
  class IO {
    constructor(cb, opts) {
      this.cb = cb;
      this.opts = opts;
      this.els = new Set();
      this.off = false;
      w.ios.push(this);
    }
    observe(el) {
      this.els.add(el);
    }
    unobserve(el) {
      this.els.delete(el);
    }
    disconnect() {
      this.els.clear();
      this.off = true;
    }
  }
  class RO {
    constructor(cb) {
      this.cb = cb;
      this.off = false;
      w.ros.push(this);
    }
    observe(el) {
      this.el = el;
    }
    disconnect() {
      this.off = true;
    }
  }
  const globals = {
    IntersectionObserver: io ? IO : undefined,
    ResizeObserver: RO,
    addEventListener: (type, fn) => w.on.set(type, fn),
    removeEventListener: (type, fn) => {
      if (w.on.get(type) === fn) w.on.delete(type);
    },
    window: { innerHeight: height },
    document: { documentElement: { tag: "html" } },
    performance: { now: () => w.now },
  };
  w.mod = load("nearScreen.ts", {}, globals);
  w.fire = (type) => w.on.get(type)();
  /** The observer's reading of `el` at time `time`. */
  w.read = (el, isIntersecting, time = w.now) => w.ios.at(-1).cb([{ target: el, isIntersecting, time }]);
  return w;
}
const panel = (top, height = 400) => ({ rect: { top, bottom: top + height, height }, getBoundingClientRect() { return this.rect; } });

test("near the screen: one observer, a screen of margin above and below, every panel starting near", () => {
  const w = nearWindow();
  const a = panel(0);
  const b = panel(5000);
  const told = { a: [], b: [] };
  const offA = w.mod.watchNear(a, (n) => told.a.push(n));
  const offB = w.mod.watchNear(b, (n) => told.b.push(n));
  assert.equal(w.ios.length, 1);
  assert.equal(w.ios[0].opts.rootMargin, "100% 0px");
  assert.deepEqual([...w.ios[0].els], [a, b]);
  // nothing is told until a reading says otherwise
  assert.deepEqual(told, { a: [], b: [] });
  w.read(b, false, 5);
  w.read(a, true, 5);
  assert.deepEqual(told, { a: [], b: [false] });
  w.read(b, false, 6);
  assert.deepEqual(told.b, [false]);
  w.read(b, true, 7);
  assert.deepEqual(told.b, [false, true]);
  offA();
  offB();
});

test("near the screen: a jump that lands on a far panel marks it near at its scroll event, before the frame that draws it", () => {
  for (const event of ["scroll", "hashchange", "resize", "page size"]) {
    const w = nearWindow();
    const far = panel(3000);
    const away = panel(9000);
    const empty = panel(100, 0);
    const told = { far: [], away: [], empty: [] };
    for (const [k, el] of Object.entries({ far, away, empty })) w.mod.watchNear(el, (n) => told[k].push(n));
    for (const el of [far, away, empty]) w.read(el, false, 1);
    told.far.length = told.away.length = told.empty.length = 0;
    // the jump: the far panel is now in the view, before the observer's next reading
    far.rect = { top: 40, bottom: 440, height: 400 };
    w.now = 50;
    if (event === "page size") w.ros[0].cb();
    else w.fire(event);
    assert.deepEqual(told.far, [true], event);
    // a panel still off screen, or with nothing drawn, stays far
    assert.deepEqual(told.away, [], event);
    assert.deepEqual(told.empty, [], event);
    // the observer's reading taken before that (its task comes a frame late) cannot undo it; a newer one can
    w.read(far, false, 49);
    assert.deepEqual(told.far, [true], event);
    w.read(far, false, 50);
    assert.deepEqual(told.far, [true, false], event);
  }
  const w = nearWindow();
  assert.equal(w.on.size, 0);
  const off = w.mod.watchNear(panel(0), () => {});
  // the page's size is followed on the root element; scroll and resize are passive
  assert.deepEqual(w.ros[0].el, { tag: "html" });
  assert.deepEqual([...w.on.keys()].sort(), ["afterprint", "beforeprint", "hashchange", "resize", "scroll"]);
  off();
});

test("near the screen: the observer's near counts from its reading's time, so a later far reading in a late task still applies", () => {
  // a busy phone: the observer's task runs frames after its readings (a fling past a panel's zone)
  const w = nearWindow();
  const a = panel(5000);
  const told = [];
  w.mod.watchNear(a, (n) => told.push(n));
  w.now = 1;
  w.read(a, false, 1);
  // both readings in one task at 30: near at 10, far again at 20
  w.now = 30;
  w.ios[0].cb([
    { target: a, isIntersecting: true, time: 10 },
    { target: a, isIntersecting: false, time: 20 },
  ]);
  assert.deepEqual(told, [false, true, false]);
  // the far reading in a later task: near read at 10 and run at 15, far read at 12 and run at 20
  const b = panel(5000);
  const toldB = [];
  w.mod.watchNear(b, (n) => toldB.push(n));
  w.read(b, false, 1);
  w.now = 45;
  w.read(b, true, 40);
  w.now = 50;
  w.read(b, false, 42);
  assert.deepEqual(toldB, [false, true, false]);
  // a jump's own near (`check`) is stamped when it ran: a far reading taken before it is still out of date
  b.rect = { top: 40, bottom: 440, height: 400 };
  w.now = 60;
  w.fire("scroll");
  w.read(b, false, 59);
  assert.deepEqual(toldB, [false, true, false, true]);
});

test("near the screen: printing shows every panel's newest numbers, then each panel goes back to what its place says", () => {
  const w = nearWindow({ height: 800 });
  const els = [panel(0), panel(1200), panel(2000), panel(-1500)];
  const told = els.map(() => []);
  els.forEach((el, i) => w.mod.watchNear(el, (n) => told[i].push(n)));
  els.forEach((el, i) => w.read(el, i === 0, 1));
  w.fire("beforeprint");
  assert.deepEqual(told, [[], [false, true], [false, true], [false, true]]);
  w.fire("afterprint");
  // within a screen of the view: near; further: far
  assert.deepEqual(told, [[], [false, true], [false, true, false], [false, true, false]]);
});

test("near the screen: the last panel gone stops the observers and the listeners; none without IntersectionObserver", () => {
  const w = nearWindow();
  const offs = [panel(0), panel(900)].map((el) => w.mod.watchNear(el, () => {}));
  offs[0]();
  assert.equal(w.ios[0].off, false);
  offs[1]();
  assert.equal(w.ios[0].off, true);
  assert.equal(w.ros[0].off, true);
  assert.equal(w.on.size, 0);
  // a panel watched again starts a new observer
  const off = w.mod.watchNear(panel(0), () => {});
  assert.equal(w.ios.length, 2);
  off();
  // a browser without IntersectionObserver: every panel stays near, the page as it was
  const old = nearWindow({ io: false });
  const told = [];
  const offOld = old.mod.watchNear(panel(5000), (n) => told.push(n));
  old.now = 10;
  assert.equal(old.ios.length, 0);
  assert.equal(old.on.size, 0);
  offOld();
  assert.deepEqual(told, []);
});

// ---------- the quick search, live while the screener is far (quickFindStore.ts) ----------

test("the quick search: the screener's own rows at the read they are at; at a newer read, the screener's rows made once", () => {
  const liveStore = load("liveStore.ts");
  const store = load("quickFindStore.ts", { "./liveStore": liveStore });
  const A = { block: 9_645_845 };
  const B = { block: 9_645_846 };
  const C = { block: 9_645_847 };
  const made = [];
  const again = (bt) => {
    made.push(bt);
    return [{ netuid: 4, name: "Targon", rank: 3, priceTao: bt ? bt.block / 1e9 : null }];
  };
  const rowsA = again(A);
  made.length = 0;
  liveStore.publishLive(answer(A, 1_766_200_000_000));
  let told = 0;
  const off = store.subscribeRows(() => told++);
  store.publishQuickRows(rowsA, A, again);
  assert.equal(told, 1);
  assert.equal(store.quickRowsNow(), rowsA);
  // a newer read while the screener is far: its rows at that read, made once for that read
  liveStore.publishLive(answer(B, 1_766_200_012_000));
  const atB = store.quickRowsNow();
  assert.notEqual(atB, rowsA);
  assert.deepEqual(atB, [{ netuid: 4, name: "Targon", rank: 3, priceTao: B.block / 1e9 }]);
  assert.equal(store.quickRowsNow(), atB);
  assert.deepEqual(made, [B]);
  liveStore.publishLive(answer(C, 1_766_200_024_000));
  assert.deepEqual(store.quickRowsNow()[0].priceTao, C.block / 1e9);
  assert.deepEqual(made, [B, C]);
  // the screener comes near and draws C: its own array again, nothing made
  const rowsC = again(C);
  made.length = 0;
  store.publishQuickRows(rowsC, C, again);
  assert.equal(told, 2);
  assert.equal(store.quickRowsNow(), rowsC);
  assert.deepEqual(made, []);
  // the same rows, read and derivation: nothing to tell
  store.publishQuickRows(rowsC, C, again);
  assert.equal(told, 2);
  // rows published alone (no read, no derivation): those rows, whatever the read
  const plain = [{ netuid: 64, name: "Chutes", rank: 1, priceTao: null }];
  store.publishQuickRows(plain);
  assert.equal(store.quickRowsNow(), plain);
  store.publishQuickRows([]);
  assert.deepEqual(store.quickRowsNow(), []);
  off();
});

test("the quick search follows the rows and the live reads while its results show, and nothing while closed", () => {
  const { react, seen } = hookReact();
  const liveStore = load("liveStore.ts");
  const store = load("quickFindStore.ts", { react, "./liveStore": liveStore });
  store.useQuickRows(true);
  store.useQuickRows(false);
  const [open, closed] = seen.calls;
  let n = 0;
  const off = open.subscribe(() => n++);
  liveStore.publishLive(answer({ block: 1 }, 1_766_300_000_000));
  store.publishQuickRows([{ netuid: 1, name: "Apex", rank: 9, priceTao: null }]);
  assert.equal(n, 2);
  off();
  liveStore.publishLive(answer({ block: 2 }, 1_766_300_012_000));
  store.publishQuickRows([]);
  assert.equal(n, 2);
  let m = 0;
  const offClosed = closed.subscribe(() => m++);
  liveStore.publishLive(answer({ block: 3 }, 1_766_300_024_000));
  store.publishQuickRows([{ netuid: 2, name: "Omron", rank: 40, priceTao: null }]);
  assert.equal(m, 0);
  offClosed();
  // nothing on the server or at hydration
  assert.deepEqual(open.server(), []);
});

// ---------- the subnet multiples' columns (SubnetMultiples.tsx) ----------

test("the multiples' columns: worked out from the measured width by the stylesheet's own rule, never read from the page", () => {
  const sm = load("charts/SubnetMultiples.tsx", {
    "@/lib/hub/charts/multiples": {},
    "@/lib/hub/format": {},
    "./ChartFigure": {},
    "./SubnetText": {},
    "./useChartWidth": {},
  });
  const css = read("app/(swarm)/swarm/hub/charts-bittensor.css");
  const hub = read("app/(swarm)/swarm/hub/hub.css");
  // charts-bittensor.css: 5 columns, 2 under an 880 px panel body (the size container)
  assert.match(css, /^\.sm \{[^}]*grid-template-columns: repeat\(5, minmax\(0, 1fr\)\);/m);
  const two = css.match(/@container \(max-width: (\d+)px\) \{\s*\.sm \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/);
  assert.ok(two);
  assert.equal(sm.SM_FIVE_FROM, Number(two[1]) + 1);
  assert.match(hub, /^\.p-body \{ container-type: inline-size; \}/m);
  // hub.css: the figure's side padding between the panel body and the grid, 20 px a side
  const body = hub.match(/^\.c-body \{[^}]*padding: \d+px (\d+)px \d+px; \}/m);
  assert.ok(body);
  assert.equal(sm.SM_BODY_SIDES, 2 * Number(body[1]));
  // 16 px a side under a 641 px window, where the body is far under 880 px: 2 columns either way
  const phone = hub.match(/@media \(max-width: (\d+)px\) \{ \.c-body \{ padding: \d+px (\d+)px \d+px; \}/);
  assert.ok(phone);
  assert.ok(Number(phone[1]) < sm.SM_FIVE_FROM);
  // the rule at its edge and beyond (the grid's width, the body's less its padding)
  assert.equal(sm.smCols(839), 2);
  assert.equal(sm.smCols(840), 5);
  // (the measured width is whole pixels: clientWidth)
  for (const [gridW, cols] of [[296, 2], [408, 2], [560, 2], [720, 2], [839, 2], [840, 5], [1000, 5], [1360, 5]]) assert.equal(sm.smCols(gridW), cols, String(gridW));
  // the old read of the grid's computed columns (a forced layout in the hydration task) is gone
  const src = read(`${DIR}charts/SubnetMultiples.tsx`);
  assert.doesNotMatch(src, /getComputedStyle|gridTemplateColumns|useLayoutEffect/);
  assert.match(src, /const cols = gridW === null \? null : smCols\(gridW\);/);
});

// ---------- the heatmaps' places (lib/hub/charts/heatmap.ts) ----------

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const COINS = marketCoins(parseMarks(JSON.parse(gunzipSync(readFileSync(fx("hl-meta-ctxs-2026-12-04.json.gz"))).toString("utf8"))).coins);
const SUBNETS = JSON.parse(readFileSync(fx("bt-heatmap-items-2026-12-04.json"), "utf8")).items.map((s) => ({ ...s, priceTao: null }));
const CASES = [
  ["market vol", marketTiles(COINS, "vol"), { steps: MARKET_STEPS, caption: "24H change", logos: false, otherWords: marketOtherWords("vol") }],
  ["market oi", marketTiles(COINS, "oi"), { steps: MARKET_STEPS, caption: "24H change", logos: false, otherWords: marketOtherWords("oi") }],
  ["subnets 1d", subnetTiles(SUBNETS, "1d"), { steps: SUBNET_STEPS["1d"], caption: "24H change", logos: true, otherWords: subnetOtherWords("1d") }],
];
/** Every node, groups opened. */
const flat = (nodes) => nodes.flatMap((n) => (n.t === "g" ? [n, ...flat(n.kids)] : [n]));
/** A live price: every change moved (some to a wider text, some across a shade), the sizes as they were. */
const tick = (tiles) => tiles.map((t, i) => ({ ...t, change: t.change === null ? null : i % 3 === 0 ? -t.change * 7.31 - 0.1234 : t.change + 0.004 }));

test("the heatmaps' places kept between layouts draw exactly what a fresh layout draws, phones (Other N) and desktops", () => {
  for (const [name, tiles, base] of CASES) {
    for (const width of [408, 760, 1000, 1440]) {
      const opts = { ...base, merge: width < 640 };
      const fresh = layoutHeatmap(tiles, width, opts);
      const geometry = heatGeometryCache();
      assert.deepEqual(layoutHeatmap(tiles, width, { ...opts, geometry }), fresh, `${name} ${width}`);
      // the second layout takes the kept places
      assert.equal(geometry.size, 1);
      const kept = [...geometry.values()][0];
      assert.deepEqual(layoutHeatmap(tiles, width, { ...opts, geometry }), fresh, `${name} ${width} kept`);
      assert.equal([...geometry.values()][0], kept);
    }
  }
});

test("a live price: the places are kept, and every fill, label (fitted again) and tooltip is made again", () => {
  for (const [name, tiles, base] of CASES) {
    for (const width of [408, 1440]) {
      const opts = { ...base, merge: width < 640 };
      const geometry = heatGeometryCache();
      const before = layoutHeatmap(tiles, width, { ...opts, geometry });
      const kept = [...geometry.values()][0];
      const moved = tick(tiles);
      const after = layoutHeatmap(moved, width, { ...opts, geometry });
      assert.deepEqual(after, layoutHeatmap(moved, width, opts), `${name} ${width}`);
      assert.equal(geometry.size, 1);
      assert.equal([...geometry.values()][0], kept);
      // the tiles stay where they were; what they say and their shade changed
      const rects = (m) => flat(m.nodes).filter((n) => n.t === "g" && n.k).map((g) => [g.k, g.kids[0].x, g.kids[0].y, g.kids[0].w, g.kids[0].h].join());
      assert.deepEqual(rects(after), rects(before));
      const said = (m) => flat(m.nodes).filter((n) => n.t === "text").map((n) => n.s).join("|");
      assert.notEqual(said(after), said(before));
    }
  }
  // a wider change's text is fitted again: some tile shows fewer lines (or a shorter label) than before
  const opts = { ...CASES[2][2], merge: true };
  const geometry = heatGeometryCache();
  const lines = (m) => new Map(m.nodes.filter((n) => n.t === "g").map((g) => [g.k, flat(g.kids).filter((n) => n.t === "text").length]));
  const was = lines(layoutHeatmap(CASES[2][1], 408, { ...opts, geometry }));
  const now = lines(layoutHeatmap(tick(CASES[2][1]), 408, { ...opts, geometry }));
  assert.ok([...now].some(([k, n]) => n !== was.get(k)));
});

test("the places: by the sizes, the width and the phone rule; the last six kept", () => {
  const [, tiles, base] = CASES[0];
  const geometry = heatGeometryCache();
  layoutHeatmap(tiles, 408, { ...base, merge: true, geometry });
  layoutHeatmap(tiles, 408, { ...base, merge: false, geometry });
  assert.equal(geometry.size, 2);
  // a size that changes (a new volume) is a new place
  layoutHeatmap(tiles.map((t, i) => (i === 0 ? { ...t, size: t.size * 2 } : t)), 408, { ...base, merge: true, geometry });
  assert.equal(geometry.size, 3);
  const keys = [...geometry.keys()];
  for (const w of [500, 600, 700]) layoutHeatmap(tiles, w, { ...base, merge: false, geometry });
  assert.equal(geometry.size, 6);
  // the seventh pushes out the oldest
  layoutHeatmap(tiles, 800, { ...base, merge: false, geometry });
  assert.equal(geometry.size, 6);
  assert.ok(!geometry.has(keys[0]));
  // the one asked again goes last, so the next oldest goes first
  assert.equal([...geometry.keys()][0], keys[1]);
  layoutHeatmap(tiles, 408, { ...base, merge: false, geometry });
  assert.equal([...geometry.keys()].at(-1), keys[1]);
  layoutHeatmap(tiles, 900, { ...base, merge: false, geometry });
  assert.equal(geometry.size, 6);
  assert.ok(geometry.has(keys[1]));
  assert.ok(!geometry.has(keys[2]));
  // heatGeometry alone: every drawn tile once, its own place or merged on phones, the largest kept
  const sizes = tiles.filter((t) => t.size > 0).map((t) => t.size);
  const box = { x: 0, y: 0, w: 408, h: heatHeights(408).tiles };
  const phone = heatGeometry(sizes, box, true);
  assert.deepEqual([...phone.own, ...phone.merged].sort((a, b) => a - b), sizes.map((_, i) => i));
  assert.ok(phone.merged.length > 0);
  assert.ok(Math.min(...phone.own.map((i) => sizes[i])) >= Math.max(...phone.merged.map((i) => sizes[i])));
  assert.equal(phone.otherSize, phone.merged.reduce((s, i) => s + sizes[i], 0));
  assert.equal(phone.rects.size, phone.own.length + 1);
  const desk = heatGeometry(sizes, { ...box, w: 1440, h: heatHeights(1440).tiles }, false);
  assert.deepEqual(desk.own, sizes.map((_, i) => i));
  assert.deepEqual(desk.merged, []);
  // the heatmaps keep one cache each, given to every layout
  const heat = read(`${DIR}charts/Heatmap.tsx`);
  assert.equal(heat.match(/const \[geometry\] = useState\(heatGeometryCache\);/g).length, 2);
  assert.equal(heat.match(/,\s*geometry,?\s*\}\)/g).length, 2);
});
