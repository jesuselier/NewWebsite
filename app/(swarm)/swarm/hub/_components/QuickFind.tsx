"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent } from "react";
import { changeCell, findWords, logoSrc, moneyText } from "@/lib/hub/bittensorScreener";
import { cutWallet, isWallet } from "@/lib/hub/walletLook";
import { WalletLook, warmLook } from "../../_member/walletAsk";
import ScreenerLogo from "./ScreenerLogo";
import { isSlashKey, parseQuick, quickGo, quickMatches, quickStep, quickUsd, useQuickRows, type QuickRow } from "./quickFindStore";
import "../quick-find.css";

type Where = "desk" | "sheet";

const subscribeNone = () => () => {};
const onClient = () => true;
const onServer = () => false;

/** Focus moved by the search: after a tap or a click it shows no focus ring (browsers that know focusVisible), after a
 * key it does, for keyboard readers. */
type Focus = FocusOptions & { focusVisible?: boolean };
const focusAfter = (pointer: boolean): Focus => (pointer ? { preventScroll: true, focusVisible: false } : { preventScroll: true });

/**
 * The quick subnet search (Jesus, Dec 16, 2026, with a reference screenshot of a subnet list's "/" search field),
 * in the sidebar's header element, reachable from anywhere on the page without scrolling:
 * - From 1,024 px: a field in the sticky sidebar under the logo, "/" shown at its right end; its results drop down
 *   under it (fixed to the window, so the sidebar's own scroll box never clips them).
 * - Under 1,024 px: a search button in the sticky top bar, before Join Swarm and Menu. A tap opens a sheet over the top
 *   of the screen and focuses its field in the same tap, so the phone's keyboard opens at once; the results are under
 *   the field. The sheet is an auto popover over the whole window (Escape closes it): the field and results on top, a
 *   dimmed scrim under them that is part of the sheet, so a tap on it closes the sheet and never reaches the page
 *   under it (a popover's own ::backdrop lets taps through), and the page under it does not scroll while it is open.
 * - "/" anywhere (not while typing in a field, not with Ctrl, Alt or Meta) focuses the field, or opens the sheet.
 * Results come from the Subnet screener's own live rows (quickFindStore.ts): the subnet a number names, then names that
 * start with the text, then names that contain it, at most 8, each with its logo, name, SN, price in τ and 1D change
 * in the screener's formats and colours; then "Open the screener", always last. The ARIA combobox pattern: the field
 * is a combobox, the results a listbox, the highlighted row its active descendant (the first one by default; the
 * arrow keys move it, Enter takes it), and a polite live region gives the count. A choice closes the search and goes
 * to the screener (ScreenerTable.tsx): a subnet's row is shown, opened, scrolled under the top bar and marked;
 * "Open the screener" goes to the panel with the screener's search set to the text, if any.
 * A wallet pasted into it opens what the wallet holds (Jesus, Dec 28, 2026: "I should be able to just paste a wallet and
 * get its holding info as well not just subnets"); it is the page's one search field (the same day: "I also see two
 * search bars").
 * Without JavaScript, and before the page runs, the field is a plain link to the screener (#screener) and the button
 * is one too, so neither is a dead control.
 */
