"use client";

import { Component, Suspense, createContext, lazy, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { num } from "@/lib/hub/format";
import { SHORTERS_TOP, shortOwner } from "@/lib/hub/shorts";
import { hostRow, parseShortersAnswer, type OpenWallet, type ShortersAnswer } from "@/lib/hub/shorters";

/**
 * Shorter wallets (Dec 16, 2026, Jesus: "for the shorting tab it would be nice if we could click on the wallet that's
 * shorting (the big ones) & have a breakdown of their PNL the past 30 days, what they're currently holding"): the
 * owners of the 10 largest shorters in the Subnet shorts table (charts/ShortsTable.tsx, a server component) open one
 * detail row under the clicked row. This file is the part in the page's own code: which wallet is open (one at a time,
 * a store read through useSyncExternalStore, as viewStore.ts), the row and owner wrappers, the detail's frame (the full
 * address, Copy, Close, Escape) and the one fetch of GET /swarm/api/hub/shorters (on the first open; asked again after
 * 12 s and 30 s when it does not answer, and once more after 30 s when its 30D part was missing). The breakdown itself
 * (tiles, holdings, open shorts, How to read this wallet) is a lazy chunk, ShortWalletDetail.tsx.
 *
 * Without JavaScript, and in the server HTML, the owners are plain text: the button appears after hydration only (a
 * mounted flag), so nothing dead is focusable. That text sits in a span with the button's own box (.sh-wo: its gap and
 * a hidden chevron), so hydration moves no column and no row (review, Dec 16, 2026).
 *
 * The open wallet is kept by its address and the netuid of its row, never by a row's place: the hub's refresh (a new
 * page copy, rows re-sorted by value) keeps it open under the same short, or the wallet's first row when that short
 * left the table, and closes it only when the wallet is no longer among the 10 (lib/hub/shorters.ts hostRow). The
 * route's answer is kept across copies; a wallet it does not hold is asked for once more when opened.
 */

export const DETAIL_ID = "sh-wd";
export const DESC_ID = "sh-wdesc";
const RETRY_MS = [12_000, 30_000];
/** An answer without its 30D part (the archive was slow): asked once more after this long. */
const AGAIN_MS = 30_000;

// ---------- the store

type Fetched = { answer: ShortersAnswer | null; status: "idle" | "loading" | "done" | "down" };
type State = { open: OpenWallet | null; fetched: Fetched };

const SERVER: State = { open: null, fetched: { answer: null, status: "idle" } };
let state: State = SERVER;
const listeners = new Set<() => void>();
const emit = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const useStore = () => useSyncExternalStore(subscribe, () => state, () => SERVER);

const noop = () => () => {};
/** False in the server HTML and during hydration, true after: the owner turns into a button only then. */
const useMounted = () => useSyncExternalStore(noop, () => true, () => false);

// ---------- the route's answer: one fetch per page copy, shared by every wallet

let asking = false;
let askedAgain = false;
/** A page copy listed a wallet the answer does not hold: the next open of such a wallet asks the route again, once. */
let stale = false;
const loadDetail = () => import("./ShortWalletDetail");

function ask(attempt: number): void {
  asking = true;
  const fail = () => {
    if (attempt < RETRY_MS.length) {
      setTimeout(() => ask(attempt + 1), RETRY_MS[attempt]);
      return;
    }
    asking = false;
    // an answer this page already has stays shown
    emit({ ...state, fetched: { answer: state.fetched.answer, status: state.fetched.answer ? "done" : "down" } });
  };
  fetch("/swarm/api/hub/shorters", { headers: { accept: "application/json" } })
    .then(async (res) => {
      const answer = res.ok ? parseShortersAnswer(await res.json()) : null;
      if (!answer) {
        fail();
        return;
      }
      asking = false;
      const had = state.fetched.answer;
      // keep the more useful of two answers: a complete one, else the newer one
      const keep = had && had.complete && !answer.complete && had.now.block >= answer.now.block ? had : answer;
      emit({ ...state, fetched: { answer: keep, status: "done" } });
      if (!keep.complete && !askedAgain) {
        askedAgain = true;
        setTimeout(() => {
          if (!asking) ask(0);
        }, AGAIN_MS);
      }
    })
    .catch(fail);
}

/** The opener of the open wallet, so Close and Escape can give it focus back. */
let opener: HTMLElement | null = null;
/** The detail had focus when a refresh moved it to another row (or closed it): where focus goes next. */
let movedWithFocus: string | null = null;

function openWallet(k: string, n: number, from: HTMLElement): void {
  opener = from;
  movedWithFocus = null;
  void loadDetail().catch(() => {
    // the chunk is asked again when the detail renders
  });
  const f = state.fetched;
  const missing = f.answer !== null && !f.answer.wallets.some((x) => x.k === k);
  const again = !asking && (f.status === "idle" || f.status === "down" || (missing && stale));
  if (again && missing) stale = false;
  const fetched: Fetched = again ? { answer: f.answer, status: "loading" } : f;
  emit({ open: { k, n }, fetched });
  if (again) ask(0);
}

/** The owner button that shows the open wallet now (of the row's two placements, the one displayed at this width). */
const hostButton = () => [...document.querySelectorAll<HTMLElement>(`.sh-wb[aria-controls="${DETAIL_ID}"]`)].find((b) => b.getClientRects().length) ?? null;

/** Close the open wallet; `focus`: give focus back to its owner (Close, Escape): the one its row shows, else the opener. */
function closeWallet(focus: boolean): void {
  const to = focus ? (hostButton() ?? opener) : null;
  movedWithFocus = null;
  emit({ ...state, open: null });
  if (!to) return;
  requestAnimationFrame(() => {
    if (to.isConnected && to.getClientRects().length) to.focus();
  });
}

// ---------- the table's wrappers

type Table = { wallets: readonly string[]; rows: readonly (readonly number[])[] };
/** The 10 largest shorters' full addresses and each one's rows (netuids, table order), once for the table. */
const Wallets = createContext<Table>({ wallets: [], rows: [] });
/** The row an owner sits in: its wallet's place among the 10 and its netuid. */
const Row = createContext<{ w: number; n: number } | null>(null);

/** The open wallet's row on this page copy (by address and netuid), or null. */
function useHost(): { s: State; t: Table; host: { w: number; n: number } | null } {
  const s = useStore();
  const t = useContext(Wallets);
  return { s, t, host: hostRow(s.open, t.wallets, t.rows) };
}

/** The wallets of the page copy the store belongs to. */
let seen = "";

/**
 * Around the table: the 10 addresses and their rows, and the owners' one hidden description. On a new page copy (the
 * hub's refresh) the open wallet stays open while the copy lists it; the answer is kept, and a listed wallet it does
 * not hold is asked for once more when opened.
 */
export function ShortWallets({ wallets, rows, children }: { wallets: string[]; rows: number[][]; children: ReactNode }) {
  const mounted = useMounted();
  const key = wallets.join(",");
  const table = useMemo(() => ({ wallets, rows }), [wallets, rows]);
  useEffect(() => {
    if (seen && seen !== key) {
      askedAgain = false;
      const a = state.fetched.answer;
      if (a && wallets.some((k) => !a.wallets.some((x) => x.k === k))) stale = true;
      if (state.open && !wallets.includes(state.open.k)) {
        emit({ ...state, open: null });
        // the detail had focus when it went: the table's box takes it, not the page's start
        if (movedWithFocus && (!document.activeElement || document.activeElement === document.body)) document.querySelector<HTMLElement>(".sh-wrap")?.focus();
        movedWithFocus = null;
      }
    }
    seen = key;
  }, [key, wallets]);
  return (
    <Wallets.Provider value={table}>
      {mounted ? (
        <span id={DESC_ID} className="sr-only" hidden>
          Opens this wallet&apos;s holdings and 30 day change
        </span>
      ) : null}
      {children}
    </Wallets.Provider>
  );
}

/**
 * A row of one of the 10 largest shorters: its server cells, lifted while its wallet is open (sh-on, every row of that
 * wallet), and the detail row after it when it is the row the wallet was opened from. `more`: the row waits behind the
 * table's button (ShortsFold.tsx), except while its wallet is open under it, so folding the table never hides what is open.
 */
export function WalletRow({ w, n, more, children }: { w: number; n: number; more: boolean; children: ReactNode }) {
  const { host } = useHost();
  const on = host !== null && host.w === w;
  const here = on && host.n === n;
  const row = useMemo(() => ({ w, n }), [w, n]);
  return (
    <Row.Provider value={row}>
      <tr className={[on ? "sh-on" : "", more && !here ? "r-more" : ""].filter(Boolean).join(" ") || undefined}>{children}</tr>
      {here ? (
        <tr className="sh-dr">
          <td colSpan={10}>
            <WalletFrame w={w} />
          </td>
        </tr>
      ) : null}
    </Row.Provider>
  );
}

/**
 * The owner: plain text until hydration, in a span of the button's own box (.sh-wo), then a button that opens (or
 * closes) the wallet under this row.
 */
export function OwnerButton({ w, text }: { w: number; text: string }) {
  const mounted = useMounted();
  const { t, host } = useHost();
  const row = useContext(Row);
  if (!mounted || !row) return <span className="sh-wo">{text}</span>;
  const open = host !== null && host.w === w && host.n === row.n;
  return (
    <button
      type="button"
      className="sh-wb"
      aria-expanded={open}
      aria-controls={open ? DETAIL_ID : undefined}
      aria-describedby={DESC_ID}
      onClick={(e) => (open ? closeWallet(false) : openWallet(t.wallets[w] ?? "", row.n, e.currentTarget))}
    >
      {text}
      <span className="sr-only">, open wallet</span>
    </button>
  );
}

// ---------- the detail's frame

const Detail = { View: lazy(loadDetail) };

/** The breakdown's error boundary: its chunk failed (a dropped connection, a deploy since the page loaded). */
class DetailBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    // a fresh lazy view for the next open (React keeps a lazy's failure for good); Turbopack's runtime keeps a failed
    // chunk too, so until the page is reloaded the detail says so (review, Dec 16, 2026)
    Detail.View = lazy(loadDetail);
  }
  render() {
    return this.state.failed ? <p className="p-msg sh-wmsg">Unavailable. Reload the page.</p> : this.props.children;
  }
}

