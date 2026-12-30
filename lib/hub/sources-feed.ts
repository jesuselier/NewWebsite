import "server-only";
import { DiscordHttp, FEED_CHANNEL, SUBNET_FEED, dropMessage, sendMessage } from "./discord";
import { dayDue, dayPosts, dayText, dayTop, feedOf, feedText, type Faces, type Nets, type NewsBook, type NewsPost, type Told } from "./news";
import { token } from "./sources-discord";
import { storeOpen, storeRun } from "./store";

// The teams' posts on X, told in Discord's #subnet-feed as they are found (Jesus, Dec 30, 2026: "if were already grabbing
// this sort of data for the site maybe we can have a channel that feeds to x data to it as well" / "like a subnet feed"),
// and the day's most liked ones in #bittensor-feed. It asks X for nothing itself: sources-news.ts hands over what it has
// just read. The bot that reads the channels writes there. What is told is claimed in the store first, so two servers
// never tell the same thing. The live site only: a preview never posts.

/** Discord takes five messages in five seconds; the rest are told the next time. */
const MOST = 5;
/** Which message a post became is known for a week: one that comes down on X comes down there too. */
const KEEP_S = 7 * 86_400;
/** Whoever tells something has claimed it for this long; a server that stopped halfway leaves it free again. */
const CLAIM_S = 60;
/** The channel's first posts were three hours old at most (Dec 30, 2026); older ones do not come in under them now. */
const FEED_FROM = Date.UTC(2026, 11, 29, 22, 40);
/** Without a way in, a channel is left alone for this long. */
const REST_MS = 10 * 60_000;
/** No way in for the day's list, or too few posts for one: X is not asked again before this. */
const LATER_S = 2 * 3600;

/** What this server knows to be told. */
const told = new Set<string>();
/** By channel: until when it is left alone, and until when it gets words alone. */
const rest = new Map<string, number>();
const bare = new Map<string, number>();
/** "waiting": this server had nothing to tell yet; "words": the bot may not make cards there ("Embed Links"). */
export type FeedState = "off" | "waiting" | "on" | "words" | "refused";
const state = new Map<string, FeedState>();
const isOff = (): boolean => process.env.VERCEL_ENV !== "production" || !token() || !storeOpen;
/** For whoever looks after the site: how it goes in either channel, as far as this server knows. */
export const feedState = (): FeedState => (isOff() ? "off" : (state.get(SUBNET_FEED) ?? "waiting"));
/** "on" too once this server has found the day's message told by another. */
export const dayState = (): FeedState => (isOff() ? "off" : (state.get(FEED_CHANNEL) ?? (dayTold ? "on" : "waiting")));

const claimOf = (id: string): string => `news:fed:${id}`;
/** What stands at a claim until the message is up; after that it is the message's number. */
const TELLING = "telling";
/** Discord said no: to this message for good (400), or to the bot in this channel (`isShut`), not only for now. */
const isNo = (e: unknown): boolean => e instanceof DiscordHttp && e.status !== 429 && e.status < 500;
const isShut = (e: unknown): boolean => e instanceof DiscordHttp && [401, 403, 404].includes(e.status);

/** Without an answer it may be up all the same, so it is sent once more at once: Discord knows the number it comes with, and makes no second one. */
async function send(channel: string, once: string, message: Told): Promise<string> {
  const go = (): Promise<string> => sendMessage(fetch, token()!, channel, message, once);
  return go().catch((e) => {
    if (e instanceof DiscordHttp) throw e;
    return go();
  });
}
/** A card, or the same in words where the bot may not make one; the message's number. */
async function say(channel: string, once: string, make: (plain: boolean) => Told): Promise<string> {
  const now = Date.now();
  const words = async (): Promise<string> => {
    const id = await send(channel, once, make(true));
    state.set(channel, "words");
    return id;
  };
  if (now < (bare.get(channel) ?? 0)) return words();
  try {
    const id = await send(channel, once, make(false));
    state.set(channel, "on");
    return id;
  } catch (e) {
    if (!isNo(e)) throw e;
    const id = await words();
    if (isShut(e)) bare.set(channel, now + REST_MS);
    return id;
  }
}
/** Tells one thing once. "told": this server did; "had": it was told before, or Discord will never take it; "busy": another
 * server is just telling it; "not": it did not work, and nothing more should be tried now. Never throws. */
