// One short definition per metric, shown in each section's "How these numbers are measured" list. Wording from the
// data spec (DATA.md sections 2.5, 3.3 and 4.3). Plain words, no dashes. Pure: no run-time imports.

export type Definition = { term: string; text: string };

export const PULSE_DEFINITIONS: Definition[] = [
  { term: "Price", text: "Hyperliquid perpetual mark price. It tracks spot closely but is not a spot price." },
  { term: "24h change", text: "Mark price now compared with 24 hours ago." },
  {
    term: "Funding",
    text: "Rate paid every hour. Positive means longs pay shorts. The yearly figure is the hourly rate x 24 x 365, not compounded.",
  },
  { term: "Open interest", text: "Total size of open positions, in coins and in US dollars at the mark price." },
  {
    term: "All Hyperliquid perps",
    text: "All listed core Hyperliquid perpetual markets. Excludes builder markets such as stock perps.",
  },
  {
    term: "24h volume",
    text: "US dollar value traded in the last 24 hours across all listed core Hyperliquid perpetual markets.",
  },
  { term: "Markets", text: "How many core perpetual markets are listed on Hyperliquid. Delisted markets are not counted." },
  {
    term: "Fear and greed",
    text: "Crypto Fear and Greed Index from alternative.me, 0 is extreme fear and 100 is extreme greed. It is led by Bitcoin and built from volatility, momentum and volume, social media, dominance and search trends. Updated once a day.",
  },
];

export const WHALE_DEFINITIONS: Definition[] = [
  {
    term: "Tracked accounts",
    text: "Open positions of the 150 largest Hyperliquid accounts that traded in the last 30 days, from Hyperliquid's public leaderboard. The protocol vault (HLP) is excluded. Large accounts include market makers, so some positions are hedges.",
  },
  { term: "Notional", text: "Position size times the mark price, in US dollars." },
  { term: "Mark", text: "The mark price Hyperliquid used for the position when it answered." },
  { term: "Unrealized PnL", text: "Profit or loss if the position closed at the mark price now." },
  {
    term: "Leverage",
    text: "The account's leverage setting for that coin, as Hyperliquid shows it. Actual exposure versus equity can be lower.",
  },
  {
    term: "Liquidation price",
    text: "Mark price at which Hyperliquid would liquidate the position. None means there is no liquidation price at the account's current equity.",
  },
  { term: "Long vs short", text: "Total long and short notional held by the tracked accounts in each coin." },
];

/**
 * Bittensor definitions (DATA.md sections 5.4 and 5.10). The chain's own limits (slots, protection period, emission)
 * are filled in from the latest read when there is one.
 */
export function bittensorDefinitions(live: { subnetLimit: number; immunityBlocks: number; blockEmissionTao: number } | null): Definition[] {
  const slots = live ? `${live.subnetLimit} ` : "";
  const protection = live
    ? `${String(live.immunityBlocks).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} blocks, about ${Math.round((live.immunityBlocks * 12) / 86_400)} days`
    : "a set number of blocks";
  const perBlock = live ? ` (${live.blockEmissionTao} TAO today)` : "";
  return [
    {
      term: "TAO price",
      text: "Hyperliquid's TAO perpetual mark price, the same price the Market pulse shows. If Hyperliquid is unavailable or its price is more than 3 minutes old, the Bittensor chain's own TAO/USD oracle, labelled as such, and n/a when neither is available. Every US dollar figure in this section uses it.",
    },
    { term: "TAO issued", text: "All TAO created so far, minus TAO the chain recycled." },
    {
      term: "Emission a day",
      text: `The chain's emission per block${perBlock} times 7,200 blocks a day, before recycling. Net is the change in TAO issued over the last 7,200 blocks, read from an archive node.`,
    },
    {
      term: "Next halving",
      text: "Emission halves when TAO issued reaches the next threshold (15.75 million, then 18.375 million). The month is a projection at the last day's net issuance (or at the gross emission when that is not available), not a date set by the chain.",
    },
    {
      term: "Root and subnet pools",
      text: "Root is TAO staked across the whole network instead of in one subnet. Subnet pools are the TAO inside all subnet pools. Both are shown as a share of TAO issued.",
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
      term: "Emission",
      text: "Share of the TAO the chain paid to all subnets in the latest block, counting TAO added to the pool and TAO spent on chain buybacks.",
    },
    {
      term: "vs EMA",
      text: "Price now compared with the chain's slow moving average (EMA) price. Emission and the deregistration line follow the average. New subnets start with a low average, so large gaps on new subnets are normal.",
    },
    { term: "Protection", text: `A new subnet cannot be removed for ${protection} after it registers.` },
    {
      term: "Dereg line",
      text: "One of the five unprotected subnets with the lowest average (EMA) price, the order in which they would be removed. Checked against the chain's own answer on every read; if the two ever differ, no rank is shown.",
    },
    { term: "Thin pool", text: "The pool holds less than 1,000 TAO (our threshold)." },
    { term: "Not started", text: "The owner has not started the subnet yet, so it has had no emission." },
    { term: "Emission off", text: "The chain has this subnet's emission switched off." },
    {
      term: "Source",
      text: "Read from the Bittensor chain through a public Opentensor node every 5 minutes, all values from one finalized block. Subnet names are set by their owners.",
    },
  ];
}
