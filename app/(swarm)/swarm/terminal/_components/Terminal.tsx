"use client";

import { useCallback, useDeferredValue, useEffect, useRef, useState, type ReactNode } from "react";
import { NEWS_URL, NEXT_KEY, SIGNALS_URL, chartUrl, deskUrl, ownersUrl, tradesUrl } from "@/lib/hub/deskAsk";
import { KINDS, MAX_TILES, START, TABS, TILES, isOne, lookAt, moveTile, setTile, settled, type Layout, type TermView, type Saved, type TileKind, type TileState } from "@/lib/hub/terminal";
import { addIn, closeUp, dropOn, grow, pack } from "@/lib/hub/tiling";
import { isFresh } from "@/lib/hub/signals";
import type { TrendPage } from "@/lib/hub/trendPage";
import type { WhaleView } from "@/lib/hub/whales";
import { useBack } from "../../_member/back";
import Peek from "../../_member/Peek";
import { leave, placeOf, toPlace } from "../../_member/place";
import { useDesk } from "../../_member/useDesk";
import { useSwipe } from "../../_member/useSwipe";
import Window from "../../_member/Window";
import Wallets from "../../portfolio/_components/Wallets";
import { useNow } from "../../hub/_components/clock";
import Pick from "../../subnets/_components/Pick";
import { LinkSprite } from "../../subnets/_components/LinkIcons";
import { setUnit, useUnit } from "../../subnets/_components/unit";
import { useSubnets } from "../../whales/_components/follow";
import Sheet, { type Look } from "../../whales/_components/Sheet";
import { followBlocks } from "../../whales/_components/tapeStore";
import { UNITS } from "./bits";
import { answerWith, setEditing, useEditing, type Ask } from "./editing";
import EditTile, { Stars } from "./EditTile";
import Grid from "./Grid";
import Icon from "./Icon";
import { warmChart } from "./live";
import { useNews } from "./news";
import { useNamed, useSignals } from "./signals";
import TabTitle from "./TabTitle";
import { useKeys } from "./keys";
import { OPEN_TILE, backToOld, keepLayout, keptNow, moveIn, putBack, useNarrow, useReady, useSaved, useSmall } from "./store";
import Safe from "./Safe";
import { useSteady } from "./useSteady";
import { useTurned } from "./useTurned";
import { TileBody, TileHead, hasHead, titleOf, type Desk } from "./Tiles";
import { WalletStars } from "./WatchWallets";

