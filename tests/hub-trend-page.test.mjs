// joinswarm.ai/trending (Jesus, Dec 28, 2026: "You know how pump fun has a new pairs screen? Or like a trending tab? ...
// trending is based on market moves above 5% in an hour in TAO & new pairs is like new subnets registered").
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NEW_LEAST, ageOf, justIn, moving, newest, trendLists } from "../lib/hub/trendPage.ts";
import { HOUR, dayShape, unpackShape } from "../lib/hub/subnetCandles.ts";
import { hourMoved } from "../lib/hub/terminal.ts";
import { stepTrend } from "../lib/hub/trending.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const DAY = 86_400_000;
const NOW = 1_798_470_000_000;

test("trending is one list, the newest move on top: the past hour's change while it goes on, the biggest it reached after", () => {
  const moves = stepTrend(stepTrend([], [[64, 0.08], [8, -0.06], [51, 0.02]], NOW - HOUR), [[64, 0.12], [8, -0.055], [4, 0.07]], NOW);
  const list = moving(moves, (n) => ({ 64: 0.044, 8: -0.057, 4: 0.071 })[n] ?? null);
  assert.deepEqual(list.map((x) => x.m.netuid), moves.map((m) => m.netuid), "in the order of the moves");
  assert.equal(list[0].m.netuid, 4);
  // still lasting by the rule, yet under 5% at this minute: it stands with the biggest change it reached
  assert.deepEqual(Object.fromEntries(list.map((x) => [x.m.netuid, x.ch])), { 4: 0.071, 8: -0.057, 64: 0.12 });
  // no price to say so: as it was read
  assert.deepEqual(moving(moves, () => null).map((x) => x.ch), moves.map((m) => m.ch));
  assert.deepEqual(moving([{ netuid: 9, at: NOW - 5 * HOUR, ch: 0.2, on: false }], () => 0.09).map((x) => x.ch), [0.2], "one that is over keeps its own");
});

test("a new subnet's change is in the page's own money: its dollars then, not its TAO then (Jan 1, 2027)", () => {
  const lists = read("app/(swarm)/swarm/trending/_components/TrendLists.tsx");
  assert.ok(lists.includes("const was = tao ? (r.was.tao[0] ?? f.from) : (r.was.usd[0] ?? f.usd);"));
  assert.match(read("lib/hub/trendPage.ts"), /usd: number \| null/);
});

test("the browser dates a move by the hour's own prices, as the server does", () => {
  const STEP = 600_000;
  // an hour before the page was read the price was 0.9, and 1 from the third reading on
  const r = { hour: [0.9, 0.9, 1, 1, 1, 1, 1] };
  const view = { at: NOW, taoHour: [] };
  assert.equal(hourMoved(r, 1 / 0.9 - 1, NOW, view), NOW - 4 * STEP);
  // twenty minutes later it is measured from the third one: nothing moved since
  assert.equal(hourMoved(r, 0.06, NOW + 2 * STEP, view), null);
  assert.equal(hourMoved({ hour: [0.9, 0.9, null, 1, 1, 1, 0.92] }, 0.1, NOW, view), null, "it was back in between: it has just passed");
  assert.equal(hourMoved({ hour: [] }, 0.1, NOW, view), null);
  assert.match(read("app/(swarm)/swarm/trending/_components/useTrend.ts"), /stepTrend\(cur\.moves, hour, t, cur\.t, \(n, ch\) => hourMoved\(rows\.get\(n\)!, ch, t, page\)\)/);
});

