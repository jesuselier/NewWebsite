// The quiz's leaderboard (Jesus, Dec 22, 2026: "We should also have a leaderboard once people start playing games"): the
// average crypto IQ of each coin's players. One Redis hash, two counters a coin: "<id>|n" its finished games, "<id>|q"
// their IQs added up. Nothing about a player is kept. A coin is ranked from its third game; until one is, there is no
// leaderboard at all. The names come from our own list, never from a player.
import { smartIq, smartSum, type SmartGiven } from "./smart.ts";

export const SMART_BOARD = "board";
/** Games a coin needs before it is ranked, and the rows shown. */
export const BOARD_FROM = 3;
export const BOARD_ROWS = 10;

export type BoardRow = { id: string; sym: string; name: string; iq: number; games: number };

/** What one player's finished game adds; nothing for a coin typed by hand. */
export function boardAdd(coin: string | null, given: readonly SmartGiven[]): [field: string, by: number][] {
  return coin ? [[`${coin}|n`, 1], [`${coin}|q`, smartIq(smartSum(given).points, given.length)]] : [];
}

/** HGETALL's answer -> the leaderboard: ranked coins we can name, the highest average first, then the most games. */
export function boardRows(raw: unknown, named: (id: string) => { sym: string; name: string } | null): BoardRow[] {
  const all = new Map<string, number>();
  if (Array.isArray(raw)) for (let i = 0; i + 1 < raw.length; i += 2) all.set(String(raw[i]), Number(raw[i + 1]));
  else if (raw && typeof raw === "object") for (const [k, v] of Object.entries(raw)) all.set(k, Number(v));
  const rows: BoardRow[] = [];
  for (const [field, games] of all) {
    if (!field.endsWith("|n") || !(games >= BOARD_FROM)) continue;
    const id = field.slice(0, -2);
    const sum = all.get(`${id}|q`);
    const coin = named(id);
    if (coin && Number.isFinite(sum)) rows.push({ id, ...coin, iq: sum! / games, games });
  }
  return rows
    .sort((a, b) => b.iq - a.iq || b.games - a.games || (a.id < b.id ? -1 : 1))
    .slice(0, BOARD_ROWS)
    .map((r) => ({ ...r, iq: Math.round(r.iq * 10) / 10 }));
}