export default function QuickFind({ base }: { base: string }) {
  const [wallet, setWallet] = useState<string | null>(null);
  const [where, setWhere] = useState<Where | null>(null);
  const [text, setText] = useState("");
  const [hi, setHi] = useState(0);
  // the dropdown's place under the sidebar field (set when it opens)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  // false on the server and at hydration, true once the page runs (the button then says it opens a dialog)
  const ready = useSyncExternalStore(subscribeNone, onClient, onServer);
  const rows = useQuickRows(where !== null);
  const found = useMemo(() => (where ? quickMatches(rows, text) : []), [where, rows, text]);
  // something to search for (not only spaces or punctuation): the count and the "No subnet matches" line need it
  const asked = useMemo(() => parseQuick(text) !== null, [text]);
  const last = found.length;
  const active = Math.min(hi, last);
  const id = useId();
  const deskList = `${id}dl`;
  const sheetList = `${id}sl`;
  const sheetId = `${id}sh`;
  const optId = (list: string, i: number) => `${list}-${i}`;
  const deskIn = useRef<HTMLInputElement>(null);
  const sheetIn = useRef<HTMLInputElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLAnchorElement>(null);
  // a choice closed the sheet: the screener takes the focus, not the button
  const chose = useRef(false);
  // the sheet was closed with a tap or a click (its scrim, its close button): the button takes the focus without a ring
  const closedByPointer = useRef(false);

  // text typed into the sidebar field before the page ran (it is a plain input until then) is taken up
  useEffect(() => {
    const typed = deskIn.current?.value;
    if (typed) setText(typed);
  }, []);

  const placeDrop = useCallback(() => {
    const box = deskIn.current?.parentElement;
    if (!box) return;
    const r = box.getBoundingClientRect();
    setPos({ top: Math.round(r.bottom + 6), left: Math.round(r.left) });
  }, []);

  const openSheet = useCallback((): boolean => {
    const el = sheet.current;
    const input = sheetIn.current;
    if (!el || !input || typeof el.showPopover !== "function") return false;
    try {
      if (!el.matches(":popover-open")) el.showPopover();
    } catch {
      return false;
    }
    // in the tap's own handler, so iOS opens the keyboard
    input.focus({ preventScroll: true });
    chose.current = false;
    closedByPointer.current = false;
    warmLook();
    setText("");
    setHi(0);
    setWhere("sheet");
    return true;
  }, []);

  const closeSheet = useCallback((pointer: boolean = false) => {
    closedByPointer.current = pointer;
    const el = sheet.current;
    try {
      if (el && el.matches(":popover-open")) el.hidePopover();
    } catch {}
  }, []);

  // the sheet closed (Escape, a tap outside, its close button, a choice): cleared, and the focus back on the button
  useEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const onToggle = (e: Event) => {
      if ((e as ToggleEvent).newState !== "closed") return;
      setWhere((w) => (w === "sheet" ? null : w));
      setText("");
      setHi(0);
      if (!chose.current) button.current?.focus(focusAfter(closedByPointer.current));
      chose.current = false;
      closedByPointer.current = false;
    };
    el.addEventListener("toggle", onToggle);
    return () => el.removeEventListener("toggle", onToggle);
  }, []);

  // while the sheet is open, its results fit above the phone's keyboard (the visual viewport's height)
  useEffect(() => {
    const el = sheet.current;
    const vv = window.visualViewport;
    if (where !== "sheet" || !el || !vv) return;
    const fit = () => el.style.setProperty("--qf-vh", `${Math.round(vv.height)}px`);
    fit();
    vv.addEventListener("resize", fit);
    return () => {
      vv.removeEventListener("resize", fit);
      el.style.removeProperty("--qf-vh");
    };
  }, [where]);

  // the dropdown follows the field when the window resizes or the sidebar scrolls
  useEffect(() => {
    if (where !== "desk") return;
    const side = deskIn.current?.closest(".side");
    addEventListener("resize", placeDrop);
    side?.addEventListener("scroll", placeDrop, { passive: true });
    return () => {
      removeEventListener("resize", placeDrop);
      side?.removeEventListener("scroll", placeDrop);
    };
  }, [where, placeDrop]);

  // "/" anywhere: the sidebar field where it shows (1,024 px and wider), else the sheet
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!isSlashKey(e)) return;
      const desk = deskIn.current;
      if (desk && desk.getClientRects().length > 0) {
        e.preventDefault();
        desk.focus();
        desk.select();
        return;
      }
      const b = button.current;
      if (b && b.getClientRects().length > 0 && openSheet()) e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openSheet]);

  // the highlighted row stays in view when the arrow keys move it in a list that scrolls
  const keyMoved = useRef(false);
  useEffect(() => {
    if (!keyMoved.current || !where) return;
    keyMoved.current = false;
    document.getElementById(optId(where === "desk" ? deskList : sheetList, active))?.scrollIntoView({ block: "nearest" });
  }, [active, where, deskList, sheetList]);

  /** Takes result `i` (a subnet, or "Open the screener" after them; `pointer`: with a tap or a click): closes the
   * search and sends the choice. */
  const choose = (i: number, pointer: boolean) => {
    const r: QuickRow | undefined = found[i];
    const go = r ? { netuid: r.netuid, text: "", pointer } : { netuid: null, text: text.trim(), pointer };
    if (where === "sheet") {
      // the screener takes the focus for a subnet (its row); for the screener itself the button keeps it on a touch
      // screen (the screener's search takes it with a mouse)
      chose.current = true;
      closeSheet(pointer);
      if (!r) button.current?.focus(focusAfter(pointer));
    } else if (where === "desk" && window.matchMedia("(pointer: coarse)").matches) {
      // a touch screen 1,024 px or wider (a tablet): the field lets go of the focus, so its on-screen keyboard closes
      // over the screener (a subnet's row takes the focus once it lands)
      deskIn.current?.blur();
    }
    setWhere(null);
    setText("");
    setHi(0);
    if (!quickGo(go)) {
      // no screener on the page (its panel has no rows): the panel itself
      document.getElementById("screener")?.scrollIntoView({ behavior: "instant", block: "start" });
      if (where === "sheet") button.current?.focus(focusAfter(pointer));
    }
  };

  // the combobox's keys (quickStep): the arrows, Enter, Escape; none while an IME composition is under way
  const onKey = (e: KeyboardEvent<HTMLInputElement>, place: Where) => {
    const step = quickStep({ key: e.key, keyCode: e.keyCode, isComposing: e.nativeEvent.isComposing }, where === place, active, last);
    if (!step) return;
    e.preventDefault();
    if (step.do === "open") {
      if (place === "desk") placeDrop();
      setWhere(place);
      setHi(0);
    } else if (step.do === "move") {
      keyMoved.current = true;
      setHi(step.to);
    } else if (step.do === "pick") {
      choose(step.at, false);
    } else {
      setText("");
      setHi(0);
      if (place === "sheet") closeSheet(false);
      else setWhere(null);
    }
  };

  const typed = (value: string, place: Where) => {
    if (isWallet(value)) {
      if (place === "sheet") closeSheet(true);
      else deskIn.current?.blur();
      setWhere(null);
      setText("");
      setWallet(value.trim());
      return;
    }
    setText(value);
    setHi(0);
    if (where !== place) {
      if (place === "desk") placeDrop();
      setWhere(place);
    }
  };

  const results = (list: string) => (
    <Results
      list={list}
      found={found}
      active={active}
      none={asked && found.length === 0}
      cut={cutWallet(text)}
      optId={(i) => optId(list, i)}
      onPick={(i) => choose(i, true)}
      onHover={setHi}
    />
  );

  return (
    <>
      {/* 1,024 px and wider: the field (with JavaScript) or its link (without) */}
      <div className="qf-field" role="search" aria-label="Subnet or wallet">
        <label className="sr-only" htmlFor={`${id}di`}>
          Subnet or wallet
        </label>
        <input
          ref={deskIn}
          id={`${id}di`}
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={where === "desk"}
          aria-controls={where === "desk" ? deskList : undefined}
          aria-activedescendant={where === "desk" ? optId(deskList, active) : undefined}
          aria-keyshortcuts="/"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={64}
          placeholder="Subnet or wallet"
          value={text}
          onChange={(e) => typed(e.target.value, "desk")}
          onFocus={() => {
            placeDrop();
            warmLook();
            setHi(0);
            setWhere("desk");
          }}
          onBlur={() => setWhere((w) => (w === "desk" ? null : w))}
          onKeyDown={(e) => onKey(e, "desk")}
        />
        <kbd className="qf-kbd" aria-hidden="true">
          /
        </kbd>
      </div>
      <a className="qf-link" href="#screener">
        Search subnets
      </a>
      {where === "desk" && pos ? (
        <div className="qf-drop" style={{ top: pos.top, left: pos.left }}>
          {results(deskList)}
        </div>
      ) : null}
      {/* under 1,024 px: the top bar's button (a link to the screener until the page runs) and its sheet */}
      <a
        ref={button}
        className="qf-btn"
        href="#screener"
        aria-label="Search"
        aria-keyshortcuts="/"
        {...(ready ? { role: "button", "aria-haspopup": "dialog" as const, "aria-expanded": where === "sheet", "aria-controls": sheetId } : {})}
        onClick={(e: MouseEvent<HTMLAnchorElement>) => {
          if (openSheet()) e.preventDefault();
        }}
        onKeyDown={(e) => {
          if (e.key === " " && openSheet()) e.preventDefault();
        }}
      />
      <div ref={sheet} id={sheetId} className="qf-sheet" popover="auto" role="dialog" aria-label="Search">
        <div className="qf-panel">
          <div className="qf-bar">
            <div className="qf-box">
              <label className="sr-only" htmlFor={`${id}si`}>
                Subnet or wallet
              </label>
              <input
                ref={sheetIn}
                id={`${id}si`}
                type="search"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={where === "sheet"}
                aria-controls={where === "sheet" ? sheetList : undefined}
                aria-activedescendant={where === "sheet" ? optId(sheetList, active) : undefined}
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                maxLength={64}
                placeholder="Subnet or wallet"
                value={where === "sheet" ? text : ""}
                onChange={(e) => typed(e.target.value, "sheet")}
                onKeyDown={(e) => onKey(e, "sheet")}
              />
            </div>
            <button type="button" className="qf-x" aria-label="Close search" onClick={(e) => closeSheet(e.detail > 0)} />
          </div>
          {where === "sheet" ? <div className="qf-res">{results(sheetList)}</div> : null}
        </div>
        {/* the dimmed page: part of the sheet, so a tap on it closes the sheet and goes no further */}
        <div className="qf-scrim" aria-hidden="true" onClick={() => closeSheet(true)} />
      </div>
      <span className="sr-only" role="status">
        {where && asked ? findWords(found.length) : ""}
      </span>
      {wallet ? <WalletLook key={wallet} w={wallet} base={base} onClose={() => setWallet(null)} /> : null}
    </>
  );
}

