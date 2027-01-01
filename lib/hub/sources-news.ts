import "server-only";
import { AGAIN_MS, asksOf, checksOf, goneOf, keepNews, netNews, newsView, queryOf, readLikes, readNews, readThere, NEWS_MS, NO_NEWS, type Ask, type Faces, type NetNews, type NewsBook, type NewsPost, type NewsView, type Talk } from "./news";
import { putReady, takeReady } from "./ready";
import { dayTick, feedGone, feedTick } from "./sources-feed";
import { NEWS_STATE as STATE, teamPosts } from "./sources-talk";
import { storeOpen, storeRun } from "./store";
import { netTalks, talksOf } from "./teamTalk";

// The teams' own posts on X (Jesus, Dec 29, 2026; news.ts), from X's search, for every member at once. X charges for each
// post it hands out and nothing for an answer without one, so the same few questions can be asked every NEWS_MS while
// somebody has the news open (api/hub/news) and every minute when nobody does (api/hub/news/tick, vercel.json). The key is
// the one sources-posts.ts uses, X_API_TOKEN, sent from the server only; without it there is no news and no tile for it.
//
// The store is a small one (500,000 commands a month), so a round without a post costs it two: whose turn it is, and
// whether another server wrote since (STATE). What was read stays in this server's memory until then.

const SEARCH = "https://api.x.com/2/tweets/search/recent";
const POSTS = "https://api.x.com/2/tweets";
/** X's own page for sites that show a post: free, no key, and it does not know a post that was deleted. */
const LOOK = "https://publish.x.com/oembed";
const EACH_MS = 8_000;
const PAGES = 5;
const AT_ONCE = 3;
const LOOKS = 12;
/** Never more posts than this in one month: at half a cent each, 25 dollars. */
export const MONTH_MOST = 5_000;
const TURN = "news:turn";
/** A little less than NEWS_MS: a browser that comes in time finds the turn free. */
const TURN_MS = NEWS_MS - 2_000;
/** After X said no to all of it, no key, credit or right, or too many questions: it is left alone for a while. */
const NO_S = 15 * 60;
// STATE has `made`: when the kept news was last written; `talk`: how often the teams' Discord was; by month, how many posts were paid for
const LOOKS_TURN = "news:looks";
const LOOKS_S = 590;
const AGAIN_TURN = "news:again";
/** The question moves on at least this often, and what is in memory is read again: the accounts can have changed. */
const OLD_MS = 10 * 60_000;
const KEEP_S = 45 * 86_400;

const key = (): string => (process.env.X_API_TOKEN ?? "").trim();
/** Whether there is a news tile at all. */
export const newsOn = (): boolean => storeOpen && !!key();

/** X said no; 400: it did not like the question itself. */
class Refused extends Error {
  status: number;
  constructor(status: number) {
    super(`X answered ${status}`);
    this.status = status;
  }
}
type Got = { posts: NewsPost[]; /** Posts it charged for that are not ours to show. */ other: number; old: string[]; /** Up to when each account's posts are known now. */ read: Record<string, number> };

