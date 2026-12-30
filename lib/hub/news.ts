// What the subnets' teams post on X, for the Terminal's News tile (Jesus, Dec 29, 2026: "what would it take to get a
// consistent news feed of x news onto the terminal?" / "leave replies out"): the question put to X's search, its answer
// read and kept, and what a member's browser gets. X charges for each post it hands out, so a post is asked for once,
// and replies and reposts are left out in the question itself. Pure; the reading is in sources-news.ts.
import type { Big } from "./tradeBook.ts";
import { postTime } from "./xPosts.ts";

const DAY = 86_400_000;
/** The longest question X's search takes. */
export const ASK_MOST = 512;
/** Its search knows a week; the first time, and for a team that is new here, six days are read. */
const FIRST_MS = 6 * DAY;
/** A post takes a moment to be found by the search: each question starts this much before the last one ended. */
const OVERLAP_S = 120;

/** What is kept: a week of posts, and a quiet team's last three for a month. */
const WEEK_MS = 7 * DAY;
const MONTH_MS = 30 * DAY;
const LAST = 3;
export const KEEP_MOST = 400;
/** What a browser gets of them. */
export const SHOW_MOST = 200;
/** A longer post ends with "…" here, and is whole on X. */
const TEXT_MOST = 2_000;

/** A post: its number on X, whose, when (ms), its words, and what the short links in them say. `ok`: when X was last known to still have it, in seconds. */
export type NewsPost = { id: string; by: string; at: number; text: string; links?: Record<string, string>; ok: number };
/** An account as X shows it: its own number, name, name as it writes it, picture (the end of its address, "" for none), and when that was read, in seconds. */
export type Face = [id: string, name: string, handle: string, pic: string, read: number];
/** By account, in small letters. */
export type Faces = Record<string, Face>;
/** `read`: up to when each account's posts are known, in seconds. `nets`: whose accounts they are. */
export type NewsBook = { at: number; posts: NewsPost[]; read: Record<string, number>; nets: Record<string, number[]> };
export const NO_NEWS: NewsBook = { at: 0, posts: [], read: {}, nets: {} };

// ---------- the question

export type Ask = { handles: string[]; /** From when, in seconds. */ from: number };
export const queryOf = (handles: readonly string[]): string => `(${handles.map((h) => `from:${h}`).join(" OR ")}) -is:reply -is:retweet`;

/** The fewest questions that cover every account; one that was read up to another time has a question of its own, so nobody's posts are paid for twice. */
export function asksOf(handles: readonly string[], read: Readonly<Record<string, number>>, now: number): Ask[] {
  const first = Math.floor((now - FIRST_MS) / 1000);
  const by = new Map<number, string[]>();
  for (const h of [...new Set(handles)].sort()) {
    const from = Math.max(first, (read[h] ?? 0) - OVERLAP_S);
    by.set(from, [...(by.get(from) ?? []), h]);
  }
  const out: Ask[] = [];
  for (const [from, all] of by) {
    let part: string[] = [];
    for (const h of all) {
      if (part.length && queryOf([...part, h]).length > ASK_MOST) {
        out.push({ handles: part, from });
        part = [];
      }
      part.push(h);
    }
    out.push({ handles: part, from });
  }
  return out;
}

// ---------- X's answers

type Url = { url?: unknown; display_url?: unknown };
type RawPost = { id?: unknown; author_id?: unknown; text?: unknown; entities?: { urls?: unknown }; note_tweet?: { text?: unknown; entities?: { urls?: unknown } }; edit_history_tweet_ids?: unknown };

