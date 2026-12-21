import "server-only";
import { cached } from "./cached";
import { parseCandles } from "./candles";
import { btcDays, type BtcDaily } from "./btcDaily";
import { hlInfo, settle, sized } from "./sources";
import type { SourceResult } from "./types";

// Hyperliquid's BTC daily closes (TAO price's BTC view), read on the server and cached like every other hub source
// (lib/hub/sources.ts: one unstable_cache entry, shared by every visitor and every regeneration; visitors never call
// Hyperliquid themselves):
//
//   key                  what                                                every    size
//   hub-hl-btc-1d-v3     candleSnapshot BTC 1d, traded days (1 POST)           1 h      about 22 KB ([day, close]; one
//                        entry per UTC day, "2026-12-14", so a new day starts a fresh read)
//
// (Not read since Dec 21, 2026: hub-fng-v1, alternative.me's Fear & Greed readings, whose tab Trending replaced, and
// hub-hl-eth-1d-v1, ETH's daily closes, whose ETH/BTC tab went the same day.)
//
// Hyperliquid answers up to 5,000 daily candles in one request (2,298 on Dec 3, 2026), weight about 60 an hour. Its BTC
// series starts Aug 19, 2020, but the candles before Feb 26, 2023 have no volume (filled in, source unnamed), so btcDays
// keeps traded days only (1,377 on Dec 3, 2026). Failure: as in sources.ts, a failed refresh keeps the last good entry
// (its asOf), with no entry the loader falls back to this instance's last good answer, and with neither it answers
// { ok: false }.

// keyed by the UTC day too (its argument, which the read itself never uses): the first render of a day starts a new
// entry, so yesterday's close is in within about 10 minutes of 00:00 UTC (the page's revalidate; a minute until Dec 15,
// 2026), not up to an hour later: TAO vs BTC has yesterday's ratio when TAO's 10 minute candles do (Dec 14, 2026 B2
// review: for up to an hour after midnight it ended two days back while TAO price's averages had yesterday). At most one
// more read a day, as the hourly reads of the day before stop
const btcCached = cached(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async (_day: string): Promise<{ data: BtcDaily; asOf: number }> => {
    const now = Date.now();
    const raw = await hlInfo({ type: "candleSnapshot", req: { coin: "BTC", interval: "1d", startTime: 0, endTime: now } }, undefined, 15_000);
    return sized("btc-1d", { data: { days: btcDays(parseCandles(raw)) }, asOf: now });
  },
  ["hub-hl-btc-1d-v3"],
  { revalidate: 3600, tags: ["hub-sentiment"] },
);

/** Hyperliquid's BTC perpetual daily closes, as far back as it has them. */
export function getBtcDaily(): Promise<SourceResult<BtcDaily>> {
  return settle(
    "sentiment",
    "Hyperliquid",
    () => {
      const now = new Date();
      const day = now.toISOString().slice(0, 10);
      // a new day's key starts empty, and a failed first read of it would leave a fresh instance with no closes (an
      // empty key has no stale entry to fall back on; Dec 14, 2026 review): yesterday's entry stands in, normally a Data
      // Cache hit with no upstream read, until a later render reads the new day
      const prev = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
      return btcCached(day).catch(() => btcCached(prev));
    },
    "btc-1d",
  );
}
