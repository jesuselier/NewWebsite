import "server-only";
import coins from "@/public/swarm/tier-list/coins-index.json";
import { SMART_COINS } from "./smart";
import { SMART_BOARD, boardRows, type BoardRow } from "./smartBoard";
import type { SmartRun } from "./smartMatch";
import { storeOpen, storeRun } from "./store";

// Where the quiz's matches live while they are played (joinswarm.ai/smart, Dec 21, 2026): a small Redis that Vercel's
// Storage page adds to the project (Upstash for Redis, free plan: 500,000 commands a month; a game takes about 100). It
// sets KV_REST_API_URL and KV_REST_API_TOKEN; without them the quiz says it is closed. Matches hold two coin ids, two
// random tokens and the answers, and are gone half an hour after they were opened: no name, address or account. Only the
// leaderboard's counters, two a coin, stay.
export const smartOpen = storeOpen;
export const smartRun: SmartRun = storeRun;

// every coin we can name ourselves: the eight tiles, then the 1,400 of the tier list's own list ([symbol, name, id, image])
const NAMES = new Map([...(coins as string[][]).map(([sym, name, id]) => [id, { sym, name }] as const), ...SMART_COINS.map(({ id, sym, name }) => [id, { sym, name }] as const)]);

/** The leaderboard as it stands: one command. */
export async function smartLeaders(): Promise<BoardRow[]> {
  const [raw] = await smartRun([["HGETALL", SMART_BOARD]]);
  return boardRows(raw, (id) => NAMES.get(id) ?? null);
}
