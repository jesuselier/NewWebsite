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

/** A post: its number on X, whose (the name we file the account under: subnetX.ts), when (ms), its words, and what the short links in them say. `ok`: when X was last known to still have it, in seconds. */
export type NewsPost = { id: string; by: string; at: number; text: string; links?: Record<string, string>; ok: number };
/** An account as X shows it: its own number, name, name as it writes it, picture (the end of its address, "" for none), and when that was read, in seconds. */
export type Face = [id: string, name: string, handle: string, pic: string, read: number];
/** By account, in small letters, as we file it: the name in its face is the one it has now. */
export type Faces = Record<string, Face>;
/** `read`: up to when each account's posts are known, in seconds. `nets`: whose accounts they are. */
export type NewsBook = { at: number; posts: NewsPost[]; read: Record<string, number>; nets: Record<string, number[]> };
export const NO_NEWS: NewsBook = { at: 0, posts: [], read: {}, nets: {} };

// ---------- the question

export type Ask = { handles: string[]; /** From when, in seconds. */ from: number };
/** Accounts by X's own number: one that got another name is still found (Jesus, Dec 31, 2026: "make sure x accounts are correctly reporting"). */
export const queryOf = (ids: readonly string[]): string => `(${ids.map((id) => `from:${id}`).join(" OR ")}) -is:reply -is:retweet`;

/** Once an hour the whole day is asked for again: a post that X's search came to know late is found then. X charges for a post once a UTC day, so that costs nothing. */
export const AGAIN_MS = 3600_000;
const dayStart = (now: number): number => Math.floor(now / DAY) * (DAY / 1000);

/** The fewest questions that cover every account; one that was read up to another time has a question of its own, so nobody's
 * posts are paid for twice. `idOf`: each account's number; `again`: the day once more. */
