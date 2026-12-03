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

/** The Bittensor section's lines: the chain and archive sources, then alpha price, emission share and EMA. */
export function bittensorDefinitions(): Definition[] {
  return [
    { term: "Source", text: "The Bittensor chain through Opentensor's public node every 5 minutes; TAO price from Hyperliquid." },
    { term: "History", text: "Opentensor's public archive node, hourly: one sample a day and the blocks 7 and 30 days back." },
    { term: "Alpha price", text: "A subnet token's price in TAO, in its pool." },
    { term: "Emission share", text: "Share of the TAO the chain paid to all subnets in the latest block." },
    { term: "EMA", text: "The chain's slow moving average of alpha price; emission and the deregistration line follow it." },
  ];
}
