// The members' terminal (Dec 28, 2026; Jesus: "a modular terminal section in the paid part where people can add and
// organize the different subnets, metrics they're looking at or for"): a layout kept in the browser and changed, the sums
// behind the tiles, and a wallet read by the visitor's own browser.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { accountKey, bytesOf, freeTao, stakesOf, walletAsks } from "../lib/hub/myWallet.ts";
import { activity, orders, since } from "../lib/hub/activity.ts";
import * as T from "../lib/hub/terminal.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const near = (a, b, e = 1e-9) => assert.ok(a !== null && Math.abs(a - b) <= e, `${a} is not ${b}`);
const DAY = 86_400_000;

// ---------- the layout

test("every starting screen is a layout this version reads back the same, inside 12 columns, with no tile under its least size", () => {
  for (const { key } of T.SCREENS) {
    const l = T.STARTS[key];
    assert.deepEqual(T.parseLayout(JSON.parse(JSON.stringify(l))), l, key);
    for (const t of l.tiles) {
      const s = T.TILES[t.kind];
      assert.ok(t.w >= s.minW && t.w <= T.COLUMNS && t.h >= s.minH && t.h <= T.MAX_H, `${key} ${t.kind}`);
      assert.ok(!t.sort || t.cols.includes(t.sort), `${key}: sorted by a column it shows`);
    }
  }
  // no wallet and no pick of his is in what a member starts with
  assert.ok(!T.SCREENS.some(({ key }) => T.STARTS[key].tiles.some((t) => t.addr || t.ns)));
});

/** Where the grid puts each tile (CSS grid, dense): the rows used, and the cells left empty. */
function packed({ tiles }) {
  const taken = new Set();
  let rows = 0;
  for (const t of tiles) {
    const free = (x, y) => {
      for (let i = 0; i < t.w; i++) for (let j = 0; j < t.h; j++) if (taken.has(`${x + i},${y + j}`)) return false;
      return true;
    };
    let [x, y] = [0, 0];
    while (!free(x, y)) if (++x + t.w > T.COLUMNS) [x, y] = [0, y + 1];
    for (let i = 0; i < t.w; i++) for (let j = 0; j < t.h; j++) taken.add(`${x + i},${y + j}`);
    rows = Math.max(rows, y + t.h);
  }
  return { rows, empty: rows * T.COLUMNS - taken.size };
}

test("one screen of the Terminal is all of it (Jesus, Dec 29, 2026): every start is ten rows with no hole, and the rows share the window's height", () => {
  for (const { key } of T.SCREENS) assert.deepEqual(packed(T.STARTS[key]), { rows: T.FIT, empty: 0 }, key);
  const css = read("app/(swarm)/swarm/terminal/_components/terminal.css");
  assert.match(css, /@media \(min-width: 1024px\) \{[\s\S]*?\.tm-grid \{ grid-auto-rows: minmax\(44px, 1fr\);[^}]*min-height: calc\(100dvh - var\(--ga-h\) - var\(--row\) - var\(--foot\) - 16px\); \}/);
  // what is in a tile never makes it taller, or the rows would not fit
  assert.match(css, /\.tm-tile \{[^}]*container-type: size; \}/);
  // less room for a row only where a mouse points
  const dense = css.slice(css.indexOf("(hover: hover) and (pointer: fine) {"), css.indexOf("/* ---------- a phone or a tablet"));
  assert.ok(dense.includes(".tm-table tbody :is(th, td) { height: 36px; }"));
  assert.ok(!/min-height: 3[26]px|height: 36px/.test(css.replace(dense, "")), "a finger keeps its 44 px");
  // on a phone one tile at a time, its tab over it and always there
  assert.match(css, /\.tm-tabs \{ position: sticky; top: var\(--ga-h\);/);
  assert.match(read("app/(swarm)/swarm/terminal/_components/Terminal.tsx"), /layout=\{narrow \? \{ v: 1, tiles: \[tab\] \} : layout\}/);
  assert.deepEqual(Object.keys(T.TABS).sort(), [...T.KINDS].sort());
  for (const w of Object.values(T.TABS)) assert.ok(w.length <= 9, w);
});

