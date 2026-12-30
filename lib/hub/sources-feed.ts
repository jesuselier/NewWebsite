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
/** Without a way in, a channel is left alone for this long. */
const REST_MS = 10 * 60_000;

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
export const dayState = (): FeedState => (isOff() ? "off" : (state.get(FEED_CHANNEL) ?? "waiting"));

const claimOf = (id: string): string => `news:fed:${id}`;
/** Discord said no to this for good, not only for now. */
const isNo = (e: unknown): boolean => e instanceof DiscordHttp && e.status !== 429 && e.status < 500;

/** A card, or the same in words where the bot may not make one; the message's number. */
async function say(channel: string, once: string, make: (plain: boolean) => Told): Promise<string> {
  const now = Date.now();
  const words = async (): Promise<string> => {
    const id = await sendMessage(fetch, token()!, channel, make(true), once);
    state.set(channel, "words");
    return id;
  };
  if (now < (bare.get(channel) ?? 0)) return words();
  try {
    const id = await sendMessage(fetch, token()!, channel, make(false), once);
    state.set(channel, "on");
    return id;
  } catch (e) {
    if (!isNo(e)) throw e;
    const id = await words();
    bare.set(channel, now + REST_MS);
    return id;
  }
}
/** Tells one thing once: true when this server did. Never throws; `null`: it did not work, and nothing more should be tried now. */
async function once(channel: string, key: string, nonce: string, make: (plain: boolean) => Told): Promise<boolean | null> {
  try {
    const [mine] = await storeRun([["SET", key, 1, "NX", "EX", KEEP_S]]);
    if (mine !== "OK") return false;
    const id = await say(channel, nonce, make);
    if (id) await storeRun([["SET", key, id, "EX", KEEP_S]]).catch(() => {});
    return true;
  } catch (e) {
    // not told: it is free again for the next time
    await storeRun([["DEL", key]]).catch(() => {});
    console.warn(`[hub] feed: ${(e as Error)?.message}`);
    if (isNo(e)) {
      state.set(channel, "refused");
      rest.set(channel, Date.now() + REST_MS);
    }
    return null;
  }
}
const netsIn = (book: NewsBook, names: ReadonlyMap<number, string>) => (by: string): Nets => (book.nets[by] ?? []).map((n) => [n, names.get(n) ?? `Subnet ${n}`]);

/** Tells what was not told yet; how many it told. Never throws. */
export async function feedTick(book: NewsBook, faces: Faces, names: ReadonlyMap<number, string>): Promise<number> {
  const now = Date.now();
  if (isOff() || now < (rest.get(SUBNET_FEED) ?? 0)) return 0;
  const netsOf = netsIn(book, names);
  let sent = 0;
  for (const post of feedOf(book.posts, now)) {
    if (told.has(post.id)) continue;
    if (sent >= MOST) break;
    const done = await once(SUBNET_FEED, claimOf(post.id), post.id, (plain) => feedText(post, faces[post.by], netsOf(post.by), plain));
    if (done === null) break;
    told.add(post.id);
    if (done) sent++;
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
      if (typeof message === "string" && message.length > 5) await dropMessage(fetch, token()!, SUBNET_FEED, message);
    }
  } catch (e) {
    console.warn(`[hub] feed: ${(e as Error)?.message}`);
  }
}

let dayTold = "";
/** Once a day, from six in the evening in New York: the most liked posts of the past day. `likesOf` asks X. Never throws. */
export async function dayTick(book: NewsBook, faces: Faces, names: ReadonlyMap<number, string>, likesOf: (posts: NewsPost[]) => Promise<ReadonlyMap<string, number>>): Promise<boolean> {
  const now = Date.now();
  const day = dayDue(now);
  if (isOff() || !day || day === dayTold || now < (rest.get(FEED_CHANNEL) ?? 0)) return false;
  const key = `news:day:${day}`;
  let top: ReturnType<typeof dayTop>;
  try {
    // one server asks X, and not again for a while when that did not work
    const [had, mine] = await storeRun([["GET", key], ["SET", `${key}:turn`, 1, "NX", "EX", REST_MS / 1000]]);
    if (had) dayTold = day;
    if (had || mine !== "OK") return false;
    const posts = dayPosts(book.posts, now);
    top = dayTop(posts, await likesOf(posts));
  } catch (e) {
    console.warn(`[hub] feed: ${(e as Error)?.message}`);
    return false;
  }
  if (!top.length) return false;
  const done = await once(FEED_CHANNEL, key, day, (plain) => dayText(top, day, faces, netsIn(book, names), plain));
  if (done !== null) dayTold = day;
  return done === true;
}
