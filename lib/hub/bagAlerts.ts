import "server-only";
import { createHash } from "node:crypto";
import { SWARM_ORIGIN } from "@/lib/swarm";
import { SIGNAL_LATE_MS, levelNote, reached, signalNote, type Level, type Wants } from "./alerts";
import { freshNews, newsOf, noteOf, type BagsTold, type Note } from "./bags";
import { usdAmount, usdPrice } from "./format";
import { parseLiveWire } from "./live";
import type { SignalsView } from "./signals";
import { getLive } from "./sources-live";
import { getSignals } from "./sources-signals";
import type { NameRow } from "./subnetNames";
import { storeOpen, storeRun } from "./store";
import type { TermView } from "./terminal";
import type { TrendPage } from "./trendPage";
import { MOVE_USD, type WhaleView } from "./whales";
import { newPushKeys, publicKeyOf, sendPush, type PushKeys, type PushSub } from "./webPush";

// The alerts on a member's phone (Jesus, Dec 28, 2026: "With alerts on if things have happened to their bags, major
// moves"; Dec 30: his signals, starred subnets, and price levels members set). Kept for each device that asked, in the
// site's small Redis: where its notifications go, and what it wants them for. Never an address, an amount, a name or an
// email. A device is forgotten 30 days after the member last opened the Portfolio or the Terminal on it, so alerts end with
// a membership, and at once when it turns them off or its browser does.
const SUBS = "push:subs";
/** The price levels, apart: they are looked at every minute, and a device that set none is not in it. */
const LEVELS = "push:levels";
const TOLD = "push:told";
const KEYS = "push:keys";
const LOCK = "push:lock";
const KEEP_MS = 30 * 86_400_000;
/** The signals are what members pay for: a device that has not been back for this long gets no more of them. */
const SIGNALS_KEEP_MS = 14 * 86_400_000;
/** Without a look for this long, what is going on is not new any more: it is noted, and the next thing is told. */
const GAP_MS = 3 * 3_600_000;
const MOST_DEVICES = 5_000;
const AT_ONCE = 25;

/** `ns`: the coins it holds; `st`: those it starred; `sg`: it wants the signals. */
type Device = PushSub & { ns: number[]; st?: number[]; sg?: 0 | 1; at: number };
type Known = Device & { id: string };
/** A level, and whether it was told. */
type Kept = [...Level, told?: 1];
/** With no level set anywhere, the store is asked this often: it counts every command. */
const QUIET_MS = 180_000;
/** A price older than this says nothing about now. */
const OLD_MS = 300_000;
/** Anyone may call the clock's route: a server looks no more often than this. */
const LOOK_MS = 20_000;
let look = 0;
const nameOf = (endpoint: string): string => createHash("sha256").update(endpoint).digest("base64url").slice(0, 22);
/** Everything in a hash, as the store hands it over: name, value, name, value. */
const pairsOf = <T,>(all: unknown): [id: string, T][] => ((all ?? []) as string[]).flatMap((x, i, flat) => (i % 2 ? [[flat[i - 1], JSON.parse(x) as T]] : []));

let keys: PushKeys | null = null;
/** The site's own signing key: made once, the first time anyone asks, and kept in the store. */
async function pushKeys(): Promise<PushKeys | null> {
  if (keys || !storeOpen) return keys;
  const [, raw] = await storeRun([["SET", KEYS, JSON.stringify(newPushKeys()), "NX"], ["GET", KEYS]]);
  return typeof raw === "string" ? (keys = JSON.parse(raw) as PushKeys) : null;
}
export async function pushKey(): Promise<string | null> {
  const k = await pushKeys();
  return k && publicKeyOf(k);
}

