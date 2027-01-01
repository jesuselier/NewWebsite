// joinswarm.ai/trending (Jesus, Dec 28, 2026: "You know how pump fun has a new pairs screen? Or like a trending tab? ...
// trending is based on market moves above 5% in an hour in TAO & new pairs is like new subnets registered").
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NEW_LEAST, ageOf, justIn, moving, newest } from "../lib/hub/trendPage.ts";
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

test("a row's candles: 24 of an hour each, the open one last; nothing drawn from too few", () => {
  const points = Array.from({ length: 200 }, (_, i) => [NOW - (199 - i) * 600_000, 1 + Math.sin(i / 9) / 10, null]);
  const c = unpackShape(dayShape(points, NOW));
  assert.equal(c.length, 24);
  assert.ok(c.at(-1) && c.every((k) => !k || (k[1] >= Math.max(k[0], k[3]) && k[2] <= Math.min(k[0], k[3]))));
  assert.equal(dayShape(points.slice(-2), NOW), "");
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

test("on a phone the currency stays on the screen beside what to show (Dec 30, 2026: it made the page 711 px wide)", () => {
  const css = read("app/(swarm)/swarm/trending/_components/trending.css");
  // what to show has a line of its own, as wide as the phone; the switch and the currency are on the next
  assert.match(css, /@media \(max-width: 767px\) \{ \.trp \.tr-side, \.trp \.tr-side \.sn-pick \{ width: 100%; \} \.trp \.tr-side \.sn-pick button \{ flex: 1 1 0; \}/);
});

test("thin markets are out of Big moves until a member asks for them (Dec 30, 2026)", () => {
  const board = read("app/(swarm)/swarm/trending/_components/TrendBoard.tsx");
  assert.match(board, /useBack\("trending-thin", false, isYesNo\)/, "their choice is kept in this tab");
  assert.match(board, /lowVolume\(r\.vol, usd\) !== true && r\.why !== THIN;/, "the page's own rule for low volume, and none that says Thin market; one whose volume is not known stays");
  assert.match(board, /<button type="button" role="switch" aria-checked=\{thin\}/);
  assert.match(board, /keep=\{thin \? undefined : traded\}/);
});
