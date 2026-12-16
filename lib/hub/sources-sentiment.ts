import "server-only";
import { cache } from "react";
import { cached } from "./cached";
import { parseCandles } from "./candles";
import { monthOpens } from "./cycle";
import { FNG_URL, btcDays, parseFng, type BtcDaily, type FngData } from "./fng";
import { ETH_FROM, type EthDaily } from "./charts/ethBtc";
import { hlInfo, settle, sized } from "./sources";
import type { SourceResult } from "./types";

// The sentiment section's two sources, read on the server and cached like every other hub source (lib/hub/sources.ts:
// one unstable_cache entry each, shared by every visitor and every regeneration; visitors never call alternative.me or
// Hyperliquid themselves):
//
//   key                  what                                                every    size
//   hub-fng-v1           alternative.me Fear & Greed, every reading (limit=0)  1 h      about 45 KB ([day, value, class])
//   hub-hl-btc-1d-v3     candleSnapshot BTC 1d, traded days (1 POST)           1 h      about 22 KB ([day, close], and
//                        each month's open [day, open]: v3 since Dec 14, 2026, for the BTC cycle tiles' This month;
//                        one entry per UTC day, "2026-12-14", so a new day, and so a new month, starts a fresh read)
//   hub-hl-eth-1d-v1     candleSnapshot ETH 1d from Feb 26, 2023, traded days  1 h      about 23 KB ([day, close]; Dec 15,
//                        2026, the Fear & Greed panel's ETH/BTC view; one entry per UTC day, as BTC's)
//
// The index is published once a day (00:00 UTC); an hourly read picks it up within the hour. Hyperliquid answers up to
// 5,000 daily candles in one request (2,298 on Dec 3, 2026), weight about 60 an hour. Its BTC series starts Aug 19,
// 2020, but the candles before Feb 26, 2023 have no volume (filled in, source unnamed), so btcDays keeps traded days
// only (1,377 on Dec 3, 2026). ETH's read starts at Feb 26, 2023 (1,389 candles on Dec 15, 2026): weight 20 plus 1 per
// 60 candles, about 43 an hour (44 if Hyperliquid rounds up), under 1 a minute. Failure: as in sources.ts, a failed
// refresh keeps the last good entry (its asOf; the panel shows it, with an age note once it is clearly old), with no
// entry the loader falls back to this instance's last good answer, and with neither it answers { ok: false }.

const fngCached = cached(
  async (): Promise<{ data: FngData; asOf: number }> => {
    const res = await fetch(FNG_URL, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`alternative.me fng: HTTP ${res.status}`);
    return sized("fng", { data: parseFng(await res.json()), asOf: Date.now() });
  },
  ["hub-fng-v1"],
  { revalidate: 3600, tags: ["hub-sentiment"] },
);

// keyed by the UTC day too (its argument, which the read itself never uses): the first render of a day starts a new
// entry, so yesterday's close is in within about 10 minutes of 00:00 UTC (the page's revalidate; a minute until Dec 15,
// 2026), not up to an hour later: the BTC This month tile has the month's first candle open on the 1st (Dec 14, 2026
// review: it read n/a until the hourly entry turned), and TAO vs BTC has yesterday's ratio when TAO's 10 minute candles
// do (Dec 14, 2026 B2 review: for up to an hour after midnight it ended two days back while TAO price's averages had
// yesterday). It was keyed by the month until then; at most one more read a day, as the hourly reads of the day before
// stop
const btcCached = cached(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async (_day: string): Promise<{ data: BtcDaily; asOf: number }> => {
    const now = Date.now();
    const raw = await hlInfo({ type: "candleSnapshot", req: { coin: "BTC", interval: "1d", startTime: 0, endTime: now } }, undefined, 15_000);
    const candles = parseCandles(raw);
    return sized("btc-1d", { data: { days: btcDays(candles), opens: monthOpens(candles) }, asOf: now });
  },
  ["hub-hl-btc-1d-v3"],
  { revalidate: 3600, tags: ["hub-sentiment"] },
);

/** Every Fear & Greed reading alternative.me has, one per UTC day. */
export function getFearGreed(): Promise<SourceResult<FngData>> {
  return settle("sentiment", "alternative.me", () => fngCached(), "fng");
}

/** Hyperliquid's BTC perpetual daily closes, as far back as it has them. */
export function getBtcDaily(): Promise<SourceResult<BtcDaily>> {
  return settle(
    "sentiment",
    "Hyperliquid",
    () => {
      const now = new Date();
      const day = now.toISOString().slice(0, 10);
      // a new day's key starts empty, and a failed first read of it would leave a fresh instance with no plot (an empty
      // key has no stale entry to fall back on; Dec 14, 2026 review): yesterday's entry stands in, normally a Data Cache
      // hit with no upstream read, so the plot and the record close stay (This month reads n/a on the 1st) until a
      // later render reads the new day
      const prev = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
      return btcCached(day).catch(() => btcCached(prev));
    },
    "btc-1d",
  );
}

// ETH's daily closes (Dec 15, 2026: the Fear & Greed panel's ETH/BTC view), read as BTC's: hourly, one entry per UTC
// day with yesterday's entry standing in for a failed first read of a new day. Only the traded days are kept (btcDays:
// a candle with volume), from Feb 26, 2023, the day Hyperliquid's ETH and BTC candles start to trade, so the request
// never asks for the 920 filled-in days before it.
const ethCached = cached(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async (_day: string): Promise<{ data: EthDaily; asOf: number }> => {
    const now = Date.now();
    const raw = await hlInfo({ type: "candleSnapshot", req: { coin: "ETH", interval: "1d", startTime: ETH_FROM, endTime: now } }, undefined, 15_000);
    return sized("eth-1d", { data: { days: btcDays(parseCandles(raw)) }, asOf: now });
  },
  ["hub-hl-eth-1d-v1"],
  { revalidate: 3600, tags: ["hub-sentiment"] },
);

/**
 * Hyperliquid's ETH perpetual daily closes from Feb 26, 2023 (traded days). One read per page render (React cache): the
 * page starts it alongside its own sources (page.tsx) and the Fear & Greed panel's ETH/BTC view (SentimentSection.tsx)
 * awaits the same read, so its hourly refresh runs beside the page's other reads instead of after them (review, Dec 15,
 * 2026: it started only once they were in, up to 15 s, 30 s with yesterday's key, past the 45 s history budget).
 */
export const getEthDaily = cache(
  (): Promise<SourceResult<EthDaily>> =>
    settle(
      "sentiment",
      "Hyperliquid",
      () => {
        const now = new Date();
        const day = now.toISOString().slice(0, 10);
        const prev = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
        return ethCached(day).catch(() => ethCached(prev));
      },
      "eth-1d",
    ),
);

/** Starts the ETH/BTC view's read at the top of the page render, so it runs alongside the page's own sources. */
export function preloadEthDaily(): void {
  void getEthDaily();
}