/** Keeps what a device wants. The levels that were told since it last said so, by their names; null: no room, or no store. */
export async function keepDevice(sub: PushSub, { ns, st, sg, lv }: Wants): Promise<number[] | null> {
  if (!storeOpen) return null;
  const id = nameOf(sub.e);
  const [many, was] = await storeRun([["HLEN", SUBS], ["HGET", LEVELS, id]]);
  if (Number(many) >= MOST_DEVICES) return null;
  const told = new Set((typeof was === "string" ? (JSON.parse(was) as Kept[]) : []).flatMap((l) => (l[4] ? [l[3]] : [])));
  // one that was told stays so until the browser has taken it off its own list
  const next = lv.map((l): Kept => (told.has(l[3]) ? [...l, 1] : [...l]));
  // a first one is looked at with the next minute, by this server at least
  if (next.length) look = 0;
  await storeRun([
    ["HSET", SUBS, id, JSON.stringify({ ...sub, ns, st, sg, at: Date.now() } satisfies Device)],
    ...(next.length ? [["HSET", LEVELS, id, JSON.stringify(next)]] : was ? [["HDEL", LEVELS, id]] : []),
  ]);
  return next.flatMap((l) => (l[4] ? [l[3]] : []));
}
export async function dropDevice(endpoint: string): Promise<void> {
  if (storeOpen) await forget([nameOf(endpoint)]);
}
const forget = (ids: readonly string[]) => storeRun([["HDEL", SUBS, ...ids], ["HDEL", LEVELS, ...ids]]);

/** Each device its own note. How many got theirs; a device that takes no more is forgotten. */
async function sendAll(jobs: readonly { d: Known; note: Note | null }[], gone: string[] = []): Promise<number> {
  const real = jobs.flatMap(({ d, note }) => (note ? [{ d, text: JSON.stringify(note) }] : []));
  const k = real.length ? await pushKeys() : null;
  let sent = 0;
  if (k)
    for (let i = 0; i < real.length; i += AT_ONCE)
      await Promise.all(real.slice(i, i + AT_ONCE).map(async ({ d, text }) => {
        const send = () => sendPush(d, text, k, SWARM_ORIGIN);
        const first = await send();
        // it is noted as told by now: a push service that stumbled gets one more chance
        const how = first === "failed" ? await send() : first;
        if (how === "sent") sent++;
        if (how === "gone") gone.push(d.id);
      }));
  if (gone.length) await forget(gone);
  return sent;
}

export type BagsRun = "off" | "busy" | "first" | `sent ${number}`;
/** With the clock (api/hub/whales/tick): each device is told what is new about the coins it holds and those it starred. */
export async function bagAlerts({ view, whales }: { view: TermView; whales: WhaleView }, trend: TrendPage | null): Promise<BagsRun> {
  if (!storeOpen) return "off";
  const [free, all, raw] = await storeRun([["SET", LOCK, 1, "NX", "EX", 120], ["HGETALL", SUBS], ["GET", TOLD]]);
  if (free !== "OK") return "busy";
  const devices = pairsOf<Device>(all).map(([id, d]): Known => ({ id, ...d }));
  if (!devices.length) return "off";
  const now = Date.now();
  const last = typeof raw === "string" ? (JSON.parse(raw) as { at: number; told: BagsTold }) : null;
  const { price, taoUsd } = whales;
  const news = newsOf({
    ns: new Set(devices.flatMap((d) => [...d.ns, ...(d.st ?? [])])),
    rows: view.rows.map((r) => ({ r, usd: r.px === null || taoUsd === null ? null : (price[r.n] ?? r.px) * taoUsd })),
    moves: trend?.moves ?? [],
    whales: (whales.moves["1d"] ?? []).map((move) => ({ move, usd: move[2] * (price[move[1]] ?? 0) * (taoUsd ?? 0) })).filter((x) => Math.abs(x.usd) >= MOVE_USD),
    who: whales.who,
    tao: { now: taoUsd, was: view.taoWas[0] },
    now,
  });
  const { fresh, told } = freshNews(news, last?.told ?? {}, now);
  const late = !last || now - last.at > GAP_MS;
  // noted before anything is sent: a run cut short must not tell the same thing twice
  await storeRun([["SET", TOLD, JSON.stringify({ at: now, told })]]);
  const gone = devices.filter((d) => now - d.at > KEEP_MS).map((d) => d.id);
  const rows = new Map(view.rows.map((r) => [r.n, r]));
  const sent = await sendAll(late ? [] : devices.filter((d) => !gone.includes(d.id)).map((d) => ({
    d,
    note: noteOf(
      fresh.filter((x) => d.ns.includes(x.n) || d.st?.includes(x.n)),
      (n) => (n ? (rows.get(n)?.name ?? `Subnet ${n}`) : "TAO"),
      usdAmount,
      (n) => (d.ns.includes(n) ? null : pageOf(n, rows.get(n)?.slug)),
    ),
  })), gone);
  return late ? "first" : `sent ${sent}`;
}
const pageOf = (n: number, slug: string | undefined): string => (n ? (slug ? `/subnets/${slug}` : "/terminal") : "/bittensor");

