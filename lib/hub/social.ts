// The social score: whether a subnet's team talks on X (xPosts.ts), and whether people talk in its channel on Bittensor's
// Discord (Jesus, Dec 31, 2026: "read discord activity inside of these subnets as an extra rating on social score … Don't
// bloat the ratings page though make sure it's easy to see and understand"). One number and one line for both: the points
// on top of a subnet's score, or off it. People are counted, not messages: two who talk all day are no crowd. A channel
// with little talk takes nothing off, as a team can have a Discord of its own, and what is not known counts for nothing.
// Pure; the reading is in sources-talk.ts, which keeps the number and nobody's name or words.
import type { Tone } from "./subnetFacts.ts";
import { ACTIVE_POINTS, GONE_FROM, GONE_POINTS, postPoints, postWords, QUIET_FROM, SILENT_FROM, SILENT_POINTS } from "./xPosts.ts";

/** From this many different people in the past week on. */
export const BUSY_FROM = 10;
export const BUSY_POINTS = 5;
export const SOCIAL_MOST = ACTIVE_POINTS + BUSY_POINTS;
/** What the pages say of it. */
export const SOCIAL_RULE = `${ACTIVE_POINTS} points more when the team's own account posted on X in the past ${QUIET_FROM} days, ${-SILENT_POINTS} less after ${SILENT_FROM} days of silence, ${-GONE_POINTS} less after ${GONE_FROM}. ${BUSY_POINTS} more when ${BUSY_FROM} or more people wrote in its channel on Bittensor's Discord in the past week.`;

/** By subnet: how many people wrote in its channel in the past week (-1: it could not be read), and when it was counted, in seconds. */
export type Writers = Record<number, [people: number, read: number]>;
const DAY = 86_400_000;
/** Each channel is counted once a day; a count older than this says nothing. */
const OLD_MS = 3 * DAY;
/** What a channel's count is worth now; null: not known, or its subnet is younger than the week that was counted (the number had another one before). */
export function writersOf(seen: Writers[number] | undefined, now: number, opened: number | null): number | null {
  if (!seen || seen[0] < 0 || now - seen[1] * 1000 > OLD_MS || opened === null || seen[1] * 1000 - opened < 7 * DAY) return null;
  return seen[0];
}

export type Social = { points: number; tone: Tone; /** How long its bar is, 0 to 1. */ share: number; /** "+15", "0", "-20". */ word: string; /** "Active on X, busy on Discord". */ say: string };
/** Null: nothing is known of it. */
export function socialOf(quiet: number | null, people: number | null): Social | null {
  const busy = people !== null && people >= BUSY_FROM;
  if (quiet === null && !busy) return null;
  const points = (quiet === null ? 0 : postPoints(quiet)) + (busy ? BUSY_POINTS : 0);
  return {
    points,
    tone: points > 0 ? "good" : points < 0 ? "risk" : "mid",
    share: Math.max(0, Math.min(1, (points + BUSY_POINTS) / SOCIAL_MOST)),
    word: `${points > 0 ? "+" : ""}${points}`,
    say: quiet === null ? "Busy on Discord" : `${postWords(quiet)}${busy ? ", busy on Discord" : ""}`,
  };
}
