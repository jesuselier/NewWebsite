"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { findNames, type NameRow } from "@/lib/hub/subnetNames";
import { cutWallet, isWallet } from "@/lib/hub/walletLook";
import { WalletLook, signedIn, warmLook } from "../../_member/walletAsk";
import Logo from "./Logo";
import Named from "./Named";
import "./finder.css";

const NAMES = "/swarm/api/hub/subnets";
/** Asked once a visit, whichever finder on the page is opened first. */
let asked: Promise<NameRow[]> | null = null;
function names(): Promise<NameRow[]> {
  asked ??= fetch(NAMES)
    .then((r) => (r.ok ? (r.json() as Promise<NameRow[]>) : Promise.reject(new Error(String(r.status)))))
    .catch((e) => {
      asked = null; // the next opening asks again
      throw e;
    });
  return asked;
}

type Props = {
  /** The subnet pages' address on this host. */
  base: string;
  /** Side by side: the subnet that stays, and on which side. Left out: the choice opens that subnet's page. */
  keep?: { n: number; name: string; side: "a" | "b" };
  /** The button's words; the bar's is an icon with "Search" beside it on wide screens. */
  label?: string;
  bar?: boolean;
  /** The choice stays on this page (the hub's comparison, CompareBar.tsx): what it does with it, and the other subnet. */
  onPick?: (r: NameRow) => void;
  not?: number;
  /** Another look for the button: its class and what is on it (`label` is then its name). */
  className?: string;
  children?: ReactNode;
};

/**
 * Jump to any subnet from any Swarm page, or pick the one to put next to another (Dec 27, 2026). A native dialog, so
 * Escape, the focus and the page behind it are the browser's; every result is a plain link. Without JavaScript the
 * button is a link to the list of all subnets. The bar's also takes a wallet (Jesus, Dec 28, 2026): pasted, a member sees
 * what it holds.
 */
export default function Finder({ base, keep, label = "Search", bar, onPick, not = keep?.n, className = "btn-out", children }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<NameRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState("");
  const [wallet, setWallet] = useState<string | null>(null);
  const pasted = bar && isWallet(text);
  const id = useId();
  const found = useMemo(() => findNames((rows ?? []).filter((r) => r.n !== not), text), [rows, text, not]);
  const href = (r: NameRow) => (keep ? `${base}/${keep.side === "a" ? `${keep.n}-vs-${r.n}` : `${r.n}-vs-${keep.n}`}` : `${base}/${r.slug}`);

  const open = useCallback(() => {
    const el = box.current;
    if (!el || typeof el.showModal !== "function") return false;
    if (!el.open) el.showModal();
    field.current?.focus();
    if (bar) warmLook();
    names().then(
      (r) => {
        setFailed(false);
        setRows(r);
      },
      () => setFailed(true),
    );
    return true;
  }, [bar]);
  const type = (value: string) => {
    setText(value);
    if (!bar || !isWallet(value) || !signedIn()) return;
    box.current?.close();
    setWallet(value.trim());
  };

  // "/" opens the bar's finder, unless something is being typed or a dialog is open
  useEffect(() => {
    if (!bar) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable], dialog[open]")) return;
      if (open()) e.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [bar, open]);

  // the list ends above the phone's keyboard
  useEffect(() => {
    const vv = window.visualViewport;
    const el = box.current;
    if (!vv || !el) return;
    const fit = () => el.style.setProperty("--fd-vh", `${Math.round(vv.height)}px`);
    fit();
    vv.addEventListener("resize", fit);
    return () => vv.removeEventListener("resize", fit);
  }, []);

  const step = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Enter") return;
    const links = [...(box.current?.querySelectorAll<HTMLAnchorElement>(".fd-list a") ?? [])];
    const at = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (e.key === "Enter") {
      if (at < 0 && links[0]) {
        e.preventDefault();
        links[0].click();
      }
      return;
    }
    e.preventDefault();
    const to = at + (e.key === "ArrowDown" ? 1 : -1);
    if (to < 0) field.current?.focus();
    else links[Math.min(to, links.length - 1)]?.focus();
  };

  return (
    <>
      <a
        className={bar ? "btn-out fd-btn" : className}
        href={base}
        role="button"
        aria-haspopup="dialog"
        aria-label={children ? label : undefined}
        onClick={(e) => {
          if (open()) e.preventDefault();
        }}
        onKeyDown={(e) => {
          if (e.key === " " && open()) e.preventDefault();
        }}
        onPointerEnter={() => void names().catch(() => {})}
      >
        {children ?? <span>{label}</span>}
      </a>
      <dialog
        ref={box}
        className="fd"
        aria-labelledby={`${id}h`}
        onKeyDown={step}
        onClose={() => setText("")}
        onClick={(e) => {
          if (e.target === box.current) box.current?.close();
        }}
      >
        <div className="fd-in">
          <div className="fd-top">
            <h2 id={`${id}h`}>{keep ? `Compare ${keep.name} with` : bar ? "Search" : "Find a subnet"}</h2>
            <button type="button" className="fd-x" aria-label="Close" onClick={() => box.current?.close()} />
          </div>
          <input ref={field} type="search" value={text} onChange={(e) => type(e.target.value)} placeholder={bar ? "Subnet or wallet" : "Name or number"} aria-label={bar ? "Subnet or wallet" : "Name or number"} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="go" maxLength={bar ? 64 : 40} />
          <div className="fd-res">
            {pasted ? (
              <ul className="fd-list" data-typed="">
                <li><a href={base.replace(/\/subnets$/, "/hub")}><b>See what it holds</b><span>For members</span></a></li>
              </ul>
            ) : rows === null ? (
              <p>{failed ? "The list isn't loading right now. Please try again in a minute." : "Loading"}</p>
            ) : found.length ? (
              <ul className="fd-list" data-typed={text.trim() ? "" : undefined}>
                {found.map((r) => (
                  <li key={r.n}>
                    <a
                      href={href(r)}
                      onClick={(e) => {
                        if (!onPick) return;
                        e.preventDefault();
                        onPick(r);
                        box.current?.close();
                      }}
                    >
                      <Logo netuid={r.n} name={r.name} logo={r.logo} size={36} />
                      <Named name={r.name} tag={r.tag} />
                      <span>Subnet {r.n}</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p>{bar && cutWallet(text) ? "This address isn’t whole. Please copy it again." : <>No subnet matches &ldquo;{text.trim()}&rdquo;</>}</p>
            )}
          </div>
          <span className="sr-only" role="status">{rows && text.trim() ? `${found.length} found` : ""}</span>
        </div>
      </dialog>
      {wallet ? <WalletLook key={wallet} w={wallet} base={base} onClose={() => setWallet(null)} /> : null}
    </>
  );
}
