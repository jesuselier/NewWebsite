// The quiz (joinswarm.ai/smart, Dec 21, 2026; Jesus: "maybe make the quiz multiplayer, like someone else needs to connect
// for it to work"): what both the browser and the server know. Two players, each for the coin they hold, get the same five
// questions at the same moment. Pure: no DOM, no fetch, no clock. The questions and the match's rules are the server's
// (smartMatch.ts): the browser is only ever sent the question it is on, and the right answer once it has answered.
import type { SmartTopic } from "./smartQuestions.ts";

export type { SmartTopic };

export const SMART_ROUND = 5;
/** Seconds a question stays open. */
export const SMART_SECONDS = 15;

export const SMART_TOPICS: readonly { id: SmartTopic; name: string }[] = [
  { id: "crypto", name: "General crypto" },
  { id: "bitcoin", name: "Bitcoin" },
  { id: "bittensor", name: "Bittensor" },
  { id: "trading", name: "Trading" },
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

/** What a player's browser posts to SMART_API. `coin` is a CoinGecko id, or "" for one typed by hand. */
export type SmartPost =
  | { do: "new"; topic: SmartTopic; coin: string; seen: string[] }
  | { do: "find"; topic: SmartTopic; coin: string; seen: string[]; code?: string; token?: string }
  | { do: "join"; code: string; coin: string }
  | { do: "see"; code: string; token?: string }
  | { do: "go"; code: string; token: string }
  | { do: "answer"; code: string; token: string; n: number; pick: number }
  | { do: "again"; code: string; token: string }
  | { do: "quit"; code: string; token: string };

export const SMART_API = "/swarm/api/smart";
/** A match's code, as in joinswarm.ai/smart#K7X2MQ: no vowels, so no words, and no look-alikes. */
export const SMART_CODE = /^[BCDFGHJKMNPQRSTVWXZ2-9]{6}$/;

/** A CoinGecko id, as a player may send one. */
export const SMART_COIN_ID = /^[a-z0-9][a-z0-9._-]{0,79}$/;

/** One player's answer to a settled question: the button (null: none in time), right or not, its time and points. */
export type SmartGiven = { pick: number | null; ok: boolean; ms: number; points: number };
/** The question on now: `right` and `why` once this player has answered. `open` and `close` are on the server's clock. */
export type SmartNow = { n: number; id: string; q: string; answers: string[]; open: number; close: number; you: number | null; them: boolean; right: number | null; why: string | null };
/** A settled question, both answers shown. */
export type SmartPast = { n: number; id: string; q: string; answers: string[]; right: number; why: string; you: SmartGiven; them: SmartGiven };

/**
 * A match as one player may see it. wait: nobody has joined; meet: both are here, the first has yet to see it; play; done;
 * gone: closed or expired.
 */
export type SmartView = {
  state: "wait" | "meet" | "play" | "done" | "gone";
  /** the server's clock, ms */
  now: number;
  topic: SmartTopic;
  /** whether this player opened the match (it starts when their browser sees the other) */
  host: boolean;
  /** the coins' ids; null: nobody there yet */
  you: string | null;
  them: string | null;
  /** when the last question settled (done), ms */
  at: number;
  cur: SmartNow | null;
  last: SmartPast | null;
  /** every settled question's answers, in order */
  rows: { you: SmartGiven; them: SmartGiven }[];
  /** done early: this side stopped answering */
  left: "you" | "them" | "both" | null;
  /** the other player has asked for another game */
  again: boolean;
  /** while searching: the topic of the one waiting longest on another topic */
  near: SmartTopic | null;
};

/** The server's answer to a post: the match (a search may move to another one) and this player's token for it. */
export type SmartReply = { code: string; token: string; view: SmartView };

/** 100 points for a right answer and up to 100 more for speed (full at once, none at the bell): 1,000 is perfect. */
export function smartPoints(ok: boolean, ms: number): number {
  if (!ok) return 0;
  return 100 + Math.round(100 * (1 - Math.min(1, Math.max(0, ms / (SMART_SECONDS * 1000)))));
}

export type SmartScore = { right: number; points: number };
export const smartSum = (given: readonly SmartGiven[]): SmartScore => ({ right: given.filter((g) => g.ok).length, points: given.reduce((a, g) => a + g.points, 0) });

/**
 * A player's place on the IQ curve (Jesus, Dec 22, 2026: the quiz for people who think they, or their community, have the
 * higher IQ). Everyone starts at 100; each question moves them from 9 down (a miss) to 9 up (right at once), so five
 * questions end between 55 and 145, three steps of 15 either side. The points decide who won; this only places them.
 */
export const SMART_IQ = [55, 70, 85, 100, 115, 130, 145] as const;
export const smartIq = (points: number, asked: number = SMART_ROUND): number => Math.round(100 - 9 * asked + 0.09 * points);

/** Who won: more points, or the one who stayed. */
export function smartWon(view: Pick<SmartView, "rows" | "left">): "win" | "loss" | "tie" {
  if (view.left === "them") return "win";
  if (view.left === "you") return "loss";
  const d = smartSum(view.rows.map((r) => r.you)).points - smartSum(view.rows.map((r) => r.them)).points;
  return d > 0 ? "win" : d < 0 ? "loss" : "tie";
}

/** A coin its holder typed by hand, or one CoinGecko would not name for us: a stranger's words are never shown. */
export const MYSTERY: SmartCoin = { id: "", sym: "Mystery coin", name: "Mystery coin" };

export const topicName = (topic: SmartTopic) => SMART_TOPICS.find((t) => t.id === topic)!.name;

const short = (c: SmartCoin) => (c.id || !c.sym.includes(" ") ? c.sym : "Mystery");

/** "XRP beat TAO": the score picture's headline, and the shared words'. */
export const smartTitle = (me: SmartCoin, them: SmartCoin, won: "win" | "loss" | "tie"): string => `${short(me)} ${won === "win" ? "beat" : won === "loss" ? "lost to" : "tied"} ${short(them)}`;

/**
 * A shared score, laid out in lines (Jesus, Dec 22, 2026: "format the x message better. like real formatting"): the crypto
 * IQ, who beat whom, a row of squares a player (right, wrong, no answer) and the question with the link under it.
 */
export function smartShareText(me: SmartCoin, them: SmartCoin, view: Pick<SmartView, "rows" | "left">, link: string): string {
  const row = (coin: SmartCoin, given: SmartGiven[]) => `${given.map((r) => (r.ok ? "🟩" : r.pick === null ? "⬛" : "🟥")).join("")} ${short(coin)} ${smartIq(smartSum(given).points, given.length)}`.trim();
  const mine = view.rows.map((r) => r.you);
  return [`My crypto IQ: ${smartIq(smartSum(mine).points, mine.length)} 🧠`, "", smartTitle(me, them, smartWon(view)), row(me, mine), row(them, view.rows.map((r) => r.them)), "", "How smart is your bag?", link].join("\n");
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

/** CoinGecko's row for one coin by its id: how the other player's coin gets its name, from CoinGecko and not from them. */
export const CG_COIN_URL = "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=";

/** That row -> the coin, or MYSTERY when there is none by exactly that id. */
export function parseCoinRow(raw: unknown, id: string): SmartCoin {
  const row = Array.isArray(raw) ? raw.find((c) => c?.id === id) : null;
  return row ? (parseCoinSearch({ coins: [row] })[0] ?? MYSTERY) : MYSTERY;
}
