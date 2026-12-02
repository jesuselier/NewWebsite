// Shared types for the Swarm data hub (joinswarm.ai/). Type-only: importing this module adds nothing at run time.

/**
 * Which freshness bands a panel uses (lib/hub/freshness.ts), one per cached source in lib/hub/sources.ts:
 * marks (Hyperliquid TAO mark), whales (whale positions, ladders, top-trader holdings), paths (BTC/ETH/SOL/HYPE 4h
 * closes), tao (TAO daily candles), bittensor (the 5-minute chain snapshot), bthist (30 days of alpha prices from the
 * archive node).
 */
export type SourceId = "marks" | "whales" | "paths" | "tao" | "bittensor" | "bthist";

/**
 * What a loader in lib/hub/sources.ts hands the page. `asOf` is when the source itself was read (for whales, the
 * oldest account answer; for the chain, the block's timestamp), in ms since the epoch, never the render time.
 * Loaders never throw: a source with no good entry at all comes back as SourceFail.
 */
export type SourceOk<T> = { ok: true; data: T; asOf: number; source: string };
export type SourceFail = { ok: false; source: string; reason: "unreachable" | "bad-data" | "not-built" };
export type SourceResult<T> = SourceOk<T> | SourceFail;

// ---------------------------------------------------------------------------------------------------------------
// Hyperliquid: marks (hub-marks-v1)

/** One perpetual's mark, looked up by name (never by index). */
export type CoinMark = {
  coin: string;
  /** Hyperliquid perpetual mark price, USD (oracle price when the mark is missing). */
  markPx: number;
  /** Mark 24 hours ago, or null when Hyperliquid gives none. */
  prevDayPx: number | null;
  /** markPx / prevDayPx - 1, or null. */
  change24h: number | null;
};

/** Only the coins asked for that are listed and usable; a delisted or missing coin is simply absent. */
export type MarksData = { coins: CoinMark[] };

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

/** The coins the liquidation chart can switch between, in switch order. */
export type LiqCoin = "BTC" | "ETH" | "SOL" | "HYPE";

/** One price band of a liquidation ladder: positions whose liquidation price is in [lo, lo + step). */
export type LadderBand = {
  lo: number;
  longUsd: number;
  longN: number;
  shortUsd: number;
  shortN: number;
  /** The largest single position in the band and its side. */
  largestUsd: number;
  largestSide: "long" | "short";
};

/** Positions folded together (outside the 0.3 to 1.7 x mark span, or with no liquidation price). */
export type LadderFold = { n: number; usd: number; longN: number; longUsd: number; shortN: number; shortUsd: number };

export type LadderSide = {
  usd: number;
  n: number;
  /** Size-weighted average entry price, null with no positions. */
  avgEntry: number | null;
  /** Summed unrealized PnL, USD. */
  upnl: number;
};

/**
 * Whale liquidation prices for one coin, computed inside the cached whale read from ALL of the 150 accounts' positions
 * (lib/hub/liquidation.ts ladderFor, BUILD-SPEC 7.1). Bands are only the non-empty ones, low to high.
 */
export type Ladder = {
  coin: LiqCoin;
  /** sum(positionValue) / sum(|szi|): the price Hyperliquid used at the read, consistent with the liquidation prices. */
  mark: number;
  /** Band width in USD: bandStep(mark). */
  step: number;
  positions: number;
  accounts: number;
  long: LadderSide;
  short: LadderSide;
  bands: LadderBand[];
  /** Liquidation price above 1.7 x mark. */
  farAbove: LadderFold;
  /** Liquidation price below 0.3 x mark. */
  farBelow: LadderFold;
  /** liquidationPx null. */
  none: LadderFold;
};

/** What a top trader holds now (read in the same minute as the whale positions). */
export type Holding = {
  longUsd: number;
  shortUsd: number;
  /** Open positions. */
  n: number;
  /** The largest position, or null with none. */
  largest: { coin: string; side: "long" | "short"; notionalUsd: number } | null;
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
  /** One ladder per liquidation coin; null when no whale holds that coin. */
  ladders: Record<LiqCoin, Ladder | null>;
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
// Hyperliquid: candles (hub-hl-paths-v1, hub-hl-tao-1d-v1)

/** A candle as numbers: [open time ms, open, high, low, close, volume in coins]. */
export type Candle = [t: number, o: number, h: number, l: number, c: number, v: number];

/** A 4h close: [open time ms, close]. The last one is the candle still open at the read. */
export type PathPoint = [t: number, close: number];

/** 30 days of 4h closes for the liquidation chart's left panel. A coin whose read failed fails the whole entry. */
export type PricePaths = { coins: Record<LiqCoin, PathPoint[]>; from: number; to: number };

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
