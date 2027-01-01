"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as Press, type ReactNode } from "react";
import { COLUMNS, type Layout, type TileState } from "@/lib/hub/terminal";
import { cornerOf, dropOn, pack, pull, type Corner } from "@/lib/hub/tiling";

/** What a tile's title bar gets: a hand to take it by. */
type Props = {
  layout: Layout;
  narrow: boolean;
  /** A small window on a computer: some tiles are wider there than they were made (terminal.css). */
  small: boolean;
  /** The tile that has the whole screen to itself for now. */
  big: string | null;
  /** While the screen is being arranged: what lies over each tile, so the whole of it is a hand. */
  veil: ((t: TileState) => ReactNode) | null;
  onLayout: (next: Layout) => void;
  title: (t: TileState) => string;
  /** On a phone: whether its title bar would only say again what its tab says. */
  bare: (t: TileState) => boolean;
  head: (t: TileState) => ReactNode;
  body: (t: TileState) => ReactNode;
};

/** The tile in the hand: where it was taken, where the pointer is, and what the board becomes if it is let go here. */
type Held = { id: string; el: HTMLElement; gx: number; gy: number; x: number; y: number; cell: string; next: Layout | null; frame: number };
/** Where a tile was before the board changed, from the grid's top left, and how wide. */
type Was = [x: number, y: number, w?: number];
const EDGE = 72;
/** The least a row is high (terminal.css). */
const ROW = 44;
/** A tile in the hand is this big at most, so the board under it is in sight. */
const IN_HAND = 320;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const tilesIn = (box: HTMLElement | null) => [...(box?.querySelectorAll<HTMLElement>(":scope > [data-id]") ?? [])];

/**
 * The tiles on twelve columns (Jesus, Dec 28, 2026: "people can add and organize the different subnets, metrics"). By the
 * title bar, or anywhere on it while the screen is arranged, a tile is carried to another place; by its corner it gets
 * wider or taller, a column or a row at a time. While it is in the hand nothing else moves: an outline shows where it
 * lands, and the board changes once, when it is let go (Jan 1, 2027: "when I move it it spazzes out"). What the board
 * becomes is worked out in lib/hub/tiling.ts: always full, and as little moved as can be. A finger scrolls the page
 * instead: on a phone the order is changed in the Edit window. Arrow keys on the corner do the same as the pointer.
 */
