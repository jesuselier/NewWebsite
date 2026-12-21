// "Sources and method" in the footer (one closed details): one line per source, then a few one-line definitions,
// grouped under the section names. Data lines (totals, read times, counts) are in each panel's info disclosure. Plain
// words, no dashes. Pure: no run-time imports.

export type Definition = { term: string; text: string };

/** The Trending panel's other two views, Perps and ETH/BTC (Trending's own lines: lib/hub/trending.ts). */
export const SENTIMENT_DEFINITIONS: Definition[] = [
  { term: "Funding", text: "Each perp's Hyperliquid funding rate for the hour, x 8,760 a year; positive: longs pay shorts." },
  { term: "Perps totals", text: "Open interest (size x mark) and 24h volume over every listed main market perp but TAO, as of the page's last refresh." },
  { term: "ETH/BTC", text: "ETH daily close over BTC daily close, same UTC day, Hyperliquid perps (traded days from Feb 26, 2023); today at the live mids." },
];

/** The Crypto heatmap's lines (Market sentiment, after the Trending panel's). */
export const MARKET_DEFINITIONS: Definition[] = [
  { term: "Heatmap source", text: "Hyperliquid public API: perps on the main market, by Hyperliquid's own names; volume and open interest as of the page's last refresh, prices every 5 seconds while the page is open." },
  { term: "Perps", text: "Every listed perp with 24h volume; a k perp (kPEPE) trades 1,000 of the token, its price per 1,000." },
  { term: "Heatmap tile", text: "Area: 24h trading volume or open interest, in USD. Colour: the 24h change of the price (Hyperliquid's mid against the mark 24 hours before) as the tile shows it, grey at 0.0%, coral down, teal up." },
  { term: "Top mover", text: "The largest 24h move, up or down, among perps with $10M or more of 24h volume, in either tile size." },
  {
    term: "Gainers, Losers 24H",
    text: "The 5 largest 24h rises and the 5 largest falls among the same perps, each only on its own side; ordered at each page refresh, their prices move every 5 seconds in between.",
  },
];

/**
 * The Bittensor group's first line (Dec 16, 2026: "Bittensor subnet analytics" for search, the plan's exact copy): the
 * section's main panels by their titles, in the page's order. Two panels are not named: Bittensor announcements (it
 * shows only with posts) and Largest subnets, 30 days (between Staking and Emission share; naming it would take the
 * line to 259 characters, past the 244 that tests/hub-bt-blank.test.mjs allows a line).
 */
export const COVERS: Definition = {
  term: "Covers",
  text: "TAO price in USD or BTC; each subnet's price, market cap, volume and flow (Subnet heatmap, Subnet screener); Sum of subnet prices; Stake flow; Subnet shorts; Supply and halving; Staking; Emission share; Deregistration watch; TAO DCA.",
};

/**
 * The Bittensor section's lines in the panels' order, top to bottom (Jesus's order, Dec 16, 2026): what the section
 * covers (COVERS), the chain and archive sources, then Bittensor announcements (only while its panel is on the page),
 * TAO price (its USD view's lines, then its BTC view's, TAO vs BTC's until then), the Subnet heatmap, the Subnet
 * screener (alpha price, liquidity, volume, flow, the τ or $ switch, root proportion, the detail's Cost 100 τ), Sum of
 * subnet prices, Stake flow, Subnet shorts, Supply and halving, Staking (Largest subnets, 30 days has no lines of its
 * own), Emission share and EMA, the Deregistration watch's registration cost, then TAO DCA, the section's last panel.
 */
