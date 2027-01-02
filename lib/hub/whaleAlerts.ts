import "server-only";
import { SWARM_ORIGIN } from "@/lib/swarm";
import { storeOpen, storeRun } from "./store";
import { alertBody, newAlerts, type Told, type WhaleView } from "./whales";

// Whale alerts in Swarm's Discord (Jesus, Dec 28, 2026: "Maybe we can sync it with like a telegram bot or a discord bot
// within swarm for members" / "I say discord" / "I'd say at least 100k"). A channel's own webhook is all it takes: made
// in Discord (channel settings, Integrations, Webhooks) and kept in Vercel as DISCORD_WHALE_WEBHOOK; without it nothing
// is sent. Looked for by the clock (vercel.json calls api/hub/whales/tick). What was already told is remembered for three days in the site's small Redis (store.ts), so a
// move is told once, and again only when it has doubled. The live site only: a preview never posts.
const WEBHOOK = /^https:\/\/discord\.com\/api\/webhooks\/\d{5,30}\/[A-Za-z0-9_-]{20,120}$/;
const SITE = `${SWARM_ORIGIN}/whales`;
const TOLD = "whale:told";
const LOCK = "whale:lock";
const KEEP_S = 3 * 86_400;
/** Discord takes ten cards a message. */
const MOST = 10;

export type AlertsRun = "off" | "busy" | "first" | "nothing new" | `sent ${number}`;

/** Tells Discord about the moves it has not told yet. `pools`: the TAO in each subnet's pool (whales.ts whaleBar). */
export async function whaleAlerts(view: WhaleView, pools: ReadonlyMap<number, number> = new Map()): Promise<AlertsRun> {
  const hook = (process.env.DISCORD_WHALE_WEBHOOK ?? "").trim();
  if (process.env.VERCEL_ENV !== "production" || !WEBHOOK.test(hook) || !storeOpen) return "off";
  const moves = view.moves["1d"];
  if (!moves || view.taoUsd === null) return "nothing new";
  const [free, raw] = await storeRun([["SET", LOCK, 1, "NX", "EX", 300], ["GET", TOLD]]);
  if (free !== "OK") return "busy";
  let told: Told | null = null;
  try {
    told = typeof raw === "string" ? (JSON.parse(raw) as Told) : null;
  } catch {
    // a broken note is a first run
  }
  const price = new Map(Object.entries(view.price).map(([n, p]) => [Number(n), p]));
  const { alerts, told: next } = newAlerts(moves, price, view.taoUsd, told ?? {}, Date.now(), told === null ? moves.length : MOST, pools);
  // the first run knows of a whole day of moves already: it says that it is on, and starts with what comes next
  const body = told === null
    ? { allowed_mentions: { parse: [] }, embeds: [{ title: "Whale alerts are on", description: "Subnet tokens added or sold for more than $100,000, or 1,000 TAO on the biggest subnets, show up here.", url: SITE, color: 0x8e8e93 }] }
    : { allowed_mentions: { parse: [] }, embeds: alerts.flatMap((a) => alertBody(a, view.who[a.move[0]], view.nets[a.move[1]]?.name ?? `Subnet ${a.move[1]}`, SITE).embeds as object[]) };
  if (told !== null && !alerts.length) {
    await storeRun([["SET", TOLD, JSON.stringify(next), "EX", KEEP_S]]);
    return "nothing new";
  }
  const res = await fetch(hook, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(8_000) });
  // told only once Discord has it: what it refused is tried again at the next turn
  if (!res.ok) throw new Error(`discord ${res.status}`);
  const note = () => storeRun([["SET", TOLD, JSON.stringify(next), "EX", KEEP_S]]);
  await note().catch(note);
  return told === null ? "first" : `sent ${alerts.length}`;
}
