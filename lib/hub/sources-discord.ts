import "server-only";
import { cached } from "./cached";
import { type Announcement, type RawPost, loadAnnouncements, readFeed, readUserName } from "./discord";
import { blocksLines } from "./discordText";
import type { Talk } from "./news";
import { sized } from "./sources";

// The Bittensor announcements panel's source (lib/hub/discord.ts), read on the server and cached like every other hub
// source (lib/hub/sources.ts: one unstable_cache entry each, shared by every visitor and every regeneration; visitors
// never call Discord themselves):
//
//   key                          what                                                  every    size
//   hub-discord-announce-v1      #bittensor-feed's last 50 messages (1 GET), kept as    10 min   about 2 KB a post,
//                                the announcements in them (5 at most)                           10 KB at most
//   hub-discord-user-v1          one mentioned user's shown name (GET /users/{id}),     1 day    a name
//                                by id: a post's signature ("@consτ"), when the
//                                message does not name its mentions itself
//
// The bot token is DISCORD_BOT_TOKEN, a server variable (set on Vercel, never a public one). It is read here and sent in
// the Authorization header only: never an argument of a cached function (so never in a cache key), never in an entry,
// a log line or anything the page gets. Without it nothing is read and the panel is not rendered. Failure: the cached
// functions throw on any error (an HTTP error, a 429, bad JSON, an 8 s timeout); a stale entry is then kept and shown
// (with its posts' own dates), and with none the page gets no posts and leaves the panel out. Nothing here ever throws
// into the page or the build.

export function token(): string | undefined {
  return process.env.DISCORD_BOT_TOKEN || undefined;
}

const feedCached = cached(
  async (): Promise<{ posts: RawPost[]; asOf: number }> => {
    const asOf = Date.now();
    const posts = await readFeed(fetch, token() ?? "");
    return sized("discord-announce", { posts, asOf });
  },
  ["hub-discord-announce-v1"],
  // half an hour, the page's revalidate (10 minutes until Dec 28, 2026): the page reads it in its render, and Next lowers the
  // page's revalidate to the shortest entry the render reads (tests/hub-cadence.test.mjs)
  { revalidate: 1800, tags: ["hub-discord"] },
);

// keyed by the user id (its argument): one entry per signature, read once a day; an unknown user (404) is kept as null
const userCached = cached(
  async (id: string): Promise<{ name: string | null }> => ({ name: await readUserName(fetch, token() ?? "", id) }),
  ["hub-discord-user-v1"],
  { revalidate: 86_400, tags: ["hub-discord"] },
);

/** The Bittensor announcements panel's posts, newest first (5 at most); [] without the token or when Discord fails. */
export function getAnnouncements(feed: () => Promise<RawPost[]> = async () => (await feedCached()).posts): Promise<Announcement[]> {
  return loadAnnouncements({
    token: token(),
    readFeed: feed,
    readUser: async (id) => (await userCached(id)).name,
    onError: (message) => console.error(`[hub] discord: ${message}`),
  });
}

const TALK_MS = 30 * 86_400_000;
/** The same posts of the past month, as the Terminal's News tile lists them. `feed`: read in another way than the kept one. */
export async function getTalks(feed?: () => Promise<RawPost[]>): Promise<Talk[]> {
  const since = Date.now() - TALK_MS;
  return (await getAnnouncements(feed)).filter((a) => a.ts >= since).map((a) => ({ id: a.id, at: a.ts, text: `${a.headline}\n${blocksLines(a.body)}`.trim(), url: a.url }));
}
