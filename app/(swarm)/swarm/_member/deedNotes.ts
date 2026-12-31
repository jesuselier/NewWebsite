"use client";

import { DEED_DAY } from "@/lib/hub/deeds";

// Our server's notes on what every wallet did (Dec 31, 2026; lib/hub/deeds.ts). What is asked for is a day, the same file
// for everybody, and nothing else: whoever wants a wallet's own looks for it in the answer.

const WAIT_MS = 8_000;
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