// ---------- every minute (api/hub/news/tick)

const toldHere = new Set<string>();
/** The signals posted since, to every device that wants them. */
async function tellSignals({ signals }: SignalsView): Promise<number> {
  const now = Date.now();
  const fresh = signals.filter((s) => now - s.at < SIGNAL_LATE_MS && !toldHere.has(s.id));
  if (!fresh.length) return 0;
  // whoever writes its name first tells it
  const mine = await storeRun(fresh.map((s) => ["SET", `push:signal:${s.id}`, 1, "NX", "EX", (2 * SIGNAL_LATE_MS) / 1000]));
  for (const s of fresh) toldHere.add(s.id);
  const note = signalNote(fresh.filter((_, i) => mine[i] === "OK"));
  if (!note) return 0;
  const [all] = await storeRun([["HGETALL", SUBS]]);
  return sendAll(pairsOf<Device>(all).flatMap(([id, d]) => (d.sg && now - d.at < SIGNALS_KEEP_MS ? [{ d: { id, ...d }, note }] : [])));
}

/** The levels a price has reached, told once each. */
async function tellLevels(names: () => Promise<readonly NameRow[]>): Promise<number> {
  if (Date.now() < look) return 0;
  look = Date.now() + LOOK_MS;
  const [all] = await storeRun([["HGETALL", LEVELS]]);
  const open = pairsOf<Kept[]>(all).filter(([, l]) => l.some((x) => !x[4]));
  if (!open.length) {
    look = Date.now() + QUIET_MS;
    return 0;
  }
  const live = parseLiveWire(await getLive());
  const now = Date.now();
  const tao = live?.hl && now - live.hl.t < OLD_MS ? (live.hl.mids.get("TAO") ?? null) : null;
  if (tao === null) return 0;
  const usd = (n: number): number | null => (n === 0 ? tao : live?.bt?.prices.has(n) ? live.bt.prices.get(n)! * tao : null);
  const hits = open.flatMap(([id, l]) => {
    const hit = l.filter((x) => !x[4] && reached(x.slice(0, 4) as unknown as Level, usd));
    return hit.length ? [{ id, hit, next: l.map((x): Kept => (hit.includes(x) ? [x[0], x[1], x[2], x[3], 1] : x)) }] : [];
  });
  if (!hits.length) return 0;
  // noted before anything is sent, and by one server alone
  const [free, subs] = await storeRun([["SET", "push:levels:lock", 1, "NX", "EX", 30], ["HMGET", SUBS, ...hits.map((h) => h.id)]]);
  if (free !== "OK") return 0;
  await storeRun(hits.map((h) => ["HSET", LEVELS, h.id, JSON.stringify(h.next)]));
  const nets = new Map((await names().catch(() => [])).map((r) => [r.n, r]));
  const devices = (subs as (string | null)[]).map((x) => (x === null ? null : (JSON.parse(x) as Device)));
  return sendAll(hits.flatMap(({ id, hit }, i) => {
    const d = devices[i];
    return d && now - d.at < KEEP_MS ? [{ d: { id, ...d }, note: levelNote(hit as unknown as Level[], (n) => (n ? (nets.get(n)?.name ?? `Subnet ${n}`) : "TAO"), usdPrice, usd, (n) => pageOf(n, nets.get(n)?.slug)) }] : [];
  }));
}

/** How many phones heard of a new signal, and of a price they set; "failed": a source or the store did not answer, and the next minute tries again. */
export type PhonesRun = "off" | { signals: number | "failed"; levels: number | "failed" };
export async function phoneTick(names: () => Promise<readonly NameRow[]>): Promise<PhonesRun> {
  if (!storeOpen) return "off";
  const [signals, levels] = await Promise.allSettled([getSignals().then(tellSignals), tellLevels(names)]);
  for (const r of [signals, levels]) if (r.status === "rejected") console.warn(`[hub] phones: ${(r.reason as Error)?.message}`);
  const said = (r: PromiseSettledResult<number>) => (r.status === "fulfilled" ? r.value : "failed");
  return { signals: said(signals), levels: said(levels) };
}
