// How the Terminal's tiles lie (lib/hub/tiling.ts; Jesus, Jan 1, 2027: "when I click and drag makes everything really messy
// ... when I move it it spazzes out"). Whatever a member does to the board it stays full, and the same place under the
// pointer always gives the same board.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as T from "../lib/hub/terminal.ts";
import * as G from "../lib/hub/tiling.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const at = "app/(swarm)/swarm/terminal/_components/";
const of = (l, kind) => l.tiles.find((t) => t.kind === kind);
const spot = (l, id, small = false) => G.pack(l.tiles, small).spots[l.tiles.findIndex((t) => t.id === id)];
const on = (s, [x, y]) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h;
const size = (l, kind) => `${of(l, kind).w}x${of(l, kind).h}`;
/** Every tile is one it knows, at a size it reads well at, and the layout is kept as it is. */
const sound = (l) => {
  for (const t of l.tiles) assert.ok(t.w >= T.TILES[t.kind].minW && t.h >= T.TILES[t.kind].minH && t.w <= T.COLUMNS && t.h <= T.MAX_H, JSON.stringify(t));
  assert.equal(new Set(l.tiles.map((t) => t.id)).size, l.tiles.length);
  assert.deepEqual(T.parseLayout(JSON.parse(JSON.stringify(l))), l);
};

test("a tile dropped anywhere on the first board leaves no hole and no new row, and lands no farther from the pointer than it was", () => {
  const was = G.pack(T.START.tiles);
  assert.deepEqual([was.rows, was.empty], [T.FIT, 0]);
  const away = (s, [x, y]) => Math.max(s.x - x, x - (s.x + s.w - 1), 0) + Math.max(s.y - y, y - (s.y + s.h - 1), 0);
  let under = 0;
  let all = 0;
  for (const t of T.START.tiles) {
    const from = spot(T.START, t.id);
    for (let x = 0; x < T.COLUMNS; x++) for (let y = 0; y < T.FIT; y++) {
      const next = G.dropOn(T.START, t.id, [x, y]);
      if (on(from, [x, y])) {
        assert.equal(next, T.START, "let go where it was: nothing changed, down to the object");
        continue;
      }
      const now = G.pack(next.tiles);
      assert.deepEqual([now.rows, now.empty], [T.FIT, 0], `${t.kind} on ${x},${y}`);
      sound(next);
      assert.deepEqual(next, G.dropOn(T.START, t.id, [x, y]));
      const to = spot(next, t.id);
      assert.ok(away(to, [x, y]) <= away(from, [x, y]), `${t.kind} on ${x},${y}`);
      all++;
      if (on(to, [x, y])) under++;
    }
  }
  assert.ok(under / all > 0.7, `under the pointer: ${under} of ${all}`);
});

test("where a tile goes is what the pointer says: trading places, docking into another, or under the ones it lay over", () => {
  const drop = (kind, cell, l = T.START) => G.dropOn(l, of(l, kind).id, cell);
  const order = (l) => l.tiles.map((t) => t.kind).join(" ");
  // in one row the two trade places, each as big as it was
  const a = drop("signals", [3, 8]);
  assert.deepEqual([order(a), size(a, "signals"), size(a, "swap")], ["board chart tape news signals swap holders wallet", "3x3", "2x3"]);
  // the chart can't be as small as what lies under it: they go over it
  const b = drop("chart", [3, 8]);
  assert.deepEqual([spot(b, of(b, "chart").id), spot(b, of(b, "swap").id).y], [{ x: 2, y: 3, w: 5, h: 7 }, 0]);
  // a short one dropped on a tall one shares its room
  const c = drop("swap", [10, 6]);
  assert.deepEqual([size(c, "swap"), size(c, "news"), spot(c, of(c, "swap").id).x], ["3x3", "3x4", 9]);
  // what nobody asked to move did not
  for (const k of ["board", "chart", "tape", "holders", "wallet"]) assert.deepEqual(spot(c, of(c, k).id), spot(T.START, of(T.START, k).id), k);
});

test("pulled by its corner a tile takes from what lies beside it and gives it back", () => {
  const pull = (kind, by, l = T.START) => G.pull(l, of(l, kind).id, by, G.cornerOf(spot(l, of(l, kind).id), G.pack(l.tiles).rows));
  const less = pull("chart", [0, -2]);
  assert.deepEqual([size(less, "chart"), size(less, "swap"), size(less, "signals"), size(less, "tape")], ["5x5", "2x5", "3x5", "2x7"]);
  assert.deepEqual(pull("chart", [0, 2], less), T.START);
  // at the board's own edge it is the left corner: to the left is wider
  assert.deepEqual(G.cornerOf(spot(T.START, of(T.START, "news").id), T.FIT), { x: "left", y: "bottom" });
  assert.deepEqual([size(pull("news", [-1, 0]), "news"), size(pull("news", [-1, 0]), "chart")], ["4x7", "4x7"], "past the trades, which are as narrow as they can be");
  // those under it have nothing to give: one row more for everything beside it
  const more = pull("chart", [0, 1]);
  assert.deepEqual([G.pack(more.tiles).rows, size(more, "chart"), size(more, "news"), size(more, "swap")], [T.FIT + 1, "5x8", "3x8", "2x3"]);
  // no room at all: the layout itself
  assert.equal(pull("chart", [1, 0]), T.START);
  assert.equal(G.grow(T.START, of(T.START, "chart").id, 1, 0), T.START);
  assert.equal(size(G.grow(T.START, of(T.START, "wallet").id, 1, 0), "wallet"), "4x3", "the buttons pull whichever side can give");
});

