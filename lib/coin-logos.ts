export type PreviewCoin = {
  id: string;
  symbol: string;
  name: string;
  image: string;
};

/**
 * The homepage tier-list preview shows these coins waiting in Unranked, with
 * no ranking implied. They are the first coins of the tool's "Top 20" category,
 * in the same order, with the same logos (scripts/refresh-tier-logos.mjs).
 */
export const PREVIEW_COINS: readonly PreviewCoin[] = (
  [
    ["bitcoin", "BTC", "Bitcoin"],
    ["ethereum", "ETH", "Ethereum"],
    ["ripple", "XRP", "XRP"],
    ["solana", "SOL", "Solana"],
    ["binancecoin", "BNB", "BNB"],
    ["dogecoin", "DOGE", "Dogecoin"],
  ] as const
).map(([id, symbol, name]) => ({ id, symbol, name, image: `/brand/coins/${id}.webp` }));
