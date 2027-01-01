// How the Terminal's tiles lie, and what moving, pulling or removing one makes of them (Jesus, Jan 1, 2027: "when I click
// and drag makes everything really messy ... when I move it it spazzes out"). A layout keeps an order and sizes, and the
// grid fills itself from them (terminal.css, dense). A tile put somewhere else by its order alone left holes and sent the
// rest all over, so each change here looks for the one that keeps the board full and the others where they are. Pure.
import { COLUMNS, MAX_H, TILES, addTile, type Layout, type TileState } from "./terminal.ts";

/** A tile's place in columns and rows from the top left. */
export type Spot = { x: number; y: number; w: number; h: number };
type Sized = Pick<TileState, "kind" | "w" | "h">;

/** A tile's columns and rows as they show: a small window (1,024 to 1,279 px) has some wider or shorter (terminal.css). */
export function shown({ kind, w, h }: Sized, small: boolean): [w: number, h: number] {
  if (!small) return [w, h];
  if (w < 3) return [3, kind === "wallet" ? Math.max(h, 6) : kind === "news" ? Math.min(h, 6) : h];
  return [kind === "chart" || kind === "wallet" ? Math.max(w, 6) : w, kind === "news" ? Math.min(h, 6) : h];
}

/** Where the grid puts each tile: the first place it fits in, row by row. `empty`: the cells nothing lies on. */
export function pack(tiles: readonly Sized[], small = false): { spots: Spot[]; rows: number; empty: number } {
  const taken: number[] = [];
  let [rows, filled] = [0, 0];
  const spots = tiles.map((t): Spot => {
    const [w, h] = shown(t, small);
    const bits = (1 << w) - 1;
    for (let y = 0; ; y++) {
      for (let x = 0; x + w <= COLUMNS; x++) {
        let j = 0;
        while (j < h && !((taken[y + j] ?? 0) & (bits << x))) j++;
        if (j < h) continue;
        for (j = 0; j < h; j++) taken[y + j] = (taken[y + j] ?? 0) | (bits << x);
        rows = Math.max(rows, y + h);
        filled += w * h;
        return { x, y, w, h };
      }
    }
  });
  return { spots, rows, empty: rows * COLUMNS - filled };
}

const same = (a: Spot, b: Spot): boolean => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
const has = (s: Spot, x: number, y: number): boolean => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h;

/** The layout that puts the tiles there; null: the grid would fill itself another way. */
function laid(tiles: readonly TileState[], spots: readonly Spot[], small: boolean): Layout | null {
  const order = spots.map((s, i) => [s, i] as const).sort(([a], [b]) => a.y - b.y || a.x - b.x);
  const next = order.map(([s, i]): TileState => {
    const t = tiles[i];
    const [w, h] = shown(t, small);
    return s.w === w && s.h === h ? t : { ...t, w: s.w === w ? t.w : s.w, h: s.h === h ? t.h : s.h };
  });
  const got = pack(next, small).spots;
  return order.every(([s], i) => same(s, got[i])) ? { v: 1, tiles: next } : null;
}

// ---------- a tile carried to another place

const moved = <T,>(list: readonly T[], from: number, to: number): T[] => {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
};
const traded = <T,>(list: readonly T[], a: number, b: number): T[] => list.map((x, i) => (i === a ? list[b] : i === b ? list[a] : x));

/** Two blocks of whole tiles that lie side by side trade places, one with each tile in it: a chart as wide as the three tiles under it goes under them. */
function blocks(tiles: readonly TileState[], spots: readonly Spot[], a: number, b: number, small: boolean): TileState[][] {
  const out: TileState[][] = [];
  const edges = (k: "x" | "y", n: "w" | "h") => [...new Set(spots.flatMap((s) => [s[k], s[k] + s[n]]))].sort((p, q) => p - q);
  const [xs, ys] = [edges("x", "w"), edges("y", "h")];
  const [A, B] = [spots[a], spots[b]];
  const inside = (s: Spot, x0: number, y0: number, x1: number, y1: number) => s.x >= x0 && s.x + s.w <= x1 && s.y >= y0 && s.y + s.h <= y1;
  for (const x0 of xs) for (const x1 of xs) for (const y0 of ys) for (const y1 of ys) {
    if (x1 <= x0 || y1 <= y0 || !inside(A, x0, y0, x1, y1) || !inside(B, x0, y0, x1, y1)) continue;
    const ins = spots.map((s) => inside(s, x0, y0, x1, y1));
    if (spots.some((s, i) => !ins[i] && s.x < x1 && s.x + s.w > x0 && s.y < y1 && s.y + s.h > y0)) continue;
    for (const [k, n, lo, hi, cuts] of [["x", "w", x0, x1, xs], ["y", "h", y0, y1, ys]] as const) {
      for (const c of cuts) {
        if (c <= lo || c >= hi || A[k] < c === B[k] < c || spots.some((s, i) => ins[i] && s[k] < c && s[k] + s[n] > c)) continue;
        const next = laid(tiles, spots.map((s, i) => (ins[i] ? { ...s, [k]: s[k] < c ? s[k] + hi - c : s[k] - (c - lo) } : s)), small);
        if (next) out.push(next.tiles);
      }
    }
  }
  return out;
}

