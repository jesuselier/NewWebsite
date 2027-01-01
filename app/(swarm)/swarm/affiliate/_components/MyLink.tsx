"use client";

import { useEffect, useRef, useState } from "react";
import { referLink } from "@/lib/hub/affiliate";
import { useMyName } from "../../_member/myName";

/**
 * The member's own link with Copy. Their Whop username comes from Whop (_member/myName.ts); when Whop does not say, the
 * end of the link is a field to type it in.
 */
export default function MyLink({ join }: { join: string }) {
  const { whop, name, keep } = useMyName();
  const [typed, setTyped] = useState<string | null>(null);
  const [said, setSaid] = useState<"" | "Copied" | "Selected">("");
  const box = useRef<HTMLSpanElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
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
          <input ref={field} value={typed ?? name ?? ""} onChange={(e) => { setTyped(e.target.value); keep(e.target.value); }} onKeyDown={(e) => { if (e.key === "Enter") copy(); }} aria-label="Your Whop username" placeholder="Whop username" maxLength={65} autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false} />
        )}
      </span>
      <button type="button" className="af-copy" onClick={copy} disabled={whop === undefined} data-done={said === "Copied" || undefined}>
        {said || "Copy link"}
      </button>
      <span className="sr-only" aria-live="polite">{said}</span>
    </div>
  );
}
