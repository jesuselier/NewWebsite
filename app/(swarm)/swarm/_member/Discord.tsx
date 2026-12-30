"use client";

import { useEffect } from "react";
import { askAgain, DISCORD_KEY, readLinked, type Linked } from "@/lib/member/discordKept";
import { signedIn } from "./walletAsk";

const kept = (): string | null => {
  try {
    return localStorage.getItem(DISCORD_KEY);
  } catch {
    return null;
  }
};
const keep = (is: Linked): void => {
  try {
    localStorage.setItem(DISCORD_KEY, `${is} ${Date.now()}`);
  } catch {
    // private mode: asked again on the next page
  }
};
const hide = () => delete document.documentElement.dataset.nodc;

let asking = false;
async function look(): Promise<void> {
  if (asking || document.hidden || !signedIn() || !askAgain(kept(), Date.now())) return;
  asking = true;
  try {
    const res = await fetch("/swarm/api/member/discord", { cache: "no-store", signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return;
    const { linked } = (await res.json()) as { linked: boolean | null };
    // without an answer, what was known still stands
    if (linked === null && readLinked(kept())?.is === "no") return;
    keep(linked === null ? "unknown" : linked ? "yes" : "no");
    // a new no shows from the next page on: a line that comes in late would push down what is being read
    if (linked) hide();
  } catch {
    // no connection: the next page asks
  } finally {
    asking = false;
  }
}

/**
 * One line under the bar for a member whose Discord is not connected to Whop (Dec 30, 2026): without it
 * Whop gives them no Swarm role. It leads to the three steps on joinswarm.ai/welcome, goes by itself once it is
 * connected, and for a month when closed. In the page always, seen only with html[data-in][data-nodc] (still.css).
 */
export default function Discord({ href }: { href: string }) {
  useEffect(() => {
    void look();
    const back = () => void look();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
  return (
    <div className="dc-line">
      <p>Your Discord isn&rsquo;t connected yet</p>
      <a href={href}>Connect</a>
      <button type="button" onClick={() => { keep("later"); hide(); }}>
        <span className="sr-only">Close</span>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
      </button>
    </div>
  );
}