/** One tile taken out and put into another one's place, above, under or beside it: the two share the room. */
function docked(l: Layout, id: string, onto: string, small: boolean): TileState[][] {
  const rest = closeUp(l, id, small);
  const { spots } = pack(rest.tiles, small);
  const d = l.tiles.find((t) => t.id === id)!;
  const i = rest.tiles.findIndex((t) => t.id === onto);
  const [t, s] = [rest.tiles[i], spots[i]];
  const [D, T] = [TILES[d.kind], TILES[t.kind]];
  const out: TileState[][] = [];
  const put = (mine: Spot, its: Spot) => {
    const next = laid([...rest.tiles, d], [...spots.map((x, k) => (k === i ? its : x)), mine], small);
    if (next) out.push(next.tiles);
  };
  if (s.w >= Math.max(D.minW, T.minW) && s.h >= D.minH + T.minH) {
    const h = Math.min(Math.max(d.h, D.minH), s.h - T.minH);
    put({ ...s, h }, { ...s, y: s.y + h, h: s.h - h });
    put({ ...s, y: s.y + s.h - h, h }, { ...s, h: s.h - h });
  }
  if (s.h >= Math.max(D.minH, T.minH) && s.w >= D.minW + T.minW) {
    const w = Math.min(Math.max(d.w, D.minW), s.w - T.minW);
    put({ ...s, w }, { ...s, x: s.x + w, w: s.w - w });
    put({ ...s, x: s.x + s.w - w, w }, { ...s, w: s.w - w });
  }
  return out;
}

/** How far a cell is from a tile; 0: on it. */
const away = (s: Spot, x: number, y: number): number => Math.max(s.x - x, x - (s.x + s.w - 1), 0) + Math.max(s.y - y, y - (s.y + s.h - 1), 0);

/**
 * The layout with one tile dropped on a cell. It lands there or as near as it can, the board has no new hole, and as few of
 * the others as possible go anywhere or change their size. Where the pointer is says it all: the same cell gives the same
 * layout, whatever it passed over before. The layout itself: it stays where it was, as no place there leaves the board whole.
 */
export function dropOn(l: Layout, id: string, [x, y]: readonly [x: number, y: number], small = false): Layout {
  const i = l.tiles.findIndex((t) => t.id === id);
  if (i < 0) return l;
  const now = pack(l.tiles, small);
  if (has(now.spots[i], x, y)) return l;
  const on = now.spots.findIndex((s) => has(s, x, y));
  const at = new Map(l.tiles.map((t, k) => [t.id, now.spots[k]]));
  const before = away(now.spots[i], x, y);
  let best: TileState[] | null = null;
  let least = Infinity;
  const weigh = (tiles: TileState[]) => {
    const p = pack(tiles, small);
    const to = p.spots[tiles.findIndex((t) => t.id === id)];
    const mine = away(to, x, y);
    if (p.empty > now.empty || mine > before || same(to, now.spots[i])) return;
    let cost = mine * FAR + Math.max(0, p.rows - now.rows) * 50;
    tiles.forEach((t, k) => {
      const [was, s] = [at.get(t.id)!, p.spots[k]];
      if (same(was, s)) return;
      cost += 3 * (Math.abs(s.w - was.w) + Math.abs(s.h - was.h));
      if (t.id !== id) cost += 4 + Math.abs(s.x - was.x) + Math.abs(s.y - was.y);
    });
    if (cost < least) [best, least] = [tiles, cost];
  };
  /** Everywhere this tile can go in an order, by itself or in another one's place. */
  const around = (tiles: readonly TileState[]) => {
    const from = tiles.findIndex((t) => t.id === id);
    for (let k = 0; k < tiles.length; k++) {
      if (k === from) continue;
      weigh(moved(tiles, from, k));
      weigh(traded(tiles, from, k));
    }
  };
  around(l.tiles);
  if (on >= 0) {
    // each takes the other's place and size
    const [a, b] = [l.tiles[i], l.tiles[on]];
    if (fits(a, b) && fits(b, a)) weigh(traded(l.tiles, i, on).map((t) => (t === a ? { ...a, w: b.w, h: b.h } : t === b ? { ...b, w: a.w, h: a.h } : t)));
    docked(l, id, b.id, small).forEach(weigh);
    for (const tiles of blocks(l.tiles, now.spots, i, on, small)) {
      weigh(tiles);
      around(tiles);
    }
  }
  return best ? whole({ v: 1, tiles: best }, small) : l;
}
/** What a cell between the pointer and the tile counts for, against a column or a row another tile has to go. */
const FAR = 15;
const fits = (t: TileState, { w, h }: Sized): boolean => w >= TILES[t.kind].minW && h >= TILES[t.kind].minH;

