// The quiz's rules (joinswarm.ai/smart, Dec 21, 2026): what you hold, a topic, five questions against the clock, a score
// for that coin's holders. Pure: no DOM, no fetch, no clock (the page passes the time and the randomness), so the tests
// play it. Nothing about a player leaves the browser.
import { SMART_QUESTIONS, type SmartRow, type SmartTopic } from "./smartQuestions.ts";

export type { SmartTopic };

export const SMART_ROUND = 5;
/** Seconds a question stays open. */
export const SMART_SECONDS = 15;

export const SMART_TOPICS: readonly { id: SmartTopic; name: string; line: string }[] = [
  { id: "crypto", name: "General crypto", line: "Wallets, chains, big moments" },
  { id: "bitcoin", name: "Bitcoin", line: "Where it all began" },
  { id: "bittensor", name: "Bittensor", line: "TAO, subnets, alpha" },
  { id: "trading", name: "Trading", line: "Longs, shorts, risk" },
];

/** The coin a player holds: its id (CoinGecko's, which names its logo file of ours, charts/bubbles.ts coinMark), symbol and name. */
export type SmartCoin = { id: string; sym: string; name: string };

export const SMART_COINS: readonly SmartCoin[] = [
  { id: "bitcoin", sym: "BTC", name: "Bitcoin" },
  { id: "ethereum", sym: "ETH", name: "Ethereum" },
  { id: "solana", sym: "SOL", name: "Solana" },
  { id: "ripple", sym: "XRP", name: "XRP" },
  { id: "bittensor", sym: "TAO", name: "Bittensor" },
  { id: "binancecoin", sym: "BNB", name: "BNB" },
  { id: "dogecoin", sym: "DOGE", name: "Dogecoin" },
  { id: "hyperliquid", sym: "HYPE", name: "Hyperliquid" },
];

/** One question as asked: its four answers in the order shown, which is right, and why. `id` names it for `seen`. */
export type SmartAsk = { id: string; q: string; answers: string[]; right: number; why: string };

/** A player's answer: the button pressed (null when time ran out) and the milliseconds it took. */
export type SmartAnswer = { pick: number | null; ms: number };

function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function ask(id: string, [q, right, a, b, c, why]: SmartRow, random: () => number): SmartAsk {
  const answers = shuffled([right, a, b, c], random);
  return { id, q, answers, right: answers.indexOf(right), why };
}

/** Five questions of a topic, those not in `seen` first, so a second round is a new one until the topic runs out. */
export function smartRound(topic: SmartTopic, seen: ReadonlySet<string>, random: () => number): SmartAsk[] {
  const all = SMART_QUESTIONS[topic].map((row, i) => ({ id: `${topic}-${i}`, row }));
  const order = shuffled(all, random).sort((a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id)));
  return order.slice(0, SMART_ROUND).map(({ id, row }) => ask(id, row, random));
}

/** 100 points for a right answer and up to 100 more for speed (full at once, none at the bell): 1,000 is perfect. */
export function smartPoints(a: SmartAsk, given: SmartAnswer): number {
  if (given.pick !== a.right) return 0;
  const left = 1 - Math.min(1, Math.max(0, given.ms / (SMART_SECONDS * 1000)));
  return 100 + Math.round(100 * left);
}

export type SmartScore = { right: number; points: number; seconds: number; grade: string };

const GRADES = ["Rough round", "Warming up", "Getting there", "Solid", "Sharp", "Perfect round"];

export function smartScore(round: readonly SmartAsk[], given: readonly SmartAnswer[]): SmartScore {
  let right = 0;
  let points = 0;
  let ms = 0;
  round.forEach((a, i) => {
    const g = given[i] ?? { pick: null, ms: SMART_SECONDS * 1000 };
    if (g.pick === a.right) right++;
    points += smartPoints(a, g);
    ms += Math.min(SMART_SECONDS * 1000, Math.max(0, g.ms));
  });
  return { right, points, seconds: Math.round(ms / 1000), grade: GRADES[right] };
}

/** "845 points in 21 seconds" */
export const smartTally = (s: SmartScore) => `${s.points.toLocaleString("en-US")} points in ${s.seconds} second${s.seconds === 1 ? "" : "s"}`;

/** The words of a shared score. */
export function smartShareText(coin: SmartCoin, topic: SmartTopic, s: SmartScore): string {
  const name = SMART_TOPICS.find((t) => t.id === topic)!.name;
  return `I hold ${coin.sym} and got ${s.right} of ${SMART_ROUND} right on ${name} (${s.points.toLocaleString("en-US")} points). Can your bag beat mine?`;
}

/** CoinGecko's public coin search, asked by the visitor's own browser: every coin it lists, its largest first. */
export const CG_SEARCH_URL = "https://api.coingecko.com/api/v3/search?query=";

/** The search's answer -> coins with a symbol and a name, format characters out, one per id; throws on another shape. */
export function parseCoinSearch(raw: unknown, max = 8): SmartCoin[] {
  const coins = (raw as { coins?: unknown } | null)?.coins;
  if (!Array.isArray(coins)) throw new Error("coin search: no list");
  const out: SmartCoin[] = [];
  const seen = new Set<string>();
  const clean = (v: unknown) => (typeof v === "string" ? v.replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim() : "");
  for (const c of coins as { id?: unknown; symbol?: unknown; name?: unknown }[]) {
    const sym = clean(c?.symbol).toUpperCase().slice(0, 12);
    const name = clean(c?.name).slice(0, 40) || sym;
    if (!sym || typeof c?.id !== "string" || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push({ id: c.id, sym, name });
    if (out.length === max) break;
  }
  return out;
}