export default function Grid({ layout, narrow, small, big, veil, onLayout, title, bare, head, body }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const land = useRef<HTMLElement>(null);
  const held = useRef<Held | null>(null);
  const spots = useRef(new Map<string, Was>());
  /** Where the tiles were on the screen when one was let go: that one in the hand, the others perhaps still on their way. */
  const left = useRef<Map<string, Was> | null>(null);
  const now = useRef(layout);
  const [lifted, setLifted] = useState<string | null>(null);
  const [sizing, setSizing] = useState<string | null>(null);

  const note = useCallback(() => {
    spots.current = new Map(tilesIn(box.current).map((el) => [el.dataset.id!, [el.offsetLeft, el.offsetTop]]));
  }, []);
  /** A tile slides from where it was to where it is now. */
  const slide = (el: HTMLElement, was: Was | undefined, top = false) => {
    if (!was || calm()) return;
    const [dx, dy, k] = [was[0] - el.offsetLeft, was[1] - el.offsetTop, was[2] ? was[2] / el.offsetWidth : 1];
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && k === 1) return;
    const on = { transformOrigin: "0 0", ...(top ? { zIndex: 5 } : {}) };
    el.animate([{ ...on, transform: `translate(${dx}px, ${dy}px) scale(${k})` }, { ...on, transform: "none" }], { duration: 260, easing: "cubic-bezier(.2, .8, .2, 1)" });
  };

  // the board changed: every tile goes to its new place, once
  useLayoutEffect(() => {
    now.current = layout;
    const from = left.current ?? spots.current;
    const dropped = left.current !== null;
    left.current = null;
    // one tile has the screen: the others are where they were when it gives it back. On a phone one always has it, and to
    // measure them all held the page up as it opened
    if (narrow) spots.current.clear();
    if (big || narrow) return;
    for (const el of tilesIn(box.current)) slide(el, from.get(el.dataset.id!), dropped && from.get(el.dataset.id!)?.[2] !== undefined);
    note();
  }, [layout, small, big, narrow, note]);
  useEffect(() => {
    if (big || narrow) return;
    addEventListener("resize", note);
    return () => removeEventListener("resize", note);
  }, [big, narrow, note]);

  /** How wide a column and how high a row is with so many rows, the gap in both: they share the window's height (terminal.css). */
  const ruler = (rows: number): { gap: number; col: number; row: number } => {
    const el = box.current!;
    const css = getComputedStyle(el);
    const gap = parseFloat(css.columnGap) || 0;
    return { gap, col: (el.clientWidth + gap) / COLUMNS, row: Math.max(ROW + gap, ((parseFloat(css.minHeight) || 0) + gap) / rows) };
  };
  /** The outline: where that tile lies in that layout. */
  const mark = (next: Layout, id: string) => {
    const { spots: at, rows } = pack(next.tiles, small);
    const s = at[next.tiles.findIndex((t) => t.id === id)];
    const el = land.current;
    if (!s || !el) return;
    const { gap, col, row } = ruler(rows);
    Object.assign(el.style, { transform: `translate(${s.x * col}px, ${s.y * row}px)`, width: `${s.w * col - gap}px`, height: `${s.h * row - gap}px` });
  };

  /** The tile in the hand goes with the pointer, and the outline to where it would land. */
  const follow = () => {
    const h = held.current;
    const b = box.current?.getBoundingClientRect();
    if (!h || !b) return;
    const [x, y] = [h.x - b.left, h.y - b.top];
    h.el.style.translate = `${x - h.gx - h.el.offsetLeft}px ${y - h.gy - h.el.offsetTop}px`;
    const { rows } = pack(now.current.tiles, small);
    const { col, row } = ruler(rows);
    const cell = [[x / col, COLUMNS], [y / row, rows]].map(([at, of]) => Math.min(of - 1, Math.max(0, Math.floor(at)))) as [number, number];
    if (h.cell === String(cell)) return;
    h.cell = String(cell);
    h.next = dropOn(now.current, h.id, cell, small);
    mark(h.next, h.id);
  };
  const drop = useCallback((back: boolean) => {
    const h = held.current;
    const b = box.current?.getBoundingClientRect();
    if (!h || !b) return;
    held.current = null;
    cancelAnimationFrame(h.frame);
    const from = new Map(tilesIn(box.current).map((el): [string, Was] => {
      const r = el.getBoundingClientRect();
      const [x, y] = [r.left - b.left, r.top - b.top];
      return [el.dataset.id!, el === h.el ? [x, y, r.width] : [x, y]];
    }));
    for (const k of ["translate", "--lift", "transform-origin"]) h.el.style.removeProperty(k);
    setLifted(null);
    if (back || !h.next || h.next === now.current) return slide(h.el, from.get(h.id), true);
    left.current = from;
    onLayout(h.next);
  }, [onLayout]);

  const take = (id: string) => (e: Press<HTMLElement>) => {
    if (narrow || big || (e.pointerType === "touch" && !veil) || e.button !== 0 || (e.target as Element).closest("button, a, select, input, label")) return;
    const el = e.currentTarget.closest<HTMLElement>("[data-id]");
    if (!el) return;
    e.preventDefault();
    const r = el.getBoundingClientRect();
    const [sx, sy] = [e.clientX, e.clientY];
    const grab = { gx: sx - r.left, gy: sy - r.top };
    const roll = () => {
      const h = held.current;
      if (!h) return;
      const by = h.y < EDGE ? -14 : h.y > innerHeight - EDGE ? 14 : 0;
      if (by) {
        scrollBy(0, by);
        follow();
      }
      h.frame = requestAnimationFrame(roll);
    };
    const move = (m: PointerEvent) => {
      if (!held.current) {
        if (Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return;
        held.current = { id, el, ...grab, x: m.clientX, y: m.clientY, cell: "", next: null, frame: requestAnimationFrame(roll) };
        el.style.transformOrigin = `${grab.gx}px ${grab.gy}px`;
        el.style.setProperty("--lift", String(Math.max(0.4, Math.min(0.9, IN_HAND / Math.max(r.width, r.height)))));
        setLifted(id);
      }
      held.current.x = m.clientX;
      held.current.y = m.clientY;
      follow();
    };
    listen(move, drop);
  };

  const at = (t: TileState): Corner => {
    const { spots: all, rows } = pack(layout.tiles, small);
    const c = cornerOf(all[layout.tiles.indexOf(t)], rows);
    // over a tile's title bar are its own buttons: from the top it is pulled only while the screen is arranged
    return c.y === "top" && !veil ? { ...c, y: null } : c;
  };
  const stretch = (t: TileState, corner: Corner) => (e: Press<HTMLButtonElement>) => {
    if (e.button !== 0 || !box.current) return;
    e.preventDefault();
    const was = now.current;
    const { col, row } = ruler(pack(was.tiles, small).rows);
    const [sx, sy] = [e.clientX, e.clientY];
    let next = was;
    setSizing(t.id);
    mark(was, t.id);
    const move = (m: PointerEvent) => {
      next = pull(was, t.id, [Math.round((m.clientX - sx) / col), Math.round((m.clientY - sy) / row)], corner, small);
      mark(next, t.id);
    };
    listen(move, (back) => {
      setSizing(null);
      if (!back && next !== was && now.current === was) onLayout(next);
    });
  };
  const nudge = (t: TileState, corner: Corner) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const by = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!by) return;
    e.preventDefault();
    const next = pull(now.current, t.id, by, corner, small);
    if (next === now.current) return;
    onLayout(next);
    // it may stand elsewhere in the page now, and lost the focus on the way
    const el = e.currentTarget;
    requestAnimationFrame(() => el.focus());
  };

  return (
    <div ref={box} className="tm-grid" data-big={big ? "" : undefined} data-busy={lifted || sizing ? "" : undefined} data-edit={veil ? "" : undefined}>
      {layout.tiles.map((t) => (
        <section key={t.id} data-id={t.id} data-kind={t.kind} data-lift={lifted === t.id || undefined} data-full={big === t.id || undefined} data-slim={t.w < 3 || undefined} data-bare={(narrow && bare(t)) || undefined} className="tm-tile" aria-label={title(t)} style={{ "--w": t.w, "--h": t.h } as CSSProperties}>
          <header className="tm-head" inert={veil !== null} onPointerDown={take(t.id)}>{head(t)}</header>
          <div className="tm-body" inert={veil !== null}>{body(t)}</div>
          {veil ? <div className="tm-veil" onPointerDown={take(t.id)}>{veil(t)}</div> : null}
          {narrow || big ? null : <Pull corner={at(t)} onPointerDown={(c) => stretch(t, c)} onKeyDown={(c) => nudge(t, c)}>Resize {title(t)}: {t.w} of {COLUMNS} columns, {t.h} rows. Use the arrow keys.</Pull>}
        </section>
      ))}
      {narrow ? null : <i ref={land} className="tm-land" aria-hidden="true" />}
    </div>
  );
}

