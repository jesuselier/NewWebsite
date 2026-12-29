"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { NEWS_URL, NEXT_KEY, chartUrl, deskUrl, ownersUrl, tradesUrl } from "@/lib/hub/deskAsk";
import { KINDS, MAX_TILES, STARTS, TABS, TILES, addTile, dropTile, isOne, layoutOf, lookAt, moveTile, setTile, settled, type Layout, type TermView, type TileKind, type TileState } from "@/lib/hub/terminal";
import type { TrendPage } from "@/lib/hub/trendPage";
import type { WhaleView } from "@/lib/hub/whales";
import { useDesk } from "../../_member/useDesk";
import Window from "../../_member/Window";
import First from "../../portfolio/_components/First";
import { useAny, useCoins } from "../../portfolio/_components/Tiles";
import Wallets from "../../portfolio/_components/Wallets";
import Pick from "../../subnets/_components/Pick";
import { setUnit, useUnit } from "../../subnets/_components/unit";
import { useSubnets } from "../../whales/_components/follow";
import Sheet, { type Look } from "../../whales/_components/Sheet";
import { followBlocks } from "../../whales/_components/tapeStore";
import EditTile, { Stars } from "./EditTile";
import Grid from "./Grid";
import Icon from "./Icon";
import { warmChart } from "./live";
import { useNews } from "./news";
import { keepLayout, newsToScreens, ownToBags, ownToStars, showScreen, useNarrow, useReady, useSaved } from "./store";
import Safe from "./Safe";
import Screens from "./Screens";
import { useSteady } from "./useSteady";
import { TileBody, TileHead, hasHead, titleOf, type Desk } from "./Tiles";
import { WalletStars } from "./WatchWallets";

