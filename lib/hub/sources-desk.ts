import "server-only";
import { after } from "next/server";
import { getTerminal, getWhaleView } from "./sources-subnet-pages";
import type { TermView } from "./terminal";
import { whaleAlerts } from "./whaleAlerts";
import type { WhaleView } from "./whales";

// The numbers of the members' terminal and of whale watch, as one answer to the browser (Dec 28, 2026; api/hub/desk). They
// are not in the pages themselves: a saved page is a write of about 65 KB (terminal) or 40 KB (whale watch) against the
// hosting plan's 200,000 units a month every time it is made again, and every ten minutes, around the clock, the two
// would have taken half of it. An answer costs no write, and each server instance keeps the text it sent.

export type TerminalDesk = { view: TermView; whales: WhaleView };
export type WhalesDesk = { whales: WhaleView };
export type DeskPage = "terminal" | "whales";

const FRESH_MS = 600_000;
/** An answer older than this is not shown while a newer one is made: the visitor waits for the newer one. */
const OLD_MS = 45 * 60_000;
type Kept = { at: number; body: string };
const kept = new Map<DeskPage, Kept>();
const making = new Map<DeskPage, Promise<Kept | null>>();

async function make(page: DeskPage): Promise<Kept | null> {
  const [whales, view] = await Promise.all([getWhaleView(), page === "terminal" ? getTerminal() : null]);
  if (!whales || (page === "terminal" && !view)) return null;
  after(() => whaleAlerts(whales).catch((e: unknown) => console.warn(`[hub] whale alerts: ${(e as Error)?.message}`)));
  const next = { at: Date.now(), body: JSON.stringify(page === "terminal" ? { view, whales } : { whales }) };
  kept.set(page, next);
  return next;
}
function again(page: DeskPage): Promise<Kept | null> {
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

/** The page's numbers as JSON; null when the chain has never answered this instance. */
export async function deskText(page: DeskPage): Promise<string | null> {
  const last = kept.get(page);
  const age = last ? Date.now() - last.at : Infinity;
  if (last && age < FRESH_MS) return last.body;
  const next = again(page);
  if (last && age < OLD_MS) {
    after(() => next);
    return last.body;
  }
  return ((await next) ?? last)?.body ?? null;
}