/** X writes three signs of a text as HTML does. */
const plain = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
function shorter(s: string): string {
  if (s.length <= TEXT_MOST) return s;
  const cut = s.slice(0, TEXT_MOST);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), TEXT_MOST - 100)).trimEnd()}\u2026`;
}

/** One page of a search: its posts, the older versions of edited ones, and the next page. Throws when it is not such an answer. */
export function readNews(json: unknown, handleOf: ReadonlyMap<string, string>, now: number): { posts: NewsPost[]; old: string[]; count: number; next: string | null } {
  const { data, meta } = (json ?? {}) as { data?: unknown; meta?: { result_count?: unknown; next_token?: unknown } };
  if (!Array.isArray(data) && typeof meta?.result_count !== "number") throw new Error("news: not a page of posts");
  const all = (Array.isArray(data) ? data : []) as RawPost[];
  const posts: NewsPost[] = [];
  const old: string[] = [];
  for (const p of all) {
    const at = postTime(p?.id, now);
    const by = handleOf.get(String(p?.author_id));
    const long = typeof p?.note_tweet?.text === "string" ? p.note_tweet : null;
    const text = long ? long.text : p?.text;
    if (at === null || !by || typeof text !== "string" || !text.trim()) continue;
    const links: Record<string, string> = {};
    for (const list of [p.entities?.urls, long?.entities?.urls]) {
      for (const u of (Array.isArray(list) ? list : []) as Url[]) {
        if (typeof u?.url === "string" && /^https:\/\/t\.co\/\w{1,20}$/.test(u.url) && typeof u.display_url === "string") links[u.url.slice(13)] = u.display_url.slice(0, 80);
      }
    }
    posts.push({ id: p.id as string, by, at, text: shorter(plain(text).trim()), ...(Object.keys(links).length ? { links } : {}), ok: Math.floor(now / 1000) });
    for (const id of Array.isArray(p.edit_history_tweet_ids) ? p.edit_history_tweet_ids : []) if (typeof id === "string" && id !== p.id) old.push(id);
  }
  return { posts, old, count: all.length, next: typeof meta?.next_token === "string" ? meta.next_token : null };
}

/** Accounts as X shows them, from the same answer that names each one's newest post (xPosts.ts readPosts). */
export function readFaces(json: unknown, now: number): Faces {
  const { data } = (json ?? {}) as { data?: unknown };
  const out: Faces = {};
  for (const u of (Array.isArray(data) ? data : []) as Record<string, unknown>[]) {
    if (typeof u?.username !== "string" || typeof u.id !== "string" || !/^\w{1,15}$/.test(u.username)) continue;
    const pic = typeof u.profile_image_url === "string" ? (/\/profile_images\/(\d{1,25}\/[\w-]{1,60}\.(?:jpe?g|png|webp|gif))$/i.exec(u.profile_image_url)?.[1] ?? "") : "";
    out[u.username.toLowerCase()] = [u.id, typeof u.name === "string" && u.name.trim() ? plain(u.name).trim().slice(0, 60) : u.username, u.username, pic, Math.floor(now / 1000)];
  }
  return out;
}

// ---------- what is kept

/** The posts that stay, the newest first: once each, none of `gone`, none of an account that is no team's any more. */
export function keepNews(was: readonly NewsPost[], more: readonly NewsPost[], gone: ReadonlySet<string>, handles: ReadonlySet<string>, now: number): NewsPost[] {
  const by = new Map([...was, ...more].map((p) => [p.id, p]));
  const seen: Record<string, number> = {};
  return [...by.values()]
    .filter((p) => !gone.has(p.id) && handles.has(p.by))
    .sort((a, b) => b.at - a.at)
    .filter((p) => {
      const nth = (seen[p.by] = (seen[p.by] ?? 0) + 1);
      return now - p.at < WEEK_MS || (nth <= LAST && now - p.at < MONTH_MS);
    })
    .slice(0, KEEP_MOST);
}

/** The posts to look for on X again, the longest unseen first: one that was deleted there comes down here. With them two that X had a moment ago, which show that it answers. */
export function checksOf(posts: readonly NewsPost[], now: number, most: number): NewsPost[] {
  const by = [...posts].sort((a, b) => a.ok - b.ok);
  const due = by.filter((p) => now - p.ok * 1000 >= DAY / 2).slice(0, most);
  return due.length ? [...due, ...by.slice(due.length).slice(-2)] : [];
}

/** The answers to those looks, sorted out. When not one post is found, that says something about the question, not about the posts. */
export function goneOf(looks: readonly { id: string; status: number }[]): { gone: Set<string>; there: Set<string> } {
  const there = new Set(looks.filter((x) => x.status === 200).map((x) => x.id));
  return { gone: new Set(there.size ? looks.filter((x) => x.status === 404 || x.status === 403).map((x) => x.id) : []), there };
}

// ---------- what the browser gets

export type NewsView = {
  /** When X was last asked. */
  at: number;
  posts: Omit<NewsPost, "ok">[];
  /** Whose they are: the name, the account as it is written, its picture ("" for none), and its subnets. */
  who: Record<string, [name: string, handle: string, pic: string, nets: number[]]>;
  /** What else is news, whether X is asked or not (Jesus, Dec 29, 2026: "I'd much rather a news flow than watchlist"):
   * Bittensor's own announcements (sources-discord.ts), and the day's big trades of every subnet (sources-trades.ts). */
  talks?: Talk[];
  big?: Big[];
  /** There is no key for X: nobody is asking it. */
  off?: true;
};
/** An announcement on Discord: its number there, when, its words, and the way to it. */
export type Talk = { id: string; at: number; text: string; url: string };
export function newsView(book: NewsBook, faces: Faces): NewsView {
  const posts = book.posts.filter((p) => faces[p.by] && book.nets[p.by]?.length).slice(0, SHOW_MOST);
  const who: NewsView["who"] = {};
  for (const { by } of posts) who[by] ??= [faces[by][1], faces[by][2], faces[by][3], book.nets[by]];
  return { at: book.at, posts: posts.map(({ id, by, at, text, links }) => ({ id, by, at, text, ...(links ? { links } : {}) })), who };
}

/** What is told in Discord's #subnet-feed: the posts of the past three hours, the oldest first. Older ones are no news there. */
const FEED_MS = 3 * 3600_000;
export const feedOf = (posts: readonly NewsPost[], now: number): NewsPost[] => posts.filter((p) => now - p.at < FEED_MS).reverse();
/** One post there: whose it is, and the way to it on X, of which Discord itself makes the words, the picture and the video. */
export const feedText = (post: Pick<NewsPost, "id" | "by">, handle: string, nets: readonly (readonly [n: number, name: string])[]): string =>
  `${nets.map(([n, name]) => `**${name.replace(/[*_~`|\\<>@]/g, "")}**${n ? ` SN${n}` : ""}`).join(", ")}\n${postUrl(handle, post.id)}`;

