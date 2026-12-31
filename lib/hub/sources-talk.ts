import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { SWARM_ORIGIN } from "../swarm";
import { putReady, sureReady } from "./ready";
import { BUSY_FROM, type Writers } from "./social";
import { storeOpen, storeRun } from "./store";
import { goneFrom, keepTalk, readBatch, readNets, readPage, readWriters, type TeamPost } from "./teamTalk";

// What the teams write on Bittensor's Discord (teamTalk.ts), from Ditto (Jesus, Dec 30, 2026: "ditto just sent me this to
// add bittensor discord webhook to your site"). Two ways, both from server to server, so a member's browser never hears of it:
//
// - Ditto calls api/hub/news/discord when an owner wrote something (hear). The live site asks for that itself, once, and
//   looks after it (keepHook); each call is signed with a secret that only the two of them have.
// - A few channels at a time are read as well (talkTick, by the news' clock): all of them at the start, one again when Ditto
//   says it missed something, and each once a day, which is how a message that was deleted there goes here too.
//
// And once a day it is counted how many people wrote in each channel in the past week (countWriters), for the social score
// (social.ts): the number is kept, and nobody's name, number or words.
//
// The key is DITTO_API_KEY, a server variable. Their package is not used: this is all of it that is needed.

const API = "https://router.heyditto.ai/v1/bittensor/discord";
const HOOK = `${SWARM_ORIGIN}/swarm/api/hub/news/discord`;
/** By message, each on its own, so two calls at once take nothing from each other. */
const POSTS = "talk:posts";
/** `hook`: the call we asked for, and its secret. `nets`: who has a channel. `r64`: when subnet 64's was read. */
const STATE = "talk:state";
const TURN = "talk:turn";
/** The news' own state, where `talk` counts how often messages were written: read with the rest of it, in one command (sources-news.ts). */
export const NEWS_STATE = "news:state";

const EACH_MS = 600_000;
const AT_ONCE = 3;
const ROUND = 12;
const PAGE = 25;
/** Channels counted in a round, at the least; more of them while there is little else to read. */
const COUNT = 4;
const FULL = 100;
/** How far back a very busy channel is read: more pages would not change what is said of it. */
const PAGES = 3;
const COUNTS_KEEP_S = 10 * 86_400;
const DAY = 86_400_000;
const HOUR = 3600_000;
const WAIT_MS = 10_000;
/** A call older than this is not taken again, whoever sends it. */
const LATE_S = 300;
/** Its longest call that is read. */
export const BODY_MOST = 1_000_000;

const key = (): string => (process.env.DITTO_API_KEY ?? "").trim();
export const talkOn = (): boolean => storeOpen && !!key();

let state = "waiting";
/** For whoever looks after the site: no key, not asked yet, on, or what Ditto said last. */
export const talkState = (): string => (talkOn() ? state : "off");

class Refused extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(`Ditto answered ${status} ${code}`);
    this.status = status;
    this.code = code;
  }
}
async function ask(path: string, method = "GET", body?: unknown): Promise<unknown> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${key()}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    redirect: "error",
    signal: AbortSignal.timeout(WAIT_MS),
  });
  const got = (await res.json().catch(() => null)) as { error?: { code?: unknown } | string } | null;
  if (res.ok) return got;
  const code = typeof got?.error === "string" ? got.error : got?.error?.code;
  throw new Refused(res.status, typeof code === "string" && /^[\w.-]{1,60}$/.test(code) ? code : "error");
}

// ---------- the call from Ditto

type Hook = { id: string; secret: string; /** When it was last seen to be there. */ at: number };
let hook: Hook | null = null;
let hookRead = 0;
let hookAsk: Promise<Hook | null> | null = null;
async function hookNow(again: boolean): Promise<Hook | null> {
  // two calls at once wait for the same answer: the second one was told no
  if (hookAsk) return hookAsk;
  // a wrong signature sends nobody to the store more than once a minute
  if ((hook && !again) || Date.now() - hookRead < 60_000) return hook;
  hookAsk = storeRun([["HGET", STATE, "hook"]])
    .then(([got]) => {
      hookRead = Date.now();
      return (hook = typeof got === "string" ? (JSON.parse(got) as Hook) : null);
    })
    .finally(() => (hookAsk = null));
  return hookAsk;
}

/** Signed by who has the secret, a moment ago. */
export function signedBy(secret: string, stamp: string, sign: string, raw: string, now: number): boolean {
  if (!/^\d{10}$/.test(stamp) || !/^sha256=[0-9a-f]{64}$/i.test(sign) || Math.abs(now / 1000 - Number(stamp)) > LATE_S) return false;
  return timingSafeEqual(createHmac("sha256", secret).update(`${stamp}.${raw}`).digest(), Buffer.from(sign.slice(7), "hex"));
}

