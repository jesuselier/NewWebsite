// One short definition per metric, shown in each section's "How these numbers are measured" list. Wording from the
// data spec (DATA.md sections 3.3 and 5) and BUILD-SPEC section 8. Plain words, no dashes. Pure: no run-time imports.

export type Definition = { term: string; text: string };

export const WHALE_DEFINITIONS: Definition[] = [
  {
    term: "Tracked accounts",
    text: "Open positions of the 150 largest Hyperliquid accounts that traded in the last 30 days, from Hyperliquid's public leaderboard. The protocol vault (HLP) is excluded. Large accounts include market makers, so some positions are hedges.",
  },
  {
    term: "Scope",
    text: "Crypto perps on Hyperliquid's main market only: stock, index and commodity perps on builder-deployed markets (such as xyz:SP500) are not read. The same accounts can hold more there, so every total on this page is for the main market.",
  },
  { term: "Notional", text: "Position size times the mark price, in US dollars." },
  { term: "Mark", text: "The price Hyperliquid values a coin's positions at: their notional divided by their size, at the latest read. One per coin, the same in the table and the liquidation chart." },
  { term: "Unrealized PnL", text: "Profit or loss if the position closed at the mark price now." },
  {
    term: "Leverage",
    text: "The account's leverage setting for that coin, as Hyperliquid shows it. Actual exposure versus equity can be lower.",
  },
  {
    term: "Liquidation price",
    text: "The mark price at which Hyperliquid would force the position closed. For a cross margin position it assumes the account's other positions stay where they are. None means there is no liquidation price at the account's current equity.",
  },
  {
    term: "Liquidation band",
    text: "The liquidation chart adds up the notional of every tracked position whose liquidation price falls in the same band of price. One band is about 2.5% of the mark, rounded to a round number (BTC $2,000).",
  },
  { term: "Long vs short", text: "Total long and short notional held by the tracked accounts in each coin." },
  {
    term: "Top traders PnL",
    text: "Hyperliquid's leaderboard PnL for the last 30 days: the change in account value, net of deposits and withdrawals. Only accounts that traded at least $1M in the window are ranked, so accounts that did not trade (mostly spot holders) drop out. Addresses only, never display names.",
  },
  {
    term: "Holds now",
    text: "What a top trader holds at the latest read: net long or net short is total long notional minus total short notional, crypto perps on Hyperliquid's main market only. Under $100K reads No positions.",
  },
];

/**
 * Bittensor definitions (DATA.md section 5). The chain's own limits (slots, protection period, emission) are filled in
 * from the latest read when there is one.
 */
export function bittensorDefinitions(live: { subnetLimit: number; immunityBlocks: number; blockEmissionTao: number } | null): Definition[] {
  const slots = live ? `${live.subnetLimit} ` : "";
  const protection = live
    ? `${String(live.immunityBlocks).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} blocks, about ${Math.round((live.immunityBlocks * 12) / 86_400)} days`
    : "a set number of blocks";
  return [
    {
      term: "TAO price",
      text: "Hyperliquid's TAO perpetual mark price; the chart draws its daily candles. If Hyperliquid is unavailable or its price is more than 3 minutes old, the Bittensor chain's own TAO/USD oracle, labelled as such, and n/a when neither is available. Every US dollar figure in this section uses it.",
    },
    {
      term: "First halving",
      text: "TAO emission halved when TAO issued crossed 10.5 million, at block 7,103,975 on Dec 15, 2025 (read from the chain's archive). The next halving comes at 15.75 million.",
    },
    {
      term: "Subnet slots",
      text: `Subnets registered, out of the chain's limit of ${slots}slots. When every slot is full, each new registration removes the first subnet on the deregistration line.`,
    },
    { term: "Price TAO", text: "What one subnet token (alpha) costs in TAO in its pool right now, from the chain's own price." },
    { term: "Price USD", text: "Price in TAO times the TAO price above." },
    { term: "Market cap TAO", text: "Price in TAO times all of the subnet's tokens: in the pool plus held by stakers." },
    { term: "Pool TAO", text: "TAO held in the subnet's pool. Thin pools move a lot on small trades." },
    {
      term: "Emission share",
      text: "Share of the TAO the chain paid to all subnets in the latest block, counting TAO added to the pool and TAO spent on chain buybacks.",
    },
    {
      term: "vs EMA",
      text: "Price now compared with the chain's slow moving average (EMA) price. Emission and the deregistration line follow the average. New subnets start with a low average, so large gaps on new subnets are normal.",
    },
    {
      term: "Alpha price change (7D, 30D)",
      text: "A subnet token's price in TAO now compared with its price 50,400 blocks (7 days) and 216,000 blocks (30 days) ago. New when the subnet registered after that block.",
    },
    { term: "Protection", text: `A new subnet cannot be removed for ${protection} after it registers.` },
    {
      term: "Dereg line",
      text: "One of the ten unprotected subnets with the lowest average (EMA) price, in the order they would be removed. Checked against the chain's own answer (get_subnet_to_prune) on every read; if the two ever differ, no rank is shown.",
    },
    { term: "Thin pool", text: "The pool holds less than 1,000 TAO (our threshold)." },
    { term: "Not started", text: "The owner has not started the subnet yet, so it has had no emission." },
    { term: "Emission off", text: "The chain has this subnet's emission switched off." },
    {
      term: "Source",
      text: "Read from the Bittensor chain through a public Opentensor node every 5 minutes, all values from one finalized block. Subnet names are set by their owners.",
    },
    {
      term: "Archive reads",
      text: "Prices from the last 30 days are read once an hour from Opentensor's public archive node: one sample a day plus the blocks exactly 7 and 30 days back, each computed by the chain's own price code at that block. A day the node could not answer is left as a gap, never filled in.",
    },
  ];
}
