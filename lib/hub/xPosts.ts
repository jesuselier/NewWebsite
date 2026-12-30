// When each team last posted on X (Jesus, Dec 28, 2026: "if a project hasn't posted on their x in a while thats a red flag /
// inactivity should be colored in red and factored into score"). X's own answer for an account names its newest post, and
// the post's number holds the time it was made, so no post is read. An account that is not known to be quiet is never
// called quiet: a reading that is missing or old says nothing. Pure; the reading is in sources-posts.ts.
import type { Tone } from "./subnetFacts.ts";

const DAY = 86_400_000;
/** From these many days without a post on. */
export const QUIET_FROM = 14;
export const SILENT_FROM = 30;
/** A quiet account is asked about again after three days; a reading older than a week proves nothing. */
const AGAIN_MS = 3 * DAY;
const OLD_MS = 7 * DAY;

/** An account's newest post (0: X named none) and when X was asked, in seconds. */
export type PostSeen = [post: number, read: number];
/** By account, in small letters. */
export type PostBook = Record<string, PostSeen>;

/** When a post was made, ms: X puts the time in the upper part of its number. Null: not such a number. */
export function postTime(id: unknown, now: number): number | null {
  if (typeof id !== "string" || !/^\d{15,20}$/.test(id)) return null;
  const at = Number(BigInt(id) >> BigInt(22)) + 1_288_834_974_657;
  return at <= now + DAY / 24 ? at : null;
}

/** X's answer for a list of accounts: the newest post of each that has one. Throws when it is not such an answer. */
export function readPosts(json: unknown, now: number): PostBook {
  const { data, errors } = (json ?? {}) as { data?: unknown; errors?: unknown };
  if (!Array.isArray(data) && !Array.isArray(errors)) throw new Error("posts: not a list of accounts");
  const out: PostBook = {};
  for (const u of (Array.isArray(data) ? data : []) as { username?: unknown; most_recent_tweet_id?: unknown; most_recent_post_id?: unknown }[]) {
    const at = postTime(u?.most_recent_tweet_id ?? u?.most_recent_post_id, now);
    if (typeof u?.username === "string" && at !== null) out[u.username.toLowerCase()] = [Math.floor(at / 1000), Math.floor(now / 1000)];
  }
  return out;
}

/** The accounts to ask about: the ones not known, and the ones that would be called quiet on a reading over three days old. */
export const dueOf = (handles: readonly string[], book: PostBook, now: number): string[] =>
  [...new Set(handles.map((h) => h.toLowerCase()))].filter((h) => {
    const seen = book[h];
    return !seen || (now - seen[0] * 1000 >= QUIET_FROM * DAY && now - seen[1] * 1000 >= AGAIN_MS);
  });

/** The accounts whose name and picture are not known, or were read a month ago; one X did not know is asked about again after three days. */
export const facesDue = (handles: readonly string[], faces: Readonly<Record<string, readonly [string, string, string, string, read: number]>>, book: PostBook, now: number): string[] =>
  [...new Set(handles.map((h) => h.toLowerCase()))].filter((h) => (!faces[h] || now - faces[h][4] * 1000 >= 30 * DAY) && !(book[h] && now - book[h][1] * 1000 < AGAIN_MS));

/** The book with what the news has seen since (news.ts): a team that posted is not asked about. The same book when there is nothing newer. */
export function newerPosts(book: PostBook, posts: readonly { by: string; at: number }[], now: number): PostBook {
  const out = { ...book };
  let newer = false;
  for (const { by, at } of posts) {
    const s = Math.floor(at / 1000);
    if (!out[by] || s <= out[by][0]) continue;
    out[by] = [s, Math.floor(now / 1000)];
    newer = true;
  }
  return newer ? out : book;
}

/** Whole days since its last post; null: not known. */
export function daysQuiet(seen: PostSeen | undefined, now: number): number | null {
  if (!seen || !seen[0]) return null;
  const days = Math.max(0, Math.floor((now - seen[0] * 1000) / DAY));
  return days < QUIET_FROM || now - seen[1] * 1000 <= OLD_MS ? days : null;
}

export const postTone = (days: number): Tone => (days < QUIET_FROM ? "good" : days < SILENT_FROM ? "mid" : "risk");
/** "Active on X", "Quiet for 23 days", "Quiet for 4 months". */
export const postWords = (days: number): string => (days < QUIET_FROM ? "Active on X" : `Quiet for ${days < 60 ? `${days} days` : `${Math.floor(days / 30)} months`}`);
/** Points on top of the score while it is green, off it once it is red (Jesus, Dec 30, 2026: "take off points for teams that havent posted in a month on the long term score and add some points for teams that are active"). */
export const ACTIVE_POINTS = 10;
export const SILENT_POINTS = -10;
/** "if it's 2 months + you should take off extra points". */
export const GONE_FROM = 60;
export const GONE_POINTS = -20;
export const postPoints = (days: number): number => (days < QUIET_FROM ? ACTIVE_POINTS : days < SILENT_FROM ? 0 : days < GONE_FROM ? SILENT_POINTS : GONE_POINTS);
/** "+10", "0", "-10", "-20": the social score (Jesus, Dec 30, 2026: "instead of last x post you can just put social score"). */
export const pointWords = (days: number): string => `${postPoints(days) > 0 ? "+" : ""}${postPoints(days)}`;
/** How long its bar is: whole for two weeks, gone from 30 days on. */
export const postShare = (days: number): number => Math.max(0, Math.min(1, (SILENT_FROM - days) / (SILENT_FROM - QUIET_FROM)));