/** Takes what Ditto sent. "no": it is not from them. Throws when the store or the message itself is no good, and then they send it again. */
export async function hear(headers: Headers, raw: string): Promise<"taken" | "no"> {
  const [stamp, sign] = [headers.get("X-Ditto-Timestamp") ?? "", headers.get("X-Ditto-Signature-256") ?? ""];
  if (!talkOn() || !stamp || !sign) return "no";
  const now = Date.now();
  const by = (h: Hook | null) => !!h && signedBy(h.secret, stamp, sign, raw, now);
  // another server may have asked for a new call since
  if (!by(await hookNow(false)) && !by(await hookNow(true))) return "no";
  const got = readBatch(JSON.parse(raw), now);
  if (!got) return "taken";
  const news = new Set(got.posts.map((p) => p.id));
  await write(got.posts, got.ids.filter((id) => !news.has(id)), got.gap ? { [`r${got.n}`]: 0 } : {});
  return "taken";
}

/** `off`: what is not, or no longer, news. */
async function write(posts: readonly TeamPost[], off: readonly string[], more: Record<string, string | number> = {}): Promise<void> {
  const rest = Object.entries(more).flat();
  const run: (string | number)[][] = [];
  if (posts.length) run.push(["HSET", POSTS, ...posts.flatMap((p) => [p.id, JSON.stringify(p)])]);
  if (off.length) run.push(["HDEL", POSTS, ...off]);
  if (posts.length || off.length) run.push(["HINCRBY", NEWS_STATE, "talk", 1]);
  if (rest.length) run.push(["HSET", STATE, ...rest]);
  if (run.length) await storeRun(run);
}

/** Sees to it that Ditto calls the live site: asks once, looks every hour, and asks again when it is gone or was stopped. */
async function keepHook(was: Hook | null): Promise<void> {
  const now = Date.now();
  if (was && now - was.at < HOUR) return;
  if (was) {
    const there = (await ask(`/webhooks/${encodeURIComponent(was.id)}`).catch((e: unknown) => {
      if (e instanceof Refused && e.status === 404) return null;
      throw e;
    })) as { enabled?: unknown } | null;
    if (there) {
      if (there.enabled === false) await ask(`/webhooks/${encodeURIComponent(was.id)}`, "PATCH", { enabled: true });
      hook = { ...was, at: now };
      await storeRun([["HSET", STATE, "hook", JSON.stringify(hook)]]);
      return;
    }
  }
  // one of ours whose secret is not here can't be checked: the new one takes its place
  const { webhooks } = ((await ask("/webhooks")) ?? {}) as { webhooks?: { id?: unknown; url?: unknown }[] };
  for (const w of Array.isArray(webhooks) ? webhooks : []) if (w?.url === HOOK && typeof w.id === "string") await ask(`/webhooks/${encodeURIComponent(w.id)}`, "DELETE");
  const made = (await ask("/webhooks", "POST", { url: HOOK, label: "Swarm news", all_subnets: true, owners_only: true })) as { id?: unknown; secret?: unknown } | null;
  if (typeof made?.id !== "string" || typeof made.secret !== "string" || !made.secret) throw new Error("Ditto gave no secret");
  hook = { id: made.id, secret: made.secret, at: now };
  await storeRun([["HSET", STATE, "hook", JSON.stringify(hook)]]);
}

// ---------- reading the channels

