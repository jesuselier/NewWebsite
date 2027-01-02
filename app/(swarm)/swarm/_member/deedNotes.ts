"use client";

import { DEED_DAY, unwireList } from "@/lib/hub/deeds";
import { opened } from "./opened";

// Our server's notes on what every wallet did (Dec 31, 2026; lib/hub/deeds.ts). What is asked for is a day, the same file
// for everybody, and nothing else: whoever wants a wallet's own looks for it in the answer.

const WAIT_MS = 8_000;
/** Today's grow by the minute: asked for again when somebody needs them and they are this old. */
const FRESH_MS = 60_000;
/** The days before these are asked for once the newest's answer has said how far back there are any. */
const NEAR = 7;
/** That day, as the answers say it; a kept answer says it as it was then, so the earliest counts. */
let since = Infinity;
/** 0 until an answer said it. */
export const notedSince = (): number => (since < Infinity ? since : 0);

/** Packed, where the browser can open that: a month of days is four megabytes as they are kept (lib/hub/deeds.ts wireDay). */
const Z = typeof DecompressionStream === "undefined" ? "" : "z";
const ask = (day: number | `w${number}`): Promise<Uint8Array | null> =>
  fetch(`/swarm/api/hub/deeds/${Z}${day}`, { signal: AbortSignal.timeout(WAIT_MS) }).then((r) => {
    since = Math.min(since, Number(r.headers.get("X-Since")) || Infinity);
    return opened(r);
  }).catch(() => null);

const days = new Map<number, { at: number; got: Promise<Uint8Array | null> }>();
/** A day's notes; null: there are none, or they did not come. `newest`: the block the asker is at, whose day is still going on. */
export function dayNotes(day: number, newest: number): Promise<Uint8Array | null> {
  if (!Number.isInteger(day)) return Promise.resolve(null);
  const had = days.get(day);
  const today = Math.floor(newest / DEED_DAY);
  if (had && (day < today || Date.now() - had.at < FRESH_MS)) return had.got;
  const got = day > today - NEAR ? ask(day) : dayNotes(today, newest).then(() => (since < Infinity && day < since ? null : ask(day)));
  days.set(day, { at: Date.now(), got });
  // one that did not come is asked for again
  void got.then((x) => x === null && setTimeout(() => days.get(day)?.got === got && days.delete(day), FRESH_MS));
  return got;
}

const lists = new Map<number, { at: number; got: Promise<Uint8Array | null> }>();
/** Who did something on which of the 32 days from `n` * 32 on (lib/hub/deeds.ts listedIn), 100 KB for everybody: it says which days' notes are of use. */
export function dayList(n: number): Promise<Uint8Array | null> {
  if (!Number.isInteger(n)) return Promise.resolve(null);
  const had = lists.get(n);
  if (had && Date.now() - had.at < 10 * FRESH_MS) return had.got;
  const got = ask(`w${n}`).then((b) => (b && Z ? unwireList(b) : b)).catch(() => null);
  lists.set(n, { at: Date.now(), got });
  void got.then((x) => x === null && setTimeout(() => lists.get(n)?.got === got && lists.delete(n), FRESH_MS));
  return got;
}
