// Shared types for the Swarm data hub (joinswarm.ai/). Type-only: importing this module adds nothing at run time.

/** Which freshness bands a panel uses (lib/hub/freshness.ts). */
export type SourceId = "pulse" | "whales" | "fng" | "bittensor";

/**
 * What a loader in lib/hub/sources.ts hands the page. `asOf` is when the source itself was read (or, for the fear
 * and greed index, the day the index is for), in ms since the epoch, never the time the page was rendered.
 */
export type SourceOk<T> = { ok: true; data: T; asOf: number; source: string };
export type SourceFail = { ok: false; source: string; reason: "unreachable" | "bad-data" | "not-built" };
export type SourceResult<T> = SourceOk<T> | SourceFail;

export type CoinPulse = {
  coin: string;
  name: string;
  available: true;
  /** Hyperliquid perpetual mark price, USD (oracle price when the mark is missing). */
  markPx: number;
  /** markPx / prevDayPx - 1, or null when Hyperliquid gives no price 24 hours ago. */
  change24h: number | null;
  /** Hourly funding rate as a fraction (0.0000125 = 0.00125% an hour). Positive: longs pay shorts. */
  fundingHourly: number;
  /** fundingHourly x 24 x 365, simple, not compounded. */
  fundingAnnualized: number;
  /** Open interest in coins. */
  openInterestCoins: number;
  /** Open interest in USD at the mark price. */
  openInterestUsd: number;
  /** USD notional traded in the last 24 hours. */
  volume24hUsd: number;
};

export type CoinMissing = { coin: string; name: string; available: false };

export type PulseData = {
  coins: (CoinPulse | CoinMissing)[];
  totals: {
    /** Sum of openInterest x mark over listed core perpetual markets, USD. */
    openInterestUsd: number;
    /** Sum of dayNtlVlm over listed core perpetual markets, USD. */
    volume24hUsd: number;
    /** Listed (not delisted) core perpetual markets. */
    listedMarkets: number;
  };
};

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

export type CoinSplit = { coin: string; longUsd: number; shortUsd: number; accounts: number };

export type WhalesData = {
  /** The largest open positions by notional, largest first. */
  positions: WhalePosition[];
  /** Long and short notional per coin over every tracked account, largest total first. */
  byCoin: CoinSplit[];
  /** Accounts asked, accounts that answered, accounts holding at least one position. */
  accountsQueried: number;
  accountsAnswered: number;
  accountsWithPositions: number;
  positionsTotal: number;
};

export type FearGreedData = {
  value: number;
  /** The source's own word for the value, e.g. "Extreme Fear". */
  label: string;
  yesterday: number | null;
  weekAgo: number | null;
  monthAgo: number | null;
};

export type WhaleCandidate = { address: string; accountValue: number };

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
  taoIssued: number;
  blockEmissionTao: number;
  /** blockEmissionTao x 7,200 blocks: gross, before recycling. */
  emissionPerDayTao: number;
  nextHalvingAt: number;
  taoToNextHalving: number;
  /** TAO staked on root (netuid 0). */
  rootStakeTao: number;
  /** TAO in all subnet pools. */
  subnetPoolsTao: number;
  /** Sum the shares are taken over: TAO paid to all subnets in the latest block. */
  paidToSubnetsPerBlockTao: number;
  subnetsUsed: number;
  subnetLimit: number;
  cleanupQueue: number;
  registrationQueue: number;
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

/** TAO issued over the last 7,200 blocks, net of recycling (archive node, hourly). */
export type BittensorNetIssuance = { netPerDayTao: number; block: number };