/** The corner a tile is pulled by; none on a tile that has nothing beside it to give way. */
function Pull({ corner, onPointerDown, onKeyDown, children }: { corner: Corner; onPointerDown: (c: Corner) => (e: Press<HTMLButtonElement>) => void; onKeyDown: (c: Corner) => (e: KeyboardEvent<HTMLButtonElement>) => void; children: ReactNode }) {
  if (!corner.x && !corner.y) return null;
  return <button type="button" className="tm-size" data-at={`${corner.y ?? "bottom"} ${corner.x ?? "right"}`} onPointerDown={onPointerDown(corner)} onKeyDown={onKeyDown(corner)}><span className="sr-only">{children}</span></button>;
}

/** The pointer until it is let go, or Escape: then everything is as it was. */
function listen(move: (m: PointerEvent) => void, done: (back: boolean) => void): void {
  const end = (back: boolean) => {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", up);
    removeEventListener("pointercancel", off);
    removeEventListener("keydown", key, true);
    done(back);
  };
  const up = () => end(false);
  const off = () => end(true);
  // before Terminal.tsx hears it: this one puts the tile back, and does not end the editing
  const key = (k: globalThis.KeyboardEvent) => {
    if (k.key !== "Escape") return;
    k.preventDefault();
    end(true);
  };
  addEventListener("pointermove", move);
  addEventListener("pointerup", up);
  addEventListener("pointercancel", off);
  addEventListener("keydown", key, true);
}
