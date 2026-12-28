import "server-only";
import { cache } from "react";
import { cached } from "./cached";
import { NARRATIVES, NARR_OLD_MS, parseNarr, type NarrBook } from "./narratives";
import seedJson from "./narrativesSeed.json";
import { sized } from "./sources";

// AI crypto against the other narratives (Dec 28, 2026, lib/hub/narratives.ts), from CoinMarketCap's free plan:
//   hub-cmc-narr-v1   its 8 categories' 200 largest coins each: 8 requests, 8 of the plan's 15,000 credits a month, at
//                     most once an hour (5,760 a month), about 2 KB stored
// The key is CMC_API_KEY in Vercel's settings, sent in a header from the server and never to a browser. Until it is
// there, and whenever CoinMarketCap does not answer, the committed reading stands in with its own date
// (scripts/build-narratives-seed.mjs), and nothing at all once that is a week old.
const CMC = "https://pro-api.coinmarketcap.com/v1/cryptocurrency/category";
const EACH_MS = 10_000;

async function read(key: string): Promise<NarrBook> {
  const at = Date.now();
  const out: NarrBook = { at, rows: [], coins: [] };
  // one after another: the free plan allows 50 a minute, and no burst
  for (const n of NARRATIVES) {
    try {
      const res = await fetch(`${CMC}?id=${n.id}&limit=200`, {
        headers: { "X-CMC_PRO_API_KEY": key, Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(EACH_MS),
      });
      if (!res.ok) throw new Error(`narratives: CoinMarketCap answered ${res.status}`);
      const got = parseNarr(n.key, await res.json(), n.key === "ai" ? 6 : 0);
      out.rows.push(got.row);
      if (got.coins.length) out.coins = got.coins;
    } catch (error) {
      // the page is about AI crypto: without it there is nothing to compare; one of the others is only left out
      if (n.key === "ai") throw error;
      console.error(`[hub] ${n.key}: ${(error as Error)?.message}`);
    }
  }
  if (out.rows.length < 5) throw new Error(`narratives: only ${out.rows.length} answered`);
  return sized("narr", out);
}

const narrCached = cached(
  async (): Promise<NarrBook> => {
    const key = process.env.CMC_API_KEY;
    if (!key) throw new Error("narratives: no CMC_API_KEY");
    return read(key);
  },
  ["hub-cmc-narr-v1"],
  { revalidate: 3600, tags: ["hub-cmc-narr"] },
);

/** Every narrative's size and changes, or null when nothing newer than a week is known. Never throws. */
export const getNarratives = cache(async (): Promise<NarrBook | null> => {
  let book = seedJson as unknown as NarrBook;
  if (process.env.CMC_API_KEY) {
    try {
      book = await narrCached();
    } catch (error) {
      console.error(`[hub] ${(error as Error)?.message}; the committed reading stands in`);
    }
  }
  return Date.now() - book.at < NARR_OLD_MS && book.rows.some((r) => r.key === "ai") ? book : null;
});