// ---------- a tile pulled wider or taller

/** A tile, or a hole (`t` null), as two lengths: along the columns and along the rows. */
type Cell = { t: TileState | null; at: [number, number]; n: [number, number]; min: [number, number] };

function cellsOf(tiles: readonly TileState[], small: boolean): { cells: Cell[]; ends: [number, number] } {
  const { spots, rows } = pack(tiles, small);
  const cells = tiles.map((t, i): Cell => {
    const [s, { minW, minH }] = [spots[i], TILES[t.kind]];
    const min = shown({ kind: t.kind, w: t.w < 3 ? minW : Math.max(minW, small ? 3 : 0), h: minH }, small);
    return { t, at: [s.x, s.y], n: [s.w, s.h], min };
  });
  // the holes, each as wide as it is in its first row
  const free = Array.from({ length: rows }, (_, y) => Array.from({ length: COLUMNS }, (_, x) => !spots.some((s) => has(s, x, y))));
  for (let y = 0; y < rows; y++) for (let x = 0; x < COLUMNS; x++) {
    if (!free[y][x]) continue;
    let [w, h] = [1, 1];
    while (free[y][x + w]) w++;
    while (free[y + h]?.slice(x, x + w).every(Boolean)) h++;
    for (let j = 0; j < h; j++) free[y + j].fill(false, x, x + w);
    cells.push({ t: null, at: [x, y], n: [w, h], min: [0, 0] });
  }
  return { cells, ends: [COLUMNS, rows] };
}

/** The tiles on both sides of the straight line that one's edge is part of, as far as the line goes. */
function sides(cells: readonly Cell[], k: 0 | 1, from: Cell, line: number): { before: Set<Cell>; after: Set<Cell> } {
  const j = k ? 0 : 1;
  const [before, after] = [new Set<Cell>(), new Set<Cell>()];
  let [lo, hi] = [from.at[j], from.at[j] + from.n[j]];
  for (let size = -1; size !== before.size + after.size; ) {
    size = before.size + after.size;
    for (const c of cells) {
      const side = c.at[k] === line ? after : c.at[k] + c.n[k] === line ? before : null;
      if (!side || side.has(c) || c.at[j] >= hi || c.at[j] + c.n[j] <= lo) continue;
      side.add(c);
      [lo, hi] = [Math.min(lo, c.at[j]), Math.max(hi, c.at[j] + c.n[j])];
    }
  }
  return { before, after };
}

/** One line moved by a column or a row, and every line that has to move with it because a tile between them is at its least. Null: it is the board's edge, or there is no room. */
function step(cells: readonly Cell[], ends: readonly [number, number], k: 0 | 1, from: Cell, line: number, dir: 1 | -1): Cell[] | null {
  const [starts, stops] = [new Set<Cell>(), new Set<Cell>()];
  const move = (c: Cell, at: number): boolean => {
    if (at <= 0 || at >= ends[k]) return false;
    const { before, after } = sides(cells, k, c, at);
    for (const x of after) starts.add(x);
    for (const x of before) stops.add(x);
    return true;
  };
  if (!move(from, line)) return null;
  for (let more = true; more; ) {
    more = false;
    for (const c of cells) {
      const [a, b] = [starts.has(c), stops.has(c)];
      if (a === b || c.n[k] + (b ? dir : -dir) >= c.min[k]) continue;
      if (!move(c, a ? c.at[k] + c.n[k] : c.at[k])) return null;
      more = true;
    }
  }
  if (k && cells.some((c) => c.t && c.n[1] + (stops.has(c) ? dir : 0) - (starts.has(c) ? dir : 0) > MAX_H)) return null;
  const put = (p: readonly [number, number], by: number): [number, number] => (k ? [p[0], p[1] + by] : [p[0] + by, p[1]]);
  return cells.map((c) => ({ ...c, at: put(c.at, starts.has(c) ? dir : 0), n: put(c.n, (stops.has(c) ? dir : 0) - (starts.has(c) ? dir : 0)) }));
}

