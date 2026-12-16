"use client";

import { Component, Suspense, createContext, lazy, useContext, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { num } from "@/lib/hub/format";
import { SHORTERS_TOP, shortOwner } from "@/lib/hub/shorts";
import { parseShortersAnswer, type ShortersAnswer } from "@/lib/hub/shorters";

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
 * Without JavaScript, and in the server HTML, the owners are today's plain text: the button appears after hydration
 * only (a mounted flag), so nothing dead is focusable and the owner cells' HTML is unchanged.
 */

export const DETAIL_ID = "sh-wd";
export const DESC_ID = "sh-wdesc";
const RETRY_MS = [12_000, 30_000];
/** An answer without its 30D part (the archive was slow): asked once more after this long. */
const AGAIN_MS = 30_000;

// ---------- the store

type Open = { w: number; r: number } | null;
type Fetched = { answer: ShortersAnswer | null; status: "idle" | "loading" | "done" | "down" };
type State = { open: Open; fetched: Fetched };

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

function openWallet(w: number, r: number, from: HTMLElement): void {
  opener = from;
  void loadDetail().catch(() => {
    // the chunk is asked again when the detail renders
  });
  const f = state.fetched;
  const fetched: Fetched = f.status === "idle" || (f.status === "down" && !asking) ? { answer: f.answer, status: "loading" } : f;
  emit({ open: { w, r }, fetched });
  if (fetched !== f) ask(0);
}

/** Close the open wallet; `focus`: give focus back to its owner (Close, Escape), a visible one in its row if need be. */
function closeWallet(focus: boolean): void {
  const from = opener;
  emit({ ...state, open: null });
  if (!focus || !from) return;
  requestAnimationFrame(() => {
    if (from.isConnected && from.getClientRects().length) {
      from.focus();
      return;
    }
    const row = from.closest("tr");
    const other = row ? [...row.querySelectorAll<HTMLElement>(".sh-wb")].find((b) => b.getClientRects().length) : null;
    other?.focus();
  });
}

// ---------- the table's wrappers

/** The 10 largest shorters' full addresses, once for the table (rows carry their place among them). */
const Wallets = createContext<readonly string[]>([]);
/** The row an owner sits in (its place among the table's rows). */
const Row = createContext<{ w: number; r: number } | null>(null);

/** The wallets of the page copy the store belongs to. */
let seen = "";

/**
 * Around the table: the 10 addresses, and the owners' one hidden description. A new page copy (the hub's refresh) with
 * other wallets closes the open one and forgets the answer, so the next open asks for the answer of that copy.
 */
export function ShortWallets({ wallets, children }: { wallets: string[]; children: ReactNode }) {
  const mounted = useMounted();
  const key = wallets.join(",");
  useEffect(() => {
    if (seen && seen !== key) {
      askedAgain = false;
      emit({ open: null, fetched: asking ? state.fetched : { answer: null, status: "idle" } });
    }
    seen = key;
  }, [key]);
  return (
    <Wallets.Provider value={wallets}>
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
 * wallet), and the detail row after it when it is the row the wallet was opened from.
 */
export function WalletRow({ w, r, children }: { w: number; r: number; children: ReactNode }) {
  const s = useStore();
  const on = s.open !== null && s.open.w === w;
  const here = on && s.open !== null && s.open.r === r;
  return (
    <Row.Provider value={{ w, r }}>
      <tr className={on ? "sh-on" : undefined}>{children}</tr>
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

/** The owner: plain text until hydration, then a button that opens (or closes) the wallet under this row. */
export function OwnerButton({ w, text }: { w: number; text: string }) {
  const mounted = useMounted();
  const s = useStore();
  const row = useContext(Row);
  if (!mounted) return <>{text}</>;
  const r = row ? row.r : 0;
  const open = s.open !== null && s.open.w === w && s.open.r === r;
  return (
    <button
      type="button"
      className="sh-wb"
      aria-expanded={open}
      aria-controls={open ? DETAIL_ID : undefined}
      aria-describedby={DESC_ID}
      onClick={(e) => (open ? closeWallet(false) : openWallet(w, r, e.currentTarget))}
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
    // a fresh lazy view, so the next open asks for the chunk again (React keeps a lazy's failure for good)
    Detail.View = lazy(loadDetail);
  }
  render() {
    return this.state.failed ? null : this.props.children;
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

/** The address with Copy: "Copied" for 2 s, said through a polite live region. */
function CopyButton({ k }: { k: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const copy = () => {
    const done = () => {
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2_000);
    };
    const select = () => {
      // no clipboard here (an insecure page, a refused permission): the address is selected to copy by hand
      const el = document.getElementById(`${DETAIL_ID}-a`);
      const sel = window.getSelection();
      if (!el || !sel) return;
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(k).then(done, select);
    else select();
  };
  return (
    <>
      <button type="button" className="btn-out sh-wbtn" onClick={copy}>
        {copied ? "Copied" : "Copy"}
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : ""}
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
  const wallets = useContext(Wallets);
  const s = useStore();
  const k = wallets[w] ?? "";
  const { answer, status } = s.fetched;
  const has = answer !== null && answer.wallets.some((x) => x.k === k);
  const busy = !answer && status !== "down";
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeWallet(true);
    }
  };
  return (
    <div className="sh-wd" id={DETAIL_ID} role="region" aria-labelledby={`${DETAIL_ID}-t`} aria-busy={busy ? "true" : undefined} onKeyDown={onKey}>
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