const UNITS = [
  { key: "usd", label: "USD" },
  { key: "tao", label: "TAO" },
] as const;
/** Scrolls to a tile that is off the screen, once it is there. */
const show = (id: string) => requestAnimationFrame(() => document.querySelector(`.tm-tile[data-id="${id}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
/** On a phone a list was scrolled down: the next tile starts right under its tab. */
const toTop = () => requestAnimationFrame(() => {
  const top = (document.querySelector(".tm-grid")?.getBoundingClientRect().top ?? 0) - (document.querySelector(".tm-tabs")?.getBoundingClientRect().bottom ?? 0);
  if (top < 0) scrollBy({ top });
});
type Open = { is: "edit"; id: string } | { is: "add" } | { is: "order" } | { is: "stars" } | { is: "wallets" } | { is: "hold"; by: boolean } | { is: "help" } | null;
const OF_TREND: readonly TileKind[] = ["trending", "fresh", "feed", "alerts"];
const WINDOWS = { add: "Add a tile", order: "Arrange", stars: "Watchlist", wallets: "Watchlist", hold: "What you hold", edit: "Change this tile", help: "How to read this" } as const;

/**
 * The members' terminal (Jesus, Dec 28, 2026: "a modular terminal section in the paid part where people can add and
 * organize the different subnets, metrics they're looking at or for"): five screens of tiles, each one the member's own to
 * change, kept in this browser. What it shows is the same page for every member. On a computer the tiles fill the window,
 * and one can take all of it for a while; on a phone one shows at a time, its tab over it (Jesus, Dec 29, 2026: "people can
 * get the information they need on one screen").
 */
export default function Terminal({ view, whales, base, newsOn, help, foot }: { view: TermView; whales: WhaleView; base: string; newsOn: boolean; /** How to read this, and the line under the tiles. */ help: ReactNode; foot: string }) {
  const saved = useSaved();
  const ready = useReady();
  const narrow = useNarrow();
  const unit = useUnit(view.taoUsd !== null);
  const [open, setOpen] = useState<Open>(null);
  const [look, setLook] = useState<Look | null>(null);
  const [undo, setUndo] = useState<{ was: Layout | null; words: string } | null>(null);
  /** The tile with the whole window (a computer), and the one each screen has open (a phone). */
  const [full, setFull] = useState<string | null>(null);
  const [tabs, setTabs] = useState<Partial<Record<string, string>>>({});
  const screen = saved.on;
  // the portfolio starts on the biggest thing in it
  const coin = useFirstCoin(view, screen === "portfolio" && !saved.screens.portfolio);
  const layout = useMemo(() => (coin === null ? layoutOf(saved, screen, newsOn) : lookAt(STARTS.portfolio, coin)), [saved, screen, coin, newsOn]);
  /** Nothing in it yet: one question, not four empty tiles. */
  const first = !useAny() && screen === "portfolio" && !saved.screens.portfolio;
  const trend = useDesk<TrendPage>(layout.tiles.some((t) => OF_TREND.includes(t.kind)) ? "trending" : null);
  const news = useNews(layout.tiles.some((t) => t.kind === "news"));
  const big = !narrow && layout.tiles.some((t) => t.id === full) ? full : null;
  // a tile nothing was changed in stays the one it was, down to the object: it is not drawn again
  const change = useCallback((next: Layout) => keepLayout(screen, settled(layout, next)), [screen, layout]);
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

  // the next visit asks for what this screen reads before its code is there (DeskFirst.tsx)
  const reads = [...new Set(layout.tiles.flatMap((t) => (OF_TREND.includes(t.kind) ? [deskUrl("trending")] : t.kind === "news" ? [NEWS_URL] : t.kind === "chart" ? [chartUrl(t.n ?? 0)] : (t.kind === "holders" || t.tab) && t.n ? [ownersUrl(t.n)] : t.kind === "tape" && t.n ? [tradesUrl(t.n)] : [])))].join(" ");
  useEffect(() => {
    try {
      localStorage.setItem(NEXT_KEY, JSON.stringify(reads ? reads.split(" ") : []));
    } catch {
      // private mode: it asks for the first screen's
    }
  }, [reads]);
  const kept = useSubnets();
  useEffect(() => {
    ownToStars();
    ownToBags();
    if (newsOn) newsToScreens();
  }, [newsOn]);
  // the charts of the watchlist are there before they are tapped
  const near = (kept?.length ? kept : view.rows.map((r) => r.n)).slice(0, 8).join();
  useEffect(() => {
    const t = setTimeout(() => near && near.split(",").forEach((n) => warmChart(Number(n))), 2_000);
    return () => clearTimeout(t);
  }, [near]);

  // a phone never opens on an empty watchlist; a first star doesn't take it away from the chart
  const [none] = useState(!kept?.length);
  const tab = layout.tiles.find((t) => t.id === tabs[screen]) ?? layout.tiles.find((t) => !none || t.kind !== "list" || t.all || t.tab) ?? layout.tiles[0];
  /** Brings a tile up: its tab on a phone, its place on a computer. */
  const go = (id: string) => {
    if (!narrow) {
      if (big && big !== id) setFull(null);
      return show(id);
    }
    setTabs((was) => ({ ...was, [screen]: id }));
    toTop();
  };
  const add = (kind: TileKind) => {
    const next = addTile(layout, kind);
    change(next);
    close();
    go(next.tiles[next.tiles.length - 1].id);
  };
  const again = () => {
    setUndo({ was: layout, words: "Back to the first layout" });
    keepLayout(screen, null);
    setFull(null);
    close();
  };
  const drop = (t: TileState) => {
    setUndo({ was: layout, words: `${titleOf(t, desk)} removed` });
    change(dropTile(layout, t.id));
    if (open?.is === "edit") close();
  };
  const lead = layout.tiles.find((t) => isOne(t.kind) && !t.pin);
  const chart = layout.tiles.find((t) => t.kind === "chart" && !t.pin);
  // what the tiles call: the same functions all along, so a tile is drawn again for its own numbers only
  const set = useSteady((id: string, next: Partial<TileState>) => change(setTile(layout, id, next)));
  const focus = useSteady((n: number) => {
    if (!lead) return setLook({ n });
    change(lookAt(layout, n));
    go((chart ?? lead).id);
  });
  // the radar has no chart of its own (Jesus, Dec 29, 2026: "If I'm on radar and I click on a trending subnet it should take me to it on the trader tab")
  const trade = useSteady((n: number) => {
    if (lead) return focus(n);
    const trader = layoutOf(saved, "trader", newsOn);
    const at = trader.tiles.find((t) => t.kind === "chart" && !t.pin);
    if (!at || !view.rows.some((r) => r.n === n)) return setLook({ n });
    keepLayout("trader", settled(trader, lookAt(trader, n)));
    setTabs((was) => ({ ...was, trader: at.id }));
    setUndo(null);
    setFull(null);
    showScreen("trader");
    if (narrow) toTop();
    else show(at.id);
  });
  const pick = useSteady((id: string, n: number) => change(layout.tiles.find((t) => t.id === id)?.pin ? setTile(layout, id, { n }) : lookAt(layout, n)));
  const edit = useCallback((id: string) => setOpen({ is: "edit", id }), []);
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
    base,
    narrow,
    big,
    set,
    focus,
    trade,
    pick,
    look: setLook,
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
  const edited = open?.is === "edit" ? layout.tiles.find((t) => t.id === open.id) : undefined;
  const packed = layout.tiles.length >= MAX_TILES;
  /** Two of a kind are told apart by their subnets. */
  const word = (t: TileState) => (layout.tiles.filter((x) => x.kind === t.kind).length > 1 ? titleOf(t, desk) : t.all ? "Subnets" : TABS[t.kind]);
  return (
    <div className="tm" data-on={ready || undefined}>
      <div className="tm-top">
        <Screens on={screen} onPick={(key) => { setUndo(null); setFull(null); showScreen(key); }} />
        <div className="tm-tools">
          {view.taoUsd !== null ? <Pick label="Currency" value={unit} options={UNITS} onPick={setUnit} /> : null}
          {first ? null : (
            <div className="tm-do">
              {layout.tiles.length > 1 ? <button type="button" className="btn-out tm-arrange" onClick={() => setOpen({ is: "order" })}>Arrange</button> : null}
              {layout.tiles.length ? <button type="button" className="btn-out tm-add" onClick={() => setOpen({ is: "add" })}><Icon of="plus" size={20} /><span>Add a tile</span></button> : null}
            </div>
          )}
        </div>
      </div>
      {layout.tiles.length && !first ? <Tabs tiles={layout.tiles} on={tab.id} word={word} onPick={go} onEdit={() => desk.edit(tab.id)} /> : null}

      {first ? <div className="tm-first"><First onHand={() => hold(true)} /></div> : layout.tiles.length ? (
        <Grid
          key={screen}
          layout={narrow ? { v: 1, tiles: [tab] } : layout}
          narrow={narrow}
          big={big}
          onLayout={change}
          title={(t) => titleOf(t, desk)}
          bare={(t) => !hasHead(t, desk)}
          head={(t) => narrow ? <TileHead t={t} desk={desk} /> : (
            <>
              <TileHead t={t} desk={desk} />
              <span className="tm-acts">
                <button type="button" onClick={() => desk.edit(t.id)}><span className="sr-only">Change {titleOf(t, desk)}</span><Icon of="edit" size={20} /></button>
                <button type="button" onClick={() => setFull(big ? null : t.id)}><span className="sr-only">{big ? "Show every tile again" : `Give ${titleOf(t, desk)} the whole screen`}</span><Icon of={big ? "small" : "big"} size={20} /></button>
              </span>
            </>
          )}
          body={(t) => <Safe key={`${t.id}${t.n ?? ""}`}>{narrow ? <TileBody t={t} desk={desk} /> : <Soon><TileBody t={t} desk={desk} /></Soon>}</Safe>}
        />
      ) : (
        <div className="tm-empty">
          <h2>Pick your first tile</h2>
          <Gallery onAdd={add} />
        </div>
      )}

      <p className="tm-foot"><span>{foot}</span><button type="button" onClick={() => setOpen({ is: "help" })}>How to read this</button></p>

      <Window open={open !== null && (open.is !== "edit" || edited !== undefined)} label={WINDOWS[open?.is ?? "edit"]} at={`${open?.is}${edited?.id ?? ""}`} onClose={close}>
        {edited ? <EditTile t={edited} desk={desk} title={titleOf(edited, desk)} place={layout.tiles.indexOf(edited)} count={layout.tiles.length} onMove={(to) => change(moveTile(layout, edited.id, to))} onDrop={() => drop(edited)} /> : null}
        {open?.is === "add" ? <><header className="mw-top"><h2>Add a tile</h2></header>{packed ? <p className="mw-note">This screen is full. Remove a tile first.</p> : <Gallery onAdd={add} />}{saved.screens[screen] ? <button type="button" className="btn-out tm-drop" onClick={again}>Start this screen over</button> : null}</> : null}
        {open?.is === "stars" ? <Stars rows={view.rows} /> : null}
        {open?.is === "wallets" ? <><header className="mw-top"><h2>Watchlist</h2></header><WalletStars view={whales} /></> : null}
        {open?.is === "hold" ? <Wallets rows={view.rows} by={open.by} /> : null}
        {open?.is === "help" ? <><header className="mw-top"><h2>How to read this</h2></header>{help}</> : null}
        {open?.is === "order" ? <Order layout={layout} name={(t) => titleOf(t, desk)} onLayout={change} onDrop={drop} /> : null}
      </Window>
      <Sheet view={whales} rows={view.rows} look={look} base={base} onLook={setLook} />

      {undo ? <p className="tm-undo" role="status"><span>{undo.words}</span><button type="button" onClick={() => { keepLayout(screen, undo.was); setUndo(null); }}>Undo</button></p> : null}
    </div>
  );
}

/** The most valuable coin the member holds (0: only TAO), once their wallets were read, and the same one for as long as the page is open; null: not known, or not asked for. */
function useFirstCoin(view: TermView, on: boolean): number | null {
  const coins = useCoins(view, on);
  const [is, setIs] = useState<number | null>(null);
  if (is === null && coins?.length) setIs(coins.find((n) => n > 0) ?? 0);
  return on ? is : null;
}

/** A computer's screen of tiles stands there at once, and each fills a moment later without holding up the page. */
function Soon({ children }: { children: ReactNode }) {
  return useDeferredValue(true, false) ? children : null;
}

/** One tile at a time on a phone: every tile's name in a row that stays under the bar, and the open one's own choices. */
function Tabs({ tiles, on, word, onPick, onEdit }: { tiles: readonly TileState[]; on: string; word: (t: TileState) => string; onPick: (id: string) => void; onEdit: () => void }) {
  const row = useRef<HTMLDivElement>(null);
  // the open one is brought into the row, which a tap on a subnet can change too
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el) row.current?.scrollTo({ left: el.offsetLeft - (row.current.clientWidth - el.offsetWidth) / 2, behavior: "smooth" });
  }, [on]);
  return (
    <div className="tm-tabs">
      <div ref={row} role="group" aria-label="Tiles">
        {tiles.map((t) => <button key={t.id} type="button" aria-pressed={t.id === on} onClick={() => onPick(t.id)}>{word(t)}</button>)}
      </div>
      <button type="button" className="tm-more" onClick={onEdit}><span className="sr-only">Change this tile</span><Icon of="edit" size={20} /></button>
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
