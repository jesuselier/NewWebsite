// "Sources and method" in the footer (one closed details): one line per source, then a few one-line definitions,
// grouped under the section names. Data lines (totals, read times, counts) are in each panel's info disclosure. Plain
// words, no dashes. Pure: no run-time imports.

export type Definition = { term: string; text: string };

export const WHALE_DEFINITIONS: Definition[] = [
  { term: "Source", text: "Hyperliquid public API: crypto perps on the main market, the 150 largest accounts active in 30 days, HLP excluded." },
  { term: "Notional", text: "Position size times the mark price, in USD." },
  { term: "Liquidation price", text: "Where Hyperliquid force-closes a position; cross margin assumes the account's other positions stay put." },
  { term: "Top traders PnL", text: "Hyperliquid's 30-day leaderboard PnL, net of deposits and withdrawals; accounts with $1M or more traded." },
];

/** The Crypto heatmap's lines (Market sentiment, after Fear & Greed's own, lib/hub/fng.ts). */
export const MARKET_DEFINITIONS: Definition[] = [
  { term: "Heatmap source", text: "Hyperliquid public API every minute: perps on the main market, by Hyperliquid's own names." },
  { term: "Perps", text: "Every listed perp with 24h volume; a k perp (kPEPE) trades 1,000 of the token, its price per 1,000." },
  { term: "Heatmap tile", text: "Area: 24h trading volume or open interest, in USD. Colour: the 24h change of the mark, from -13% to +13%." },
];

/** The Bittensor section's lines: the chain and archive sources, then alpha price, emission share and EMA. */
export function bittensorDefinitions(): Definition[] {
  return [
    { term: "Source", text: "The Bittensor chain through Opentensor's public node every 5 minutes; TAO price from Hyperliquid." },
    { term: "History", text: "Opentensor's public archive node, hourly: one sample a day and the blocks 1, 7 and 30 days back." },
    { term: "Alpha price", text: "A subnet token's price in TAO, in its pool." },
    { term: "Sum of prices", text: "Every subnet's alpha price in TAO added up, root left out; a day missing a reading has no sum." },
    { term: "Subnet heatmap", text: "Area: a subnet's market cap in TAO. Colour: its 1H, 1D or 1W change, the screener's numbers." },
    { term: "Emission share", text: "Share of the TAO the chain paid to all subnets in the latest block." },
    { term: "EMA", text: "The chain's slow moving average of alpha price; emission and the deregistration line follow it." },
  ];
}

/** The Attention Cycle section's lines: the thesis's source, the proof's sources, the two halves. */
export const ATTENTION_DEFINITIONS: Definition[] = [
  { term: "Source", text: "Jesus Martinez, THE ATTENTION CYCLE, his pinned X Article of Aug 7 2026: the Law quoted verbatim, the cycle drawn from its argument." },
  { term: "2021 proof", text: "The lows, peaks and multiples as the thesis states them; Microsoft's cash price per share from Activision Blizzard's 8-K, Jan 18 2022; AXS and GALA now from Hyperliquid's perp marks, read every minute." },
  { term: "Run up", text: "Low to peak, as a multiple of the low." },
  { term: "Round trip", text: "Peak to the later price shown, in percent. A multiple is never shown without it." },
];