test("a screen kept from before that nobody arranged gets the new start with what was chosen in it; an arranged one is never touched", () => {
  const was = { v: 1, tiles: [
    { id: "t1", kind: "chart", w: 7, h: 6, n: 4, range: "1d", ind: ["ema21"] }, { id: "t2", kind: "list", w: 5, h: 6, cols: ["price", "h1", "d1", "vol"], sort: "vol" },
    { id: "t3", kind: "tape", w: 4, h: 6, go: true, n: 4 }, { id: "t4", kind: "holders", w: 4, h: 6, n: 4 }, { id: "t5", kind: "trending", w: 4, h: 6 },
  ] };
  const kept = (trader) => T.parseSaved(JSON.stringify({ v: 1, on: "trader", screens: { trader } })).screens.trader;
  const now = kept(was);
  assert.deepEqual(now.tiles.map((t) => `${t.kind}${t.w}x${t.h}`), T.STARTS.trader.tiles.map((t) => `${t.kind}${t.w}x${t.h}`));
  const of = (kind) => now.tiles.find((t) => t.kind === kind);
  assert.deepEqual([of("chart").n, of("chart").range, of("chart").ind, of("stats").n, of("tape").go, of("tape").n], [4, "1d", ["ema21"], 4, true, 4]);
  // under the chart, where its owners were: the trades of the subnet it was on
  const last = (l) => l.tiles.filter((t) => t.kind === "tape").at(-1);
  assert.deepEqual(last(now), { ...last(T.STARTS.trader), n: 4 });
  // its own numbers were the start's own, so it gets the new ones; its order was the member's
  assert.deepEqual([of("list").cols, of("list").sort], [["price", "d1", "vol"], "vol"]);
  assert.equal(new Set(now.tiles.map((t) => t.id)).size, now.tiles.length);
  // and so does the start of the day before, whose numbers stay as they were
  const day = kept({ v: 1, tiles: [["list", 3, 10], ["chart", 6, 6, 51], ["trending", 3, 5], ["tape", 3, 5], ["stats", 3, 4, 51], ["holders", 3, 4, 51]].map(([kind, w, h, n], i) => ({ id: `t${i + 1}`, kind, w, h, n })) });
  assert.deepEqual(day.tiles.map((t) => [t.kind, t.n, t.go]), [["news", undefined, undefined], ["chart", 51, undefined], ["trending", undefined, undefined], ["tape", undefined, undefined], ["stats", 51, undefined], ["tape", 51, true], ["list", undefined, undefined]]);
  // and the one with the tall watchlist, the order it was put in kept
  const tall = kept({ v: 1, tiles: [["list", 3, 10], ["chart", 6, 6, 8], ["trending", 3, 5], ["tape", 3, 5], ["stats", 3, 4, 8], ["tape", 3, 4, 8, true]].map(([kind, w, h, n, go], i) => ({ id: `t${i + 1}`, kind, w, h, n, go, ...(i ? {} : { cols: ["price", "d1", "vol"], sort: "d1" }) })) });
  assert.deepEqual(tall.tiles.map((t) => `${t.kind}${t.w}x${t.h}`), T.STARTS.trader.tiles.map((t) => `${t.kind}${t.w}x${t.h}`));
  assert.deepEqual([tall.tiles.at(-1).sort, tall.tiles[1].n, last(tall).n], ["d1", 8, 8]);
  const own = { v: 1, tiles: was.tiles.map((t, i) => (i ? t : { ...t, w: 8 })) };
  assert.deepEqual(kept(own), T.parseLayout(own));
});

test("a watchlist holds what the member starred, and nothing else unless it is told to (Jesus, Dec 29, 2026: \"I'm supposed to star things to add to my watchlist\")", () => {
  const list = (key) => T.STARTS[key].tiles.filter((t) => t.kind === "list").map((t) => t.all === true);
  assert.deepEqual([list("trader"), list("holder")], [[false], [true]], "every subnet by its score is the long term screen's");
  assert.equal(T.addTile(T.STARTS.holder, "list").tiles.at(-1).all, false, "one that is added is a watchlist on every screen");
  const kept = (key, tiles) => T.parseSaved(JSON.stringify({ v: 1, on: key, screens: { [key]: { v: 1, tiles } } })).screens[key].tiles.map((t) => t.all);
  const l = { id: "a", kind: "list", w: 5, h: 7 };
  assert.deepEqual([kept("trader", [l]), kept("holder", [l]), kept("holder", [{ ...l, all: false }]), kept("trader", [{ ...l, all: true }]), kept("trader", [{ ...l, all: 1 }])], [[undefined], [true], [false], [true], [undefined]]);
  assert.deepEqual(kept("holder", [{ ...l, ns: [51] }]), [undefined], "its own picks become stars");
  const tiles = read("app/(swarm)/swarm/terminal/_components/Tiles.tsx");
  assert.match(tiles, /t\.all \? view\.rows : \(starred \?\? \[\]\)\.flatMap/);
  assert.match(tiles, /if \(!all\.length\) return <div className="tm-none-yet">/);
});

