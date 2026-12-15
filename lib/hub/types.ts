// Shared types for the Swarm data hub (joinswarm.ai/). Type-only: importing this module adds nothing at run time.

/**
 * Which freshness bands a panel uses (lib/hub/freshness.ts), one per cached source in lib/hub/sources.ts:
 * marks (Hyperliquid's perp marks: the TAO "Now" and the crypto heatmap),
 * whales (the whale accounts' long and short notional), tao (TAO daily candles), bittensor (the 5-minute chain snapshot),
 * bthist (30 days of alpha prices from the archive node), sentiment (Fear & Greed readings and BTC daily closes,
 * lib/hub/sources-sentiment.ts), btroot (the hourly root metagraph read: how concentrated root stake is), btnet (the
 * archive's day blocks for Supply and Stake flow, lib/hub/supply.ts: a new one a day), funding (TAO's hourly funding on
 * Hyperliquid, 90 days, the TAO perp panel).
 */
export type SourceId = "marks" | "whales" | "tao" | "bittensor" | "bthist" | "sentiment" | "btroot" | "btnet" | "funding";

/**
 * What a loader in lib/hub/sources.ts hands the page. `asOf` is when the source itself was read (for whales, the
 * oldest account answer; for the chain, the block's timestamp), in ms since the epoch, never the render time.
 * Loaders never throw: a source with no good entry at all comes back as SourceFail.
 */
export type SourceOk<T> = { ok: true; data: T; asOf: number; source: string };
export type SourceFail = { ok: false; source: string; reason: "unreachable" | "bad-data" | "not-built" };
export type SourceResult<T> = SourceOk<T> | SourceFail;

// ---------------------------------------------------------------------------------------------------------------
// Hyperliquid: marks (hub-marks-v4)

/**
 * One listed perpetual on Hyperliquid's main dex, by its own name (never by index). Prices are per unit of the perp:
 * a "k" perp (kPEPE, kBONK, ...) trades 1,000 of the token, so its prices are per 1,000.
 */
export type CoinMark = {
  /** Hyperliquid's name, as it is ("BTC", "kPEPE"). */
  coin: string;
  /** Mark price, USD, finite and positive. */
  markPx: number;
  /** Mid price (the book's best bid and ask), USD, when the answer has a finite positive one: the price the hub shows
   * for the crypto heatmap and TAO, so the server's tiles and the browser's live mids (allMids) are the same kind of
   * price. Absent in an entry cached before Dec 7, 2026, and for a perp with an empty book (the mark stands in). */
  midPx?: number;
  /** Mark price 24 hours ago, USD, finite and positive: the 24H change is markPx / prevDayPx - 1. */
  prevDayPx: number;
  /** 24 hour notional volume, USD (dayNtlVlm), or null when the answer's value cannot be read. */
  dayNtlVlm: number | null;
  /** Open interest in units of the perp (openInterest), or null when it cannot be read; times markPx it is USD. */
  openInterest: number | null;
};

/**
 * Every listed perp with a usable mark (delisted ones and rows without a mark are absent), in Hyperliquid's order, and
 * how many perps the answer listed (`listed`: not delisted, whether or not their row could be read). Since v4 (Dec 14,
 * 2026) also the few TAO perp fields the TAO perp panel needs beyond TAO's row in `coins` (`taoPerp`, null when TAO is
 * not listed).
 */
export type MarksData = { coins: CoinMark[]; listed: number; taoPerp: TaoPerpCtx | null };

/**
 * The TAO perp's context fields the hub keeps beyond its mark row (hub-marks-v4, Dec 14, 2026), each null when the
 * answer's value cannot be read: funding, the rate for the hour being accrued (a fraction an hour, signed: positive,
 * longs pay shorts); premium, the impact price premium that funding averages (signed fraction); oraclePx, Hyperliquid's
 * oracle (index) price, USD; dayBaseVlm, the 24 hour volume in TAO; maxLeverage, the meta's maximum leverage.
 */
export type TaoPerpCtx = {
  funding: number | null;
  premium: number | null;
  oraclePx: number | null;
  dayBaseVlm: number | null;
  maxLeverage: number | null;
};

// ---------------------------------------------------------------------------------------------------------------
// Hyperliquid: whales (hub-whale-candidates-v3, hub-whales-v6)

/**
 * Long and short notional per coin over the 150 whale accounts (position counts for the tooltip), and since Dec 14,
 * 2026 each side's size weighted average entry price (sum of |size| x entry over sum of |size|, USD per coin; null
 * when the side holds no position or one of its positions has no readable entry, so an average never covers only
 * part of a side) and its unrealized profit and loss (the sum of Hyperliquid's unrealizedPnl at the read, USD; 0 with
 * no position, null when one of its positions has none). Never recomputed from live prices.
 */
