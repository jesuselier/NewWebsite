// The members' one table of every subnet (Jesus, Dec 30, 2026: "One subnet table instead of three"): its prices, its whales
// or its score. HUB-NOTES.md "Dec 31, 2026".
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { FILTERS } from "../lib/hub/glance.ts";
import { ON_TOP, SCORE_PARTS } from "../lib/hub/holdScore.ts";
import { COLS, OPENS, SCORE_COLS, VIEWS, colsOf, glanceOf, inOrder, isTableSet, leaders, silent, sortsOf, startAt, valueOf } from "../lib/hub/netTable.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const W = "app/(swarm)/swarm/";
const T = Date.UTC(2026, 11, 31, 12);
const VIEW = { at: T, taoHour: [] };

/** A row as the Terminal has it, and what the table knows besides. `pts`: a reading for each part of the score. */
const net = (n, r = {}, m = {}) => ({
  r: { n, name: `Net ${n}`, slug: `${n}`, px: 1, cap: 1000 - n, vol: 10, in1: 0, in7: 0, busy: null, side: null, was: { tao: [null, null, null], usd: [null, null, null] }, hour: [], score: 50, verdict: "mixed", ...r },
  m: { n, wk: ["", ""], since: T, es: 0.01, em: 1, wh: [0, 0, 0], post: "Active on X", fl: [], cells: SCORE_PARTS.map(() => ({ tone: "good", w: ["1"], x: 1, level: 2 })), ...m },
});
const cellsWith = (at, x) => SCORE_PARTS.map((p) => ({ tone: "good", w: [String(p.key in x ? x[p.key] : at)], x: p.key in x ? x[p.key] : at, level: 1 }));
const live = (r) => ({ px: r.px, usd: null, unit: "tao", at: T });
const order = (list, sort, view = "prices") => inOrder(list, sort, sortsOf(COLS[view]), live, VIEW).map((x) => x.r.n);

test("three ways to look at the one table, each with its own columns and the one it opens by", () => {
  assert.deepEqual(VIEWS.map((v) => v.label), ["Prices", "Whales", "Score"]);
  for (const { key } of VIEWS) {
    const cols = COLS[key];
    assert.equal(new Set(cols.map((c) => c.key)).size, cols.length, key);
    assert.ok(cols.some((c) => c.key === OPENS[key] && c.dir === -1), `${key} opens the biggest first`);
    for (const c of cols) assert.ok(c.label.split(" ").length <= 4 && !/[\u2013\u2014]/.test(c.label + c.long), c.label);
  }
  // every part of the score has its column, in the score's own order
  assert.deepEqual(SCORE_COLS.map((c) => c.key), SCORE_PARTS.map((p) => p.key));
  assert.deepEqual(SCORE_COLS.map((c) => c.part), SCORE_PARTS.map((_, i) => i));
  // the good end first: more revenue, less inflation, a smaller biggest whale
  const dir = Object.fromEntries(SCORE_COLS.map((c) => [c.key, c.dir]));
  assert.deepEqual([dir.revenue, dir.team, dir.inflation, dir.holders], [-1, -1, 1, 1]);
});

test("a reading on top of the 100 has no column while nobody has one", () => {
  const none = SCORE_PARTS.map((p) => ({ tone: "mid", w: ["Not known"], x: ON_TOP.includes(p.key) ? null : 1, level: null }));
  const keys = (more) => colsOf("score", more).map((c) => c.key);
  assert.deepEqual(keys([{ cells: none }, { cells: null }]).filter((k) => ON_TOP.includes(k)), []);
  assert.equal(keys([{ cells: none }]).length, COLS.score.length - ON_TOP.length);
  assert.deepEqual(keys([{ cells: none }, net(1).m]), COLS.score.map((c) => c.key));
  assert.deepEqual(colsOf("prices", []), COLS.prices);
});

