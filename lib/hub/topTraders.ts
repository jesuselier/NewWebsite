// Top traders, 30 days (BUILD-SPEC 7.3). Pure: run-time imports only from the hub's other pure modules, by .ts path.
//
// - Leaderboard side (which accounts): lib/hub/hyperliquid.ts pickWhaleCandidates, hourly, cached with the whale list.
// - holdingsFor: runs INSIDE the cached whale read (parseWhales) for the top 15 addresses, so the cache stores four
//   numbers per trader, never their positions. Built by the foundation stage; change its shape only with a key bump.
// - Render-time numbers and words (holdsNowWords, topTradersTiles, topTradersAnswer): owned by the whale section.
import { compactUsd, signedCompactUsd } from "./format.ts";
import type { Tile } from "./charts/liqLevels";
import type { Holding, TopTrader, WhalePosition } from "./types";

/** Leaderboard rows ranked, and table rows shown. */
export const TOP_TRADERS_KEPT = 15;
/** Rows in the chart at every width. */
export const TOP_TRADERS_SHOWN = 10;
/** Month volume an account needs to be ranked (accounts that did not trade, mostly spot holders, drop out). */
export const MIN_MONTH_VOLUME = 1_000_000;
/** Holdings below this notional read "No positions". */
export const HOLDS_MIN_USD = 100_000;

/**
 * Each address's open positions summed: long and short notional, count, the largest position. `answered` is the set
 * of addresses whose clearinghouseState came back (an address that did not answer is left out, never shown as empty).
 */
export function holdingsFor(positions: WhalePosition[], addresses: string[], answered: Set<string>): Record<string, Holding> {
  const out: Record<string, Holding> = {};
  for (const a of addresses) if (answered.has(a)) out[a] = { longUsd: 0, shortUsd: 0, n: 0, largest: null };
  for (const p of positions) {
    const h = out[p.address];
    if (!h) continue;
    h.n++;
    if (p.side === "long") h.longUsd += p.notionalUsd;
    else h.shortUsd += p.notionalUsd;
    if (!h.largest || p.notionalUsd > h.largest.notionalUsd) h.largest = { coin: p.coin, side: p.side, notionalUsd: p.notionalUsd };
  }
  return out;
}

// ------------------------------------------------------------------------------------------------------------------
// Render time (whale section): the words beside each bar and the answer line. Text colour, never a data colour.

/** Net notional of a holding (long minus short), or null when the account did not answer or holds under $100K. */
export function holdsNet(h: Holding | undefined): number | null {
  if (!h || h.n === 0 || h.longUsd + h.shortUsd < HOLDS_MIN_USD) return null;
  return h.longUsd - h.shortUsd;
}

/** The two parts of "Holds now": the words in tick colour and the amount in label colour ("Net short", "$105M"). */
export function holdsNowParts(h: Holding | undefined): { word: string; value: string } {
  if (!h) return { word: "n/a", value: "" };
  const net = holdsNet(h);
  if (net === null) return { word: "No positions", value: "" };
  if (net === 0) return { word: "Even", value: "" };
  return { word: net > 0 ? "Net long" : "Net short", value: compactUsd(Math.abs(net)) };
}

/** "Net short $105M", "Net long $X", "No positions" (under $100K), "n/a" (no answer). The tooltip's words. */
export function holdsNowWords(h: Holding | undefined): string {
  const p = holdsNowParts(h);
  return p.value ? `${p.word} ${p.value}` : p.word;
}

/**
 * "Holds now" as one signed number (net short reads negative): "-$105M", "+$2.23M", "$0" (even), "none" (under
 * $100K), "n/a" (no answer); `side` colours it (short coral, long teal; none for the rest).
 */
export function holdsSigned(h: Holding | undefined): { s: string; side?: "long" | "short" } {
  if (!h) return { s: "n/a" };
  const net = holdsNet(h);
  if (net === null) return { s: "none" };
  if (net === 0) return { s: "$0" };
  return { s: signedCompactUsd(net), side: net > 0 ? "long" : "short" };
}

/** Of the top 10: how many hold positions now (over $100K), net short, net long, not read, and their summed net. */
export function topTradersCounts(rows: TopTrader[], holdings: Record<string, Holding>) {
  const top = rows.slice(0, TOP_TRADERS_SHOWN);
  let holding = 0;
  let short = 0;
  let even = 0;
  let unread = 0;
  let net = 0;
  for (const r of top) {
    const h = holdings[r.address];
    if (!h) {
      unread++;
      continue;
    }
    const n = holdsNet(h);
    if (n === null) continue;
    holding++;
    net += n;
    if (n < 0) short++;
    if (n === 0) even++;
  }
  return { top: top.length, holding, short, long: holding - short - even, unread, net };
}

/**
 * The stat tiles over the chart: the top 10's summed 30-day PnL; how many of them hold positions now (over $100K), with
 * a chip for which way ("all short" coral, "all long" teal, else the larger side's count); and their summed net
 * position, coloured by side. Nobody holding: no chip, and the net is n/a. No ranked rows: no tiles.
 */
export function topTradersTiles(rows: TopTrader[], holdings: Record<string, Holding>): Tile[] {
  if (!rows.length) return [];
  const c = topTradersCounts(rows, holdings);
  const pnl = rows.slice(0, TOP_TRADERS_SHOWN).reduce((s, r) => s + r.pnl, 0);
  const chip: Tile["delta"] = !c.holding
    ? undefined
    : c.short === c.holding
      ? { text: "all short", dir: "short" }
      : c.long === c.holding
        ? { text: "all long", dir: "long" }
        : c.short >= c.long
          ? { text: `${c.short} short`, dir: "short" }
          : { text: `${c.long} long`, dir: "long" };
  return [
    { label: "Top 10 PnL", value: signedCompactUsd(pnl), tone: pnl > 0 ? "up" : pnl < 0 ? "down" : undefined },
    { label: "Holds now", value: `${c.holding} of ${c.top}`, delta: chip },
    { label: "Net position", value: c.holding ? signedCompactUsd(c.net) : null, tone: c.net > 0 ? "long" : c.net < 0 ? "short" : undefined },
  ];
}

/** The figure's svg summary (its <desc>, never shown) in parts: the same counts as the tiles. */
export function topTradersAnswerParts(rows: TopTrader[], holdings: Record<string, Holding>): { t: string; b?: boolean }[] {
  const c = topTradersCounts(rows, holdings);
  // one figure emphasised (the larger side; short on a tie), and each count kept on one line with its words
  // (no-break spaces: "0 net long" never splits)
  const parts: { t: string; b?: boolean }[] = [
    { t: `Of the top ${c.top} by 30-day PnL, ${c.holding} ${c.holding === 1 ? "holds" : "hold"} positions now: ` },
    { t: `${c.short} net short`, b: c.short >= c.long },
    { t: ", " },
    { t: `${c.long} net long`, b: c.long > c.short },
    { t: "." },
  ];
  if (c.unread) parts.push({ t: ` ${c.unread} of them could not be read just now.` });
  return parts;
}

/** "Of the top 10 by 30-day PnL, 7 hold positions now: 7 net short, 0 net long." */
export function topTradersAnswer(rows: TopTrader[], holdings: Record<string, Holding>): string {
  return topTradersAnswerParts(rows, holdings)
    .map((p) => p.t)
    .join("");
}