test("a kept layout is made safe: what is unknown is dropped, sizes are held, ids are never twice the same", () => {
  assert.equal(T.parseLayout(null), null);
  assert.equal(T.parseLayout({ v: 2, tiles: [] }), null);
  assert.equal(T.parseLayout({ v: 1, tiles: "x" }), null);
  const got = T.parseLayout({ v: 1, tiles: [
    { id: "a", kind: "chart", w: 99, h: -4, n: 64, pin: true, range: "7d" },
    { id: "a", kind: "list", w: "5", cols: ["price", "nope", "price", "d1"], ns: [3, 3, 0, -1, 2.5, "9", 51], sort: "d1", up: true },
    { id: "<img>", kind: "wallet", addr: "5GaTCa1ZEBTjfiSq9965mvaDkc8YgWnsHzrdVXMmmzWDy3iJ", back: "d9" },
    { id: "z", kind: "wallet", addr: "javascript:alert(1)", range: "9y", n: 1.5 },
    { id: "q", kind: "constructor" }, { id: "p", kind: "__proto__" }, null, 7,
  ] });
  assert.deepEqual(got.tiles, [
    { id: "a", kind: "chart", w: 12, h: 4, n: 64, pin: true, range: "7d" },
    { id: "t1", kind: "list", w: 5, h: 5, ns: [3, 51], cols: ["price", "d1"], sort: "d1", up: true },
    { id: "t2", kind: "wallet", w: 5, h: 8, addr: "5GaTCa1ZEBTjfiSq9965mvaDkc8YgWnsHzrdVXMmmzWDy3iJ" },
    { id: "z", kind: "wallet", w: 5, h: 8 },
  ]);
  const many = T.parseLayout({ v: 1, tiles: Array.from({ length: 200 }, () => ({ kind: "tape" })) });
  assert.equal(many.tiles.length, T.MAX_TILES);
  assert.equal(new Set(many.tiles.map((t) => t.id)).size, T.MAX_TILES);
});

test("filters: only the ones this version has, only on the lists, by the dollars now; a number nobody knows passes none", () => {
  const kept = (kind, cut) => T.parseLayout({ v: 1, tiles: [{ id: "a", kind, cut }] }).tiles[0].cut;
  assert.deepEqual(kept("list", { cap: "l", vol: "xx", score: "hold", other: 1 }), { cap: "l", score: "hold" });
  assert.equal(kept("list", { cap: 5 }), undefined);
  assert.equal(kept("tape", { cap: "l" }), undefined);
  const r = { cap: 20_000, px: 0.01, vol: 100, verdict: "hold" };
  const at = (cut, px = 0.01, row = r) => T.keeps(row, cut, { px, usd: 200 });
  // 20,000 TAO at $200 is $4M; the price up half, $6M
  assert.deepEqual([at(undefined), at({ cap: "m" }), at({ cap: "l" }), at({ cap: "l" }, 0.015), at({ cap: "s" })], [true, true, false, true, false]);
  assert.deepEqual([at({ vol: "s" }), at({ vol: "m" }), at({ score: "hold" }), at({ score: "trade" }), at({ cap: "m", vol: "m" })], [true, false, true, false, false]);
  assert.equal(at({ cap: "s" }, 0.01, { ...r, cap: null }), false);
  for (const list of Object.values(T.CUTS)) assert.equal(new Set(list.map((c) => c.key)).size, list.length);
});

test("a subnet tapped: every tile of one subnet goes to it, and the trades told to follow; TAO has only a chart", () => {
  const l = T.parseLayout({ v: 1, tiles: [
    { id: "a", kind: "chart", n: 64 }, { id: "b", kind: "holders", n: 64 }, { id: "c", kind: "stats", n: 64, pin: true }, { id: "d", kind: "tape" }, { id: "e", kind: "moves", go: true }, { id: "f", kind: "tape", n: 8 },
  ] });
  const ns = (x) => x.tiles.map((t) => t.n);
  assert.deepEqual(ns(T.lookAt(l, 51)), [51, 51, 64, undefined, 51, 8]);
  assert.deepEqual(ns(T.lookAt(T.lookAt(l, 51), 0)), [0, 51, 64, undefined, 51, 8], "TAO's own trades are none: they stay on the subnet they had");
});

