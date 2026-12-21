// Hyperliquid's daily closes as the hub keeps them (the ETH/BTC view, TAO price's BTC view). Pure: its only run-time
// import is the hub's own pure candle module, by its .ts path (the tests load it with Node's type stripping).
//
// btcDays runs INSIDE the cached reads (hub-hl-btc-1d-v3 and hub-hl-eth-1d-v1 in lib/hub/sources-sentiment.ts); its
// output is what the cache holds.
import { DAY_MS } from "./candles.ts";
import type { Candle } from "./types";

/** A BTC daily close: [UTC day (whole days since Jan 1, 1970), close in USD]. The last is today's while that day is still open. */
export type BtcDay = [day: number, close: number];
/** Hyperliquid's BTC perpetual daily closes, oldest first. (Entries written before Dec 21, 2026 also hold `opens`, the
 * month opens of the BTC cycle tiles that went with Fear & Greed; nothing reads them.) */
export type BtcDaily = { days: BtcDay[] };

/**
 * Daily candles -> [UTC day, close] (the cache keeps the close only), traded days only. Hyperliquid's BTC daily series
 * starts on Aug 19, 2020, but every candle before Feb 26, 2023 (921 days) has zero volume and zero trades: prices
 * filled in from a source it does not name. A candle with no volume is left out, so the chart shows only prices that
 * traded on Hyperliquid.
 */
export function btcDays(candles: Candle[]): BtcDay[] {
  return candles.filter((k) => k[5] > 0).map((k) => [Math.floor(k[0] / DAY_MS), k[4]]);
}