/** A row more, through one tile and everything beside it. Every row is a little lower then: the board stays on one screen. */
const taller = (cells: readonly Cell[], row: number): Cell[] =>
  cells.map((c) => ({ ...c, at: [c.at[0], c.at[1] + (c.at[1] > row ? 1 : 0)], n: [c.n[0], c.n[1] + (c.at[1] <= row && row < c.at[1] + c.n[1] ? 1 : 0)] }));

const asLayout = (cells: readonly Cell[], small: boolean): Layout | null => {
  const on = cells.filter((c) => c.t);
  return laid(on.map((c) => c.t!), on.map(({ at, n }) => ({ x: at[0], y: at[1], w: n[0], h: n[1] })), small);
};

/** The corner a tile is pulled by: on the board's own edge there is nothing to give way, so there it is the other side. */
export type Corner = { x: "left" | "right" | null; y: "top" | "bottom" | null };
export function cornerOf(s: Spot, rows: number): Corner {
  return { x: s.x + s.w < COLUMNS ? "right" : s.x > 0 ? "left" : null, y: s.y + s.h < rows ? "bottom" : s.y > 0 ? "top" : null };
}

/**
 * A tile pulled by its corner, so many columns and rows to the right and down: what lies beside it gives way, and the board
 * is as full as it was. It goes as far as the others' least sizes allow. One that grows where those above or under it have
 * nothing left to give gets a row more.
 */
export function pull(l: Layout, id: string, [dx, dy]: readonly [dx: number, dy: number], corner: Corner, small = false): Layout {
  let now = l;
  for (const k of [0, 1] as const) {
    const edge = k ? corner.y : corner.x;
    const by = k ? dy : dx;
    if (!edge) continue;
    const dir = by < 0 ? -1 : 1;
    const far = edge === "right" || edge === "bottom";
    for (let left = Math.abs(by); left > 0; left--) {
      const { cells, ends } = cellsOf(now.tiles, small);
      const c = cells.find((x) => x.t?.id === id);
      if (!c) return now;
      const grows = far === dir > 0;
      if (grows && k && c.n[1] >= MAX_H) break;
      let next = step(cells, ends, k, c, far ? c.at[k] + c.n[k] : c.at[k], dir);
      if (!next && k && grows && cells.every((x) => x.n[1] < MAX_H)) next = taller(cells, far ? c.at[1] + c.n[1] - 1 : c.at[1]);
      const got = next && asLayout(next, small);
      if (!got) break;
      now = got;
    }
  }
  if (now !== l) return whole(now, small);
  // a hole beside it can keep a tile from giving way: the holes go first
  const mended = dx || dy ? whole(l, small) : l;
  return mended === l ? l : pull(mended, id, [dx, dy], corner, small);
}

/** A tile so much wider or taller, by whichever of its edges can give: the buttons in its window. The layout itself: it can't. */
export function grow(l: Layout, id: string, dw: number, dh: number, small = false): Layout {
  for (const end of [true, false]) {
    const next = pull(l, id, end ? [dw, dh] : [-dw, -dh], { x: end ? "right" : "left", y: end ? "bottom" : "top" }, small);
    if (next !== l) return next;
  }
  return l;
}

// ---------- a tile taken away, and one that is added

/** The ways to close a hole: whatever lies along the whole of one side of it grows over it. */
function closed(spots: readonly Spot[], s: Spot): Spot[][] {
  const out: Spot[][] = [];
  for (const [k, n, j, m] of [["x", "w", "y", "h"], ["y", "h", "x", "w"]] as const) {
    for (const after of [true, false]) {
      const beside = spots.map((c) => (after ? c[k] === s[k] + s[n] : c[k] + c[n] === s[k]) && c[j] < s[j] + s[m] && c[j] + c[m] > s[j]);
      const on = spots.filter((_, i) => beside[i]);
      if (on.some((c) => c[j] < s[j] || c[j] + c[m] > s[j] + s[m]) || on.reduce((a, c) => a + c[m], 0) !== s[m]) continue;
      const next = spots.map((c, i) => (beside[i] ? { ...c, [k]: after ? s[k] : c[k], [n]: c[n] + s[n] } : c));
      if (next.every((c) => c.h <= MAX_H)) out.push(next);
    }
  }
  return out;
}

