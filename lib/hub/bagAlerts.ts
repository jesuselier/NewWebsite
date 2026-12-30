import "server-only";
import { createHash } from "node:crypto";
import { SWARM_ORIGIN } from "@/lib/swarm";
import { freshNews, newsOf, noteOf, type BagsTold } from "./bags";
import { usdAmount } from "./format";
import { storeOpen, storeRun } from "./store";
import type { TermView } from "./terminal";
import type { TrendPage } from "./trendPage";
import { MOVE_USD, type WhaleView } from "./whales";
import { newPushKeys, publicKeyOf, sendPush, type PushKeys, type PushSub } from "./webPush";

// The Portfolio's alerts on a member's phone (Jesus, Dec 28, 2026: "With alerts on if things have happened to their bags,
// major moves"). Kept for each device that asked, in the site's small Redis: where its notifications go, and which coins
// it wants them for. Never an address, an amount, a name or an email. A device is forgotten 30 days after the member last
// opened the Portfolio on it, so alerts end with a membership, and at once when it turns them off or its browser does.
const SUBS = "push:subs";
const TOLD = "push:told";
const KEYS = "push:keys";
const LOCK = "push:lock";
const KEEP_MS = 30 * 86_400_000;
/** Without a look for this long, what is going on is not new any more: it is noted, and the next thing is told. */
const GAP_MS = 3 * 3_600_000;
const MOST_DEVICES = 5_000;
const AT_ONCE = 25;

type Device = PushSub & { ns: number[]; at: number };
const nameOf = (endpoint: string): string => createHash("sha256").update(endpoint).digest("base64url").slice(0, 22);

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

/** False: no room, or no store. */
export async function keepDevice(sub: PushSub, ns: number[]): Promise<boolean> {
  if (!storeOpen) return false;
  const [many] = await storeRun([["HLEN", SUBS]]);
  if (Number(many) >= MOST_DEVICES) return false;
  await storeRun([["HSET", SUBS, nameOf(sub.e), JSON.stringify({ ...sub, ns, at: Date.now() } satisfies Device)]]);
  return true;
}
export async function dropDevice(endpoint: string): Promise<void> {
  if (storeOpen) await storeRun([["HDEL", SUBS, nameOf(endpoint)]]);
}

export type BagsRun = "off" | "busy" | "first" | `sent ${number}`;
/** With the clock (api/hub/whales/tick): each device is told what is new about the coins it asked for. */
export async function bagAlerts({ view, whales }: { view: TermView; whales: WhaleView }, trend: TrendPage | null): Promise<BagsRun> {
  if (!storeOpen) return "off";
  const [free, all, raw] = await storeRun([["SET", LOCK, 1, "NX", "EX", 120], ["HGETALL", SUBS], ["GET", TOLD]]);
  if (free !== "OK") return "busy";
  const flat = (all ?? []) as string[];
  const devices = flat.flatMap((x, i) => (i % 2 ? [{ id: flat[i - 1], ...(JSON.parse(x) as Device) }] : []));
  if (!devices.length) return "off";
  const now = Date.now();
  const last = typeof raw === "string" ? (JSON.parse(raw) as { at: number; told: BagsTold }) : null;
  const { price, taoUsd } = whales;
  const news = newsOf({
    ns: new Set(devices.flatMap((d) => d.ns)),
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
  let sent = 0;
  const k = late ? null : await pushKeys();
  if (k) {
    const names = new Map(view.rows.map((r) => [r.n, r.name]));
    const jobs = devices.filter((d) => !gone.includes(d.id)).flatMap((d) => {
      const note = noteOf(fresh.filter((x) => d.ns.includes(x.n)), (n) => (n ? (names.get(n) ?? `Subnet ${n}`) : "TAO"), usdAmount);
      return note ? [{ d, text: JSON.stringify(note) }] : [];
    });
    for (let i = 0; i < jobs.length; i += AT_ONCE)
      await Promise.all(jobs.slice(i, i + AT_ONCE).map(async ({ d, text }) => {
        const how = await sendPush(d, text, k, SWARM_ORIGIN);
        if (how === "sent") sent++;
        if (how === "gone") gone.push(d.id);
      }));
  }
  if (gone.length) await storeRun([["HDEL", SUBS, ...gone]]);
  return late ? "first" : `sent ${sent}`;
}