/** X is asked this often while a member has the news open (Jesus, Dec 30, 2026: "ideally we get the posts as they go live"):
 * its search knows a post some 12 seconds after it was made, and an answer without one costs nothing. */
export const NEWS_MS = 20_000;
/** Without X there is less to wait for: the big trades come from the chain itself. */
export const SLOW_MS = 600_000;

export const faceUrl = (pic: string): string => `https://pbs.twimg.com/profile_images/${pic.replace(/_normal(?=\.\w+$)/, "_bigger")}`;
export const accountUrl = (handle: string): string => `https://x.com/${handle}`;
export const postUrl = (handle: string, id: string): string => `https://x.com/${handle}/status/${id}`;

/** A post's words in pieces: plain ones, and the ones X makes a link of, each with where it goes. Its words are never changed. */
export function partsOf(text: string, links: Readonly<Record<string, string>> = {}): (string | [show: string, href: string])[] {
  const out: (string | [string, string])[] = [];
  let from = 0;
  for (const m of text.matchAll(/https:\/\/t\.co\/(\w{1,20})|(?<![\w@/])@(\w{1,15})(?!\w)|(?<![\w&/])#(\p{L}[\p{L}\p{N}_]{0,99})|(?<![\w$])\$([A-Za-z]{1,6})(?![\w])/gu)) {
    const [all, short, at, tag, cash] = m;
    if (m.index > from) out.push(text.slice(from, m.index));
    out.push(short ? [links[short] ?? `t.co/${short}`, all] : at ? [all, accountUrl(at)] : [all, tag ? `https://x.com/hashtag/${encodeURIComponent(tag)}` : `https://x.com/search?q=${encodeURIComponent(`$${cash}`)}`]);
    from = m.index + all.length;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}