export type CoinSplit = {
  coin: string;
  longUsd: number;
  shortUsd: number;
  longN: number;
  shortN: number;
  accounts: number;
  longEntry: number | null;
  shortEntry: number | null;
  longPnl: number | null;
  shortPnl: number | null;
};

/** A whale account from the leaderboard file: the 150 with the largest account value that traded in 30 days. */
export type WhaleCandidate = { address: string; accountValue: number };

/** What Long vs short shows: sums, averages and counts only (never a position), about 34 KB (Dec 14, 2026: 176 coins). */
export type WhalesData = {
  /** Long and short notional per coin over every tracked account, largest total first (all coins). */
  byCoin: CoinSplit[];
  /** Accounts asked, accounts that answered, accounts holding at least one position, open positions (150 whale accounts). */
  accountsQueried: number;
  accountsAnswered: number;
  accountsWithPositions: number;
  positionsTotal: number;
  /**
   * v6 (Dec 14, 2026): per coin, the largest single account's notional on each side (USD; 0 with no position on that
   * side), for the TAO perp panel's concentration guard only. A number, never an address; never shown, never sent to
   * the browser. Same coins and order as byCoin.
   */
  largest: CoinLargest[];
};

/** One coin's largest single account notional per side (USD), for a concentration guard (WhalesData.largest). */
export type CoinLargest = { coin: string; long: number; short: number };

// ---------------------------------------------------------------------------------------------------------------
// Hyperliquid: candles (hub-hl-tao-1d-v1, hub-hl-btc-1d-v2)

/** A candle as numbers: [open time ms, open, high, low, close, volume in coins]. */
export type Candle = [t: number, o: number, h: number, l: number, c: number, v: number];

/** TAO perpetual daily candles since listing (Feb 19, 2024), oldest first; the last one is today, in progress. */
export type TaoCandles = { candles: Candle[] };

// ---------------------------------------------------------------------------------------------------------------
// Bittensor: snapshot (hub-bittensor-v2) and history (hub-bt-history-v1)

/** One subnet in the screener (root, netuid 0, is not a subnet here). Amounts in TAO; alpha prices in TAO per alpha. */
export type SubnetRow = {
  netuid: number;
  /** The owner's on-chain name, cleaned (control and bidi characters removed, dashes mapped to "-", 40 characters). */
  name: string;
  /** Spot price in the pool (SwapRuntimeApi), TAO per alpha; null when the chain gives none. */
  priceTao: number | null;
  /** The chain's moving (EMA) price, TAO per alpha; 0 before the subnet starts. */
  emaTao: number;
  /** priceTao / emaTao - 1; null when the EMA is 0. */
  priceVsEma: number | null;
  /** priceTao x (alpha in the pool + alpha held outside it), TAO. */
  marketCapTao: number | null;
  /** TAO in the subnet's pool. */
  poolTao: number;
  /** Share of the TAO paid to all subnets in the latest block (fraction). */
  emissionShare: number | null;
  registeredAt: number;
  /** Days of protection (immunity) left, or null when no longer protected. */
  protectedDaysLeft: number | null;
  /** The subnet has had its first emission (FirstEmissionBlockNumber is set). */
  started: boolean;
  /** false: root switched the subnet's emission off (SubnetEmissionEnabled). */
  emissionOn: boolean;
  /** Place on the deregistration line among unprotected subnets (1 = next), or null (protected, or not checked). */
  deregRank: number | null;
  /** Pool holds less than 1,000 TAO. */
  thinPool: boolean;
  /** Alpha in the pool (hub-bittensor-v3); absent in older snapshots. */
  alphaInTao?: number;
  /** Swap.FeeRate as stored, parts of 65,535 (33 = 0.05%); null when it could not be read (hub-bittensor-v3). */
  feeRate?: number | null;
};

export type BittensorNetwork = {
  block: number;
  specVersion: number;
  blockEmissionTao: number;
  /** Sum the shares are taken over: TAO paid to all subnets in the latest block. */
  paidToSubnetsPerBlockTao: number;
  subnetsUsed: number;
  subnetLimit: number;
  cleanupQueue: number;
  /** All slots taken: the next subnet to register removes the first one in line. */
  pruneRequiredNow: boolean;
  immunityBlocks: number;
  /** The chain's own answer (get_subnet_to_prune). */
  chainToPrune: number | null;
  /** Our ranking's first in line equals the chain's answer; on "mismatch" no rank is shown. */
  deregCheck: "match" | "mismatch";
  /** The chain's TAO/USD oracle, when fed within the last hour (only used when Hyperliquid is unavailable). */
  oracleTaoUsd: { usd: number; fedAtBlock: number } | null;
};