test("the trader's screen (Jesus, Dec 29, 2026): the loaded subnet's trades under its chart, its holders a tab of its rating", () => {
  const [news, chart, , all, stats, trades, list] = T.STARTS.trader.tiles;
  // "I'd much rather a news flow than watchlist tbh or make watchlist much smaller"
  assert.deepEqual([news.kind, news.h, list.kind, list.h], ["news", 7, "list", 3]);
  assert.deepEqual([chart.kind, all.kind, all.n, stats.kind, trades.kind, trades.go, trades.n], ["chart", "tape", undefined, "stats", "tape", true, chart.n]);
  assert.deepEqual(T.lookAt(T.STARTS.trader, 51).tiles.map((t) => t.n), [undefined, 51, undefined, undefined, 51, 51, undefined]);
  assert.ok(!T.STARTS.trader.tiles.some((t) => t.kind === "holders"));
  const one = (o) => T.parseLayout({ v: 1, tiles: [{ id: "a", w: 3, h: 4, ...o }] }).tiles[0];
  assert.deepEqual([one({ kind: "stats", tab: "holders" }).tab, one({ kind: "stats", tab: "x" }).tab, one({ kind: "chart", tab: "holders" }).tab], ["holders", undefined, undefined]);
  // the watchlist's other side is the starred wallets
  assert.deepEqual([one({ kind: "list", tab: "wallets" }).tab, one({ kind: "list", tab: "holders" }).tab, one({ kind: "stats", tab: "wallets" }).tab], ["wallets", undefined, undefined]);
  assert.deepEqual([one({ kind: "tape", min: "1000" }).min, one({ kind: "tape", min: "100" }).min, one({ kind: "tape", min: 1000 }).min, one({ kind: "list", min: "1000" }).min], ["1000", undefined, undefined, undefined]);
  const tiles = read("app/(swarm)/swarm/terminal/_components/Tiles.tsx");
  assert.match(tiles, /t\.n \? <NetTrades view=\{whales\} n=\{t\.n\}/);
  assert.match(tiles, /\{ key: "rating", label: "Rating" \},\n {2}\{ key: "holders", label: "Holders" \},/);
});

test("the portfolio is the Terminal's fifth screen (Jesus, Dec 29, 2026: \"My own should be portfolio\"), and what a member had on My own stands under it", () => {
  assert.deepEqual(T.SCREENS.map((s) => s.label), ["Trader", "Radar", "Whales", "Long term", "Portfolio"]);
  assert.deepEqual(T.STARTS.portfolio.tiles.map((t) => t.kind), ["wallet", "chart", "alerts", "stats"]);
  const w = "5GaTCa1ZEBTjfiSq9965mvaDkc8YgWnsHzrdVXMmmzWDy3iJ";
  const kept = (tiles, on = "own") => T.parseSaved(JSON.stringify({ v: 1, on, screens: { own: { v: 1, tiles } } }));
  assert.deepEqual(kept([]), { v: 1, on: "portfolio", screens: {} }, "an empty one is the new start");
  const all = kept([{ id: "t1", kind: "movers", w: 4, h: 5 }, { id: "x", kind: "wallet", w: 4, h: 5 }, { id: "y", kind: "wallet", w: 4, h: 5, addr: w }]).screens.portfolio.tiles;
  assert.deepEqual(all.map((t) => t.kind), ["wallet", "chart", "alerts", "stats", "movers", "wallet"]);
  assert.equal(all.at(-1).addr, w, "a typed wallet is there until the browser has moved it to the portfolio");
  assert.equal(new Set(all.map((t) => t.id)).size, all.length);
  const store = read("app/(swarm)/swarm/terminal/_components/store.ts");
  assert.match(store, /addWallets\(own\);/);
  // no row of coins over the tiles any more ("kinda odd to have there when the other tabs exist")
  assert.ok(!readdirSync(new URL("app/(swarm)/swarm/terminal/_components/", root)).includes("Strip.tsx"));
  assert.doesNotMatch(read("app/(swarm)/swarm/terminal/_components/terminal.css"), /tm-strip/);
});