let next = 0;
/** One round, now and then; how many new messages it found. Never throws. */
export async function talkTick(until: number): Promise<number> {
  const began = Date.now();
  if (!talkOn() || began < next) return 0;
  next = began + EACH_MS;
  let fresh = 0;
  try {
    const [mine, flat] = await storeRun([["SET", TURN, 1, "NX", "PX", EACH_MS - 20_000], ["HGETALL", STATE]]);
    if (mine !== "OK") return 0;
    const all = Array.isArray(flat) ? (flat as string[]) : [];
    const has = new Map(all.flatMap((k, i): [string, string][] => (i % 2 ? [] : [[k, all[i + 1]]])));
    const list = JSON.parse(has.get("nets") ?? "null") as { at: number; all: number[] } | null;
    let nets = list?.all ?? [];
    if (!list || began - list.at > DAY) {
      nets = readNets(await ask("/channels?category=subnet&limit=200"));
      await storeRun([["HSET", STATE, "nets", JSON.stringify({ at: began, all: nets })]]);
    }
    // only the live site has an address they can reach
    if (process.env.VERCEL_ENV === "production") await keepHook(JSON.parse(has.get("hook") ?? "null") as Hook | null);
    const read = (n: number): number => Number(has.get(`r${n}`) ?? 0);
    const due = nets.filter((n) => began - read(n) > DAY).sort((a, b) => read(a) - read(b)).slice(0, ROUND);
    if (due.length) {
      const kept = await readAll();
      const had = new Map(kept.map((p) => [p.id, JSON.stringify(p)]));
      const found: TeamPost[] = [];
      const gone = new Set<string>();
      const marks: Record<string, number> = {};
      let bad: unknown = null;
      for (let i = 0; i < due.length && !bad && Date.now() < until; i += AT_ONCE) {
        const part = due.slice(i, i + AT_ONCE);
        const pages = await Promise.allSettled(part.map(async (n) => readPage(await ask(`/messages?netuid=${n}&owners_only=true&limit=${PAGE}`), n, began)));
        pages.forEach((r, j) => {
          const n = part[j];
          // a channel they can't open is one to try again tomorrow; anything else stops the round
          if (r.status === "rejected") return r.reason instanceof Refused && (r.reason.status === 403 || r.reason.status === 404) ? void (marks[`r${n}`] = began) : void (bad = r.reason);
          marks[`r${n}`] = began;
          found.push(...r.value.posts);
          for (const id of goneFrom(kept, n, r.value)) gone.add(id);
        });
      }
      const stay = keepTalk([...kept, ...found].filter((p) => !gone.has(p.id)), began);
      const ids = new Set(stay.map((p) => p.id));
      fresh = stay.filter((p) => !had.has(p.id)).length;
      await write(stay.filter((p) => had.get(p.id) !== JSON.stringify(p)), kept.filter((p) => !ids.has(p.id)).map((p) => p.id), marks);
      if (bad) throw bad;
    }
    state = `on, ${await countWriters(nets, began, until, Math.max(COUNT, ROUND - due.length))} counted`;
  } catch (e) {
    state = e instanceof Refused ? e.code : "error";
    console.warn(`[hub] talk: ${(e as Error)?.message}`);
  }
  return fresh;
}

/** How many people wrote in each channel in the past week, one channel after the other and each once a day; how many are known now. */
async function countWriters(nets: readonly number[], now: number, until: number, most: number): Promise<number> {
  const [had] = await sureReady(["writers"]);
  const book = (had ? JSON.parse(had.body) : {}) as Writers;
  const seen = (n: number): number => (book[n]?.[1] ?? 0) * 1000;
  const due = nets.filter((n) => now - seen(n) > DAY).sort((a, b) => seen(a) - seen(b)).slice(0, most);
  const next: Writers = Object.fromEntries(nets.flatMap((n) => (book[n] ? [[n, book[n]]] : [])));
  let bad: unknown = null;
  let read = 0;
  for (const n of due) {
    if (Date.now() >= until) break;
    try {
      const who = new Set<string>();
      let before: string | null = null;
      for (let i = 0; i < PAGES && who.size < BUSY_FROM; i++) {
        const page = readWriters(await ask(`/messages?netuid=${n}&limit=${FULL}${before ? `&before=${before}` : ""}`), now, FULL);
        for (const id of page.ids) who.add(id);
        if (!(before = page.before)) break;
      }
      next[n] = [who.size, Math.floor(now / 1000)];
    } catch (e) {
      // a channel they can't open is one to try again tomorrow; anything else stops the round
      if (!(e instanceof Refused && (e.status === 403 || e.status === 404))) { bad = e; break; }
      next[n] = [-1, Math.floor(now / 1000)];
    }
    read++;
  }
  if (read) await putReady([{ name: "writers", at: now, body: JSON.stringify(next) }], COUNTS_KEEP_S);
  if (bad) throw bad;
  return Object.values(next).filter(([people]) => people >= 0).length;
}

// ---------- what is kept

async function readAll(): Promise<TeamPost[]> {
  const [got] = await storeRun([["HVALS", POSTS]]);
  return (Array.isArray(got) ? got : []).map((x) => JSON.parse(String(x)) as TeamPost);
}
let held: { made: string; posts: TeamPost[] } = { made: "", posts: [] };
let reading: Promise<void> | null = null;
/** The teams' messages. `made`: that count; the store is read again only when that has changed. */
export async function teamPosts(made: string): Promise<TeamPost[]> {
  if (made && made !== held.made)
    await (reading ??= readAll()
      .then((posts) => void (held = { made, posts }))
      .catch((e: unknown) => console.warn(`[hub] talk: ${(e as Error)?.message}`))
      .finally(() => (reading = null)));
  return held.posts;
}
