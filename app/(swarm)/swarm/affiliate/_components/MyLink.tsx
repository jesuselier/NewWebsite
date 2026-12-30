"use client";

import { useEffect, useRef, useState } from "react";
import { referLink, whopName } from "@/lib/hub/affiliate";

/**
 * The member's own link with Copy. Their Whop username comes from our server (api/member/link), which asks Whop and keeps
 * nothing; when Whop does not say, the end of the link is a field to type it in.
 */
export default function MyLink({ join }: { join: string }) {
  const [whop, setWhop] = useState<string | null | undefined>(undefined);
  const [typed, setTyped] = useState("");
  const [said, setSaid] = useState<"" | "Copied" | "Selected">("");
  const box = useRef<HTMLSpanElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    let on = true;
    fetch("/swarm/api/member/link", { cache: "no-store", signal: AbortSignal.timeout(12_000) })
      .then((r) => (r.ok ? (r.json() as Promise<{ name?: unknown }>) : null))
      .then((j) => on && setWhop(whopName(typeof j?.name === "string" ? j.name : null)), () => on && setWhop(null));
    return () => {
      on = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  const name = whop ?? whopName(typed);
  const start = `${join.replace(/^https:\/\/(?:www\.)?/, "")}?a=`;
  const copy = () => {
    if (!name) return field.current?.focus();
    const say = (what: "Copied" | "Selected") => {
      setSaid(what);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaid(""), 2_000);
    };
    // no clipboard (a refused permission): the link is selected, to copy by hand
    const select = () => {
      if (box.current) getSelection()?.selectAllChildren(box.current);
      say("Selected");
    };
    if (navigator.clipboard && isSecureContext) navigator.clipboard.writeText(referLink(join, name)).then(() => say("Copied"), select);
    else select();
  };
  return (
    <div className="af-link">
      <span className="af-url" ref={box} data-wait={whop === undefined || undefined}>
        {start}
        {whop === undefined ? null : whop !== null ? (
          <b>{whop}</b>
        ) : (
          <input ref={field} value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") copy(); }} aria-label="Your Whop username" placeholder="Whop username" maxLength={65} autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false} />
        )}
      </span>
      <button type="button" className="af-copy" onClick={copy} disabled={whop === undefined} data-done={said === "Copied" || undefined}>
        {said || "Copy link"}
      </button>
      <span className="sr-only" aria-live="polite">{said}</span>
    </div>
  );
}