test("the activity feed: one list, the newest on top; an order split into many is one line; a followed wallet's trades all count", () => {
  const t = (id, ts, w, n, buy, tao) => ({ id, block: 1, ts, w, n, buy, tao });
  // the newest first, as the tape keeps them
  const trades = [t("e", 500_000, "aa", 64, true, 4), t("d", 490_000, "bb", 64, true, 1), t("c", 440_000, "aa", 64, true, 3), t("b", 430_000, "aa", 64, false, 9), t("a", 100_000, "aa", 64, true, 2)];
  assert.deepEqual(orders(trades).map((o) => [o.key, o.at, o.tao]), [["c", 500_000, 7], ["d", 490_000, 1], ["b", 430_000, 9], ["a", 100_000, 2]]);
  const all = activity({ trades, moves: [{ netuid: 8, at: 495_000, ch: -0.07, on: true }], fresh: [{ n: 145, at: 1, from: null }, { n: 9, at: -8 * DAY, from: null }], whales: [{ move: ["5G", 51, -90], tao: -600 }], min: 5, mine: new Set(["bb"]), now: 600_000 });
  assert.deepEqual(all.map((a) => `${a.is} ${a.n}`), ["trade 64", "move 8", "trade 64", "trade 64", "new 145", "whale 51"]);
  assert.deepEqual([all[5].buy, all[5].tao, all[5].at], [false, 600, 600_000 - DAY]);
  assert.equal(all[2].w, "bb");
  assert.deepEqual([3_000, 40_000, 65_000, 3 * 3_600_000, 47 * 3_600_000, 3 * DAY].map(since), ["Now", "36s", "1m", "3h", "47h", "3d"]);
});

test("what the browser kept: broken text starts afresh, one broken screen costs only itself", () => {
  for (const bad of [null, "", "{", "[]", "7", '{"v":9}']) assert.deepEqual(T.parseSaved(bad), T.FRESH);
  const l = { v: 1, tiles: [{ id: "a", kind: "tape", w: 4, h: 5 }] };
  assert.deepEqual(T.parseSaved(JSON.stringify({ v: 1, on: "whales", screens: { trader: l, whales: { v: 7 }, other: l } })), { v: 1, on: "whales", screens: { trader: l } });
  assert.equal(T.parseSaved(JSON.stringify({ v: 1, on: "nope", screens: {} })).on, "trader");
});

test("add, move, size, take away, and a tapped subnet goes to every chart that is not pinned", () => {
  let l = { v: 1, tiles: [] };
  for (const k of T.KINDS) l = T.addTile(l, k);
  assert.deepEqual(l.tiles.map((t) => t.kind), T.KINDS);
  assert.equal(new Set(l.tiles.map((t) => t.id)).size, T.KINDS.length);
  const ids = l.tiles.map((t) => t.id);
  const moved = T.moveTile(l, ids[4], 0);
  assert.deepEqual(moved.tiles.map((t) => t.id), [ids[4], ...ids.slice(0, 4), ...ids.slice(5)]);
  assert.equal(T.moveTile(l, ids[0], -5), l);
  assert.equal(T.moveTile(l, "gone", 1), l);
  assert.equal(T.moveTile(l, ids[0], 999).tiles.at(-1).id, ids[0]);
  assert.deepEqual([T.setTile(l, ids[0], { w: 1, h: 99 }).tiles[0].w, T.setTile(l, ids[0], { w: 1, h: 99 }).tiles[0].h], [T.TILES.chart.minW, T.MAX_H]);
  assert.ok(!("range" in T.setTile(T.setTile(l, ids[0], { range: "7d" }), ids[0], { range: undefined }).tiles[0]));
  assert.equal(T.dropTile(l, ids[2]).tiles.length, T.KINDS.length - 1);
  const pinned = T.setTile(l, l.tiles.find((t) => t.kind === "stats").id, { pin: true });
  const look = T.lookAt(pinned, 51).tiles;
  assert.deepEqual([look.find((t) => t.kind === "chart").n, look.find((t) => t.kind === "stats").n, look.find((t) => t.kind === "tape").n], [51, 64, undefined]);
  let full = { v: 1, tiles: [] };
  for (let i = 0; i < 99; i++) full = T.addTile(full, "tape");
  assert.equal(full.tiles.length, T.MAX_TILES);
});

// ---------- the numbers

const row = (o) => ({ n: 1, name: "One", slug: "1", logo: null, px: 2, cap: 200, vol: 5, in1: 1, in7: -3, was: { tao: [1, 2, 4, null], usd: [100, 400, 800, null] }, hour: [1, 1.25, 1.6, 2, 2, 2, 2], score: 50, verdict: null, marks: null, ...o });
const view = { at: 1000, taoHour: [100, 200, 250, 250, 250, 250, 250] };

