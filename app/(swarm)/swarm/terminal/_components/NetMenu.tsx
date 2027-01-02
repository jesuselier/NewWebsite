"use client";

import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { findNames } from "@/lib/hub/subnetNames";
import { changeOf, noChange, type TermView } from "@/lib/hub/terminal";
import { warmNet } from "../../whales/_components/SubnetCard";
import { Mark, Pct } from "./bits";
import Icon from "./Icon";
import { useNows, warmChart } from "./live";

/** From here the list hangs under the name; a phone has it over the top of the screen, clear of its keyboard. */
const DESK = 1024;
const WIDE = 320;
/** As many as its window shows are there with the tap, the rest right after it: all of them at once kept a phone waiting for a quarter of a second. */
const FIRST = 16;

type Props = { view: TermView; /** The subnet it is on; 0: TAO. */ n: number; title: string; /** TAO is one of the choices. */ zero: boolean; onPick: (n: number) => void; /** What stands beside the name. */ children?: ReactNode };

/**
 * A tile's name, and under it every subnet to go to next (Jesus, Dec 29, 2026: "when I click on a subnet like its "yanez"
 * on the top left I should see a dropdown to quickly type the next subnet"): a tap opens the list with the field ready to
 * type in, a name or a number; the arrow keys go through it, Enter takes the one that is lit, Escape or a tap anywhere
 * else closes it. The biggest first while nothing is typed. A native popover, so no tile cuts it off.
 */
export default function NetMenu({ view, n, title, zero, onPick, children }: Props) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  /** The one Enter takes; -1: none yet. */
  const [lit, setLit] = useState(-1);
  const row = view.rows.find((r) => r.n === n) ?? null;
  const found = useMemo(() => (open ? [...(zero && (!text.trim() || "tao".startsWith(text.trim().toLowerCase())) ? [0] : []), ...findNames(view.rows, text).map((r) => r.n)] : []), [open, zero, text, view.rows]);

  const most = useDeferredValue(open ? Infinity : FIRST);

  const place = () => {
    const [el, at] = [box.current, button.current?.getBoundingClientRect()];
    if (!el || !at) return;
    el.removeAttribute("style");
    if (innerWidth < DESK) return el.style.setProperty("--nm-h", `${Math.round(visualViewport?.height ?? innerHeight)}px`);
    el.style.left = `${Math.max(8, Math.min(at.left, innerWidth - WIDE - 8))}px`;
    // a tile at the bottom of the window opens it upwards
    if (at.bottom < innerHeight * 0.6) el.style.top = `${at.bottom + 4}px`;
    else el.style.bottom = `${innerHeight - at.top + 4}px`;
  };
  const close = () => box.current?.matches(":popover-open") && box.current.hidePopover();
  const tap = () => {
    // iPhones before iOS 17 have no such windows: the Subnets list does it there
    if (typeof box.current?.showPopover !== "function") return;
    if (box.current.matches(":popover-open")) return close();
    place();
    box.current.showPopover();
    // in the tap itself, so a phone brings its keyboard
    field.current?.focus({ preventScroll: true });
    setText("");
    setLit(-1);
    setOpen(true);
  };
  const take = (to: number | undefined) => {
    if (to === undefined) return;
    close();
    if (to !== n) onPick(to);
  };
  const step = (to: number) => {
    setLit(to);
    document.getElementById(`${id}${to}`)?.scrollIntoView({ block: "nearest" });
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (found.length) step(e.key === "ArrowDown" ? (lit + 1) % found.length : (Math.max(0, lit) - 1 + found.length) % found.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      // the name has the focus again after it: without its ring until the focus goes on, it lay over the price on a phone
      button.current?.setAttribute("data-quiet", "");
      take(found[lit]);
    } else if (e.key === "Escape") {
      // only the list: a tile that has the whole window keeps it (Terminal.tsx)
      e.preventDefault();
      close();
    }
  };

  // it stands where the name was: it goes when the page is scrolled or the window changes; on a phone it stays over the keyboard
  useEffect(() => {
    if (!open) return;
    const desk = innerWidth >= DESK;
    const off = () => box.current?.hidePopover();
    const fit = () => box.current?.style.setProperty("--nm-h", `${Math.round(visualViewport?.height ?? innerHeight)}px`);
    const on: [EventTarget | null, string, () => void][] = desk ? [[window, "scroll", off], [window, "resize", off]] : [[visualViewport, "resize", fit]];
    for (const [at, name, fn] of on) at?.addEventListener(name, fn);
    return () => {
      for (const [at, name, fn] of on) at?.removeEventListener(name, fn);
    };
  }, [open]);
  // its candles are on their way while it is being typed
  const next = text.trim() ? found[lit] : undefined;
  useEffect(() => {
    if (next === undefined) return;
    const t = setTimeout(() => warmChart(next), 150);
    return () => clearTimeout(t);
  }, [next]);

  return (
    <>
      <h2>
        <button ref={button} type="button" className="tm-name" title="Change subnet ( / )" aria-keyshortcuts="/" popoverTarget={id} aria-haspopup="listbox" aria-expanded={open} onBlur={(e) => e.currentTarget.removeAttribute("data-quiet")} onClick={(e) => { e.preventDefault(); tap(); }}>
          <Mark row={row} size={28} />
          <span>{title}</span>
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <span className="sr-only">, change</span>
        </button>
        {children}
      </h2>
      {/* a press in it is not the tile being taken by its title bar (Grid.tsx) */}
      <div ref={box} id={id} className="nm" popover="auto" onPointerDown={(e) => e.stopPropagation()} onToggle={(e) => e.newState === "closed" && setOpen(false)}>
        <input ref={field} type="text" inputMode="search" enterKeyHint="go" value={text} placeholder="Name or number" aria-label="Go to a subnet, by name or number" role="combobox" aria-expanded={open} aria-controls={`${id}l`} aria-autocomplete="list" aria-activedescendant={lit >= 0 ? `${id}${lit}` : undefined} autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
          onChange={(e) => { setText(e.target.value); setLit(e.target.value.trim() ? 0 : -1); if (box.current) box.current.scrollTop = 0; }} onKeyDown={key} />
        <Choices id={id} view={view} ns={found.slice(0, most)} on={n} lit={lit} onPick={take} />
      </div>
    </>
  );
}

/** The subnets that match, each with its day. */
function Choices({ id, view, ns, on, lit, onPick }: { id: string; view: TermView; ns: readonly number[]; on: number; lit: number; onPick: (n: number) => void }) {
  const { live, usd, at } = useNows(view);
  const by = useMemo(() => new Map(view.rows.map((r) => [r.n, r])), [view.rows]);
  const was = view.taoWas[0];
  return (
    <div id={`${id}l`} className="nm-l" role="listbox" aria-label="Subnets">
      {ns.map((n, i) => {
        const r = by.get(n) ?? null;
        return (
          <button key={n} type="button" id={`${id}${i}`} role="option" tabIndex={-1} aria-selected={n === on} data-lit={i === lit || undefined} onPointerDown={() => (n ? warmNet(n) : warmChart(0))} onClick={() => onPick(n)}>
            <Mark row={r} size={24} />
            <b>{r?.name ?? "TAO"}</b>
            {n === on ? <Icon of="check" size={16} /> : null}
            {r ? <i>{r.n}</i> : null}
            <Pct by={r ? changeOf(r, "d1", { ...live(r), at }, view) : usd !== null && was ? usd / was - 1 : null} none={r ? noChange(r, "d1") : ""} />
          </button>
        );
      })}
      {ns.length ? null : <p>No subnet matches.</p>}
    </div>
  );
}