export function asksOf(handles: readonly string[], read: Readonly<Record<string, number>>, now: number, idOf: ReadonlyMap<string, string>, again = false): Ask[] {
  const first = Math.floor((now - FIRST_MS) / 1000);
  const by = new Map<number, string[]>();
  for (const h of [...new Set(handles)].sort()) {
    const next = (read[h] ?? 0) - OVERLAP_S;
    const from = Math.max(first, again ? Math.min(next, dayStart(now)) : next);
    by.set(from, [...(by.get(from) ?? []), h]);
  }
  const out: Ask[] = [];
  const ask = (part: readonly string[]): string => queryOf(part.map((h) => idOf.get(h) ?? h));
  for (const [from, all] of by) {
    let part: string[] = [];
    for (const h of all) {
      if (part.length && ask([...part, h]).length > ASK_MOST) {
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
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), TEXT_MOST - 100)).replace(/[\uD800-\uDBFF]$/, "").trimEnd()}\u2026`;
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
export function readFaces(json: unknown, now: number, keyOf: ReadonlyMap<string, string>): Faces {
  const { data } = (json ?? {}) as { data?: unknown };
  const out: Faces = {};
  for (const u of (Array.isArray(data) ? data : []) as Record<string, unknown>[]) {
    const key = keyOf.get(String(u?.id));
    if (!key || typeof u.username !== "string" || typeof u.id !== "string" || !/^\w{1,15}$/.test(u.username)) continue;
    const pic = typeof u.profile_image_url === "string" ? (/\/profile_images\/(\d{1,25}\/[\w-]{1,60}\.(?:jpe?g|png|webp|gif))$/i.exec(u.profile_image_url)?.[1] ?? "") : "";
    out[key] = [u.id, typeof u.name === "string" && u.name.trim() ? plain(u.name).trim().slice(0, 60) : u.username, u.username, pic, Math.floor(now / 1000)];
  }
  return out;
}

/** The accounts that have another name by now than the one they are filed under. */
export const renamedIn = (faces: Faces): Record<string, string> => Object.fromEntries(Object.entries(faces).flatMap(([key, f]) => (f[2].toLowerCase() === key ? [] : [[key, f[2]]])));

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

/** X's answer about posts by their numbers: the ones it has, however their account is called by now, and their accounts. Throws when it is not such an answer. */
export function readThere(json: unknown, now: number, keyOf: ReadonlyMap<string, string>): { there: Set<string>; faces: Faces } {
  const { data, errors, includes } = (json ?? {}) as { data?: unknown; errors?: unknown; includes?: { users?: unknown } };
  if (!Array.isArray(data) && !Array.isArray(errors)) throw new Error("news: not a list of posts");
  return { there: new Set((Array.isArray(data) ? data : []).map((p: { id?: unknown }) => String(p?.id))), faces: readFaces({ data: includes?.users }, now, keyOf) };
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
   * Bittensor's own announcements (sources-discord.ts), what the teams write on its Discord (sources-talk.ts), and the
   * day's big trades of every subnet (sources-trades.ts). */
  talks?: Talk[];
  big?: Big[];
  /** There is no key for X: nobody is asking it. */
  off?: true;
};
/** A post on Discord: its number there, when, its words, and the way to it. `n`: the subnet whose team wrote it; none: an announcement of Bittensor's. */
export type Talk = { id: string; at: number; text: string; url: string; n?: number };
export function newsView(book: NewsBook, faces: Faces): NewsView {
  const posts = book.posts.filter((p) => faces[p.by] && book.nets[p.by]?.length).slice(0, SHOW_MOST);
  const who: NewsView["who"] = {};
  for (const { by } of posts) who[by] ??= [faces[by][1], faces[by][2], faces[by][3], book.nets[by]];
  return { at: book.at, posts: posts.map(({ id, by, at, text, links }) => ({ id, by, at, text, ...(links ? { links } : {}) })), who };
}

/** One subnet's own news, for its page (Jesus, Dec 30, 2026: "the latest news for each subnet should be on its subnet page"). */
export type NetNews = { /** Its account as it is written; "" when it has none that posted. */ handle: string; posts: Omit<NewsPost, "ok" | "by">[]; /** What its team wrote on Discord. */ talks?: Talk[] };
const NET_MOST = 3;
export function netNews(book: NewsBook, faces: Faces, n: number): NetNews {
  const posts = book.posts.filter((p) => faces[p.by] && book.nets[p.by]?.includes(n)).slice(0, NET_MOST);
  return { handle: posts.length ? faces[posts[0].by][2] : "", posts: posts.map(({ id, at, text, links }) => ({ id, at, text, ...(links ? { links } : {}) })) };
}

/** Both in one list for the page, the newest first. */
export const PAGE_MOST = 4;
export const pageNews = ({ posts, talks = [] }: NetNews): (NetNews["posts"][number] | Talk)[] => [...posts, ...talks].sort((a, b) => b.at - a.at).slice(0, PAGE_MOST);

// ---------- what is told in Discord (sources-feed.ts)

/** In #subnet-feed: what was not told yet, the oldest first, so the newest is the one at the bottom, where Discord opens.
 * Older than this is no news there (Jesus, Dec 30, 2026: "only put new ones"); it is long enough for a night in which
 * nobody had the site open and GitHub's clock came late. */
const FEED_MS = 12 * 3600_000;
export const feedOf = (posts: readonly NewsPost[], now: number): NewsPost[] => posts.filter((p) => now - p.at < FEED_MS).reverse();

export type Nets = readonly (readonly [n: number, name: string])[];
/** A message for Discord: words, or a card (its `embed`). */
export type Card = { author?: { name: string; url?: string; icon_url?: string }; title?: string; description?: string; fields?: { name: string; value: string }[]; timestamp?: string };
export type Told = { content: string } | { embeds: [Card] };

/** Words as Discord shows them: none of their signs makes them bold, a quote, a heading or a mention. */
const calm = (s: string): string => s.replace(/[\\*_~`|[\]<>]/g, "\\$&").replace(/^(?=#{1,3} |-# )/gm, "\\");
/** Never through the middle of an emoji: Discord takes no half ones. */
const cutTo = (s: string, most: number): string => (s.length <= most ? s : `${s.slice(0, Math.max(s.lastIndexOf(" ", most - 1), most - 60)).replace(/[\uD800-\uDBFF]$/, "").trimEnd()}\u2026`);
const tag = (nets: Nets, bold: (s: string) => string): string => nets.map(([n, name]) => `${bold(name)}${n ? ` SN${n}` : ""}`).join(", ");
/** A post's words, its links by where they go; the address of its own picture or video stays out, as it does on X. */
function wordsOf(post: Pick<NewsPost, "text" | "links">, most: number, link: boolean): string {
  const text = cutTo(post.text.replace(/https:\/\/t\.co\/(\w{1,20})/g, (all, id: string) => (/^pic\.(?:x|twitter)\.com\//.test(post.links?.[id] ?? "") ? "" : all)).trim(), most);
  return partsOf(text, post.links)
    .map((p) => (typeof p === "string" ? calm(p) : /^https:\/\/t\.co\//.test(p[1]) ? (link ? `[${calm(p[0])}](${p[1]})` : calm(p[0])) : calm(p[0])))
    .join("");
}
/** One post in #subnet-feed: whose it is, what it says and the way to it on X (Jesus, Dec 30, 2026: "I don't actually see the
 * post at glance though just the link"). `plain`: in words alone, for a channel where the bot may not make cards. */
export function feedText(post: Pick<NewsPost, "id" | "by" | "at" | "text" | "links">, face: Face | undefined, nets: Nets, plain = false): Told {
  const url = postUrl(face?.[2] ?? post.by, post.id);
  const words = wordsOf(post, 700, true);
  if (plain) return { content: `${tag(nets, (s) => `**${calm(s)}**`)} [Open on X](<${url}>)\n${words.replace(/\]\((https:[^)]+)\)/g, "](<$1>)").replace(/^/gm, "> ")}` };
  const name = tag(nets, (s) => s);
  return { embeds: [{ author: { name: name.slice(0, 250), url, ...(face?.[3] ? { icon_url: faceUrl(face[3]) } : {}) }, description: `${words}\n\n[Open on X](${url})`.trim(), timestamp: new Date(post.at).toISOString() }] };
}

// The day's most liked posts, in #bittensor-feed ("maybe on bittensor feed you can put a daily summary of the top ones of the day")
const DAY_TOP = 5;
/** From this hour of the day on in New York. X counts a post once a UTC day, and here the day in UTC is still the same. */
const DAY_HOUR = 18;
/** Until this hour of the next day it can still be told, when nobody was there in the evening. */
const LATE_HOUR = 12;
/** The day in New York whose top posts are due, "2026-12-30", and up to when its posts count; null when none is. */
export function dayDue(now: number): { day: string; until: number } | null {
  const inNewYork = (t: number): string[] => new Date(t).toLocaleString("sv-SE", { timeZone: "America/New_York" }).split(" ");
  const [day, clock] = inNewYork(now);
  const [h, min] = clock.split(":").map(Number);
  // from six to six however late it is told, so a post is in one day's list and never in two
  const until = now - (((h + 24 - DAY_HOUR) % 24) * 60 + min) * 60_000;
  if (h >= DAY_HOUR) return { day, until };
  return h < LATE_HOUR ? { day: inNewYork(until)[0], until } : null;
}
/** That day's posts, the ones to ask X about: a hundred at most, as many as it takes at once. */
export const dayPosts = (posts: readonly NewsPost[], until: number): NewsPost[] => posts.filter((p) => p.at <= until && until - p.at < DAY).slice(0, 100);
/** How often each post was liked, from X's answer. Throws when it is not such an answer. */
export function readLikes(json: unknown): Map<string, number> {
  const { data } = (json ?? {}) as { data?: unknown };
  if (!Array.isArray(data)) throw new Error("news: not a list of posts");
  return new Map((data as { id?: unknown; public_metrics?: { like_count?: unknown } }[]).flatMap((p) => (typeof p?.id === "string" && typeof p.public_metrics?.like_count === "number" ? [[p.id, p.public_metrics.like_count] as const] : [])));
}
/** The most liked, the first first, one of each team; fewer than three are no list. */
export function dayTop(posts: readonly NewsPost[], likes: ReadonlyMap<string, number>): { post: NewsPost; likes: number }[] {
  const seen = new Set<string>();
  const top = posts
    .map((post) => ({ post, likes: likes.get(post.id) ?? 0 }))
    .filter((x) => x.likes > 0)
    .sort((a, b) => b.likes - a.likes || b.post.at - a.post.at)
    .filter((x) => !seen.has(x.post.by) && seen.add(x.post.by))
    .slice(0, DAY_TOP);
  return top.length >= 3 ? top : [];
}
export function dayText(top: readonly { post: NewsPost; likes: number }[], day: string, faces: Faces, netsOf: (by: string) => Nets, plain = false): Told {
  const title = `Top subnet posts, ${new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
  const rows = top.map(({ post, likes }, i) => ({
    name: `${i + 1}. ${tag(netsOf(post.by), plain ? calm : (s) => s)}`.slice(0, 250),
    words: wordsOf({ ...post, text: post.text.replace(/\s+/g, " ") }, 160, false),
    likes: `${likes.toLocaleString("en-US")} like${likes === 1 ? "" : "s"} on X`,
    url: postUrl(faces[post.by]?.[2] ?? post.by, post.id),
  }));
  if (plain) return { content: `**${title}**\n${rows.map((r) => `**${r.name}** [${r.likes}](<${r.url}>)\n> ${r.words}`).join("\n")}` };
  return { embeds: [{ title, fields: rows.map((r) => ({ name: r.name, value: `${r.words}\n[${r.likes}](${r.url})` })) }] };
}

/** X is asked this often while a member has the news open (Jesus, Dec 30, 2026: "ideally we get the posts as they go live"):
 * its search knows a post some 12 seconds after it was made, and an answer without one costs nothing. Every 20 seconds until
 * the clock came to ask each minute too: the store takes 500,000 commands a month, and each question is two. */
export const NEWS_MS = 30_000;
/** Without X there is less to wait for: the big trades come from the chain itself. */
export const SLOW_MS = 600_000;

export const faceUrl = (pic: string): string => `https://pbs.twimg.com/profile_images/${pic.replace(/_normal(?=\.\w+$)/, "_bigger")}`;
export const accountUrl = (handle: string): string => `https://x.com/${handle}`;
export const postUrl = (handle: string, id: string): string => `https://x.com/${handle}/status/${id}`;

const LINKS = /https:\/\/t\.co\/(\w{1,20})|@(\w{1,15})(?!\w)|#(\p{L}[\p{L}\p{N}_]{0,99})|\$([A-Za-z]{1,6})(?!\w)/gu;
/** What makes each of these no link when it stands right before it. Not in the pattern itself: an iPhone before iOS 16.4 cannot read a file with (?<! in it. */
const BEFORE: Readonly<Record<string, RegExp>> = { "@": /[\w@/]/, "#": /[\w&/]/, $: /[\w$]/ };

/** A post's words in pieces: plain ones, and the ones X makes a link of, each with where it goes. Its words are never changed. */
export function partsOf(text: string, links: Readonly<Record<string, string>> = {}): (string | [show: string, href: string])[] {
  const out: (string | [string, string])[] = [];
  let from = 0;
  LINKS.lastIndex = 0;
  for (let m; (m = LINKS.exec(text)); ) {
    const [all, short, at, tag, cash] = m;
    if (BEFORE[all[0]]?.test(text[m.index - 1] ?? " ")) {
      LINKS.lastIndex = m.index + 1;
      continue;
    }
    if (m.index > from) out.push(text.slice(from, m.index));
    out.push(short ? [links[short] ?? `t.co/${short}`, all] : at ? [all, accountUrl(at)] : [all, tag ? `https://x.com/hashtag/${encodeURIComponent(tag)}` : `https://x.com/search?q=${encodeURIComponent(`$${cash}`)}`]);
    from = m.index + all.length;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}
