// AI crypto as a whole, next to crypto's other narratives (Jesus, Dec 28, 2026: "Track AI Crypto market cap as a whole /
// Against other narratives maybe"). Pure: strings, numbers and small maths.
//
// Source: CoinMarketCap's own categories (sources-narratives.ts). A narrative's size is the sum of its 200 largest coins'
// market caps (for AI that is 99.9% of CoinMarketCap's own total for all 955 on Dec 28, 2026). Its change over a span is
// that sum against the same coins at their prices then: each coin's own price change, weighted by its size, so one tiny
// coin that went up tenfold does not move it. A coin with no price that far back counts in the size and not the change, and so does one
// whose change is a broken reading (down more than 95%, or up more than 20 times).

export type NarrKey = "ai" | "memes" | "rwa" | "depin" | "dex" | "privacy" | "gaming" | "l2";
/** The narratives shown, each a CoinMarketCap category (its id there), and in plain words what is in it. */
export const NARRATIVES: readonly { key: NarrKey; id: string; name: string; what: string }[] = [
  { key: "ai", id: "6051a81a66fc1b42617d6db7", name: "AI crypto", what: "Bittensor, NEAR, Venice" },
  { key: "rwa", id: "6400b58c1701313dc2e853a9", name: "Real world assets", what: "Stocks, bonds and loans as tokens" },
  { key: "dex", id: "604f2738ebccdd50cd175fac", name: "Exchange tokens (DEX)", what: "Trading without a company" },
  { key: "privacy", id: "692b0302c0b341673d681a27", name: "Privacy coins", what: "Payments nobody can trace" },
  { key: "memes", id: "6051a82566fc1b42617d6dc6", name: "Memecoins", what: "Dogecoin, Shiba Inu" },
  { key: "depin", id: "65f23191e6c934565751ce16", name: "DePIN", what: "Networks of real devices" },
  { key: "l2", id: "604f2776ebccdd50cd175fdc", name: "Layer 2", what: "Faster networks on Ethereum" },
  { key: "gaming", id: "6051a82166fc1b42617d6dc1", name: "Gaming", what: "Games with their own coin" },
];

export const NARR_SPANS = [
  { key: "24h", label: "24 hours" },
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
] as const;
export type NarrSpan = (typeof NARR_SPANS)[number]["key"];

export type Narr = { key: NarrKey; cap: number; ch: Record<NarrSpan, number | null> };
/** One of the largest AI coins: its name, ticker, market cap and 30-day change. */
export type NarrCoin = { name: string; sym: string; cap: number; ch: Record<NarrSpan, number | null> };
/** What is stored: when CoinMarketCap was read (ms), every narrative it answered for, and AI's largest coins. */
export type NarrBook = { at: number; rows: Narr[]; coins: NarrCoin[] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

/** One category's answer: the narrative's numbers and its largest coins. Throws when it is not one. */
export function parseNarr(key: NarrKey, raw: unknown, top = 0): { row: Narr; coins: NarrCoin[] } {
  const coins = isObj(raw) && isObj(raw.data) ? raw.data.coins : null;
  if (!Array.isArray(coins)) throw new Error(`narratives: ${key} has no coins`);
  const rows = coins.flatMap((c: unknown): NarrCoin[] => {
    const q = isObj(c) && isObj(c.quote) && isObj(c.quote.USD) ? c.quote.USD : null;
    const cap = q ? num(q.market_cap) : null;
    if (!q || !isObj(c) || cap === null || cap <= 0) return [];
    const ch = Object.fromEntries(
      NARR_SPANS.map((s) => {
        const p = num(q[`percent_change_${s.key}`]);
        return [s.key, p === null || p < -95 || p > 1900 ? null : r4(p / 100)];
      }),
    ) as Record<NarrSpan, number | null>;
    return [{ name: String(c.name ?? ""), sym: String(c.symbol ?? ""), cap, ch }];
  });
  if (rows.length < 20) throw new Error(`narratives: ${key} has only ${rows.length} coins`);
  const ch = Object.fromEntries(
    NARR_SPANS.map((s) => {
      let now = 0;
      let then = 0;
      for (const c of rows) {
        const p = c.ch[s.key];
        if (p === null) continue;
        now += c.cap;
        then += c.cap / (1 + p);
      }
      return [s.key, then > 0 ? r4(now / then - 1) : null];
    }),
  ) as Record<NarrSpan, number | null>;
  const cap = Math.round(rows.reduce((a, c) => a + c.cap, 0));
  return { row: { key, cap, ch }, coins: rows.sort((a, b) => b.cap - a.cap).slice(0, top).map((c) => ({ ...c, cap: Math.round(c.cap) })) };
}

/** The rows of the chart for a span: best first, one without a number for it left out. `max`: the longest bar. */
export function narrRows(book: NarrBook, span: NarrSpan): { rows: (Narr & { name: string; what: string; v: number; rank: number })[]; max: number } {
  const rows = book.rows
    .flatMap((r) => {
      const v = r.ch[span];
      const own = NARRATIVES.find((n) => n.key === r.key);
      return v === null || !own ? [] : [{ ...r, name: own.name, what: own.what, v }];
    })
    .sort((a, b) => b.v - a.v)
    .map((r, i) => ({ ...r, rank: i + 1 }));
  return { rows, max: Math.max(1e-6, ...rows.map((r) => Math.abs(r.v))) };
}

/** Older than this, a reading is not shown at all. */
export const NARR_OLD_MS = 7 * 86_400_000;
