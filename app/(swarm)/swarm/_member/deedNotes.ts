"use client";

import { DEED_DAY, LOTS, type WhaleActs } from "@/lib/hub/deeds";

// Our server's notes on who did something in which block (Dec 31, 2026; lib/hub/deeds.ts). What is asked for is a day, or
// a sixteenth of the wallets on whale watch, and nothing else: whoever wants a wallet's own looks for it in the answer.

const WAIT_MS = 6_000;
/** Today's grow by the minute: asked for again when somebody needs them and they are this old. */
const FRESH_MS = 60_000;

const days = new Map<number, { at: number; got: Promise<Uint8Array | null> }>();
/** A day's notes; null: there are none, or they did not come. `newest`: the block the asker is at, whose day is still going on. */
export function dayNotes(day: number, newest: number): Promise<Uint8Array | null> {
  if (!Number.isInteger(day)) return Promise.resolve(null);
  const had = days.get(day);
  if (had && (day < Math.floor(newest / DEED_DAY) || Date.now() - had.at < FRESH_MS)) return had.got;
  const got = fetch(`/swarm/api/hub/deeds/${day}`, { signal: AbortSignal.timeout(WAIT_MS) }).then(async (r) => (r.ok ? new Uint8Array(await r.arrayBuffer()) : null)).catch(() => null);
  days.set(day, { at: Date.now(), got });
  // one that did not come is asked for again
  void got.then((x) => x === null && setTimeout(() => days.get(day)?.got === got && days.delete(day), FRESH_MS));
  return got;
}

const isActs = (x: unknown): x is Record<string, WhaleActs> => typeof x === "object" && x !== null && Object.values(x).every((l) => Array.isArray(l) && l.every((a) => Array.isArray(a) && Number.isInteger(a[0]) && Array.isArray(a[1]) && (a[1] as unknown[]).every((m) => Array.isArray(m) && m.length === 3 && m.every(Number.isFinite))));
/** What the whales of one lot did this month, by their 32 bytes in hex; none: nobody knows. */
export async function lotNotes(lot: string): Promise<Record<string, WhaleActs>> {
  if (!LOTS.includes(lot)) return {};
  try {
    const r = await fetch(`/swarm/api/hub/deeds/whales/${lot}`, { signal: AbortSignal.timeout(WAIT_MS) });
    const got: unknown = r.ok ? await r.json() : null;
    return isActs(got) ? got : {};
  } catch {
    return {};
  }
}
