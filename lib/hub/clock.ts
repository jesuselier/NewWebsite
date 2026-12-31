import "server-only";
import { after } from "next/server";
import { SWARM_ORIGIN } from "../swarm";
import { storeOpen, storeRun } from "./store";

// What the site does whether or not anybody is on it. Vercel's clock asks for it (vercel.json, Dec 30, 2026, on Pro; the
// live site only): api/hub/whales/tick every twelve minutes (the members' numbers made ready, whale moves to Discord,
// notifications to phones), api/hub/news/tick every minute (what the teams post on X, to Discord's #subnet-feed). Until
// then it was GitHub's clock, which came five times in two days and never once for the posts.
// Should that clock stop, whoever has the site open asks for what is overdue. This file stays light: the prices' route
// imports it.
export type Turn = "whales/tick" | "news/tick";
/** Each turn's key, gone when the turn is overdue: after so many seconds. */
const CLOCKS: Record<Turn, readonly [key: string, due: number]> = { "whales/tick": ["clock", 1_500], "news/tick": ["clock:news", 900] };
/** A server looks at the clock this often at most, and winds it no more often: the store counts every command. */
const LOOK_MS = 300_000;
let next = 0;
const wound = new Map<Turn, number>();

/** The turn is being taken: nobody else has to for a while. How many seconds ago it was the last time; null: not known. Never throws. */
export async function windClock(turn: Turn): Promise<number | null> {
  const now = Date.now();
  if (!storeOpen || now - (wound.get(turn) ?? 0) < LOOK_MS) return null;
  wound.set(turn, now);
  const [key, due] = CLOCKS[turn];
  const [was] = await storeRun([["SET", key, now, "EX", due, "GET"]]).catch(() => [null]);
  const ago = Math.round((now - Number(was ?? 0)) / 1000);
  // no longer ago than the key lives; anything else was not written here
  return ago >= 0 && ago <= due ? ago : null;
}

/** The members' round, once in eight minutes whoever calls: anyone may call its address, and each round costs the store some
 * thirty commands. Vercel's clock comes every twelve. */
const ROUND = "clock:round";
const ROUND_S = 480;
/** Whether this round is this caller's. Without the store it is, as before. */
export async function takeRound(): Promise<boolean> {
  if (!storeOpen) return true;
  const [mine] = await storeRun([["SET", ROUND, 1, "NX", "EX", ROUND_S]]).catch(() => ["OK"]);
  return mine === "OK";
}
/** One that failed is anybody's again. */
export const freeRound = (): Promise<unknown> => (storeOpen ? storeRun([["DEL", ROUND]]).catch(() => null) : Promise.resolve(null));

/** Asks for what is overdue, after the visitor has been answered. The live site only. */
export function keepTime(): void {
  if (process.env.VERCEL_ENV !== "production" || !storeOpen || Date.now() < next) return;
  next = Date.now() + LOOK_MS;
  after(async () => {
    try {
      const turns = Object.entries(CLOCKS);
      const mine = await storeRun(turns.map(([, [key, due]]) => ["SET", key, Date.now(), "NX", "EX", due]));
      // each runs in a server of its own and goes on without this one
      await Promise.all(turns.map(([turn], i) => mine[i] === "OK" && fetch(`${SWARM_ORIGIN}/swarm/api/hub/${turn}`, { signal: AbortSignal.timeout(20_000) })));
    } catch (e) {
      console.warn(`[hub] clock: ${(e as Error)?.message}`);
    }
  });
}