export function bittensorDefinitions(opts: { announcements?: boolean } = {}): Definition[] {
  return [
    COVERS,
    { term: "Source", text: "The Bittensor chain through Opentensor's public node; TAO price from Hyperliquid, and the chain's own oracle for USD figures when Hyperliquid's is missing or over 3 minutes old (Hyperliquid's last price when the chain has none)." },
    { term: "History", text: "Opentensor's public archive node, hourly: one sample a day and the blocks 1, 7 and 30 days back." },
    {
      term: "Live",
      text: "While the page is open, every subnet's alpha price at the newest finalized block (every 12 seconds) and the TAO price from Hyperliquid (every 5 seconds); changes are measured from the same archive blocks.",
    },
    // Bittensor announcements, the section's first panel, only while it is on the page
    ...(opts.announcements ? ANNOUNCE_DEFINITIONS : []),
    // TAO price, its USD view
    { term: "TAO this month", text: "TAO now against the open of this UTC month's first daily candle on Hyperliquid; the month turns at 00:00 UTC." },
    { term: "TAO record close", text: "TAO's highest UTC daily close on Hyperliquid (MEXC spot before Feb 19, 2024), completed days only; From record close is TAO now against it." },
    { term: "50D and 200D avg", text: "The mean of TAO's last 50 or 200 completed UTC daily closes on Hyperliquid (MEXC spot before Feb 19, 2024), drawn on 90D, 1Y and ALL; today's open day is not counted." },
    // TAO price, its BTC view (TAO vs BTC)
    {
      term: "TAO/BTC",
      text: "TAO's price in BTC: the TAO close over the BTC close of the same UTC day on Hyperliquid (MEXC spot before Feb 19, 2024), today the live TAO mid over the live BTC mid. Sats: BTC times 100,000,000.",
    },
    { term: "Ratio change", text: "TAO/BTC now against its close 7 or 30 UTC days before today, or on Dec 31 of last year (YTD); a day without both closes reads n/a." },
    { term: "TAO/BTC 200D avg", text: "The mean of the last 200 completed daily TAO/BTC ratios, drawn on 90D, 1Y and ALL; vs 200D avg is TAO/BTC now against it." },
    {
      term: "Correlation 30D",
      text: "Pearson correlation of TAO's and BTC's daily log returns over the last 30 completed UTC days both have; beta is their covariance over the variance of BTC's returns. How to read this adds 90D and 1Y (90 and 365 returns).",
    },
    { term: "Volatility 30D", text: "The sample standard deviation of the same 30 daily log returns times the square root of 365, a yearly figure. How to read this adds 90D and 1Y (90 and 365 returns)." },
    // the Subnet heatmap, the Subnet screener, Sum of subnet prices
    { term: "Subnet heatmap", text: "Area: a subnet's market cap in TAO. Colour: its 1H, 1D or 1W change, the screener's numbers." },
    subnetExtra("Subnet gainers, losers"),
    { term: "Alpha price", text: "A subnet token's price in TAO, in its pool." },
    { term: "Liquidity", text: "The TAO in a subnet's pool, the side that alpha trades against." },
    {
      term: "Vol 24h",
      text: "TAO swapped through a subnet's pool in the 24 hours to the archive block: buys and sells, the chain's own buybacks and other protocol swaps included. From SubtensorModule.SubnetVolume.",
    },
    {
      term: "Flow",
      text: "TAO staked into a subnet's pool less TAO unstaked, emission and buybacks not counted: 1 day in the screener, 7 in a detail. new: younger than the window. Empty: left out.",
    },
    { term: "Vol/Cap", text: "Vol 24h over market cap." },
    {
      term: "τ or $",
      text: "The screener's Price, MCap, Vol 24h, Flow and Liquidity in TAO, or in USD at the page's TAO price (live); the 1H to 1M changes stay changes of the TAO price. A subnet's detail shows both.",
    },
    {
      term: "Root Prop",
      text: "The chain's RootProp: root's TAO weighted stake over that plus the subnet's alpha issuance. Blank, never n/a, for a subnet not started or switched off whose value is not read; its Emission cell says which.",
    },
    subnetExtra("Cost 100 τ"),
    { term: "Sum of prices", text: "Every subnet's alpha price in TAO added up, root left out; a day missing a reading has no sum." },
    subnetExtra("Subnet vol 24h"),
    // Stake flow, Subnet shorts, Supply and halving, Staking
    ...FLOW_DEFINITIONS,
    ...SHORTS_DEFINITIONS,
    ...SUPPLY_DEFINITIONS,
    ...STAKING_DEFINITIONS,
    // Emission share, the Deregistration watch
    { term: "Emission share", text: "Share of the TAO the chain paid to all subnets in the latest block." },
    { term: "EMA", text: "The chain's slow moving average of alpha price; emission and the deregistration line follow it." },
    ...REGISTRATION_DEFINITIONS,
    // TAO DCA, the section's last panel
    {
      term: "TAO DCA",
      text: "A fixed dollar amount of TAO bought every day, week or month (the same day each month, or its last day) from the range's first day, at that UTC day's close on Hyperliquid (MEXC spot before Feb 19, 2024), today's live. No fees or slippage.",
    },
    { term: "DCA value", text: "TAO held times the TAO price now (live); profit is value less invested; average cost is invested over TAO held." },
    { term: "Lump sum", text: "The same total invested all at once at the first buy's price, valued at the TAO price now." },
  ];
}

