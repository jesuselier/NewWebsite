import "server-only";
import { DiscordHttp, SUBNET_FEED, sendMessage } from "./discord";
import { feedOf, feedText, type Faces, type NewsBook } from "./news";
import { token } from "./sources-discord";
import { storeOpen, storeRun } from "./store";

// The teams' posts on X, told in Discord's #subnet-feed as they are found (Jesus, Dec 30, 2026: "if were already grabbing
// this sort of data for the site maybe we can have a channel that feeds to x data to it as well" / "like a subnet feed").
// It asks X for nothing: sources-news.ts hands over what it has just read. The bot that reads the channels writes there,
// one message a post. Each post is claimed in the store first, so two servers never tell the same one. The live site
// only: a preview never posts.

/** Discord takes five messages in five seconds; the rest are told the next time. */
const MOST = 5;
/** A post is claimed for a day, well past the time it is news. */
const KEEP_S = 86_400;
/** Without a way in, the channel is left alone for this long. */
const REST_MS = 10 * 60_000;

/** What this server knows to be told. */
const told = new Set<string>();
let rest = 0;
export type FeedState = "off" | "refused" | "on";
let state: FeedState = "on";
const isOff = (): boolean => process.env.VERCEL_ENV !== "production" || !token() || !storeOpen;
/** For whoever looks after the site: whether the bot may write there, as far as this server knows. */
export const feedState = (): FeedState => (isOff() ? "off" : state);

/** Tells what was not told yet; how many it told. Never throws. */
export async function feedTick(book: NewsBook, faces: Faces, names: ReadonlyMap<number, string>): Promise<number> {
  const now = Date.now();
  if (isOff() || now < rest) return 0;
  let sent = 0;
  for (const post of feedOf(book.posts, now)) {
    if (told.has(post.id)) continue;
    if (sent >= MOST) break;
    const key = `news:fed:${post.id}`;
    try {
      const [mine] = await storeRun([["SET", key, 1, "NX", "EX", KEEP_S]]);
      if (mine === "OK") {
        await sendMessage(fetch, token()!, SUBNET_FEED, feedText(post, faces[post.by]?.[2] ?? post.by, (book.nets[post.by] ?? []).map((n) => [n, names.get(n) ?? `Subnet ${n}`])), post.id);
        sent++;
        state = "on";
      }
      told.add(post.id);
    } catch (e) {
      // not told: it is free again for the next time
      await storeRun([["DEL", key]]).catch(() => {});
      console.warn(`[hub] feed: ${(e as Error)?.message}`);
      if (e instanceof DiscordHttp && e.status !== 429 && e.status < 500) {
        state = "refused";
        rest = now + REST_MS;
      }
      break;
    }
  }
  return sent;
}
