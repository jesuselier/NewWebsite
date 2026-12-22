import "server-only";
import coins from "@/public/tier-list-assets/coins-index.json";
import { SMART_COINS } from "./smart";
import { SMART_BOARD, boardRows, type BoardRow } from "./smartBoard";
import type { SmartRun } from "./smartMatch";

// Where the quiz's matches live while they are played (joinswarm.ai/smart, Dec 21, 2026): a small Redis that Vercel's
// Storage page adds to the project (Upstash for Redis, free plan: 500,000 commands a month; a game takes about 100). It
// sets KV_REST_API_URL and KV_REST_API_TOKEN; without them the quiz says it is closed. Matches hold two coin ids, two
// random tokens and the answers, and are gone half an hour after they were opened: no name, address or account. Only the
// leaderboard's counters, two a coin, stay.
const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
/** Previews and the live site may share one store: their matches do not meet. */
const PREFIX = `smart:${process.env.VERCEL_ENV || "local"}:`;

export const smartOpen = !!url && !!token;

const KEYS_ONLY = new Set(["MGET", "DEL"]);
const named = (c: (string | number)[]) => [c[0], ...c.slice(1).map((v, i) => (i === 0 || KEYS_ONLY.has(String(c[0])) ? PREFIX + v : v))];

/** Commands in one request, their answers in order; throws when the store refuses one or does not answer in 3 s. */
export const smartRun: SmartRun = async (commands) => {
  const res = await fetch(`${url!.replace(/\/$/, "")}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands.map(named)),
    signal: AbortSignal.timeout(3000),
  });
  const out = (await res.json().catch(() => null)) as { result?: unknown; error?: string }[] | { error?: string } | null;
  if (!res.ok || !Array.isArray(out)) throw new Error(`store ${res.status}: ${(out as { error?: string } | null)?.error ?? "no answer"}`.slice(0, 200));
  const bad = out.find((r) => r.error);
  if (bad) throw new Error(`store: ${bad.error}`.slice(0, 200));
  return out.map((r) => r.result);
};

// every coin we can name ourselves: the eight tiles, then the 1,400 of the tier list's own list ([symbol, name, id, image])
const NAMES = new Map([...(coins as string[][]).map(([sym, name, id]) => [id, { sym, name }] as const), ...SMART_COINS.map(({ id, sym, name }) => [id, { sym, name }] as const)]);

/** The leaderboard as it stands: one command. */
export async function smartLeaders(): Promise<BoardRow[]> {
  const [raw] = await smartRun([["HGETALL", SMART_BOARD]]);
  return boardRows(raw, (id) => NAMES.get(id) ?? null);
}