test("in a column's order: the biggest first, the other way round at a second tap, what is not known always last", () => {
  const list = [net(1, { vol: 5 }), net(2, { vol: null }), net(3, { vol: 9 }), net(4, { vol: 7 })];
  assert.deepEqual(order(list, { key: "vol", flip: false }), [3, 4, 1, 2]);
  assert.deepEqual(order(list, { key: "vol", flip: true }), [1, 4, 3, 2]);
  // the same number: the bigger market cap first
  assert.deepEqual(order([net(9), net(4), net(7)], { key: "vol", flip: false }), [4, 7, 9]);
  // the market cap moves with the price now
  const cap = net(1, { px: 2, cap: 100 });
  assert.equal(valueOf(cap, "cap", { ...live(cap.r), px: 3 }, VIEW), 150);
  assert.equal(valueOf(cap, "cap", { ...live(cap.r), px: null }, VIEW), 100);
  // by a part of the score, the good end first; one with no score is last
  const parts = [net(1, {}, { cells: cellsWith(1, { inflation: 0.4 }) }), net(2, {}, { cells: null }), net(3, {}, { cells: cellsWith(1, { inflation: 0.1 }) })];
  assert.deepEqual(order(parts, { key: "inflation", flip: false }, "score"), [3, 1, 2]);
});

test("a subnet that is a high risk never stands over one that is not, however many points it has", () => {
  const list = [net(1, { score: 80, verdict: "high" }), net(2, { score: 40, verdict: "trade" }), net(3, { score: 70, verdict: "hold" }), net(4, { score: null, verdict: null })];
  assert.deepEqual(order(list, { key: "score", flip: false }, "score"), [3, 2, 1, 4]);
  // the worst first is by points alone
  assert.deepEqual(order(list, { key: "score", flip: true }, "score"), [2, 3, 1, 4]);
});

test("next to each other, the best word of a reading is marked; not where all say the same, and never a silent team's", () => {
  const say = (w) => w.join("");
  const at = (key) => SCORE_COLS.findIndex((c) => c.key === key);
  const a = net(1, {}, { cells: cellsWith(1, { revenue: 9, inflation: 0.4 }) });
  const b = net(2, {}, { cells: cellsWith(1, { revenue: 3, inflation: 0.1 }) });
  const best = leaders([a, b], say);
  assert.equal(best[at("revenue")], "9");
  assert.equal(best[at("inflation")], "0.1", "less inflation is the better one");
  assert.equal(best[at("team")], null);
  const quiet = net(3);
  quiet.m.cells[at("posts")] = { tone: "risk", w: ["-10"], x: -10, level: 0 };
  assert.ok(silent(at("posts"), "risk") && !silent(at("posts"), "good") && !silent(at("price"), "risk"));
  assert.equal(leaders([net(1), quiet], say)[at("posts")], null, "one that is not silent has nobody to beat");
});

test("what the table stands by is kept in the tab, and anything else there is not taken", () => {
  for (const { key } of VIEWS) assert.ok(isTableSet(startAt(key)), key);
  assert.ok(isTableSet(JSON.parse(JSON.stringify({ ...startAt("score"), sort: null, picks: [51, 64] }))));
  for (const x of [null, 5, {}, { ...startAt("prices"), view: "charts" }, { ...startAt("prices"), filter: "mine" }, { ...startAt("prices"), sort: "cap" }, { ...startAt("prices"), sort: { key: "cap" } }, { ...startAt("prices"), picks: ["51"] }, { ...startAt("prices"), picks: null }]) assert.ok(!isTableSet(x), JSON.stringify(x));
  // what a phone sorts by: the columns with numbers, and the newest in the view that has their size
  assert.ok(sortsOf(COLS.prices).some((c) => c.key === "new") && !sortsOf(COLS.prices).some((c) => c.key === "wk"));
  assert.ok(!sortsOf(COLS.score).some((c) => c.key === "new"));
});

test("the lists (Starred, Whales buying and the rest) read the table's own numbers", () => {
  const x = net(64, { px: 1.2, was: { tao: [null, 1, null], usd: [null, null, null] }, in7: 30, score: 71, verdict: "hold" }, { wh: [500, 2, 0], fl: [1] });
  const g = glanceOf(x);
  assert.deepEqual([g.n, g.cap, g.score, g.sig.wh, g.sig.in7, g.sig.fl], [64, 936, [71, "hold"], [500, 2, 0], 30, [1]]);
  assert.ok(Math.abs(g.d7 - 0.2) < 1e-9);
  // a subnet the readings do not know yet has a row all the same
  assert.deepEqual(glanceOf({ r: net(5).r, m: undefined }).sig, { vol: 10, in1: 0, in7: 0, busy: null, side: null, wh: null, em: null, fl: [] });
  assert.equal(FILTERS[0].key, "all");
});

