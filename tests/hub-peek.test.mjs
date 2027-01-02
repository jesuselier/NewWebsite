// The quick look card (Jesus, Dec 30, 2026: "Build quick look card"; before that, of what popped up over the Terminal's
// list: "when i scroll over top on terminal it blocks out the top subnet").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { placePeek, whaleSides } from "../lib/hub/peek.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const SW = "app/(swarm)/swarm/";
const card = { w: 320, h: 400 };
const over = (a, b) => a.x < b.right && a.x + card.w > b.left && a.y < b.bottom && a.y + card.h > b.top;

test("quick look: beside the list, never over it, and on the screen whole", () => {
  const win = { w: 1440, h: 900 };
  for (const list of [{ left: 16, top: 64, right: 244, bottom: 892 }, { left: 1078, top: 64, right: 1424, bottom: 640 }, { left: 508, top: 360, right: 934, bottom: 1400 }]) {
    for (let top = list.top; top < 880; top += 44) {
      const row = { left: list.left, right: list.right, top, bottom: top + 44 };
      const to = placePeek({ row, list, end: list.right }, win, card);
      assert.ok(to && !over(to, list), `${list.left} ${top}`);
      assert.ok(to.x >= 8 && to.x + card.w <= win.w - 8 && to.y >= 8 && to.y + card.h <= win.h - 8);
      assert.ok(to.x === list.right + 8 || to.x + card.w === list.left - 8, "next to it");
    }
  }
});

test("quick look: in a list as wide as the page, the row pointed at and every name stay in sight", () => {
  const list = { left: 60, top: 300, right: 1380, bottom: 1500 };
  for (let top = 0; top < 860; top += 20) {
    const row = { left: 60, right: 1380, top, bottom: top + 60 };
    const to = placePeek({ row, list, end: 930 }, { w: 1440, h: 900 }, card);
    assert.ok(to, String(top));
    assert.ok(!over(to, row) && to.x > 930);
  }
  // no place right of the names, or none under and over the row: no card at all
  assert.equal(placePeek({ row: { left: 60, right: 1380, top: 400, bottom: 460 }, list, end: 1370 }, { w: 1440, h: 900 }, card), null);
  assert.equal(placePeek({ row: { left: 60, right: 1380, top: 300, bottom: 360 }, list, end: 930 }, { w: 1440, h: 600 }, card), null);
  assert.equal(placePeek({ row: { left: 16, right: 244, top: 60, bottom: 100 }, list: { left: 16, top: 0, right: 244, bottom: 300 }, end: 244 }, { w: 1440, h: 380 }, card), null);
});

test("quick look: what whales added and sold of one subnet", () => {
  const moves = [["a", 64, 100], ["b", 64, -30], ["c", 8, 999], ["d", 64, 20]];
  assert.deepEqual(whaleSides(moves, 64), [120, 30]);
  assert.deepEqual(whaleSides(moves, 51), [0, 0]);
  assert.equal(whaleSides(null, 64), null);
});

test("quick look: the mouse's only, after a rest, never in the way, and asked for by lists alone", () => {
  const src = read(`${SW}_member/Peek.tsx`);
  assert.match(src, /if \(e\.pointerType !== "mouse"\) return;/);
  assert.ok(Number(src.match(/REST_MS = (\d+)/)[1]) >= 250);
  for (const ev of ["pointerdown", "keydown", "scroll"]) assert.match(src, new RegExp(`addEventListener\\("${ev}", hide, `));
  assert.match(src, /if \(still === `\$\{e\.clientX\} \$\{e\.clientY\}`\) \{\s*on = null;\s*return;/, "not for one that came under a mouse that stood still (a tile was let go over it)");
  assert.match(src, /el\.closest\("\[aria-current\]"\)/, "not of the subnet that is on the chart");
  assert.match(src, /lazy\(\(\) => import\("\.\/PeekCard"\)/, "its code comes with the first subnet touched");
  assert.match(read(`${SW}_member/peek.css`), /\.qk \{[^}]*pointer-events: none;/);
  const look = read(`${SW}_member/PeekCard.tsx`);
  assert.match(look, /popover="manual" aria-hidden="true"/);
  assert.doesNotMatch(look, /<button|<a |onClick/);
  for (const f of ["terminal/_components/Board.tsx", "terminal/_components/News.tsx", "terminal/_components/Feed.tsx", "trending/_components/TrendLists.tsx", "whales/_components/Moves.tsx"]) assert.match(read(`${SW}${f}`), /data-peek=\{/, f);
  for (const f of ["subnets/_components/NetTable.tsx", "subnets/_components/Glance.tsx"]) assert.doesNotMatch(read(`${SW}${f}`), /data-peek/, `${f}: a big table has no place for it`);
});

test("the line over the candles takes as many rows with one pointed at as without (Jesus, Jan 1, 2027: \"it adds like an extra layer of text that drags it down a bit\")", () => {
  const css = readFileSync(new URL("../app/(swarm)/swarm/subnets/_components/subnets.css", import.meta.url), "utf8");
  const view = readFileSync(new URL("../app/(swarm)/swarm/subnets/_components/CandleView.tsx", import.meta.url), "utf8");
  assert.ok(css.includes(".cc { container: cc / inline-size; }"), "by the chart's own width, not the screen's");
  assert.ok(css.includes("@container cc (min-width: 740px) { .cc-read { flex-wrap: nowrap; white-space: nowrap; } }"), "one row");
  assert.match(css, /@container cc \(max-width: 739px\) \{[\s\S]*?\.cc-read::after \{ content: ""; order: 1; flex: 0 0 100%; \}/, "two rows, at rest as well");
  for (const word of ["Opened", "Highest", "Lowest", "Volume"]) assert.ok(view.includes(`<Word long="${word}" short="${word[0]}" />`), word);
});
