import "server-only";
import { readChannel, readFeed } from "./discord";
import type { Talk } from "./news";
import { putReady, sureReady } from "./ready";
import { ASK_MS, PIC_MOST, SIGNAL_LINKS, channelOf, isPic, selectSignals, signalsView, together, type SignalsBook, type SignalsView } from "./signals";
import { getTalks, token } from "./sources-discord";

// The Swarm Discord's signals and Bittensor's announcements (signals.ts), read with the token of the bot (sources-discord.ts,
// sent from the server only): Discord is asked for the first browser that comes when this server's last answer is ASK_MS
// old, and for nobody when no Terminal is open. It costs nothing, so each server asks for itself and the store is written
// only when something changed: it holds what a server that just woke up shows while Discord does not answer.

const NAME = "signals";
const NONE: SignalsBook = { at: 0, signals: [], talks: [] };
let held: { at: number; book: SignalsBook } | null = null;
let reading: Promise<SignalsBook> | null = null;
/** Which of the channels Discord gave the last time it was asked. */
let open: readonly boolean[] = SIGNAL_LINKS.map(() => true);

const same = (a: SignalsBook, b: SignalsBook): boolean => JSON.stringify([a.signals, a.talks]) === JSON.stringify([b.signals, b.talks]);
/** A picture's address on Discord is signed again every time; the one that was there works as long as the new one is not needed. */
const SIGN_MS = 6 * 3600_000;

async function readNow(): Promise<SignalsBook> {
  let was = held?.book ?? null;
  let sure = true;
  if (!was) {
    // without the store Discord's own answer has to do, and is not put in place of what is kept
    const [ready] = await sureReady([NAME]).catch(() => ((sure = false), [null]));
    was = ready ? (JSON.parse(ready.body) as SignalsBook) : NONE;
  }
  const key = token();
  if (!key) return was;
  const now = Date.now();
  const [signals, [feed]] = await Promise.all([
    Promise.allSettled(SIGNAL_LINKS.map(async (link, ch) => selectSignals(await readChannel(fetch, key, channelOf(link)!, 5_000), now, ch))),
    Promise.allSettled([readFeed(fetch, key, 5_000)]),
  ]);
  open = signals.map((r) => r.status === "fulfilled");
  for (const r of [...signals, feed]) if (r.status === "rejected") console.warn(`[hub] signals: ${String((r.reason as Error)?.message).split(key).join("[token]")}`);
  // a server that just woke up and heard from neither: that is not "none"
  if (!sure && [...signals, feed].some((r) => r.status === "rejected")) throw new Error("neither the store nor all of Discord answered");
  const book: SignalsBook = {
    at: now,
    signals: together(signals.map((r) => (r.status === "fulfilled" ? r.value : null)), was.signals),
    talks: feed.status === "fulfilled" ? await getTalks(async () => feed.value) : was.talks,
  };
  if (was.at && now - was.at < SIGN_MS && same(unsigned(was), unsigned(book))) return was;
  if (sure) await putReady([{ name: NAME, at: now, body: JSON.stringify(book) }]);
  return book;
}
const unsigned = (b: SignalsBook): SignalsBook => ({ ...b, signals: b.signals.map((s) => ({ ...s, pics: s.pics.map((p) => ({ ...p, url: p.url.split("?")[0] })) })) });

async function getBook(): Promise<SignalsBook> {
  if (held && Date.now() - held.at < ASK_MS) return held.book;
  reading ??= readNow()
    .then((book) => (held = { at: Date.now(), book }).book)
    .finally(() => (reading = null));
  return reading.catch(() => held?.book ?? NONE);
}
/** What is known; throws while nothing is, so nobody takes that for "none". Without the bot's token there is none. */
async function sureBook(): Promise<SignalsBook> {
  const book = await getBook();
  if (!book.at && token()) throw new Error("signals: nothing heard yet");
  return book;
}
/** Null: not known now. */
export const getSignals = async (): Promise<SignalsView | null> => sureBook().then(signalsView, () => null);
/** Bittensor's announcements, for the News tile: as new as the signals, out of the same reading. */
export const getAnnounced = async (): Promise<Talk[]> => (await sureBook()).talks;
/** For whoever looks after the site: how many posts of each channel are up, or that there is no token or no way into it. */
export async function signalsState(): Promise<(number | "refused")[] | "off"> {
  if (!token()) return "off";
  const { signals } = await getBook();
  return open.map((yes, ch) => (yes ? signals.filter((s) => (s.ch ?? 0) === ch).length : "refused"));
}

/** One posted picture, through our own server, so Discord hears nothing from a member; null: no such one, or Discord did not give it. */
export async function getPicture(id: string, pic: string): Promise<{ type: string; body: ArrayBuffer } | null> {
  const url = (await getBook()).signals.find((s) => s.id === id)?.pics.find((p) => p.id === pic)?.url;
  if (!url || !isPic(url)) return null;
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(10_000) }).catch(() => null);
  const type = /^image\/(png|jpeg|webp|gif)\b/.exec(res?.headers.get("content-type") ?? "")?.[0];
  if (!res?.ok || !type || Number(res.headers.get("content-length") ?? 0) > PIC_MOST) {
    await res?.body?.cancel();
    return null;
  }
  const body = await res.arrayBuffer();
  return body.byteLength <= PIC_MOST ? { type, body } : null;
}
