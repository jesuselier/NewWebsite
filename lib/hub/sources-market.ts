import "server-only";
import { cache } from "react";
import { logoType } from "./bittensorIdentity";
import { LOGO_MAX_BYTES, LOGO_TIMEOUT_MS, logoImage } from "./bittensorLogo";
import { cached } from "./cached";
import { EXCLUDED_TAGS, TICKERS_KEPT, TICKERS_URL, coinLogoUrl, parseTagCoins, parseTickers, pickMarket, tagUrl, type ExcludedTag, type MarketData, type Ticker } from "./market";
import { RateLimited, settle, sized } from "./sources";
import type { SourceResult } from "./types";

// The crypto heatmap's loaders (Market sentiment), read on the server only and cached like every other hub source;
// visitors never call CoinPaprika, for data or for logos:
//
//   key                  what                                                  every    calls a month (at most)
//   hub-market-v1        GET /v1/tickers, the 400 highest ranked kept (60 KB)  5 min    8,640
//   hub-market-tags-v1   GET /v1/tags/{tag}?additional_fields=coins, 5 tags    1 day    150
//   hub-coin-logo-v1     static.coinpaprika.com/coin/{id}/logo.png, as WebP   1 day    one per shown coin a day (image host)
//
// LICENCE (Jesus decides before launch): this reads CoinPaprika's keyless free API. Its pricing page
// (coinpaprika.com/api/pricing, read Dec 4, 2026) says the free plan is "Personal use only. Commercial use starts with
// Starter", and that showing the data to your customers needs the Enterprise plan; the "Powered by CoinPaprika" credit
// in the panel header is required on every plan but grants no licence. Moving to a paid plan means its keyed host
// (api-pro) and a key sent from the server, which also gives a quota of our own.
//
// QUOTA: the free API allows 20,000 calls a month per IP address, no key (ratelimit-limit: 20000 on every answer). It
// counts the IP, and a host like Vercel shares its outgoing addresses between customers, so other callers can use up
// the quota we see. At most 8,790 API calls a month here, 44% of it; a 429 or any failure keeps the last good entry
// (stale, then Unavailable after 60 minutes) and is never retried inside a refresh. CoinPaprika's own answers are cached about 5 minutes at its CDN, so a shorter window would read the same
// numbers. The two entries are separate (an unstable_cache inside another one is not cached, so the tags would be
// fetched every 5 minutes): the tags are read beside the tickers and the coins are picked at render (pickMarket, about
// 1 ms). A tag list that cannot be read at all makes the panel Unavailable: without it the stablecoins would show.

async function getJson(url: string, what: string, timeoutMs: number): Promise<unknown> {
  const res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
  if (res.status === 429) throw new RateLimited(`coinpaprika ${what}`);
  if (!res.ok) throw new Error(`coinpaprika ${what}: HTTP ${res.status}`);
  return res.json();
}

const tickersCached = cached(
  async (): Promise<{ tickers: Ticker[]; asOf: number }> => {
    const now = Date.now();
    const tickers = parseTickers(await getJson(TICKERS_URL, "tickers", 20_000)).slice(0, TICKERS_KEPT);
    // the data's own time: the newest last_updated (CoinPaprika refreshes every few minutes), never ahead of the read
    const newest = tickers.reduce((m, t) => (t.at !== null && t.at > m ? t.at : m), 0);
    return sized("market", { tickers, asOf: newest > 0 ? Math.min(now, newest) : now });
  },
  ["hub-market-v1"],
  { revalidate: 300, tags: ["hub-market"] },
);

const tagsCached = cached(
  async (): Promise<Record<ExcludedTag, string[]>> => {
    const tags = Object.keys(EXCLUDED_TAGS) as ExcludedTag[];
    const lists = await Promise.all(tags.map(async (t) => parseTagCoins(await getJson(tagUrl(t), `tag ${t}`, 15_000))));
    return sized("market-tags", Object.fromEntries(tags.map((t, i) => [t, lists[i]])) as Record<ExcludedTag, string[]>);
  },
  ["hub-market-tags-v1"],
  { revalidate: 86_400, tags: ["hub-market"] },
);

/** The heatmap's coins (the top 100 after the exclusions), once per render. */
export const getMarket = cache(
  (): Promise<SourceResult<MarketData>> =>
    settle("market", "CoinPaprika", async () => {
      const [t, tags] = await Promise.all([tickersCached(), tagsCached()]);
      return { data: pickMarket(t.tickers, tags), asOf: t.asOf };
    }),
);

/** The body of an answer, at most `max` bytes, counted as it arrives. */
async function readCapped(res: Response, max: number): Promise<Uint8Array> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) throw new Error("coin logo: larger than 1 MB");
  if (!res.body) return new Uint8Array(0);
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new Error("coin logo: larger than 1 MB");
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

/**
 * A coin's logo from CoinPaprika's fixed image host as a 64 x 64 WebP (base64), or an empty type when the host has
 * none (404): fetched once a day per coin. Fixed URL (coinLogoUrl checks the id), no redirects, 5 s, at most 1 MB,
 * raster images only (by header and by the bytes); sharp re-encodes it, so nothing of the original is passed through
 * (without sharp, logoImage keeps the original PNG, JPEG, WebP or GIF bytes, which logoAnswer serves as they are).
 */
export const coinLogo = cached(
  async (id: string): Promise<{ type: string; b64: string }> => {
    const res = await fetch(coinLogoUrl(id), {
      redirect: "error",
      signal: AbortSignal.timeout(LOGO_TIMEOUT_MS),
      headers: { accept: "image/webp,image/png,image/jpeg,image/gif" },
    });
    if (res.status === 404) {
      await res.body?.cancel();
      return { type: "", b64: "" };
    }
    if (!res.ok) throw new Error(`coin logo ${id}: HTTP ${res.status}`);
    const bytes = await readCapped(res, LOGO_MAX_BYTES);
    const type = logoType(res.headers.get("content-type"), bytes);
    if (!type || type === "image/svg+xml") throw new Error(`coin logo ${id}: not a raster image`);
    const img = await logoImage(bytes, type);
    return { type: img.type, b64: Buffer.from(img.body).toString("base64") };
  },
  ["hub-coin-logo-v1"],
  { revalidate: 86_400, tags: ["hub-coin-logo"] },
);
