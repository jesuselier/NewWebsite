import "server-only";
import { after } from "next/server";
import { SWARM_ORIGIN } from "../swarm";
import { storeOpen, storeRun } from "./store";

// The half-hour's work (api/hub/whales/tick: numbers made ready, whale moves to Discord, notifications to phones) is
// asked for by GitHub's clock (.github/workflows/whale-alerts.yml). That clock comes late and skips turns: in its first
// eight hours, on Dec 28, 2026, it did not come once. So when a turn is overdue, whoever has the site open asks for it.
// This file stays light: the prices' route imports it.
const CLOCK = "clock";
/** Over GitHub's half hour, so a visit asks only when that one did not. */
const DUE_S = 2_100;
/** The same for the teams' posts on X, which go to Discord whether or not a member has the news open (Dec 30, 2026):
 * GitHub's clock for them (.github/workflows/subnet-feed.yml) is as late as the other one. */
const CLOCKS = [["whales/tick", CLOCK, DUE_S], ["news/tick", "clock:news", 280]] as const;
/** A server looks at the clock this often at most: the store counts every command. */
const LOOK_MS = 300_000;
let next = 0;

/** The turn is being taken: nobody else has to for a while. Never throws. */
export async function windClock(): Promise<void> {
  if (storeOpen) await storeRun([["SET", CLOCK, 1, "EX", DUE_S]]).catch(() => null);
}

/** Asks for what is overdue, after the visitor has been answered. The live site only. */
export function keepTime(): void {
  if (process.env.VERCEL_ENV !== "production" || !storeOpen || Date.now() < next) return;
  next = Date.now() + LOOK_MS;
  after(async () => {
    try {
      const mine = await storeRun(CLOCKS.map(([, key, due]) => ["SET", key, 1, "NX", "EX", due]));
      // each runs in a server of its own and goes on without this one
      await Promise.all(CLOCKS.map(([at], i) => mine[i] === "OK" && fetch(`${SWARM_ORIGIN}/swarm/api/hub/${at}`, { signal: AbortSignal.timeout(20_000) })));
    } catch (e) {
      console.warn(`[hub] clock: ${(e as Error)?.message}`);
    }
  });
}
