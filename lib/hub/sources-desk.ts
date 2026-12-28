import "server-only";
import { after } from "next/server";
import { putReady, takeReady, type Ready } from "./ready";
import { getTerminal, getWhaleView } from "./sources-subnet-pages";
import type { TermView } from "./terminal";
import { whaleAlerts, type AlertsRun } from "./whaleAlerts";
import type { WhaleView } from "./whales";

// The numbers of the members' terminal and of whale watch, as one answer to the browser (Dec 28, 2026; api/hub/desk). They
// are not in the pages themselves: a saved page is a write of about 65 KB (terminal) or 40 KB (whale watch) against the
// hosting plan's 200,000 units a month every time it is made again, and every ten minutes, around the clock, the two
// would have taken half of it. An answer costs no write; each server keeps the text it sent, and the store keeps it for
// the servers that come after (ready.ts), so nobody waits for the chain.

export type TerminalDesk = { view: TermView; whales: WhaleView };
export type WhalesDesk = { whales: WhaleView };
export type DeskPage = "terminal" | "whales";

/** An answer older than this is handed out all the same, and a newer one made right after. */
const FRESH_MS = 600_000;
const kept = new Map<DeskPage, Ready>();
const making = new Map<DeskPage, Promise<Ready | null>>();
const old = (r: Ready | null | undefined): boolean => !r || Date.now() - r.at >= FRESH_MS;

async function make(page: DeskPage): Promise<Ready | null> {
  const [whales, view] = await Promise.all([getWhaleView(), page === "terminal" ? getTerminal() : null]);
  if (!whales || (page === "terminal" && !view)) return null;
  const next = { at: Date.now(), body: JSON.stringify(page === "terminal" ? { view, whales } : { whales }) };
  kept.set(page, next);
  await putReady([{ name: `desk:${page}`, ...next }]);
  return next;
}
function again(page: DeskPage): Promise<Ready | null> {
  const on = making.get(page);
  if (on) return on;
  const run = make(page)
    .catch((e: unknown) => {
      console.warn(`[hub] ${page}: ${(e as Error)?.message}`);
      return null;
    })
    .finally(() => making.delete(page));
  making.set(page, run);
  return run;
}

/** The page's numbers as JSON, and when they were made; null when the chain has never answered. */
export async function deskText(page: DeskPage): Promise<Ready | null> {
  let last = kept.get(page) ?? null;
  if (old(last)) {
    const [ready] = await takeReady([`desk:${page}`]);
    if (ready && ready.at > (last?.at ?? 0)) kept.set(page, (last = ready));
  }
  if (!last) return again(page);
  if (old(last)) after(() => again(page));
  return last;
}

/** Twice an hour (api/hub/whales/tick): both answers made again when they are old, and Discord told what is new. */
export async function deskTick(): Promise<{ desks: number; alerts: AlertsRun | "no answer from the chain" }> {
  const pages = ["terminal", "whales"] as const;
  const have = await takeReady(pages.map((p) => `desk:${p}`));
  const done = await Promise.all(pages.map((p, i) => (old(have[i]) ? again(p) : null)));
  const view = await getWhaleView();
  return { desks: done.filter(Boolean).length, alerts: view ? await whaleAlerts(view) : "no answer from the chain" };
}