export type BittensorData = {
  network: BittensorNetwork;
  subnets: SubnetRow[];
  /** Staking and registration (hub-bittensor-v3, Dec 14, 2026); absent in older snapshots and test fixtures. */
  staking?: BtStaking;
};

/** One archive sample: alpha prices of every subnet at one block. */
export type AlphaSample = {
  block: number;
  /** Timestamp.Now at the block, ms. */
  ts: number;
  /** [netuid, TAO per alpha], netuid ascending, root (0) left out. */
  prices: [netuid: number, price: number][];
};

/**
 * 30 days of alpha prices (BUILD-SPEC 7.6): samples at head - 216,000, every multiple of 7,200 after it, head - 50,400
 * and the head, oldest first. A sample the archive could not answer or we could not decode is missing (a gap, never
 * interpolated).
 */
export type BtHistory = {
  /** The archive's finalized head when read. */
  head: number;
  headTs: number;
  specVersion: number;
  samples: AlphaSample[];
};

// ---------------------------------------------------------------------------------------------------------------
// Bittensor: staking and registration (hub-bittensor-v3, hub-bt-root-v1; Dec 14, 2026, lib/hub/staking.ts)

/** The root gate: the moving prices of the subnets the chain emits to, added up; open (root is paid) above 1. */
export type BtGate = { sum: number; subnets: number; open: boolean };

/**
 * TAO a day each role is paid over the subnets the chain emits to (`subnets` of them), alpha valued at spot: miners,
 * the subnets' own stakers (validators and their nominators), owners, root stakers, gamma (sent on to other subnets),
 * burned and recycled alpha; `total` is all of it.
 */
export type BtRoles = {
  miners: number;
  subnetStakers: number;
  owners: number;
  root: number;
  gamma: number;
  burned: number;
  recycled: number;
  total: number;
  subnets: number;
};

/** The cost to register a subnet (TAO) and what moves it. */
export type BtRegistration = {
  /** The chain's own answer (get_network_registration_cost). */
  costTao: number;
  /**
   * Our copy of root.rs gives the same rao; when it does not, floorBlocks, decayPerBlockTao and decayIntervalBlocks are
   * null and the chain's cost still shows.
   */
  formulaMatches: boolean;
  // root.rs's inputs, null when unread
  minTao: number | null;
  lastLockTao: number | null;
  /** TAO the cost falls each block (last lock cost over the decay interval). */
  decayPerBlockTao: number | null;
  /** NetworkLockReductionInterval scaled by the block emission, blocks. */
  decayIntervalBlocks: number | null;
  /** Blocks until the cost reaches the floor if no subnet registers (0 at the floor), or null. */
  floorBlocks: number | null;
  lastRegBlock: number | null;
  rateLimitBlocks: number | null;
  /** The first block a new subnet may register (the last registration plus the rate limit). */
  nextWindowBlock: number | null;
};

/** Network staking totals and what the roles are paid (TAO; fractions for TaoWeight and the takes). null: unknown. */
export type BtStaking = {
  issuedTao: number;
  stakeTao: number | null;
  /** TAO in root's pool (SubnetTAO[0]): what root stakers hold. */
  rootTao: number;
  taoWeight: number | null;
  maxTake: number | null;
  minTake: number | null;
  /** BetaIndexSnapshot: the basket index level (stake_level) and the block it was taken at. */
  betaIndex: { level: number; block: number } | null;
  gate: BtGate | null;
  roles: BtRoles | null;
  registration: BtRegistration | null;
};

/** Root concentration (hub-bt-root-v1): counts and shares only, never a key. */
export type BtRoot = {
  block: number;
  /** Root UIDs in the metagraph, those with any stake, and those holding a validator permit (null when unknown). */
  uids: number;
  withStake: number;
  permits: number | null;
  /** Their tao_stake added up, TAO (the shares' denominator). */
  sumTao: number;
  top1: number;
  top5: number;
  top10: number;
  /** The fewest UIDs holding more than half of it. */
  half: number;
};

// ---------------------------------------------------------------------------------------------------------------
// Hyperliquid: TAO funding history (hub-hl-tao-funding-v1; Dec 14, 2026, market track B5)

/** One hourly funding payment: the UTC hour it was paid (ms, a whole hour) and the rate (a fraction of notional an hour,
 * signed: positive, longs pay shorts). */
export type FundingRow = [t: number, rate: number];

/** TAO's hourly funding on Hyperliquid over the last 90 days, oldest first, one row an hour paid (gaps stay gaps). */
export type FundingData = { rows: FundingRow[] };