test("a tile taken away leaves its place to what lay beside it, and one that is added takes its room from one that can spare it", () => {
  for (const t of T.START.tiles) {
    const rest = G.closeUp(T.START, t.id);
    sound(rest);
    assert.deepEqual([rest.tiles.length, G.pack(rest.tiles).rows, G.pack(rest.tiles).empty], [T.START.tiles.length - 1, T.FIT, 0], t.kind);
  }
  assert.deepEqual(G.closeUp({ v: 1, tiles: [T.START.tiles[0]] }, T.START.tiles[0].id).tiles, []);
  for (const kind of T.KINDS) {
    const next = G.addIn(T.START, kind);
    sound(next);
    assert.equal(G.pack(next.tiles).empty, 0, kind);
    // only a second chart, which needs 4 rows, gets rows of its own
    assert.equal(G.pack(next.tiles).rows === T.FIT, kind !== "chart", kind);
  }
  assert.equal(size(G.addIn(T.START, "trend"), "chart"), "5x7", "the chart gives last");
});

test("a board that was sorted by hand before, with holes in it, is as good as whole again after the next change", () => {
  const old = T.moveTile(T.setTile(T.START, "t2", { w: 6 }), "t8", 1);
  assert.ok(G.pack(old.tiles).empty > 30);
  for (const next of [G.dropOn(old, "t4", [3, 2]), G.pull(old, "t2", [-1, 0], { x: "right", y: "bottom" })]) {
    assert.notEqual(next, old);
    assert.ok(G.pack(next.tiles).empty <= 4);
    sound(next);
  }
});

test("a long evening of moving, pulling, adding and removing, on a big and a small window: never a hole that was not there", () => {
  let seed = 11;
  const r = (n) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return (seed >>> 8) % n;
  };
  for (const small of [false, true]) {
    let [tried, went] = [0, 0];
    for (let game = 0; game < 20; game++) {
      let l = T.START;
      for (let i = 0; i < 25; i++) {
        const { spots, rows, empty } = G.pack(l.tiles, small);
        const k = r(l.tiles.length);
        const t = l.tiles[k];
        const op = r(10);
        let next = l;
        if (op < 6) {
          next = G.dropOn(l, t.id, [r(T.COLUMNS), r(rows)], small);
          tried++;
          if (next !== l) went++;
        } else if (op < 9) next = G.pull(l, t.id, [r(7) - 3, r(7) - 3], G.cornerOf(spots[k], rows), small);
        else if (l.tiles.length < 11) next = G.addIn(l, T.KINDS[r(T.KINDS.length)], small);
        sound(next);
        if (op < 9) assert.ok(G.pack(next.tiles, small).empty <= empty);
        if (op < 9) assert.equal(next.tiles.length, l.tiles.length);
        l = next;
      }
    }
    assert.ok(went / tried > 0.8, `${went} of ${tried} drops moved the tile`);
  }
});

test("a small window's own sizes are the ones the page has", () => {
  const css = read(`${at}terminal.css`);
  assert.ok(css.includes('@media (min-width: 1024px) and (max-width: 1279px) { .tm-tile:is([data-kind="chart"], [data-kind="wallet"]):not([data-full]) { grid-column: span max(var(--w), 6); } .tm-tile[data-kind="news"]:not([data-full]) { grid-row: span min(var(--h), 6); }'));
  assert.ok(css.includes('.tm-tile[data-slim]:not([data-full]) { grid-column: span 3; } .tm-tile[data-slim][data-kind="wallet"]:not([data-full]) { grid-row: span max(var(--h), 6); } }'));
  const say = (kind, w, h) => G.shown({ kind, w, h }, true).join("x");
  assert.deepEqual([say("chart", 5, 7), say("wallet", 3, 3), say("wallet", 2, 4), say("news", 3, 7), say("tape", 2, 7), say("stats", 4, 5)], ["6x7", "6x3", "3x6", "3x6", "3x7", "4x5"]);
  assert.match(read(`${at}store.ts`), /const SMALL = "\(min-width: 1024px\) and \(max-width: 1279px\)";/);
});

test("while a tile is in the hand the board stands still: an outline shows where it lands, and the board changes once", () => {
  const grid = read(`${at}Grid.tsx`);
  assert.equal(grid.match(/\bonLayout\(/g).length, 3, "let go, the corner let go, and an arrow key");
  const follow = grid.slice(grid.indexOf("const follow = "), grid.indexOf("const drop = "));
  assert.ok(follow.includes("mark(h.next, h.id);") && !/onLayout|setLifted|animate\(/.test(follow), "a pointer on the way moves the tile and the outline, nothing else");
  assert.match(grid, /if \(!back && next !== was && now\.current === was\) onLayout\(next\);/);
  const css = read(`${at}terminal.css`);
  assert.match(css, /\.tm-land \{[^}]*display: none;[^}]*pointer-events: none; \}/);
  assert.match(css, /\.tm-veil \{[^}]*background: var\(--card\);/, "nothing of what is in a tile shows through while the screen is arranged");
  const term = read(`${at}Terminal.tsx`);
  for (const way of ["closeUp(layout, t.id, small)", "addIn(layout, kind, small)", "grow(layout, edited.id, dw, dh, small)"]) assert.ok(term.includes(way), way);
});