/** Scrolls to a tile that is off the screen, once it is there. */
const show = (id: string) => requestAnimationFrame(() => document.querySelector(`.tm-tile[data-id="${id}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
/** On a phone a list was scrolled down: the next tile starts right under its tab, or where it was left a moment ago. */
const toTile = (y: number, slow = false) => requestAnimationFrame(() => {
  const top = (document.querySelector(".tm-grid")?.getBoundingClientRect().top ?? 0) - (document.querySelector(".tm-tabs")?.getBoundingClientRect().bottom ?? 0);
  if (y > scrollY + top) toPlace(y);
  else if (top < 0) scrollBy({ top, behavior: slow && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant" });
});
/** A tile's place is its own for each subnet it shows. */
const spotOf = (t: TileState): string => `tile ${t.id} ${t.n ?? ""}`;
const isId = (x: unknown): x is string => typeof x === "string";
/** The phone's tabs, in the order they stand in: what can't be done yet comes last. */
export const inTabs = (tiles: readonly TileState[]): TileState[] => [...tiles].sort((a, b) => Number(a.kind === "swap") - Number(b.kind === "swap"));
type Open = { is: "edit"; id: string } | { is: "add" } | { is: "order" } | { is: "stars" } | { is: "wallets" } | { is: "hold"; by: boolean } | null;
const OF_TREND: readonly TileKind[] = ["board", "trending", "fresh", "feed", "alerts"];
const WINDOWS = { add: "Add a tile", order: "Edit", stars: "Watchlist", wallets: "Watchlist", hold: "What you hold", edit: "Change this tile" } as const;

/**
 * The members' terminal (Jesus, Dec 28, 2026: "a modular terminal section in the paid part where people can add and
 * organize the different subnets, metrics they're looking at or for"): one screen of tiles, the member's own to change,
 * kept in this browser. What it shows is the same page for every member. On a computer the tiles fill the window, and one
 * can take all of it for a while; on a phone one shows at a time, its tab over it (Jesus, Dec 29, 2026: "people can get the
 * information they need on one screen").
 */
export default function Terminal({ view, whales, base }: { view: TermView; whales: WhaleView; base: string }) {
  const saved = useSaved();
  const ready = useReady();
  const narrow = useNarrow();
  const small = useSmall();
  const editing = useEditing() && !narrow;
  const unit = useUnit(view.taoUsd !== null);
  const [open, setOpen] = useState<Open>(null);
  const [look, setLook] = useState<Look | null>(null);
  /** The signal that was tapped last: on whose chart, and how long ago it was then. */
  const [moment, setMoment] = useState<Desk["moment"]>(null);
  const [undo, setUndo] = useState<{ was: Saved; words: string } | null>(null);
  /** The tile with the whole window (a computer), and the one that is open (a phone). */
  const [full, setFull] = useState<string | null>(null);
  const [at, setAt] = useBack(OPEN_TILE, "", isId);
  const layout = saved.layout ?? START;
  const trend = useDesk<TrendPage>(layout.tiles.some((t) => OF_TREND.includes(t.kind)) ? "trending" : null);
  const news = useNews(layout.tiles.some((t) => t.kind === "news"));
  const signals = useSignals(layout.tiles.some((t) => t.kind === "signals"));
  const named = useNamed(signals.data, view.rows);
  const big = !narrow && layout.tiles.some((t) => t.id === full) ? full : null;
  // a tile nothing was changed in stays the one it was, down to the object: it is not drawn again
  const change = useCallback((next: Layout) => keepLayout(settled(layout, next)), [layout]);
  const close = useCallback(() => setOpen(null), []);

  // every subnet's price with each block, whichever tiles are up
  useEffect(() => followBlocks(), []);

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 8_000);
    return () => clearTimeout(t);
  }, [undo]);

  useEffect(() => {
    if (!big) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && !document.querySelector("dialog[open]") && setFull(null);
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [big]);

  // the next visit asks for what the tiles read before its code is there (DeskFirst.tsx)
  const reads = [...new Set(layout.tiles.flatMap((t) => (OF_TREND.includes(t.kind) ? [deskUrl("trending")] : t.kind === "news" ? [NEWS_URL] : t.kind === "signals" ? [SIGNALS_URL] : t.kind === "chart" ? [chartUrl(t.n ?? 0)] : (t.kind === "holders" || t.tab) && t.n ? [ownersUrl(t.n)] : t.kind === "tape" && t.n ? [tradesUrl(t.n)] : [])))].join(" ");
  useEffect(() => {
    try {
      localStorage.setItem(NEXT_KEY, JSON.stringify(reads ? reads.split(" ") : []));
    } catch {
      // private mode: it asks for the start's
    }
  }, [reads]);
  const kept = useSubnets();
  useEffect(moveIn, []);
  // the charts of the watchlist are there before they are tapped
  const near = (kept?.length ? kept : view.rows.map((r) => r.n)).slice(0, 8).join();
  useEffect(() => {
    const t = setTimeout(() => near && near.split(",").forEach((n) => warmChart(Number(n))), 2_000);
    return () => clearTimeout(t);
  }, [near]);

  const chart = layout.tiles.find((t) => t.kind === "chart" && !t.pin);
  const charted = view.rows.find((r) => r.n === chart?.n) ?? null;
  // a phone opens on the chart, also when a tap on another page brought the member here; else on the tile that was open last
  const tab = layout.tiles.find((t) => t.id === at) ?? chart ?? layout.tiles[0];
  /** Brings a tile up: its tab on a phone, its place on a computer. */
  const go = (id: string, fresh = false) => {
    if (!narrow) {
      if (big && big !== id) setFull(null);
      return show(id);
    }
    const next = layout.tiles.find((t) => t.id === id);
    // the open one's own tab: up to its top. A subnet that was just picked, and a tile that was just added, start there too
    if (id === tab.id && !fresh) return toTile(0, true);
    leave(spotOf(tab));
    setAt(() => id);
    toTile(next && !fresh ? placeOf(spotOf(next)) : 0);
  };
  const add = (kind: TileKind) => {
    const next = addIn(layout, kind, small);
    change(next);
    close();
    const fresh = next.tiles.find((t) => !layout.tiles.some((x) => x.id === t.id));
    if (fresh) go(fresh.id, true);
  };
  /** The start again, or the layout from before it. */
  const turn = (words: string, to: () => void) => {
    setUndo({ was: keptNow(), words });
    to();
    setFull(null);
    close();
  };
  const drop = (t: TileState) => {
    setUndo({ was: keptNow(), words: `${titleOf(t, desk)} removed` });
    change(closeUp(layout, t.id, small));
    if (open?.is === "edit") close();
  };
  const lead = layout.tiles.find((t) => isOne(t.kind) && !t.pin);
  // what the tiles call: the same functions all along, so a tile is drawn again for its own numbers only
  const set = useSteady((id: string, next: Partial<TileState>) => change(setTile(layout, id, next)));
  /** `at`: with that moment in sight on its chart, where the frame it is on can. The frame stays (Jan 1, 2027). */
  const focus = useSteady((n: number, at?: number) => {
    if (!lead) return setLook({ n });
    setMoment(at === undefined ? null : { n, ago: Date.now() - at });
    change(lookAt(layout, n));
    go((chart ?? lead).id, true);
  });
  const pick = useSteady((id: string, n: number) => change(layout.tiles.find((t) => t.id === id)?.pin ? setTile(layout, id, { n }) : lookAt(layout, n)));
  const edit = useCallback((id: string) => setOpen({ is: "edit", id }), []);
  const over = () => turn("Back to the first layout", () => keepLayout(null));
  // the bar's buttons: Edit turns the tiles themselves into what is arranged, or opens the list of them on a phone
  const asked = useSteady((a: Ask) => {
    if (a === "over") return over();
    if (a !== "edit") return setOpen({ is: a });
    if (narrow) return setOpen({ is: "order" });
    setFull(null);
    setEditing(!editing);
  });
  useEffect(() => answerWith(asked), [asked]);
  useEffect(() => {
    if (narrow) setEditing(false);
  }, [narrow]);
  useKeys(!narrow && !editing, chart?.id);
  useEffect(() => {
    if (!editing) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && !document.querySelector("dialog[open]") && setEditing(false);
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [editing]);
  const stars = useCallback(() => setOpen({ is: "stars" }), []);
  const starWallets = useCallback(() => setOpen({ is: "wallets" }), []);
  const hold = useCallback((by: boolean) => setOpen({ is: "hold", by }), []);
  const net = useCallback((n: number) => setLook({ n }), []);
  const wallet = useCallback((w: string) => setLook({ w }), []);
  const desk: Desk = {
    view,
    whales,
    trend,
    news,
    signals,
    named,
    base,
    narrow,
    big,
    set,
    focus,
    pick,
    look: setLook,
    moment,
    net,
    wallet,
    edit,
    stars,
    starWallets,
    hold,
    on: lead?.n,
    charts: layout.tiles.flatMap((t) => (t.kind === "chart" ? [t.n ?? 0] : [])),
    told: layout.tiles.some((t) => t.kind === "feed"),
  };
  const zone = useSwipe<HTMLDivElement>(inTabs(layout.tiles).map((t) => t.id), tab?.id ?? "", go, narrow && layout.tiles.length > 0);
  useTurned(narrow && tab?.kind === "chart");
  const edited = open?.is === "edit" ? layout.tiles.find((t) => t.id === open.id) : undefined;
  const packed = layout.tiles.length >= MAX_TILES;
  /** A button's way to another layout; null: there is none. */
  const turned = (next: Layout) => (next === layout ? null : () => change(next));
  /** Two of a kind are told apart by their subnets. */
  const word = (t: TileState) => (layout.tiles.filter((x) => x.kind === t.kind).length > 1 ? titleOf(t, desk) : t.all ? "Subnets" : TABS[t.kind]);
  return (
    <div className="tm" data-on={ready || undefined}>
      <LinkSprite />
      {chart && (!chart.n || charted) ? <TabTitle view={view} row={charted} /> : null}
      {layout.tiles.length ? <Tabs tiles={layout.tiles} on={tab.id} word={word} unit={view.taoUsd === null ? null : unit} lit={signals.data?.signals[0]?.at ?? 0} onPick={go} /> : null}

      {layout.tiles.length ? (
        <div ref={zone}><Grid
          layout={narrow ? { v: 1, tiles: [tab] } : layout}
          narrow={narrow}
          small={small}
          big={big}
          veil={editing ? (t) => <Veil t={t} name={titleOf(t, desk)} onEdit={() => edit(t.id)} onDrop={() => drop(t)} /> : null}
          onLayout={change}
          title={(t) => titleOf(t, desk)}
          bare={(t) => !hasHead(t, desk)}
          head={(t) => narrow ? <TileHead t={t} desk={desk} /> : (
            <>
              <TileHead t={t} desk={desk} />
              {/* it has its own place, always: nothing comes up over a tile when the mouse passes (Jesus, Dec 30: "it blocks out the top subnet"). Any tile's name takes it by the hand, and Edit has the rest */}
              {big || t.kind === "chart" ? <button type="button" className="tm-big" onClick={() => setFull(big ? null : t.id)}><span className="sr-only">{big ? "Show every tile again" : `Give ${titleOf(t, desk)} the whole screen`}</span><Icon of={big ? "small" : "big"} size={20} /></button> : null}
            </>
          )}
          body={(t) => <Safe key={`${t.id}${t.n ?? ""}`}>{narrow ? <TileBody t={t} desk={desk} /> : <Soon><TileBody t={t} desk={desk} /></Soon>}</Safe>}
        /></div>
      ) : (
        <div className="tm-empty">
          <h2>Pick your first tile</h2>
          <Gallery onAdd={add} />
        </div>
      )}

      {/* a chart has the switch in it; a screen without one keeps it here */}
      {!narrow && !chart && view.taoUsd !== null ? <div className="tm-foot"><Pick label="Currency" value={unit} options={UNITS} onPick={setUnit} /></div> : null}

      <Window open={open !== null && (open.is !== "edit" || edited !== undefined)} label={WINDOWS[open?.is ?? "edit"]} at={`${open?.is}${edited?.id ?? ""}`} onClose={close}>
        {edited ? <EditTile t={edited} desk={desk} title={titleOf(edited, desk)} place={layout.tiles.indexOf(edited)} count={layout.tiles.length} moved={(to) => turned(onto(layout, edited.id, to, small))} sized={(dw, dh) => turned(grow(layout, edited.id, dw, dh, small))} onDrop={() => drop(edited)} /> : null}
        {open?.is === "add" ? <>
          <header className="mw-top"><h2>Add a tile</h2></header>
          {packed ? <p className="mw-note">This screen is full. Remove a tile first.</p> : <Gallery onAdd={add} />}
          {saved.old ? <button type="button" className="btn-out tm-drop" onClick={() => turn("Your old layout is back", backToOld)}>Back to my old layout</button> : null}
        </> : null}
        {open?.is === "stars" ? <Stars rows={view.rows} /> : null}
        {open?.is === "wallets" ? <><header className="mw-top"><h2>Watchlist</h2></header><WalletStars view={whales} /></> : null}
        {open?.is === "hold" ? <Wallets rows={view.rows} by={open.by} /> : null}
        {open?.is === "order" ? (
          <Order layout={layout} name={(t) => titleOf(t, desk)} onLayout={change} onDrop={drop} onEdit={edit}>
            <button type="button" className="btn-out tm-drop" onClick={() => setOpen({ is: "add" })}><Icon of="plus" size={20} />Add a tile</button>
            {saved.layout ? <button type="button" className="btn-out tm-drop" onClick={over}>Start over</button> : null}
          </Order>
        ) : null}
      </Window>
      <Sheet view={whales} rows={view.rows} look={look} base={base} onLook={setLook} onOpen={(n) => { setLook(null); focus(n); }} />
      <Peek desk={desk} />

      {undo ? <p className="tm-undo" role="status"><span>{undo.words}</span><button type="button" onClick={() => { putBack(undo.was); setUndo(null); }}>Undo</button></p> : null}
    </div>
  );
}

/** One tile to where the one at that place in the order is. */
function onto(l: Layout, id: string, to: number, small: boolean): Layout {
  const s = pack(l.tiles, small).spots[to];
  return s ? dropOn(l, id, [s.x + Math.floor(s.w / 2), s.y + Math.floor(s.h / 2)], small) : l;
}

/** A computer's screen of tiles stands there at once, and each fills a moment later without holding up the page. */
function Soon({ children }: { children: ReactNode }) {
  return useDeferredValue(true, false) ? children : null;
}

/** One tile at a time on a phone: every tile's name in a row that stays under the bar, what the prices are in, and the open one's own choices. */
function Tabs({ tiles, on, word, unit, lit, onPick }: { tiles: readonly TileState[]; on: string; /** When the last signal was posted. */ lit: number; word: (t: TileState) => string; unit: "usd" | "tao" | null; onPick: (id: string) => void }) {
  const row = useRef<HTMLDivElement>(null);
  // the last signal that was there while Signals was open: no news on its tab any more
  const [seen, setSeen] = useState(0);
  if (lit > seen && tiles.some((t) => t.id === on && t.kind === "signals")) setSeen(lit);
  // the open one is brought into the row, which a tap on a subnet can change too
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el) row.current?.scrollTo({ left: el.offsetLeft - (row.current.clientWidth - el.offsetWidth) / 2, behavior: "smooth" });
  }, [on]);
  return (
    <div className="tm-tabs">
      <div ref={row} role="group" aria-label="Tiles">
        {inTabs(tiles).map((t) => <button key={t.id} type="button" aria-pressed={t.id === on} onClick={() => onPick(t.id)}>{word(t)}{t.kind === "signals" && t.id !== on && lit > seen ? <Lit at={lit} /> : null}</button>)}
      </div>
      {unit ? <button type="button" className="tm-unit" onClick={() => setUnit(unit === "usd" ? "tao" : "usd")}><span className="sr-only">Prices in </span>{unit === "usd" ? "$" : "TAO"}</button> : null}
    </div>
  );
}

/** A green dot on the Signals tab while there is a new one. */
function Lit({ at }: { at: number }) {
  const now = useNow();
  return now !== null && isFresh(at, now) ? <i className="ts-dot"><span className="sr-only">, new signal</span></i> : null;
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

/** A tile while the screen is being arranged: its name to take it by, what it shows, and the way out. */
function Veil({ t, name, onEdit, onDrop }: { t: TileState; name: string; onEdit: () => void; onDrop: () => void }) {
  return (
    <>
      <Icon of={t.kind} />
      <b>{name}</b>
      <div>
        <button type="button" onClick={onEdit}><Icon of="edit" size={20} /><span className="sr-only">Change {name}</span></button>
        <button type="button" onClick={onDrop}><Icon of="close" size={20} /><span className="sr-only">Remove {name}</span></button>
      </div>
    </>
  );
}

/** A phone's Edit: the tiles in a list, what each shows, their order, and what else there is to do. */
function Order({ layout, name, onLayout, onDrop, onEdit, children }: { layout: Layout; name: (t: TileState) => string; onLayout: (next: Layout) => void; onDrop: (t: TileState) => void; onEdit: (id: string) => void; children: ReactNode }) {
  return (
    <>
      <header className="mw-top"><h2>Edit</h2></header>
      <ol className="tm-order">
        {layout.tiles.map((t, i) => (
          <li key={t.id}>
            <Icon of={t.kind} />
            <b>{name(t)}</b>
            <button type="button" onClick={() => onEdit(t.id)}><span className="sr-only">Change {name(t)}</span><Icon of="edit" size={20} /></button>
            <button type="button" disabled={i === 0} onClick={() => onLayout(moveTile(layout, t.id, i - 1))}><span className="sr-only">Move {name(t)} up</span><Icon of="up" size={20} /></button>
            <button type="button" disabled={i === layout.tiles.length - 1} onClick={() => onLayout(moveTile(layout, t.id, i + 1))}><span className="sr-only">Move {name(t)} down</span><Icon of="down" size={20} /></button>
            <button type="button" onClick={() => onDrop(t)}><span className="sr-only">Remove {name(t)}</span><Icon of="close" size={20} /></button>
          </li>
        ))}
      </ol>
      <div className="tm-also">{children}</div>
    </>
  );
}