test("trending says Trending and nothing around the list (Jesus, Dec 29, 2026: \"a waste of text\")", () => {
  const words = ["trending/_components/TrendLists.tsx", "trending/_components/TrendBoard.tsx", "trending/_views/Trending.tsx", "terminal/_components/Tiles.tsx", "terminal/_components/Feed.tsx"]
    .map((f) => read(`app/(swarm)/swarm/${f}`).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")).join("\n");
  assert.ok(!/Over 5% in an hour|Earlier today|Biggest move|Nothing is moving/.test(words));
});

test("new subnets: the last registered first, a month of them, never fewer than ten; TAO's own is none", () => {
  const all = Array.from({ length: 40 }, (_, i) => ({ n: i, at: NOW - i * 2 * DAY }));
  assert.deepEqual(newest(all, NOW).map((x) => x.n), Array.from({ length: 14 }, (_, i) => i + 1));
  assert.equal(newest(all.map((x) => ({ ...x, at: x.at - 200 * DAY })), NOW).length, NEW_LEAST);
  assert.deepEqual(newest([{ n: 3, at: 0 }], NOW), [], "a time nobody knows is no news");
  assert.deepEqual([ageOf(NOW, NOW), ageOf(NOW - 60_000, NOW), ageOf(NOW - 22.5 * HOUR, NOW), ageOf(NOW - 47 * HOUR, NOW), ageOf(NOW - 3 * DAY, NOW)], ["Just registered", "1 minute old", "22 hours old", "47 hours old", "3 days old"]);
  // one the page never heard of was registered since it was made; an old one nobody trades was not
  assert.deepEqual(justIn([0, 5, 109, 145, 146, 147], { rows: [{ n: 5 }, { n: 145 }], shut: [109] }), [147, 146]);
});

test("a row's candles: a day of an hour each, begun where its percent is counted from, the open one last; nothing drawn from too few", () => {
  const points = Array.from({ length: 200 }, (_, i) => [NOW - (199 - i) * 600_000, 1 + Math.sin(i / 9) / 10, null]);
  const c = unpackShape(dayShape(points, NOW));
  assert.equal(c.length, 25);
  assert.ok(c.at(-1) && c.every((k) => !k || (k[1] >= Math.max(k[0], k[3]) && k[2] <= Math.min(k[0], k[3]))));
  assert.equal(dayShape(points.slice(-2), NOW), "");
  // in candles of three hours the day is the same one: what was left of the first, seven whole ones, and the one still open
  const wide = unpackShape(dayShape(points, NOW, 3));
  assert.equal(wide.length, 9);
  assert.ok(wide.at(-1));
  // a fall in the first hour counted is in the candles as it is in the percent: 1.00 a day ago, 0.50 an hour later, 0.60 now
  const fell = Array.from({ length: 24 * 6 + 1 }, (_, i) => [NOW - DAY + i * 600_000, i < 3 ? 1 : 0.5 + (i / 144) * 0.1, null]);
  const f = unpackShape(dayShape(fell, NOW)).filter(Boolean);
  assert.ok(f[0][0] === 63 && f.at(-1)[3] < 20, "begins at the price a day ago");
});

test("candles are in the money of the change beside them: TAO with a move, dollars with a day's change in dollars", () => {
  const board = read("app/(swarm)/swarm/terminal/_components/Board.tsx");
  assert.ok(board.includes('const { line } = useLine(desk, "tao");') && board.includes('const dollars = (of ?? unit) === "usd";') && board.includes("(dollars ? r.dayUsd : r.day) ?? \"\""));
  assert.ok(read("app/(swarm)/swarm/trending/_components/TrendLists.tsx").includes("String(f.n), false, tao ? r.day : r.dayUsd);"));
  assert.match(read("lib/hub/sources-subnet-pages.ts"), /dayUsd: dayShape\(inUsd\(book\.points\(n\), book\.rate\), book\.at, fresh\.some/);
});

test("live trades are beside Trending and no longer on whale watch (his words: \"Live trades should be by the trending tab\")", () => {
  const dir = "app/(swarm)/swarm/";
  const board = read(`${dir}trending/_components/TrendBoard.tsx`);
  assert.deepEqual([...board.matchAll(/\{ key: "(\w+)", label: "([^"]+)"/g)].slice(-3).map((m) => m[2]), ["Trending", "Live trades", "New subnets"]);
  assert.deepEqual([...board.matchAll(/className="wh-card (tr-\w+)"/g)].map((m) => m[1]), ["tr-hot", "tr-tape", "tr-new"]);
  assert.match(board, /narrow && side !== "tape" \? null : <Tape /, "a phone follows the chain only while they are shown");
  assert.doesNotMatch(read(`${dir}whales/_components/WhaleWatch.tsx`), /<Tape|useTape/);
  assert.match(read(`${dir}terminal/_components/Tiles.tsx`), /<Tape /, "the Terminal keeps its tile");
  // whale watch's reading is only for the codes: when it fails, Trending still stands
  assert.match(read("lib/hub/sources-desk.ts"), /Promise\.all\(\[getTrendPage\(\), whalesNow\(\)\.catch\(\(\) => null\)\]\)/);
});

test("the page is for members, its numbers come from the desk's route, and the change is in TAO whatever the prices are shown in", () => {
  const dir = "app/(swarm)/swarm/trending/";
  assert.ok(!/getTrendPage|sources/.test(read(`${dir}page.tsx`)), "nothing of it on the page everyone can open");
  assert.match(read(`${dir}_components/useTrend.ts`), /changeOf\(r, "h1", \{ px, usd: null, unit: "tao", at: t \}, page\)/);
  assert.match(read(`${dir}_components/TrendLists.tsx`), /onPointerDown=\{\(\) => warmNet\(r\.n\)\} onClick=\{\(\) => onLook\(r\.n\)\}/);
  assert.match(read("lib/hub/sources-desk.ts"), /const pages = \["terminal", "whales", "trending", "crypto", "subnets", "flow"\] as const;/);
  assert.match(read("lib/hub/sources-subnet-pages.ts"), /await trendReadings\(snap, recent\.ok \? recent\.data : null, book\)/);
});

test("a row's market cap, volume and score stand in the same columns in every row (his words: \"They need to be more organized\")", () => {
  const dir = "app/(swarm)/swarm/trending/_components/";
  const css = read(`${dir}trending.css`);
  assert.match(css, /\.trp \.tr-in \{ display: grid; grid-template-columns: 88px minmax\(0, 1fr\) auto;/);
  assert.match(css, /\.trp \.tr-in > \.tr-so \{ grid-column: 3;/);
  // the score's label is its warning where there is one
  assert.match(read(`${dir}TrendLists.tsx`), /<span className="tr-so">\{r\.why \? null : <i className="tr-l" aria-hidden="true">Score<\/i>\}<ScoreChip /);
});

test("on a phone the currency stays on the screen, on one line with what to show (Dec 30, 2026: it made the page 711 px wide)", () => {
  const css = read("app/(swarm)/swarm/trending/_components/trending.css");
  assert.match(css, /@media \(max-width: 767px\) \{ \.trp \.tm-title \{ flex-wrap: nowrap; gap: 8px; \} \.trp \.tr-side \{ flex: 1; min-width: 0; \}/);
});

test("one Trending list on its page and on the Terminal (Jesus, Jan 2, 2027: \"why is trending different from big moves trending fix that too\")", () => {
  const at = (netuid, min, ch = 0.08) => ({ netuid, at: NOW - min * 60_000, ch, on: true });
  // 47: a tiny pool though it is traded; 70: hardly traded; 9: its volume is not known; 78 has no row
  const rows = [{ n: 51, vol: 9_000 }, { n: 47, vol: 400, why: "Thin market" }, { n: 70, vol: 18 }, { n: 60, vol: 900 }, { n: 9, vol: null }].map((r) => ({ why: null, ...r }));
  const moves = [at(47, 1), at(60, 5), at(70, 9), at(78, 12), at(51, 20), at(9, 30)];
  const ns = (list) => list.map((m) => m.netuid);
  const { traded, thin } = trendLists({ rows, taoUsd: 150 }, moves);
  assert.deepEqual([ns(traded), ns(thin)], [[60, 51, 9], [47, 70]], "what people trade first, then the thin markets, each the newest on top; none is left out");
  assert.deepEqual(ns(trendLists({ rows, taoUsd: null }, moves).thin), [47], "without TAO's price no volume is called low");
  const dir = "app/(swarm)/swarm/";
  const [board, lists, side, desk, use] = ["trending/_components/TrendBoard.tsx", "trending/_components/TrendLists.tsx", "terminal/_components/Board.tsx", "trending/_components/TrendDesk.tsx", "trending/_components/useTrend.ts"].map((f) => read(dir + f));
  // both lists are made by the one function, in the same order, under the same name, with no filter of their own
  for (const f of [lists, side]) {
    assert.match(f, /const \{ traded, thin \} = trendLists\(page, /);
    assert.match(f, /\{lines\(traded\)\}\n\s*\{thin\.length \? <li className="\w+-part">Thin markets<\/li> : null\}\n\s*\{lines\(thin\)\}/);
    assert.match(f, /Nothing trending today\./);
  }
  assert.match(board, /<h2 id="tr-h">Trending<\/h2>/);
  assert.match(board, /<HotList page=\{page\} base=\{base\} onLook=\{go\} \/>/);
  for (const f of [board, lists, side, desk]) assert.doesNotMatch(f, /big moves/i);
  // what the browser saw since the readings goes along to the next page, and what is kept is never older than they are
  assert.match(use, /const seen = before \? \(before\.t > page\.readAt \? before : null\) : was;/);
  assert.match(use, /moves: seen\.moves\.filter\(\(m\) => \(m\.by \?\? m\.at\) > readAt\)/);
});