function CloseIcon() {
  return (
    <svg className="ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** The loading state: the hub's empty blocks where the tiles and the table come. */
function Skeleton() {
  return (
    <div className="sh-wsk" aria-hidden="true">
      <div className="bt-empty sh-wsk-t" />
      <div className="bt-empty sh-wsk-x" />
    </div>
  );
}

/**
 * The address with Copy: "Copied" for 2 s, said through a polite live region. Without the clipboard API (an insecure
 * page, a refused permission) the address is selected and copied the old way; if even that fails it stays selected and
 * the live region says "Selected" (review, Dec 16, 2026).
 */
function CopyButton({ k }: { k: string }) {
  const [said, setSaid] = useState<"" | "Copied" | "Selected">("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const copy = () => {
    const say = (what: "Copied" | "Selected") => {
      setSaid(what);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaid(""), 2_000);
    };
    const select = () => {
      const el = document.getElementById(`${DETAIL_ID}-a`);
      const sel = window.getSelection();
      if (!el || !sel) return;
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      say(ok ? "Copied" : "Selected");
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(k).then(() => say("Copied"), select);
    else select();
  };
  const copied = said === "Copied";
  return (
    <>
      <button type="button" className="btn-out sh-wbtn" onClick={copy}>
        {copied ? "Copied" : "Copy"}
      </button>
      <span className="sr-only" aria-live="polite">
        {said}
      </span>
    </>
  );
}

/**
 * One open wallet: "Wallet" and its full address (no name, no label, no link), Copy and Close; then the breakdown, or
 * while the route answers the empty blocks (aria-busy), or why there is none. Escape anywhere inside closes it, and
 * Close and Escape give focus back to the owner that opened it.
 */
function WalletFrame({ w }: { w: number }) {
  const { wallets } = useContext(Wallets);
  const s = useStore();
  const k = wallets[w] ?? "";
  const { answer, status } = s.fetched;
  const has = answer !== null && answer.wallets.some((x) => x.k === k);
  const busy = !has && (status === "loading" || (!answer && status !== "down"));
  const box = useRef<HTMLDivElement>(null);
  // a refresh that moves the open wallet to another of its rows remounts the frame: focus inside it follows (to Close)
  useLayoutEffect(() => {
    const el = box.current;
    if (movedWithFocus === k && el) el.querySelector<HTMLElement>(".sh-wcl")?.focus();
    movedWithFocus = null;
    return () => {
      if (el && el.contains(document.activeElement) && state.open && state.open.k === k) movedWithFocus = k;
    };
  }, [k]);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeWallet(true);
    }
  };
  return (
    <div className="sh-wd" id={DETAIL_ID} ref={box} role="region" aria-labelledby={`${DETAIL_ID}-t`} aria-busy={busy ? "true" : undefined} onKeyDown={onKey}>
      <div className="sh-wh">
        <div className="sh-wid">
          <h4 className="sh-wk" id={`${DETAIL_ID}-t`}>
            Wallet<span className="sr-only"> {shortOwner(k)}</span>
          </h4>
          <div className="sh-wa" id={`${DETAIL_ID}-a`}>
            {k}
          </div>
        </div>
        <div className="sh-wbtns">
          <CopyButton k={k} />
          <button type="button" className="btn-out sh-wbtn sh-wcl" aria-label="Close wallet" onClick={() => closeWallet(true)}>
            <CloseIcon />
          </button>
        </div>
      </div>
      {has && answer ? (
        <DetailBoundary>
          <Suspense fallback={<Skeleton />}>
            <Detail.View answer={answer} k={k} />
          </Suspense>
        </DetailBoundary>
      ) : busy ? (
        <Skeleton />
      ) : answer ? (
        <p className="p-msg sh-wmsg">{`Not among the ${num(SHORTERS_TOP)} largest shorters at block ${num(answer.now.block)}`}</p>
      ) : status === "down" ? (
        <p className="p-msg sh-wmsg">Unavailable. The Bittensor chain did not answer.</p>
      ) : (
        <Skeleton />
      )}
    </div>
  );
}