/** The Bittensor announcements panel's line (Announcements.tsx), first in the Bittensor list after its sources when it shows. */
export const ANNOUNCE_DEFINITIONS: Definition[] = [
  {
    term: "Bittensor announcements",
    text: "Posts from Bittensor's #announce channel on Discord, read through a private channel that follows it: the newest 5, newest first, times in UTC. Their words, not Swarm's: the greeting is left out, dashes read as commas or \"to\".",
  },
];

/** The Attention Cycle section's lines: the thesis's source, the boom's and the proof's figures, the multiple. */
export const ATTENTION_DEFINITIONS: Definition[] = [
  { term: "Source", text: "Jesus Martinez, THE ATTENTION CYCLE, his pinned X Article of Aug 7 2026: the Law quoted verbatim, the cycle drawn from its argument." },
  { term: "Pandemic boom", text: "Newzoo's global games market forecasts and the 2019 to 2021 gaming stock prices, as the thesis reports them." },
  { term: "2021 proof", text: "Each run's starting price and 2021 peak as the thesis states them: the 2020 lows of SAND, AXS and GALA, Activision's Feb 2019 price and Unity's IPO price. Roblox has no multiple: its start was a direct listing's reference price." },
  { term: "Multiple", text: "Peak divided by the starting price, as the thesis states it, or computed from its prices and marked so (Unity)." },
];

// ---------- Chain track, B1 (Dec 14, 2026): the Staking panel and the Deregistration watch's registration cost.
/** The Staking panel's lines (lib/hub/staking.ts), in the Bittensor list after Subnet shorts'. */
export const STAKING_DEFINITIONS: Definition[] = [
  { term: "Root yield", text: "Root stakers' TAO a day times 365 over the TAO staked on root, their alpha valued at spot. The take column is after the largest take a validator may charge. 0% while the root gate is closed." },
  { term: "After inflation", text: "One plus the gross root yield, over one plus inflation (TAO minted a year over TAO issued), less one: what root stake earns against dilution." },
  { term: "Root gate", text: "Open while the moving prices of the subnets the chain emits to add up to more than 1. While it is closed root is paid nothing and its alpha is recycled." },
  { term: "Staked", text: "The chain's total stake over TAO issued." },
  { term: "Hold half of root", text: "The fewest root UIDs whose TAO stake adds up to more than half of all root UIDs' stake, from the root metagraph, read hourly. Counts and shares only; no validator is named." },
  {
    term: "Emission by role",
    text: "Each subnet's alpha emission a day at its spot price, split by its emission weights (owners, miners, subnet stakers: validators and their stakers, root stakers, burned alpha, recycled alpha, gamma), over the subnets the chain emits to.",
  },
];
/** The Deregistration watch's registration cost line, in the Bittensor list before TAO DCA's (its panel is TAO DCA's neighbour). */
export const REGISTRATION_DEFINITIONS: Definition[] = [
  { term: "Registration cost", text: "The chain's cost to register a subnet now. It doubles at each registration, then falls by the same amount each block to its floor; the floor time assumes no subnet registers meanwhile." },
];