/** What a board costs against the one before: its new holes, then how far the tiles went and how much bigger one got for its size. */
function worth(tiles: readonly TileState[], at: ReadonlyMap<string, Spot>, empty: number, small: boolean): number {
  const p = pack(tiles, small);
  return tiles.reduce((sum, t, i) => {
    const [a, b] = [at.get(t.id)!, p.spots[i]];
    return sum + Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + (4 * Math.abs(a.w * a.h - b.w * b.h)) / (TILES[t.kind].w * TILES[t.kind].h);
  }, Math.max(0, p.empty - empty) * 1_000);
}

/** The best of the ways to close one hole; null: none does. */
function cheapest(tiles: readonly TileState[], spots: readonly Spot[], hole: Spot, small: boolean): Layout | null {
  const at = new Map(tiles.map((t, i) => [t.id, spots[i]]));
  let [best, least]: [Layout | null, number] = [null, Infinity];
  for (const next of closed(spots, hole)) {
    const got = laid(tiles, next, small);
    const cost = got ? worth(got.tiles, at, 0, small) : Infinity;
    if (cost < least) [best, least] = [got, cost];
  }
  return best;
}

/** A board without the holes that what lies beside them can close: one that was sorted by hand before Jan 2027 may have some. The layout itself: there are none, or none that can. */
function whole(l: Layout, small: boolean): Layout {
  let now = l;
  for (let more = pack(l.tiles, small).empty > 0; more; ) {
    const { spots, empty } = pack(now.tiles, small);
    const next = cellsOf(now.tiles, small).cells.flatMap((c) => (c.t ? [] : [cheapest(now.tiles, spots, { x: c.at[0], y: c.at[1], w: c.n[0], h: c.n[1] }, small)])).find((x) => x !== null);
    more = next !== undefined && pack(next!.tiles, small).empty < empty;
    if (more) now = next!;
  }
  return now;
}

/** The layout without one tile: what lies along one side of it takes its place. */
export function closeUp(l: Layout, id: string, small = false): Layout {
  const gone = l.tiles.findIndex((t) => t.id === id);
  const rest: Layout = { v: 1, tiles: l.tiles.filter((t) => t.id !== id) };
  if (gone < 0 || !rest.tiles.length) return rest;
  const { spots, empty } = pack(l.tiles, small);
  // it lay under all the others, or in nobody's way
  const alone = pack(rest.tiles, small);
  const stood = spots.filter((_, i) => i !== gone);
  if (alone.empty <= empty && alone.spots.every((s, i) => same(s, stood[i]))) return rest;
  return whole(cheapest(rest.tiles, stood, spots[gone], small) ?? rest, small);
}

/** The layout with one tile more. It takes its room from the tile that can best spare it, so the board stays full and on one screen; where none can, it gets rows of its own. */
export function addIn(l: Layout, kind: TileState["kind"], small = false): Layout {
  const next = addTile(l, kind);
  if (next === l || !l.tiles.length) return next;
  const t = next.tiles[next.tiles.length - 1];
  const [now, got] = [pack(l.tiles, small), pack(next.tiles, small)];
  if (got.empty < now.empty && got.rows <= now.rows) return next;
  const area = (s: Spot) => s.w * s.h;
  let [best, least]: [Layout | null, number] = [null, Infinity];
  l.tiles.forEach((from, i) => {
    for (const tiles of docked(next, t.id, from.id, small)) {
      const p = pack(tiles, small);
      if (p.empty > now.empty || p.rows > now.rows) continue;
      const [mine, its] = [t.id, from.id].map((id) => area(p.spots[tiles.findIndex((x) => x.id === id)]));
      // the chart is what the rest is there for
      const cost = (1 - its / area(now.spots[i])) * (from.kind === "chart" ? 2 : 1) + Math.max(0, 1 - mine / (t.w * t.h));
      if (cost < least) [best, least] = [{ v: 1, tiles }, cost];
    }
  });
  return whole(best ?? next, small);
}