test("a change is the price now against its own past price, in the unit that is on, and an hour stays an hour", () => {
  const live = { px: 2, usd: 300, unit: "tao", at: 1000 };
  near(T.changeOf(row(), "h1", live, view), 1);
  near(T.changeOf(row(), "h1", { ...live, unit: "usd" }, view), 5);
  // ten minutes on, the hour starts ten minutes later
  near(T.changeOf(row(), "h1", { ...live, at: 1000 + T.STEP_MS }, view), 0.6);
  assert.equal(T.hourStep(1000, 1000 + 7 * T.STEP_MS), null);
  assert.equal(T.changeOf(row(), "h1", { ...live, at: 1000 + 7 * T.STEP_MS }, view), null, "a page older than its hour says nothing");
  // a reading that did not come through: the next one stands in, then the one before; two in a row and nothing is said
  const gap = (...at) => ({ ...row(), hour: row().hour.map((x, i) => (at.includes(i) ? null : x)) });
  near(T.changeOf(gap(0), "h1", live, view), 0.6);
  near(T.changeOf(gap(1, 2), "h1", { ...live, at: 1000 + T.STEP_MS }, view), 1);
  assert.equal(T.changeOf(gap(0, 1), "h1", live, view), null);
  near(T.changeOf(row(), "d1", live, view), 1);
  near(T.changeOf(row(), "d1", { ...live, unit: "usd" }, view), 5);
  near(T.changeOf(row(), "d30", live, view), -0.5);
  assert.equal(T.changeOf(row(), "d90", live, view), null, "it did not exist yet");
  // what is not known is called new only where nothing older is known either
  assert.deepEqual(["h1", "d1", "d90"].map((b) => T.noChange({ was: { tao: [1, 1, 2, null], usd: [] } }, b)), ["", "", "New"]);
  assert.deepEqual(["h1", "d1"].map((b) => T.noChange({ was: { tao: [null, null, null, null], usd: [] } }, b)), ["New", "New"]);
  assert.equal(T.changeOf(row(), "d1", { ...live, px: null }, view), null);
});

test("a watchlist's order: what is not known is last both ways, the market cap moves with the price", () => {
  const rows = [row({ n: 1, vol: 5 }), row({ n: 2, vol: null }), row({ n: 3, vol: 9 })];
  const live = () => ({ px: 3, usd: 300, unit: "tao", at: 1000 });
  assert.deepEqual(T.sortRows(rows, "vol", false, live, view).map((r) => r.n), [3, 1, 2]);
  assert.deepEqual(T.sortRows(rows, "vol", true, live, view).map((r) => r.n), [1, 3, 2]);
  assert.equal(T.sortValue(rows[0], "cap", live(), view), 300);
  assert.equal(T.sortValue(rows[0], "revenue", live(), view), null);
  for (const c of T.COLS) assert.doesNotThrow(() => T.sortValue(rows[0], c.key, live(), view));
});

test("subnet season: how many beat TAO, of those whose past price is known", () => {
  const rows = [row({}), row({ px: 0.5 }), row({ was: { tao: [null, null, null, null], usd: [] } }), row({ px: null })];
  assert.deepEqual(T.seasonOf(rows, "d1", (r) => r.px), { beat: 1, of: 2 });
  assert.deepEqual([0.75, 0.74, 0.26, 0.25].map(T.seasonWord), ["Subnet season", "No clear winner", "No clear winner", "TAO season"]);
});

test("TAO's 20-week band: the average of 20 weekly closes and the 21-week EMA, from Monday to Sunday", () => {
  const monday = Date.UTC(2025, 0, 6);
  const weeks = Array.from({ length: 60 }, (_, i) => 100 + ((i * 37) % 50));
  const days = weeks.flatMap((c, w) => Array.from({ length: 7 }, (_, d) => [monday + (w * 7 + d) * DAY, d === 6 ? c : 1]));
  const t = T.trendOf(days);
  assert.deepEqual(t.weeks.map((w) => w[1]), weeks);
  assert.equal(new Date(t.weeks[0][0]).getUTCDay(), 1);
  near(t.avg, weeks.slice(-20).reduce((a, b) => a + b) / 20, 0.01);
  let ema = weeks.slice(0, 21).reduce((a, b) => a + b) / 21;
  for (const c of weeks.slice(21)) ema += (c - ema) * (2 / 22);
  near(t.ema, ema, 0.01);
  assert.deepEqual([t.weeks[18][2], t.weeks[19][3]], [null, null]);
  assert.equal(T.trendOf(days.slice(0, 41 * 7)), null, "too short a history says nothing");
  assert.deepEqual([T.trendState(12, { avg: 10, ema: 11 }), T.trendState(10.5, { avg: 10, ema: 11 }), T.trendState(9, { avg: 10, ema: 11 })], ["above", "inside", "below"]);
});

