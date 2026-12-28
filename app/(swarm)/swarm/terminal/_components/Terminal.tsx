"use client";

import { useCallback, useEffect, useState } from "react";
import { KINDS, MAX_TILES, SCREENS, TILES, addTile, dropTile, isOne, lookAt, moveTile, setTile, type Layout, type TermView, type TileKind, type TileState } from "@/lib/hub/terminal";
import type { TrendPage } from "@/lib/hub/trendPage";
import type { WhaleView } from "@/lib/hub/whales";
import { useDesk } from "../../_member/useDesk";
import Window from "../../_member/Window";
import Pick from "../../subnets/_components/Pick";
import { setUnit, useUnit } from "../../subnets/_components/unit";
import Sheet, { type Look } from "../../whales/_components/Sheet";
import EditTile, { Follows } from "./EditTile";
import Grid from "./Grid";
import Icon from "./Icon";
import { keepLayout, layoutOf, showScreen, useNarrow, useReady, useSaved } from "./store";
import Safe from "./Safe";
import Strip from "./Strip";
import { TileBody, TileHead, titleOf, type Desk } from "./Tiles";

const UNITS = [
  { key: "usd", label: "USD" },
  { key: "tao", label: "TAO" },
] as const;
/** Scrolls to a tile that is off the screen, once it is there. */
const show = (id: string) => requestAnimationFrame(() => document.querySelector(`.tm-tile[data-id="${id}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
type Open = { is: "edit"; id: string } | { is: "add" } | { is: "order" } | { is: "follow" } | null;
const OF_TREND: readonly TileKind[] = ["trending", "fresh", "feed"];
const WINDOWS = { add: "Add a tile", order: "Arrange", follow: "Subnets you follow", edit: "Change this tile" } as const;

/**
 * The members' terminal (Jesus, Dec 28, 2026: "a modular terminal section in the paid part where people can add and
 * organize the different subnets, metrics they're looking at or for"): five screens of tiles, each one the member's own to
 * change, kept in this browser. What it shows is the same page for every member.
 */
export default function Terminal({ view, whales, base }: { view: TermView; whales: WhaleView; base: string }) {
  const saved = useSaved();
  const ready = useReady();
  const narrow = useNarrow();
  const unit = useUnit(view.taoUsd !== null);
  const [open, setOpen] = useState<Open>(null);
  const [look, setLook] = useState<Look | null>(null);
  const [undo, setUndo] = useState<{ was: Layout | null; words: string } | null>(null);
  const screen = saved.on;
  const layout = layoutOf(saved, screen);
  const trend = useDesk<TrendPage>(layout.tiles.some((t) => OF_TREND.includes(t.kind)) ? "trending" : null);
  const change = useCallback((next: Layout) => keepLayout(screen, next), [screen]);
  const close = useCallback(() => setOpen(null), []);

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 8_000);
    return () => clearTimeout(t);
  }, [undo]);

  const add = (kind: TileKind) => {
    const next = addTile(layout, kind);
    change(next);
    close();
    show(next.tiles[next.tiles.length - 1].id);
  };
  const drop = (t: TileState) => {
    setUndo({ was: layout, words: `${titleOf(t, desk)} removed` });
    change(dropTile(layout, t.id));
    if (open?.is === "edit") close();
  };
  const lead = layout.tiles.find((t) => isOne(t.kind) && !t.pin);
  const chart = layout.tiles.find((t) => t.kind === "chart" && !t.pin);
  const desk: Desk = {
    view,
    whales,
    trend,
    base,
    narrow,
    set: (id, next) => change(setTile(layout, id, next)),
    focus: (n) => {
      if (!lead) return setLook({ n });
      change(lookAt(layout, n));
      show((n === 0 && chart ? chart : lead).id);
    },
    look: setLook,
    edit: (id) => setOpen({ is: "edit", id }),
    on: lead?.n,
  };
  const edited = open?.is === "edit" ? layout.tiles.find((t) => t.id === open.id) : undefined;
  const full = layout.tiles.length >= MAX_TILES;
  return (
    <div className="tm" data-on={ready || undefined}>
      <div className="tm-top">
        <Pick label="Screen" value={screen} options={SCREENS} onPick={(key) => { setUndo(null); showScreen(key); }} />
        <div>
          {saved.screens[screen] && screen !== "own" ? <button type="button" className="tm-link" onClick={() => { setUndo({ was: layout, words: "Back to the first layout" }); keepLayout(screen, null); }}>Start over</button> : null}
          {view.taoUsd !== null ? <Pick label="Currency" value={unit} options={UNITS} onPick={setUnit} /> : null}
          {layout.tiles.length > 1 ? <button type="button" className="btn-out tm-arrange" onClick={() => setOpen({ is: "order" })}>Arrange</button> : null}
          {layout.tiles.length ? <button type="button" className="btn-out tm-add" onClick={() => setOpen({ is: "add" })}><Icon of="plus" size={20} />Add a tile</button> : null}
        </div>
      </div>

      <Strip view={view} on={(chart ?? lead)?.n} onNet={(n) => (n === 0 && !chart ? null : () => desk.focus(n))} onEdit={() => setOpen({ is: "follow" })} />

      {layout.tiles.length ? (
        <Grid
          key={screen}
          layout={layout}
          narrow={narrow}
          onLayout={change}
          title={(t) => titleOf(t, desk)}
          head={(t) => (
            <>
              <TileHead t={t} desk={desk} />
              <span className="tm-acts">
                <button type="button" onClick={() => desk.edit(t.id)}><span className="sr-only">Change {titleOf(t, desk)}</span><Icon of="edit" size={20} /></button>
                <button type="button" onClick={() => drop(t)}><span className="sr-only">Remove {titleOf(t, desk)}</span><Icon of="close" size={20} /></button>
              </span>
            </>
          )}
          body={(t) => <Safe key={`${t.id}${t.n ?? ""}`}><TileBody t={t} desk={desk} /></Safe>}
        />
      ) : (
        <div className="tm-empty">
          <h2>Pick your first tile</h2>
          <Gallery onAdd={add} />
        </div>
      )}

      <Window open={open !== null && (open.is !== "edit" || edited !== undefined)} label={WINDOWS[open?.is ?? "edit"]} at={`${open?.is}${edited?.id ?? ""}`} onClose={close}>
        {edited ? <EditTile t={edited} desk={desk} title={titleOf(edited, desk)} place={layout.tiles.indexOf(edited)} count={layout.tiles.length} onMove={(to) => change(moveTile(layout, edited.id, to))} onDrop={() => drop(edited)} /> : null}
        {open?.is === "add" ? <><header className="mw-top"><h2>Add a tile</h2></header>{full ? <p className="mw-note">This screen is full. Remove a tile first.</p> : <Gallery onAdd={add} />}</> : null}
        {open?.is === "follow" ? <Follows rows={view.rows} /> : null}
        {open?.is === "order" ? <Order layout={layout} name={(t) => titleOf(t, desk)} onLayout={change} onDrop={drop} /> : null}
      </Window>
      <Sheet view={whales} rows={view.rows} look={look} base={base} onLook={setLook} />

      {undo ? <p className="tm-undo" role="status"><span>{undo.words}</span><button type="button" onClick={() => { keepLayout(screen, undo.was); setUndo(null); }}>Undo</button></p> : null}
    </div>
  );
}

/** Every kind of tile: its mark, its name, what it shows. */
function Gallery({ onAdd }: { onAdd: (kind: TileKind) => void }) {
  return (
    <ul className="tm-kinds">
      {KINDS.map((k) => (
        <li key={k}>
          <button type="button" onClick={() => onAdd(k)}><Icon of={k} /><span><b>{TILES[k].name}</b><i>{TILES[k].line}</i></span></button>
        </li>
      ))}
    </ul>
  );
}

/** The tiles in a list, up and down: how a phone changes their order. */
function Order({ layout, name, onLayout, onDrop }: { layout: Layout; name: (t: TileState) => string; onLayout: (next: Layout) => void; onDrop: (t: TileState) => void }) {
  return (
    <>
      <header className="mw-top"><h2>Arrange</h2></header>
      <ol className="tm-order">
        {layout.tiles.map((t, i) => (
          <li key={t.id}>
            <Icon of={t.kind} />
            <b>{name(t)}</b>
            <button type="button" disabled={i === 0} onClick={() => onLayout(moveTile(layout, t.id, i - 1))}><span className="sr-only">Move {name(t)} up</span><Icon of="up" size={20} /></button>
            <button type="button" disabled={i === layout.tiles.length - 1} onClick={() => onLayout(moveTile(layout, t.id, i + 1))}><span className="sr-only">Move {name(t)} down</span><Icon of="down" size={20} /></button>
            <button type="button" onClick={() => onDrop(t)}><span className="sr-only">Remove {name(t)}</span><Icon of="close" size={20} /></button>
          </li>
        ))}
      </ol>
    </>
  );
}