test("one table and no other: the hub's screener, the long list and Trade or Hold are this one's three views", () => {
  for (const f of ["hub/_components/Screener.tsx", "hub/_components/ScreenerTable.tsx", "hub/_components/CompareBar.tsx", "subnets/_components/ScoreBoard.tsx", "subnets/_views/Scores.tsx"]) assert.ok(!existsSync(new URL(W + f, root)), f);
  const view = read(`${W}subnets/_views/SubnetsView.tsx`);
  assert.match(view, /<NetDesk /);
  for (const [f, first] of [["m/[pass]/subnets/page.tsx", "prices"], ["m/[pass]/subnets/scores/page.tsx", "score"]]) assert.match(read(W + f), new RegExp(`first="${first}"`), f);
  const table = read(`${W}subnets/_components/NetTable.tsx`);
  // a tap opens the window; two picked ones have a comparison of their own
  assert.match(table, /else onLook\(r\.n\);/);
  assert.match(table, /href=\{`\$\{base\}\/\$\{picks\[0\]\}-vs-\$\{picks\[1\]\}`\}/);
  // on a phone a score opens in place (Dec 30, 2026: "short rows that open on tap")
  assert.match(table, /if \(view === "score" && e\.currentTarget\.closest\("\.nb"\)!\.clientWidth < 680\) onOpen\(r\.n\);/);
  // its numbers are the Terminal's, by the Terminal's rule
  assert.match(table, /changeOf\(r, c\.key as Back, live, view\)/);
});

test("a phone's row draws a name and one number, not the laptop's columns hidden behind it", () => {
  const table = read(`${W}subnets/_components/NetTable.tsx`);
  assert.match(table, /const drawn = useMemo\(\(\) => \(phone \? cols\.filter\(\(c\) => view === "prices" && c\.key === "wk"\) : cols\), \[phone, cols, view\]\);/);
  assert.match(table, /<Row key=\{x\.r\.n\} x=\{x\} cols=\{drawn\} phone=\{phone\} laptop=\{!narrow\}/);
  // the same width as the style's: narrower than that, the columns are not to be seen
  assert.match(read(`${W}terminal/_components/store.ts`), /const PHONE = "\(max-width: 679px\)";/);
  assert.match(read(`${W}subnets/_components/nets.css`), /@container nb \(max-width: 679px\) \{\s*\.nb-top, \.nb \.nb-r > :is\(\.wh-star, \.nb-c\[data-k\]:not\(\[data-k="wk"\]\)\)/);
});

test("small things that went wrong in the browser (Dec 31, 2026)", () => {
  const of = (p) => readFileSync(new URL(`../app/(swarm)/swarm/${p}`, import.meta.url), "utf8");
  // the clock stands still while nobody reads it, and is right at once when somebody does again
  assert.match(of("hub/_components/clock.ts"), /if \(listeners\.size === 1\) \{\n[^\n]*\n {4}if \(now\) now = Date\.now\(\) \+ skew;/);
  // a mouse let go outside the chart does not go on dragging it
  assert.match(of("subnets/_components/useRoam.ts"), /if \(e\.pointerType === "mouse" && !e\.buttons\) \{/);
  // a subnet picked in Money flow that has no moves any more is not looked for: every row stood faint
  assert.match(of("hub/_components/charts/MoneyFlow.tsx"), /const lit = over \?\? picked\?\.n \?\? null;/);
  // a chart whose refresh fails keeps the candles it had
  assert.match(of("terminal/_components/live.ts"), /was\?\.data \? got\.set\(n, \{ \.\.\.was, at: 0 \}\) : got\.delete\(n\)/);
  // a row of the table is not drawn again for the seconds of a block, nor its week for a price
  assert.match(of("subnets/_components/NetTable.tsx"), /const minute = Math\.floor\(\(chain\?\.t \?\? 0\) \/ 60_000\) \* 60_000;/);
  assert.match(of("subnets/_components/NetTable.tsx"), /const Week = memo\(Shape\);/);
});
