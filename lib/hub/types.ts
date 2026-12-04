// Shared types for the Swarm data hub (joinswarm.ai/). Type-only: importing this module adds nothing at run time.

/**
 * Which freshness bands a panel uses (lib/hub/freshness.ts), one per cached source in lib/hub/sources.ts:
 * marks (Hyperliquid's perp marks: the TAO "Now", the crypto heatmap, The Attention Cycle's AXS and GALA round trips),
 * whales (whale positions, top-trader holdings), tao (TAO daily candles), bittensor (the 5-minute chain snapshot),
 * bthist (30 days of alpha prices from the archive node), sentiment (Fear & Greed readings and BTC daily closes,
 * lib/hub/sources-sentiment.ts).
 */
export type SourceId = "marks" | "whales" | "tao" | "bittensor" | "bthist" | "sentiment";

/**
 * What a loader in lib/hub/sources.ts hands the page. `asOf` is when the source itself was read (for whales, the
 * oldest account answer; for the chain, the block's timestamp), in ms since the epoch, never the render time.
 * Loaders never throw: a source with no good entry at all comes back as SourceFail.
 */
export type SourceOk<T> = { ok: true; data: T; asOf: number; source: string };
export type SourceFail = { ok: false; source: string; reason: "unreachable" | "bad-data" | "not-built" };
export type SourceResult<T> = SourceOk<T> | SourceFail;

// ---------------------------------------------------------------------------------------------------------------
// Hyperliquid: marks (hub-marks-v3)

/**
 * One listed perpetual on Hyperliquid's main dex, by its own name (never by index). Prices are per unit of the perp:
 * a "k" perp (kPEPE, kBONK, ...) trades 1,000 of the token, so its prices are per 1,000.
 */
export type CoinMark = {
  /** Hyperliquid's name, as it is ("BTC", "kPEPE"). */
  coin: string;
  /** Mark price, USD, finite and positive. */
  markPx: number;
  /** Mark price 24 hours ago, USD, finite and positive: the 24H change is markPx / prevDayPx - 1. */
  prevDayPx: number;
  /** 24 hour notional volume, USD (dayNtlVlm), or null when the answer's value cannot be read. */
  dayNtlVlm: number | null;
  /** Open interest in units of the perp (openInterest), or null when it cannot be read; times markPx it is USD. */
  openInterest: number | null;
};

/**
 * Every listed perp with a usable mark (delisted ones and rows without a mark are absent), in Hyperliquid's order, and
 * how many perps the answer listed (`listed`: not delisted, whether or not their row could be read).
 */
export type MarksData = { coins: CoinMark[]; listed: number };

// ---------------------------------------------------------------------------------------------------------------
// Hyperliquid: whales (hub-whale-candidates-v2, hub-whales-v2)

export type WhalePosition = {
  address: string;
  coin: string;
  side: "long" | "short";
  /** abs(szi), in coins. */
  size: number;
  /** positionValue: size x mark at the time Hyperliquid answered, USD. */
  notionalUsd: number;
  entryPx: number;
  /** positionValue / size: the mark Hyperliquid used for this position's notional and PnL. */
  markPx: number;
  unrealizedPnlUsd: number;
  /** The account's leverage setting for the coin. */
  leverage: number;
  leverageType: "cross" | "isolated";
  /** null: Hyperliquid reports no liquidation price at the account's current equity. */
  liquidationPx: number | null;
};

/** Long and short notional per coin over the 150 whale accounts (position counts for the tooltip). */
export type CoinSplit = { coin: string; longUsd: number; shortUsd: number; longN: number; shortN: number; accounts: number };

/** What a top trader holds now (read in the same minute as the whale positions). */
export type Holding = {
  longUsd: number;
  shortUsd: number;
  /** Open positions. */
  n: number;
  /** The largest position, or null with none. */
  largest: { coin: string; side: "long" | "short"; notionalUsd: number } | null;
  /**
   * With at least one position (absent in an entry cached before they were kept): the 5 largest positions and the 5
   * with the largest unrealized PnL (at most 10, largest notional first), and the unrealized PnL of all of them by side.
   */
  top?: { coin: string; side: "long" | "short"; notionalUsd: number; entryPx: number; unrealizedPnlUsd: number; leverage: number }[];
  upnl?: { long: number; short: number };
};

/** A leaderboard row ranked by 30-day PnL (HLP family removed, month volume at least $1M). No display names. */
export type TopTrader = {
  address: string;
  /** Leaderboard month PnL: change in account value net of deposits and withdrawals, USD. */
  pnl: number;
  roi: number;
  /** Month volume, USD. */
  vlm: number;
  accountValue: number;
};

export type WhaleCandidate = { address: string; accountValue: number };

export type WhalesData = {
  /** The largest open positions by notional, largest first (150 whale accounts). */
  positions: WhalePosition[];
  /** Long and short notional per coin over every tracked account, largest total first (all coins). */
  byCoin: CoinSplit[];
  /** Holdings of the top traders, by lowercase address; an address whose account did not answer is absent. */
  holdings: Record<string, Holding>;
  /** Accounts asked, accounts that answered, accounts holding at least one position (150 whale accounts only). */
  accountsQueried: number;
  accountsAnswered: number;
  accountsWithPositions: number;
  positionsTotal: number;
  /**
   * Top 15 by 30-day PnL, from the hourly leaderboard read (not part of the minute cache entry; getWhales joins it).
   * `asOf` is the leaderboard file's own time (its Last-Modified header, or when we read it).
   */
  topTraders: { asOf: number; rows: TopTrader[] };
};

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

export type BittensorData = { network: BittensorNetwork; subnets: SubnetRow[] };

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
