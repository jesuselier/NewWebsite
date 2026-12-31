"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as Press, type ReactNode } from "react";
import { COLUMNS, TILES, moveTile, setTile, type Layout, type TileState } from "@/lib/hub/terminal";

/** What a tile's title bar gets: a hand to take it by. */
type Props = {
  layout: Layout;
  narrow: boolean;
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

type Held = { id: string; el: HTMLElement; gx: number; gy: number; x: number; y: number; over: string | null; was: Layout; frame: number };
const EDGE = 72;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const tilesIn = (box: HTMLElement | null) => [...(box?.querySelectorAll<HTMLElement>(":scope > [data-id]") ?? [])];

/**
 * The tiles on twelve columns (Jesus, Dec 28, 2026: "people can add and organize the different subnets, metrics"). By the
 * title bar a tile is carried to another place and the rest make room; by its corner it gets wider or taller, a column or
 * a row at a time. A finger scrolls the page instead: on a phone the order is changed in the Edit window. Arrow keys on
 * the corner do the same as the pointer. The order of the tiles is the only thing kept: the grid fills itself, and its
 * rows share the window's height (terminal.css), so what a member needs is on one screen.
 */
export default function Grid({ layout, narrow, big, veil, onLayout, title, bare, head, body }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const held = useRef<Held | null>(null);
  const spots = useRef(new Map<string, [number, number]>());
  const now = useRef(layout);
  const [lifted, setLifted] = useState<string | null>(null);
  const [sizing, setSizing] = useState<string | null>(null);

  const tiles = () => tilesIn(box.current);
  const note = useCallback(() => {
    spots.current = new Map(tilesIn(box.current).map((el) => [el.dataset.id!, [el.offsetLeft, el.offsetTop]]));
  }, []);
  const follow = () => {
    const h = held.current;
    const b = box.current?.getBoundingClientRect();
    if (h && b) h.el.style.transform = `translate(${h.x - b.left - h.gx - h.el.offsetLeft}px, ${h.y - b.top - h.gy - h.el.offsetTop}px)`;
  };

  // the tiles that had to make room slide to their new places
  useLayoutEffect(() => {
    now.current = layout;
    // one tile has the screen: the others are where they were when it gives it back. On a phone one always has it, and to
    // measure them all held the page up as it opened
    if (narrow) spots.current.clear();
    if (big || narrow) return;
    const quiet = calm();
    for (const el of tiles()) {
      const was = spots.current.get(el.dataset.id!);
      if (!was || quiet || el === held.current?.el) continue;
      const [dx, dy] = [was[0] - el.offsetLeft, was[1] - el.offsetTop];
      if (dx || dy) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(.2, .8, .3, 1)" });
    }
    note();
    follow();
  }, [layout, big, narrow, note]);
  useEffect(() => {
    if (big || narrow) return;
    addEventListener("resize", note);
    return () => removeEventListener("resize", note);
  }, [big, narrow, note]);

  const overWhich = (): void => {
    const h = held.current;
    const b = box.current?.getBoundingClientRect();
    if (!h || !b) return;
    const [x, y] = [h.x - b.left, h.y - b.top];
    const hit = tiles().find((el) => el !== h.el && x >= el.offsetLeft && x <= el.offsetLeft + el.offsetWidth && y >= el.offsetTop && y <= el.offsetTop + el.offsetHeight)?.dataset.id ?? null;
    if (hit === h.over) return;
    h.over = hit;
    if (hit) onLayout(moveTile(now.current, h.id, now.current.tiles.findIndex((t) => t.id === hit)));
  };
  const drop = useCallback((back: boolean) => {
    const h = held.current;
    if (!h) return;
    held.current = null;
    cancelAnimationFrame(h.frame);
    const from = h.el.style.transform;
    h.el.style.transform = "";
    if (!calm()) h.el.animate([{ transform: from }, { transform: "none" }], { duration: 180, easing: "ease-out" });
    setLifted(null);
    if (back) onLayout(h.was);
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
        overWhich();
      }
      h.frame = requestAnimationFrame(roll);
    };
    const move = (m: PointerEvent) => {
      if (!held.current) {
        if (Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return;
        held.current = { id, el, ...grab, x: m.clientX, y: m.clientY, over: null, was: now.current, frame: requestAnimationFrame(roll) };
        setLifted(id);
      }
      held.current.x = m.clientX;
      held.current.y = m.clientY;
      follow();
      overWhich();
    };
    const end = (back: boolean) => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", off);
      removeEventListener("keydown", key, true);
      drop(back);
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
  };

  const size = (t: TileState, w: number, h: number) => {
    const next = setTile(now.current, t.id, { w, h });
    const got = next.tiles.find((x) => x.id === t.id);
    const was = now.current.tiles.find((x) => x.id === t.id);
    if (got && was && (got.w !== was.w || got.h !== was.h)) onLayout(next);
  };
  const stretch = (t: TileState) => (e: Press<HTMLButtonElement>) => {
    const el = e.currentTarget.closest<HTMLElement>("[data-id]");
    if (e.button !== 0 || !box.current || !el) return;
    e.preventDefault();
    const gap = parseFloat(getComputedStyle(box.current).columnGap) || 0;
    const col = (box.current.clientWidth + gap) / COLUMNS;
    const row = (el.offsetHeight + gap) / t.h;
    const [sx, sy] = [e.clientX, e.clientY];
    setSizing(t.id);
    const move = (m: PointerEvent) => size(t, t.w + Math.round((m.clientX - sx) / col), t.h + Math.round((m.clientY - sy) / row));
    const end = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", end);
      removeEventListener("pointercancel", end);
      setSizing(null);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", end);
    addEventListener("pointercancel", end);
  };
  const nudge = (t: TileState) => (e: KeyboardEvent) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!by) return;
    e.preventDefault();
    size(t, t.w + by[0], t.h + by[1]);
  };

  return (
    <div ref={box} className="tm-grid" data-big={big ? "" : undefined} data-busy={lifted || sizing ? "" : undefined} data-edit={veil ? "" : undefined}>
      {layout.tiles.map((t) => (
        <section key={t.id} data-id={t.id} data-kind={t.kind} data-lift={lifted === t.id || undefined} data-full={big === t.id || undefined} data-slim={t.w < 3 || undefined} data-bare={(narrow && bare(t)) || undefined} className="tm-tile" aria-label={title(t)} style={{ "--w": t.w, "--h": t.h } as CSSProperties}>
          <header className="tm-head" inert={veil !== null} onPointerDown={take(t.id)}>{head(t)}</header>
          <div className="tm-body" inert={veil !== null}>{body(t)}</div>
          {veil ? <div className="tm-veil" onPointerDown={take(t.id)}>{veil(t)}</div> : null}
          {narrow || big ? null : <button type="button" className="tm-size" onPointerDown={stretch(t)} onKeyDown={nudge(t)}><span className="sr-only">Resize {title(t)}: {t.w} of {COLUMNS} columns, {t.h} rows. Use the arrow keys.</span></button>}
        </section>
      ))}
    </div>
  );
}

/** A tile's least and most, for the size buttons in its window. */
export const limits = (t: TileState) => ({ minW: TILES[t.kind].minW, minH: TILES[t.kind].minH });
