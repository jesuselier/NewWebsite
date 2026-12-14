import "server-only";
import { cached } from "./cached";
import { parseCandles } from "./candles";
import { monthOpens } from "./cycle";
import { FNG_URL, btcDays, parseFng, type BtcDaily, type FngData } from "./fng";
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
//                        one entry per UTC month, "2026-12", so a new month starts a fresh read)
//
// The index is published once a day (00:00 UTC); an hourly read picks it up within the hour. Hyperliquid answers up to
// 5,000 daily candles in one request (2,298 on Dec 3, 2026), weight about 60 an hour. Its BTC series starts Aug 19,
// 2020, but the candles before Feb 26, 2023 have no volume (filled in, source unnamed), so btcDays keeps traded days
// only (1,377 on Dec 3, 2026). Failure: as in sources.ts, a failed refresh keeps the last good entry (its asOf; the panel
// shows it, with an age note once it is clearly old), with no entry the loader falls back to this instance's last good
// answer, and with neither it answers { ok: false }.

const fngCached = cached(
  async (): Promise<{ data: FngData; asOf: number }> => {
    const res = await fetch(FNG_URL, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`alternative.me fng: HTTP ${res.status}`);
    return sized("fng", { data: parseFng(await res.json()), asOf: Date.now() });
  },
  ["hub-fng-v1"],
  { revalidate: 3600, tags: ["hub-sentiment"] },
);

// keyed by the UTC month too (its argument, which the read itself never uses): the first render of a month starts a
// new entry, so the BTC This month tile has the month's first candle open within a minute of 00:00 UTC on the 1st,
// not up to an hour later (Dec 14, 2026 review: it read n/a until the hourly entry turned); one more read a month
const btcCached = cached(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async (_month: string): Promise<{ data: BtcDaily; asOf: number }> => {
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
      const month = now.toISOString().slice(0, 7);
      // a new month's key starts empty, and a failed first read of it would leave a fresh instance with no plot (an
      // empty key has no stale entry to fall back on; Dec 14, 2026 review): last month's entry stands in, normally a
      // Data Cache hit with no upstream read, so the plot and the record close stay and This month reads n/a until a
      // later render reads the new month
      const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
      return btcCached(month).catch(() => btcCached(prev));
    },
    "btc-1d",
  );
}