test("TAO by month: from one month's last close to the next one's, and the year's over them", () => {
  const days = [[Date.UTC(2025, 10, 30), 100], [Date.UTC(2025, 11, 1), 90], [Date.UTC(2025, 11, 31), 150], [Date.UTC(2026, 0, 31), 75], [Date.UTC(2026, 2, 5), 300]];
  const { months, from } = T.monthsOf(days);
  assert.deepEqual(months.map((m) => m.year), [2026, 2025]);
  assert.deepEqual([months[1].by[10], months[1].by[11], months[0].by[0], months[0].by[2]], [null, 0.5, -0.5, 3]);
  assert.deepEqual([months[0].all, months[1].all], [1, null]);
  assert.deepEqual(from, { month: 75, year: 150 });
});

// ---------- the wallet

test("my wallet: a typo is caught, the account and the stakes read as the chain's own decoder reads them", () => {
  const fx = JSON.parse(gunzipSync(readFileSync(new URL("fixtures/hub/whale-wallets-2026-12-28.json.gz", import.meta.url))));
  for (const [a, { acc, st, want, free }] of Object.entries(fx)) {
    const raw = bytesOf(` ${a} `);
    assert.equal(raw.length, 32);
    assert.equal(bytesOf(`${a.slice(0, -1)}${a.at(-1) === "X" ? "Y" : "X"}`), null, "one letter off");
    near(freeTao(acc), free, 1e-6);
    const got = new Map(stakesOf(st));
    assert.equal(got.size, want.length);
    for (const [n, x] of want) near(got.get(n), x, 1e-6);
    assert.throws(() => stakesOf(`${st}00`));
    assert.throws(() => stakesOf(st.slice(0, -2)));
    assert.match(accountKey(raw), /^0x[0-9a-f]{160}$/);
    assert.equal(walletAsks(raw).length, 2);
  }
  assert.equal(freeTao(null), 0, "an account nobody has used");
  for (const bad of ["", "0x00", "hello", "5".repeat(48)]) assert.equal(bytesOf(bad), null);
});