async function once(channel: string, key: string, nonce: string, make: (plain: boolean) => Told): Promise<"told" | "had" | "busy" | "not"> {
  try {
    // only for a minute: whatever happens to this server, it is free again then. So nobody ever has to take a claim away
    const [mine, was] = await storeRun([["SET", key, TELLING, "NX", "EX", CLAIM_S], ["GET", key]]);
    if (mine !== "OK") return was === TELLING ? "busy" : "had";
    const id = await say(channel, nonce, make);
    const up = () => storeRun([["SET", key, id || 1, "EX", KEEP_S]]);
    await up().catch(up).catch(() => {});
    return "told";
  } catch (e) {
    console.warn(`[hub] feed: ${(e as Error)?.message}`);
    if (!isNo(e)) return "not";
    if (!isShut(e)) {
      // this one message is wrong for Discord: the ones behind it need not wait for it
      await storeRun([["SET", key, 1, "EX", KEEP_S]]).catch(() => {});
      return "had";
    }
    state.set(channel, "refused");
    rest.set(channel, Date.now() + REST_MS);
    return "not";
  }
}
const netsIn = (book: NewsBook, names: ReadonlyMap<number, string>) => (by: string): Nets => (book.nets[by] ?? []).map((n) => [n, names.get(n) ?? `Subnet ${n}`]);

/** Tells what was not told yet; how many it told. Never throws. */
export async function feedTick(book: NewsBook, faces: Faces, names: ReadonlyMap<number, string>): Promise<number> {
  const now = Date.now();
  if (isOff() || now < (rest.get(SUBNET_FEED) ?? 0)) return 0;
  const netsOf = netsIn(book, names);
  let sent = 0;
  try {
    // what other servers told is one question, however many posts it is about
    const open = feedOf(book.posts, now).filter((p) => !told.has(p.id) && p.at >= FEED_FROM);
    if (!open.length) return 0;
    const [was] = await storeRun([["MGET", ...open.map((p) => claimOf(p.id))]]);
    open.forEach((p, i) => {
      const mark = (was as (string | null)[])[i];
      if (mark && mark !== TELLING) told.add(p.id);
    });
    for (const post of open) {
      if (told.has(post.id)) continue;
      if (sent >= MOST) break;
      const done = await once(SUBNET_FEED, claimOf(post.id), post.id, (plain) => feedText(post, faces[post.by], netsOf(post.by), plain));
      // the ones after it wait, so they stand in the order they were posted
      if (done === "not" || done === "busy") break;
      told.add(post.id);
      if (done === "told") sent++;
    }
  } catch (e) {
    console.warn(`[hub] feed: ${(e as Error)?.message}`);
  }
  return sent;
}

/** Posts X does not have any more come down in Discord too. Never throws. */
export async function feedGone(ids: readonly string[]): Promise<void> {
  if (isOff() || !ids.length) return;
  try {
    const found = await storeRun(ids.map((id) => ["GET", claimOf(id)]));
    for (const message of found) {
      // the claim stays: it is not told again
      if (typeof message !== "string" || !/^\d{6,}$/.test(message)) continue;
      // one that would not go keeps none of the others up
      await dropMessage(fetch, token()!, SUBNET_FEED, message).catch((e) => console.warn(`[hub] feed: ${(e as Error)?.message}`));
    }
  } catch (e) {
    console.warn(`[hub] feed: ${(e as Error)?.message}`);
  }
}

let dayTold = "";
/** Once a day, from six in the evening in New York until noon the next day: the most liked posts of the day. `likesOf` asks X. Never throws. */
export async function dayTick(book: NewsBook, faces: Faces, names: ReadonlyMap<number, string>, likesOf: (posts: NewsPost[]) => Promise<ReadonlyMap<string, number>>): Promise<boolean> {
  const now = Date.now();
  const due = dayDue(now);
  if (isOff() || !due || due.day === dayTold || now < (rest.get(FEED_CHANNEL) ?? 0)) return false;
  const { day, until } = due;
  const key = `news:day:${day}`;
  const later = () => storeRun([["SET", `${key}:turn`, 1, "EX", LATER_S]]).catch(() => {});
  let top: ReturnType<typeof dayTop>;
  try {
    // one server asks X, and not again for a while when that did not work
    const [had, mine] = await storeRun([["GET", key], ["SET", `${key}:turn`, 1, "NX", "EX", REST_MS / 1000]]);
    if (had && had !== TELLING) dayTold = day;
    // somebody else's turn, or too soon after one that did not work: the store need not be asked every round
    else if (mine !== "OK") rest.set(FEED_CHANNEL, now + REST_MS);
    if (had || mine !== "OK") return false;
    const posts = dayPosts(book.posts, until);
    top = dayTop(posts, await likesOf(posts));
  } catch (e) {
    console.warn(`[hub] feed: ${(e as Error)?.message}`);
    return false;
  }
  if (!top.length) {
    await later();
    return false;
  }
  const done = await once(FEED_CHANNEL, key, day, (plain) => dayText(top, day, faces, netsIn(book, names), plain));
  if (done === "told" || done === "had") dayTold = day;
  if (dayState() === "refused") await later();
  return done === "told";
}