/** One question, all its pages. One bad account makes X refuse all of them, so a refused question is asked again in halves. */
async function askX(ask: Ask, idOf: ReadonlyMap<string, string>, handleOf: ReadonlyMap<string, string>): Promise<Got> {
  const at = Math.floor(Date.now() / 1000);
  const out: Got = { posts: [], other: 0, old: [], read: Object.fromEntries(ask.handles.map((h) => [h, at])) };
  let next: string | null = null;
  for (let page = 0; page < PAGES; page++) {
    const q = new URLSearchParams({ query: queryOf(ask.handles.map((h) => idOf.get(h)!)), start_time: new Date(ask.from * 1000).toISOString().replace(/\.\d+/, ""), max_results: "100", "tweet.fields": "author_id,entities,note_tweet", ...(next ? { next_token: next } : {}) });
    const res = await fetch(`${SEARCH}?${q}`, { headers: { Authorization: `Bearer ${key()}`, Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(EACH_MS) });
    if (res.status === 400 && page === 0) {
      if (ask.handles.length === 1) return out;
      const half = Math.ceil(ask.handles.length / 2);
      const parts = [];
      for (const handles of [ask.handles.slice(0, half), ask.handles.slice(half)]) parts.push(await askX({ ...ask, handles }, idOf, handleOf));
      return { posts: parts.flatMap((p) => p.posts), other: parts.reduce((n, p) => n + p.other, 0), old: parts.flatMap((p) => p.old), read: Object.assign({}, ...parts.map((p) => p.read)) };
    }
    if (!res.ok) {
      if (page === 0) throw new Refused(res.status);
      // what came is paid for and kept; the same time is asked about again
      return { ...out, read: {} };
    }
    const got = readNews(await res.json(), handleOf, Date.now());
    out.posts.push(...got.posts);
    out.other += got.count - got.posts.length;
    out.old.push(...got.old);
    next = got.next;
    if (!next) break;
  }
  return out;
}

/** How often each of these posts was liked by now. X counts a post once a UTC day, so only the ones of the UTC day before are paid for again. */
async function likesOf(posts: NewsPost[]): Promise<Map<string, number>> {
  if (!posts.length) return new Map();
  const res = await fetch(`${POSTS}?${new URLSearchParams({ ids: posts.map((p) => p.id).join(","), "tweet.fields": "public_metrics" })}`, { headers: { Authorization: `Bearer ${key()}`, Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(EACH_MS) });
  if (!res.ok) throw new Refused(res.status);
  const likes = readLikes(await res.json());
  const today = Math.floor(Date.now() / 86_400_000);
  const again = posts.filter((p) => p.at < today * 86_400_000).length;
  // asked twice on one UTC day, it is paid for once, and counted once (a list that Discord did not take is made again)
  if (again) {
    const [first] = await storeRun([["SET", `news:likes:${today}`, 1, "NX", "EX", 90_000]]);
    if (first === "OK") await storeRun([["HINCRBY", STATE, month(), again]]);
  }
  return likes;
}

/** The posts X's page did not find, asked about by their numbers: that page wants the account's name, and a team can have
 * changed it. Which are there after all, and what their accounts are called now. One X no longer has costs nothing. */
async function askThere(ids: readonly string[], faces: Faces): Promise<{ there: Set<string>; faces: Faces }> {
  const res = await fetch(`${POSTS}?${new URLSearchParams({ ids: ids.join(","), expansions: "author_id", "user.fields": "profile_image_url" })}`, { headers: { Authorization: `Bearer ${key()}`, Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(EACH_MS) });
  if (!res.ok) throw new Refused(res.status);
  const got = readThere(await res.json(), Date.now(), new Map(Object.entries(faces).map(([h, f]) => [f[0], h])));
  if (got.there.size) await storeRun([["HINCRBY", STATE, month(), got.there.size]]);
  return got;
}

/** Whether X's page still has a post: 200, 404, or 0 when it did not say. */
async function lookFor(p: NewsPost, handle: string): Promise<{ id: string; status: number }> {
  try {
    const url = `${LOOK}?${new URLSearchParams({ url: `https://x.com/${handle}/status/${p.id}`, omit_script: "1", dnt: "1" })}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4_000) });
    await res.body?.cancel();
    return { id: p.id, status: res.status };
  } catch {
    return { id: p.id, status: 0 };
  }
}

type Kept = { made: string; got: number; book: NewsBook; faces: Faces | null; view: NewsView };
/** The news as this server read or wrote it last. */
let kept: Kept | null = null;
/** When the store last said whether that is still so, and when this server last wanted to ask X. */
let sure = 0;
let tried = 0;
let looked = 0;
/** When the whole day was asked for last, as far as this server knows. */
let again = 0;
const NOTHING: NewsView = { at: 0, posts: [], who: {} };

const keep = (made: string, book: NewsBook, faces: Faces | null): Kept => (kept = { made, got: Date.now(), book, faces, view: faces ? newsView(book, faces) : NOTHING });
/** Reads it again when another server wrote since; both or neither, so a store that did not answer never empties the list. */
async function current(made: string): Promise<Kept | null> {
  sure = Date.now();
  if (kept?.faces && kept.made === made && sure - kept.got < OLD_MS) return kept;
  const [news, faces] = await takeReady(["news", "faces"]);
  if (!faces) return kept?.faces ? kept : null; // whose a post is comes with the accounts' own reading (sources-posts.ts), which is first
  return keep(made, news ? (JSON.parse(news.body) as NewsBook) : NO_NEWS, JSON.parse(faces.body) as Faces);
}
async function write(book: NewsBook, faces: Faces): Promise<void> {
  const now = Date.now();
  await putReady([{ name: "news", at: now, body: JSON.stringify(book) }], KEEP_S);
  await storeRun([["HSET", STATE, "made", now]]);
  keep(String(now), book, faces);
}
const month = (): string => new Date().toISOString().slice(0, 7);

/** Whether X can be asked again, as far as this server knows. */
export const newsDue = (): boolean => newsOn() && Date.now() - tried >= TURN_MS;

/** Asks X what is new, and tells Discord; how many posts came (0: none, or not this time). `teams`: each subnet, its account (the name we file it under and its number) and its name. Never throws. */
export async function newsTick(teams: readonly (readonly [n: number, handle: string, id: string, name?: string])[], until: number): Promise<number> {
  if (!newsOn() || !teams.length) return 0;
  tried = Date.now();
  let fresh = 0;
  try {
    const [mine, state] = await storeRun([["SET", TURN, 1, "NX", "PX", TURN_MS], ["HMGET", STATE, "made", month()]]);
    const [made, spent] = state as [string | null, string | null];
    const was = await current(made ?? "");
    if (mine !== "OK" || !was?.faces) return 0;
    const { book, faces } = was;
    const nets: NewsBook["nets"] = {};
    for (const [n, handle] of teams) (nets[handle.toLowerCase()] ??= []).push(n);
    const handles = Object.keys(nets).filter((h) => faces[h]);
    const idOf = new Map(teams.map(([, handle, id]) => [handle.toLowerCase(), id]));
    const handleOf = new Map(handles.map((h) => [idOf.get(h)!, h]));
    const had = new Set(book.posts.map((p) => p.id));
    const read: NewsBook["read"] = Object.fromEntries(handles.flatMap((h) => (book.read[h] ? [[h, book.read[h]]] : [])));
    const more: NewsPost[] = [];
    const gone = new Set<string>();
    let answered = false;
    let other = 0;
    let left = MONTH_MOST - Number(spent ?? 0);
    if (left <= 0) console.warn("[hub] news: this month's posts are used up");
    const whole = Date.now() - again >= AGAIN_MS && (await storeRun([["SET", AGAIN_TURN, 1, "NX", "PX", AGAIN_MS - 10_000]]))[0] === "OK";
    if (Date.now() - again >= AGAIN_MS) again = Date.now();
    const asks = asksOf(handles, read, Date.now(), idOf, whole);
    for (let i = 0; i < asks.length && left > 0 && Date.now() < until; i += AT_ONCE) {
      const all = await Promise.allSettled(asks.slice(i, i + AT_ONCE).map((a) => askX(a, idOf, handleOf)));
      for (const r of all) {
        if (r.status === "rejected") {
          console.warn(`[hub] news: ${(r.reason as Error)?.message}`);
          continue;
        }
        answered = true;
        more.push(...r.value.posts);
        // what isn't ours to show was counted when it first came: the day's second look is free
        if (!whole) other += r.value.other;
        for (const id of r.value.old) gone.add(id);
        Object.assign(read, r.value.read);
      }
      fresh = new Set(more.filter((p) => !had.has(p.id)).map((p) => p.id)).size;
      left = MONTH_MOST - Number(spent ?? 0) - fresh - other;
      // no credit, no right or too many questions: the next one would be told the same
      if (all.some((r) => r.status === "rejected" && r.reason instanceof Refused && r.reason.status < 500)) {
        await storeRun([["EXPIRE", TURN, NO_S]]);
        break;
      }
    }
    if (fresh + other) await storeRun([["HINCRBY", STATE, month(), fresh + other]]);
    const now = Date.now();
    // the posts just read come second: they are the newer copy of the same number
    const posts = keepNews(book.posts, more, gone, new Set(handles), now);
    const next: NewsBook = { at: answered ? now : book.at, posts, read, nets };
    const changed = fresh > 0 || posts.length !== book.posts.length || [...gone].some((id) => had.has(id)) || JSON.stringify(nets) !== JSON.stringify(book.nets);
    if (changed || (answered && now - book.at >= OLD_MS)) await write(next, faces);
    // nothing new: this server alone remembers up to when it asked
    else if (kept) kept = { ...kept, book: { ...kept.book, read } };
    if (kept?.faces) {
      const names = new Map(teams.map(([n, , , name]) => [n, name ?? `Subnet ${n}`]));
      await feedGone([...gone].filter((id) => had.has(id)));
      await feedTick(kept.book, kept.faces, names);
      if (left > 0) await dayTick(kept.book, kept.faces, names, likesOf);
    }
  } catch (e) {
    console.warn(`[hub] news: ${(e as Error)?.message}`);
  }
  return fresh;
}

/** Looks whether X still has the posts it was not seen to have for half a day, a few at a time; how many it no longer has. Never throws. */
export async function newsLooks(): Promise<number> {
  if (!newsOn() || Date.now() - looked < LOOKS_S * 1000) return 0;
  looked = Date.now();
  try {
    const [mine, state] = await storeRun([["SET", LOOKS_TURN, 1, "NX", "EX", LOOKS_S], ["HMGET", STATE, "made"]]);
    const was = await current((state as [string | null])[0] ?? "");
    if (mine !== "OK" || !was?.faces) return 0;
    const due = checksOf(was.book.posts, Date.now(), LOOKS);
    if (!due.length) return 0;
    const known = was.faces;
    const { gone, there } = goneOf(await Promise.all(due.map((p) => lookFor(p, known[p.by]?.[2] ?? p.by))));
    const asked = gone.size ? await askThere([...gone], known).catch(() => null) : null;
    // X did not say: they stay, and are looked for again
    if (!asked) gone.clear();
    for (const id of asked?.there ?? []) if (gone.delete(id)) there.add(id);
    // what came meanwhile stays
    const book = (kept ?? was).book;
    const faces = { ...(kept?.faces ?? known), ...asked?.faces };
    if (asked?.there.size) await putReady([{ name: "faces", at: Date.now(), body: JSON.stringify(faces) }], KEEP_S);
    const now = Math.floor(Date.now() / 1000);
    await write({ ...book, posts: book.posts.filter((p) => !gone.has(p.id)).map((p) => (there.has(p.id) ? { ...p, ok: now } : p)) }, faces);
    await feedGone([...gone]);
    return gone.size;
  } catch (e) {
    console.warn(`[hub] news: ${(e as Error)?.message}`);
    return 0;
  }
}

/** What is in memory is taken at its word for this long. */
const HOLD_MS = 10_000;
/** The news as it is kept, with what the teams wrote on Discord; null when the store did not say, which is not the same as
 * none. A server that just woke up said "none" then, and it took the list off a member's screen (Jesus, Jan 1, 2027:
 * "randomly showed me new subnets on news instead of the news"). `at` 0: there is no key for X. */
export async function getNews(): Promise<NewsView | null> {
  const now = await latest();
  if (newsOn() && !now?.faces) return null;
  return { ...(now?.view ?? NOTHING), talks: await talksNow(now) };
}
/** The last posts of one subnet's own account, and its team's on Discord; null when the store did not say, which is not the same as none. */
export async function getNetNews(n: number): Promise<NetNews | null> {
  const now = await latest();
  return now?.faces ? { ...netNews(now.book, now.faces, n), talks: netTalks(await talksNow(now), n) } : null;
}
/** That count, as the store said it last. */
let talk = "";
const talksNow = async (now: Kept | null): Promise<Talk[]> => talksOf(await teamPosts(talk), now?.book.posts ?? [], Date.now());
/** Who comes while the store is being asked waits for the same answer. */
let asking: Promise<void> | null = null;
async function latest(): Promise<Kept | null> {
  if (storeOpen && Date.now() - sure >= HOLD_MS)
    asking ??= storeRun([["HMGET", STATE, "made", "talk"]])
      .then(async ([got]) => {
        const [made, wrote] = got as [string | null, string | null];
        talk = String(wrote ?? "");
        await current(String(made ?? ""));
      })
      .catch(() => {})
      .finally(() => (asking = null));
  await asking;
  return kept;
}