// ---------- Chain track, B3 and B6 (Dec 14, 2026): Supply and halving, Stake flow.
/** The Supply and halving panel's lines (lib/hub/supply.ts), in the Bittensor list after Subnet shorts'. */
export const SUPPLY_DEFINITIONS: Definition[] = [
  { term: "TAO issued", text: "The chain's TotalIssuance at the snapshot block, in TAO: what has been minted, less what was burned or recycled. The cap is 21,000,000." },
  {
    term: "Next halving",
    text: "Block emission halves each time TAO issued passes 21M x (1 - 2^-n): 10.5M, then 15.75M. The date is the TAO to go at the runtime's block emission, 12 s a block, from the snapshot's block time.",
  },
  { term: "Yearly inflation", text: "Block emission times 7,200 blocks a day times 365, over TAO issued; in $, that TAO at the live TAO price." },
  {
    term: "Net issued 30D",
    text: "TAO issued now less TAO issued at the first day block of the last 30 days (a multiple of 7,200 after the block 216,000 back, so 29 to 30 days); a day is that over the days between their block times. In $, at the window's average daily close.",
  },
  { term: "Market cap", text: "TAO issued times the page's TAO price, live with Hyperliquid's TAO mid; FDV is 21,000,000 times it. Not a circulating supply figure." },
  {
    term: "Supply line",
    text: "TAO issued from Finney genesis, Mar 20, 2023, every 216,000 blocks (30 days at 12 s) and at each step, then the snapshot: points to Dec 2026 are a committed seed read once from the archive node, newer ones read from it.",
  },
  {
    term: "Recount",
    text: "A one-block step in TotalIssuance, no TAO moved: a runtime upgrade recounting balances, stake and subnet locks. Marked: Apr 29, 2024 and Jul 7, 2025. Upgrades from mid 2024 into 2026 did it too, unmarked (Aug 2025: +27.7K, +58.4K τ).",
  },
  { term: "Root mint", text: "Sep 15, 2026, runtime 459: TAO minted into root's pool to match root's stakes, a one-block step in TotalIssuance." },
  {
    term: "Schedule",
    text: "From the snapshot: the runtime's block emission at 12 s a block, halving at 15.75M and 18.375M toward 21M. Emission only, so it runs ahead of the net pace. In $, at the live TAO price.",
  },
  {
    term: "Minted value",
    text: "The $ view: TAO minted by block emission (1 TAO a block to the first halving, 0.5 after) at each day's close, MEXC TAO/USDT to Feb 18, 2024, Hyperliquid after, summed from genesis. Steps are not in it.",
  },
];
/** The Stake flow panel's lines (lib/hub/supply.ts), in the Bittensor list after Sum of subnet prices'. */
export const FLOW_DEFINITIONS: Definition[] = [
  {
    term: "Stake flow",
    text: "TAO staked into a subnet's pool less TAO unstaked; not price. Shorts move a pool on neither counter and are not counted; their subnet's stake flow is. 1D and 7D as of the page's last refresh; 30D and 90D day by day block.",
  },
  { term: "Chain flow", text: "The chain's own TAO in and out of the same pools over the window, net: emission, buybacks, root claims. Pools is the same pools' change: net flow, chain flow, shorts and the pool tax." },
  {
    term: "Root TAO",
    text: "The change in TAO held by root's pool over the window. It also grows by root claims, which neither counter books, so it is not stake moved onto root. 30D and 90D leave out a day whose unbooked growth passes 10,000 τ (a root gap).",
  },
];

// ---------- Subnet shorts (Dec 16, 2026): the panel after Stake flow (lib/hub/shorts.ts). No numbers here: every limit
// the panel names is read from the chain with the shorts (its How to read this).
/** The Subnet shorts panel's lines, in the Bittensor list after Stake flow's. */
export const SHORTS_DEFINITIONS: Definition[] = [
  {
    term: "Subnet shorts",
    text: "Every open short in the chain's Lending pallet, read at the chain's head: size, proceeds, collateral and opening block from its storage; value, rate and end blocks from the chain's own position view; P&L from its close quote.",
  },
  { term: "Shorted value", text: "The alpha shorted, priced at each pool's price at the same block." },
];

// ---------- Subnets track, B4 (Dec 15, 2026): the subnet heatmap's lists, the screener detail's Cost 100 τ, Sum of
// subnet prices' Subnet vol 24h.
/**
 * The subnet extras' lines, each placed in the Bittensor list with its panel (page order, Dec 15, 2026 merge): Subnet
 * vol 24h after Sum of prices, Subnet gainers, losers after Subnet heatmap, Cost 100 τ (the screener detail's split
 * tile) after the screener's Root Prop. tests/hub-bt-sum.test.mjs and the I5 test check each is in the list once,
 * in that spot.
 */
export const SUBNET_EXTRA_DEFINITIONS: Definition[] = [
  {
    term: "Cost 100 τ",
    text: "In a subnet's detail: what a 100 TAO buy loses against the spot price, the swap fee (about 0.05%) included, from the pool's TAO, alpha and price at the chain snapshot. A sell of that size costs the same while pool weights are 0.5.",
  },
  {
    term: "Subnet vol 24h",
    text: "The screener's Vol 24h column added up: TAO swapped through every subnet's pool in the 24 hours to the archive block, subnets younger than that left out; $ at the page's TAO price, live.",
  },
  {
    term: "Subnet gainers, losers",
    text: "The subnet heatmap's lists: the 5 largest rises and falls over its window (1H, 1D or 1W) of subnets with 10,000 TAO market cap or more, the screener sorted by that window; ordered at each refresh, prices live.",
  },
];

function subnetExtra(term: string): Definition {
  const d = SUBNET_EXTRA_DEFINITIONS.find((x) => x.term === term);
  if (!d) throw new Error(`no subnet extra line ${term}`);
  return d;
}
