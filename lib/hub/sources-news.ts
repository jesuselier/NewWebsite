import "server-only";
import { asksOf, checksOf, goneOf, keepNews, newsView, queryOf, readNews, NO_NEWS, type Ask, type Faces, type NewsBook, type NewsPost, type NewsView } from "./news";
import { putReady, takeReady } from "./ready";
import { storeOpen, storeRun } from "./store";

// The teams' own posts on X (Jesus, Dec 29, 2026; news.ts), from X's search, for every member at once. X charges for each
// post it hands out and nothing for an answer without one, so the same few questions can be asked every three minutes
// while somebody has the news open (api/hub/news) and every half hour when nobody does (api/hub/whales/tick). The key is
// the one sources-posts.ts uses, X_API_TOKEN, sent from the server only; without it there is no news and no tile for it.

const SEARCH = "https://api.x.com/2/tweets/search/recent";
/** X's own page for sites that show a post: free, no key, and it does not know a post that was deleted. */
const LOOK = "https://publish.x.com/oembed";
const EACH_MS = 8_000;
const PAGES = 5;
const AT_ONCE = 3;
const LOOKS = 12;
/** Never more posts than this in one month: at half a cent each, 25 dollars. */
export const MONTH_MOST = 5_000;
export const NEWS_MS = 180_000;
const TURN = "news:turn";
const TURN_S = 170;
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

/** One question, all its pages. One bad account name makes X refuse all of them, so a refused question is asked again in halves. */
async function askX(ask: Ask, handleOf: ReadonlyMap<string, string>): Promise<Got> {
  const at = Math.floor(Date.now() / 1000);
  const out: Got = { posts: [], other: 0, old: [], read: Object.fromEntries(ask.handles.map((h) => [h, at])) };
  let next: string | null = null;
  for (let page = 0; page < PAGES; page++) {
    const q = new URLSearchParams({ query: queryOf(ask.handles), start_time: new Date(ask.from * 1000).toISOString().replace(/\.\d+/, ""), max_results: "100", "tweet.fields": "author_id,entities,note_tweet", ...(next ? { next_token: next } : {}) });
    const res = await fetch(`${SEARCH}?${q}`, { headers: { Authorization: `Bearer ${key()}`, Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(EACH_MS) });
    if (res.status === 400 && page === 0) {
      if (ask.handles.length === 1) return out;
      const half = Math.ceil(ask.handles.length / 2);
      const parts = [];
      for (const handles of [ask.handles.slice(0, half), ask.handles.slice(half)]) parts.push(await askX({ ...ask, handles }, handleOf));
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

/** Whether X still has a post: 200, 404, or 0 when it did not say. */
async function lookFor(p: NewsPost): Promise<{ id: string; status: number }> {
  try {
    const url = `${LOOK}?${new URLSearchParams({ url: `https://x.com/${p.by}/status/${p.id}`, omit_script: "1", dnt: "1" })}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4_000) });
    await res.body?.cancel();
    return { id: p.id, status: res.status };
  } catch {
    return { id: p.id, status: 0 };
  }
}

/** Asks X what is new; how many posts came (0: none, or not this time). `teams`: each subnet and its account. Never throws. */
export async function newsTick(teams: readonly (readonly [n: number, handle: string])[], until: number): Promise<number> {
  if (!newsOn() || !teams.length) return 0;
  let fresh = 0;
  try {
    const spentKey = `news:spent:${new Date().toISOString().slice(0, 7)}`;
    const [mine, spent] = await storeRun([["SET", TURN, 1, "NX", "EX", TURN_S], ["GET", spentKey]]);
    if (mine !== "OK") return 0;
    // both or neither: a store that did not answer never empties the list
    const [was, known] = await takeReady(["news", "faces"]);
    if (!known) return 0; // whose a post is comes with the accounts' own reading (sources-posts.ts), which is first
    const book = (was ? JSON.parse(was.body) : NO_NEWS) as NewsBook;
    const faces = JSON.parse(known.body) as Faces;
    const nets: NewsBook["nets"] = {};
    for (const [n, handle] of teams) (nets[handle.toLowerCase()] ??= []).push(n);
    const handles = Object.keys(nets).filter((h) => faces[h]);
    const handleOf = new Map(handles.map((h) => [faces[h][0], h]));
    const had = new Set(book.posts.map((p) => p.id));
    const read: NewsBook["read"] = Object.fromEntries(handles.flatMap((h) => (book.read[h] ? [[h, book.read[h]]] : [])));
    const more: NewsPost[] = [];
    const gone = new Set<string>();
    let answered = false;
    let other = 0;
    let left = MONTH_MOST - Number(spent ?? 0);
    if (left <= 0) console.warn("[hub] news: this month's posts are used up");
    const asks = asksOf(handles, read, Date.now());
    for (let i = 0; i < asks.length && left > 0 && Date.now() < until; i += AT_ONCE) {
      const all = await Promise.allSettled(asks.slice(i, i + AT_ONCE).map((a) => askX(a, handleOf)));
      for (const r of all) {
        if (r.status === "rejected") {
          console.warn(`[hub] news: ${(r.reason as Error)?.message}`);
          continue;
        }
        answered = true;
        more.push(...r.value.posts);
        other += r.value.other;
        for (const id of r.value.old) gone.add(id);
        Object.assign(read, r.value.read);
      }
      fresh = new Set(more.filter((p) => !had.has(p.id)).map((p) => p.id)).size;
      left = MONTH_MOST - Number(spent ?? 0) - fresh - other;
      // no credit, no right or too many questions: the next one would be told the same
      if (all.some((r) => r.status === "rejected" && r.reason instanceof Refused && r.reason.status < 500)) break;
    }
    if (fresh + other) await storeRun([["INCRBY", spentKey, fresh + other], ["EXPIRE", spentKey, 40 * 86_400]]);
    const looks = Date.now() < until ? goneOf(await Promise.all(checksOf(book.posts, Date.now(), LOOKS).map(lookFor))) : goneOf([]);
    for (const id of looks.gone) gone.add(id);
    const now = Date.now();
    // the posts just read come second: they are the newer copy of the same number
    const posts = keepNews(book.posts.map((p) => (looks.there.has(p.id) ? { ...p, ok: Math.floor(now / 1000) } : p)), more, gone, new Set(handles), now);
    const next: NewsBook = { at: answered ? now : book.at, posts, read, nets };
    await putReady([{ name: "news", at: now, body: JSON.stringify(next) }], KEEP_S);
    held = { at: now, view: newsView(next, faces) };
  } catch (e) {
    console.warn(`[hub] news: ${(e as Error)?.message}`);
  }
  return fresh;
}

/** What this server handed out last: the store is asked again after this long. */
const HOLD_MS = 45_000;
let held: { at: number; view: NewsView } | null = null;
/** The news as it is kept. `at` 0: X has not been asked yet. */
export async function getNews(): Promise<NewsView> {
  if (held && Date.now() - held.at < HOLD_MS) return held.view;
  const [news, faces] = await takeReady(["news", "faces"]);
  const view = news && faces ? newsView(JSON.parse(news.body) as NewsBook, JSON.parse(faces.body) as Faces) : (held?.view ?? { at: 0, posts: [], who: {} });
  held = { at: Date.now(), view };
  return view;
}