/** A result's logo: the screener's own, only once the screener has loaded it (its row's image showing), so the search
 * never asks for a logo the screener has not (the rows behind Show all load theirs only when they show); else the
 * subnet's monogram, as the screener draws it while a logo loads. */
function shownLogo(netuid: number, logo: string | null): string | null {
  if (!logo || typeof document === "undefined") return null;
  return document.querySelector(`.scr-x img.scr-logo.on[src="${CSS.escape(logoSrc(netuid, logo))}"]`) ? logo : null;
}

/** The results: the matching subnets, then "Open the screener"; "No subnet matches" over it when none match. */
export function Results({
  list,
  found,
  active,
  none,
  cut,
  optId,
  onPick,
  onHover,
}: {
  list: string;
  found: readonly QuickRow[];
  active: number;
  none: boolean;
  /** A piece of a wallet's address was typed. */
  cut?: boolean;
  optId: (i: number) => string;
  onPick: (i: number) => void;
  onHover: (i: number) => void;
}) {
  // a press never takes the focus from the field (the combobox keeps it; the row is taken on click)
  const keep = (e: MouseEvent) => e.preventDefault();
  const usd = quickUsd();
  return (
    <>
      {none ? <div className="qf-none">{cut ? "This address isn’t whole" : "No subnet matches"}</div> : null}
      <ul className="qf-list" role="listbox" id={list} aria-label="Subnets">
        {found.map((r, i) => {
          const c = changeCell(r.d1);
          const px = r.priceTao !== null && Number.isFinite(r.priceTao) ? `${moneyText("priceTao", r.priceTao, usd)}${usd === null ? " τ" : ""}` : null;
          return (
            <li
              key={r.netuid}
              id={optId(i)}
              role="option"
              aria-selected={i === active}
              className="qf-opt"
              onMouseDown={keep}
              onMouseMove={() => i !== active && onHover(i)}
              onClick={() => onPick(i)}
            >
              <ScreenerLogo netuid={r.netuid} name={r.name} logo={shownLogo(r.netuid, r.logo)} />
              <span className="qf-nm">
                <span className="qf-name">{r.name}</span>
                <span className="qf-sn">{`SN${r.netuid}`}{r.tag ? <small>{r.tag}</small> : null}</span>
              </span>
              <span className="qf-v">
                {px ? <span className="qf-px">{px}</span> : null}
                {c.dir === "na" ? null : c.dir === "new" ? (
                  <span className="qf-d1 scr-new">1D new</span>
                ) : (
                  <span className="qf-d1">
                    <span className="qf-k">1D</span> <span className={`chg ${c.dir}`}>{c.text}</span>
                  </span>
                )}
              </span>
            </li>
          );
        })}
        <li
          id={optId(found.length)}
          role="option"
          aria-selected={active === found.length}
          className="qf-opt qf-all"
          onMouseDown={keep}
          onMouseMove={() => active !== found.length && onHover(found.length)}
          onClick={() => onPick(found.length)}
        >
          Open the screener
        </li>
      </ul>
    </>
  );
}
