import "server-only";
import { cache } from "react";
import { cached } from "./cached";
import { readFaces, type Faces, type NewsBook } from "./news";
import { putReady, takeReady } from "./ready";
import type { Writers } from "./social";
import { storeOpen, storeRun } from "./store";
import { dueOf, facesDue, newerPosts, readPosts, type PostBook } from "./xPosts";

// When each team last posted on X (Dec 28, 2026; xPosts.ts), from X's own API: one request names the newest post of up to
// 100 accounts. X charges for each account it answers about, so only the clock's tick asks (api/hub/whales/tick), at
// most twice a day, and only about accounts whose answer could have changed (dueOf). The key is X_API_TOKEN in Vercel's
// settings (an app's Bearer token), sent in a header from the server and never to a browser; without it nothing is asked,
// and no team is called quiet.
//
// The same answer says how each account shows itself, its name and its picture, which the news needs (sources-news.ts, Dec
// 29, 2026); and the news says who has posted since, so those accounts need not be asked about.

const USERS = "https://api.x.com/2/users/by";
const AT_ONCE = 100;
/** Never more accounts than this in one round. */
const MOST = 200;
const EACH_MS = 8_000;
const TURN = "posts:turn";
const TURN_S = 12 * 3600;
/** A turn for a longer or shorter list of accounts: one that was just added is asked about at once, not half a day later. */
const turnOf = (handles: readonly string[]): string => `${TURN}:${new Set(handles).size}`;
/** After X said no, which costs nothing: a key or credit that is there by then is not waited for half a day. */
const NO_S = 25 * 60;
const KEEP_S = 45 * 86_400;

async function ask(handles: readonly string[], token: string, turn: string): Promise<{ posts: PostBook; faces: Faces }> {
  const url = `${USERS}?usernames=${handles.join(",")}&user.fields=most_recent_tweet_id,profile_image_url`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(EACH_MS) });
  if (!res.ok) {
    await storeRun([["EXPIRE", turn, NO_S]]);
    throw new Error(`X answered ${res.status}`);
  }
  const json: unknown = await res.json();
  return { posts: readPosts(json, Date.now()), faces: readFaces(json, Date.now()) };
}

/** Asks X about the accounts that are due; how many it answered for (0: none due, or not this time). Never throws. */
export async function postTick(handles: readonly string[], until: number): Promise<number> {
  const token = (process.env.X_API_TOKEN ?? "").trim();
  if (!token || !storeOpen || !handles.length) return 0;
  let good = 0;
  try {
    const [was, known, news] = await takeReady(["posts", "faces", "news"]);
    const faces = (known ? JSON.parse(known.body) : {}) as Faces;
    const kept = (was ? JSON.parse(was.body) : {}) as PostBook;
    const book = newerPosts(kept, news ? (JSON.parse(news.body) as NewsBook).posts : [], Date.now());
    const due = [...new Set([...dueOf(handles, book, Date.now()), ...facesDue(handles, faces, book, Date.now())])].filter((h) => /^\w{1,15}$/.test(h)).slice(0, MOST);
    if (!due.length) {
      if (book !== kept) await putReady([{ name: "posts", at: Date.now(), body: JSON.stringify(book) }], KEEP_S);
      return 0;
    }
    // it costs money: one caller at a time, twice a day, also when it fails or the answer can't be kept
    const [mine] = await storeRun([["SET", turnOf(handles), 1, "NX", "EX", TURN_S]]);
    if (mine !== "OK") return 0;
    const next: PostBook = {};
    for (const h of new Set(handles.map((x) => x.toLowerCase()))) if (book[h]) next[h] = book[h];
    for (let i = 0; i < due.length && Date.now() < until; i += AT_ONCE) {
      const { posts: got, faces: seen } = await ask(due.slice(i, i + AT_ONCE), token, turnOf(handles));
      Object.assign(faces, seen);
      good += Object.keys(got).length;
      // one X names no post for is not known, and is asked about again in three days, not in twelve hours
      const now = Math.floor(Date.now() / 1000);
      for (const h of due.slice(i, i + AT_ONCE)) next[h] = got[h] ?? [0, now];
    }
    if (good < due.length) console.warn(`[hub] posts: X knew ${good} of ${due.length} accounts`);
    await putReady([{ name: "posts", at: Date.now(), body: JSON.stringify(next) }, { name: "faces", at: Date.now(), body: JSON.stringify(faces) }], KEEP_S);
  } catch (e) {
    console.warn(`[hub] posts: ${(e as Error)?.message}`);
  }
  return good;
}

const bookCached = cached(
  async (): Promise<PostBook> => {
    const [ready] = await takeReady(["posts"]);
    if (!ready) throw new Error("posts: nothing read yet");
    return JSON.parse(ready.body) as PostBook;
  },
  ["hub-posts-v1"],
  { revalidate: 3600, tags: ["hub-posts"] },
);

/** Every account's newest post, by its name in small letters; empty until the first reading. */
export const getPosts = cache(async (): Promise<PostBook> => bookCached().catch(() => ({})));

const writersCached = cached(
  async (): Promise<Writers> => {
    const [ready] = await takeReady(["writers"]);
    if (!ready) throw new Error("writers: nothing counted yet");
    return JSON.parse(ready.body) as Writers;
  },
  ["hub-writers-v1"],
  { revalidate: 3600, tags: ["hub-posts"] },
);

/** How many people wrote in each subnet's Discord channel this week, as the news' clock counted them (sources-talk.ts); empty until then. */
export const getWriters = cache(async (): Promise<Writers> => writersCached().catch(() => ({})));