test("the wallet's address stays in the browser: no route of ours takes it, and the tile asks the public node", () => {
  const dir = "app/(swarm)/swarm/terminal/_components/";
  const src = read(`${dir}wallet.ts`);
  assert.match(src, /walletAsks/);
  assert.ok(!/\/swarm\/api|\/api\//.test(src), "the reading goes nowhere but the node");
  for (const f of readdirSync(new URL(dir, root))) {
    const text = read(`${dir}${f}`);
    assert.ok(!/(searchParams|URLSearchParams|\?addr=|sendBeacon)/.test(text), `${f} puts nothing in an address`);
  }
});

test("the tiles' words: names of at most 3 words, one line of at most 7, nothing that promises", () => {
  for (const [k, s] of Object.entries(T.TILES)) {
    assert.ok(s.name.split(" ").length <= 3 && s.line.split(" ").length <= 7, k);
    assert.ok(!/[–—]|every \d|minute|hour(?!s)|live(?! trades)/i.test(`${s.name.replace("Live trades", "")} ${s.line}`), k);
  }
  assert.equal(new Set(T.COLS.map((c) => c.short)).size, T.COLS.length);
});

test("the Terminal says a thing once (Jesus, Dec 29, 2026: \"any redundant info, fast sleek\")", () => {
  const dir = "app/(swarm)/swarm/terminal/";
  const tiles = read(`${dir}_components/Tiles.tsx`);
  assert.match(tiles, /=> t\.kind === "stats" && !desk\.narrow && desk\.big !== t\.id && desk\.charts\.includes\(t\.n \?\? 0\);/, "a price beside its own chart");
  const view = read(`${dir}_views/TerminalView.tsx`);
  assert.ok(!/<details|ga-foot|Swarm hub/.test(view), "nothing under the tiles but one line");
  const css = read(`${dir}_components/terminal.css`);
  assert.match(css, /\.tm-body \.tr-in \{ display: grid; grid-template-columns: 88px minmax\(0, 1fr\) auto;/, "market cap, volume and score in columns");
  assert.match(css, /:is\(\.tm-tile:hover, \.tm-tile:focus-within, \[data-full\]\) \.tm-acts \{ opacity: 1; \}/, "a tile's buttons are there for the keyboard too");
  // what moves opens on the Trader screen from one without a chart ("If I'm on radar and I click on a trending subnet it should take me to it on the trader tab")
  for (const l of ["<HotList", "<NewList", "<Feed", "<News"]) assert.match(tiles, new RegExp(`return ${l} [^\\n]*=\\{desk\\.trade\\}|^ +${l} [^\\n]*=\\{desk\\.trade\\}`, "m"), l);
  assert.match(read(`${dir}_components/Terminal.tsx`), /keepLayout\("trader", settled\(trader, lookAt\(trader, n\)\)\);[\s\S]{0,160}showScreen\("trader"\);/);
  // the rating's candles do not fade in: they are shown by the tile's height, and the fade started over at every price ("the chart seems to be spazzing out")
  assert.match(css, /^\.tm-stats \.cc-in \{ animation: none; \}/m);
  // the empty tiles before the numbers are the member's own screen
  assert.match(read(`${dir}_components/TerminalDesk.tsx`), /layoutOf\(saved, saved\.on, news\)/);
});

// ---------- what is drawn again, and when (Dec 29, 2026; Jesus: "less laggy and update more consistently")

test("a tap changes the tiles it is about and leaves the others the same objects, so they are not drawn again", () => {
  const was = T.STARTS.watch ?? T.STARTS[T.SCREENS[0].key];
  const one = was.tiles.find((t) => T.isOne(t.kind));
  const next = T.settled(was, T.lookAt(was, (one.n ?? 0) + 1));
  assert.ok(next.tiles.some((t, i) => t !== was.tiles[i]), "the chart went to the other subnet");
  next.tiles.forEach((t, i) => assert.equal(t === was.tiles[i], JSON.stringify(t) === JSON.stringify(was.tiles[i]), t.id));
  // through the reader every tile is a new object: the same ones come back
  const read2 = T.setTile(was, was.tiles[0].id, {});
  assert.notEqual(read2.tiles[0], was.tiles[0]);
  T.settled(was, read2).tiles.forEach((t, i) => assert.equal(t, was.tiles[i]));
  // a tile that is new or gone
  assert.equal(T.settled(was, { v: 1, tiles: was.tiles.slice(1) }).tiles.length, was.tiles.length - 1);
});

test("a price that moves lights up once, by itself: no style that plays again when its row is moved", () => {
  const dir = "app/(swarm)/swarm/terminal/";
  assert.doesNotMatch(read(`${dir}_components/terminal.css`), /tm-up|tm-dn|\.tm-tick\[/);
  const bits = read(`${dir}_components/bits.tsx`);
  assert.match(bits, /prefers-reduced-motion: reduce/);
  assert.match(bits, /\.animate\(/);
  // the list draws a row again for its own numbers only
  assert.match(read(`${dir}_components/Tiles.tsx`), /const WatchRow = memo\(function WatchRow\(/);
});

test("a tile's name is a list to type the next subnet in (Jesus, Dec 29, 2026: \"when I click on a subnet like its \"yanez\" on the top left I should see a dropdown to quickly type the next subnet\")", () => {
  const at = "app/(swarm)/swarm/terminal/_components/";
  const menu = read(`${at}NetMenu.tsx`);
  // over every tile (a tile clips what is in it), and the field has the keyboard in the tap itself or a phone brings none
  assert.match(menu, /popover="auto"/);
  assert.match(menu, /showPopover\(\);\n\s*\/\/[^\n]*\n\s*field\.current\?\.focus\(\{ preventScroll: true \}\);/);
  assert.match(menu, /role="combobox"/);
  assert.match(menu, /role="listbox"/);
  for (const key of ["ArrowDown", "ArrowUp", "Enter", "Escape"]) assert.ok(menu.includes(`"${key}"`), key);
  // under 16 px an iPhone zooms the page in on a field
  assert.match(read(`${at}terminal.css`), /\.nm input \{[^}]*font: 400 17px/);
  const tiles = read(`${at}Tiles.tsx`);
  assert.match(tiles, /<NetMenu [^>]*zero=\{t\.kind === "chart"\} onPick=\{\(n\) => desk\.pick\(t\.id, n\)\}>/);
  // a pinned tile goes alone, any other takes the ones that follow with it
  assert.match(read(`${at}Terminal.tsx`), /\?\.pin \? setTile\(layout, id, \{ n \}\) : lookAt\(layout, n\)/);
  // one way to do it: the tile's own window has no second search for the same thing
  assert.match(read(`${at}EditTile.tsx`), /\{t\.kind === "holders" \|\| \(goes && !t\.go\) \? <Nets/);
});
