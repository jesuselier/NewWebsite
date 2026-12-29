import "server-only";
import { cache } from "react";
import { cached } from "./cached";
import { barsOf, COINS, GOLD, STOCKS, chartOfCoin, coinsView, parseBars, parseDays, grewOf, parseListing, supplyOf, unitOf, type CoinChart, type CoinRead, type CoinsView, type Days, type Listing, type YearSeed } from "./coins";
import seedJson from "./coinSupplySeed.json";
import yearJson from "./coinYearSeed.json";
import { getMarks, hlInfo, RateLimited, sized } from "./sources";
import { DAY, HOUR, type SubCandle } from "./subnetCandles";

// The main coins for joinswarm.ai/crypto (Dec 29, 2026, lib/hub/coins.ts), read for the members' desk only:
//   hub-coin-days-v1    one coin's finished days up to one UTC day (Hyperliquid, candleSnapshot): about 15 KB, asked for
//                       once a day and kept for good. A year of the market's signs needs 455 days of every coin and 565
//                       of Bitcoin: 28 to 30 of the 1,200 weight a minute each, 1,170 for all of them. When it
//                       refuses on the way, the rest keep the day before and are asked for at the next answer; what was
//                       read stays read, so the first time ever is over after a few
//   hub-cmc-coins-v1    how many of each coin are out (CoinMarketCap's 200 largest): 1 of the plan's 15,000 credits, four
//                       times a day at most. Without the key, or an answer, the committed reading stands in
//   hub-coin-chart-v1   one coin's candles for its window: 80 weight, about 25 KB, an hour, only for a coin that is opened
// Today's prices are the hub's own marks (hub-marks-v5), and the browser's live ones after that.
const LONG = 570;
const SHORT = 460;
/** With fewer coins than this there is no market to speak of: the page says it is asked again. */
const LEAST = 30;
/** After a refusal nothing more is asked for in this minute. */
let calm = 0;

const candles = async (coin: string, interval: "1d" | "4h", from: number, to: number): Promise<unknown> => {
  if (Date.now() < calm) throw new Error(`coins: ${coin} waits for the next minute`);
  try {
    return await hlInfo({ type: "candleSnapshot", req: { coin, interval, startTime: from, endTime: to } }, undefined, 15_000);
  } catch (e) {
    if (e instanceof RateLimited) calm = Date.now() + 60_000;
    throw e;
  }
};

const daysCached = cached(
  async (perp: string, end: number, back: number): Promise<Days> => sized("coin days", parseDays(await candles(perp, "1d", (end - back + 1) * DAY, (end + 1) * DAY - 1), end)),
  ["hub-coin-days-v1"],
  { revalidate: false, tags: ["hub-coins"] },
);
/** A coin's finished days: up to yesterday, or the day before while yesterday's is not there. Null: neither. */
const daysOf = (perp: string, today: number, back: number): Promise<Days | null> =>
  daysCached(perp, today - 1, back).catch(() => daysCached(perp, today - 2, back)).catch((e: unknown) => {
    // said once a run, below, when it is most of them
    if (Date.now() >= calm) console.warn(`[hub] ${(e as Error)?.message}`);
    return null;
  });

const listCached = cached(
  async (): Promise<Listing> => {
    const key = process.env.CMC_API_KEY;
    if (!key) throw new Error("coins: no CMC_API_KEY");
    const res = await fetch("https://pro-api.coinmarketcap.com/v1/cryptocurrency/listings/latest?limit=200&convert=USD", {
      headers: { "X-CMC_PRO_API_KEY": key, Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`coins: CoinMarketCap answered ${res.status}`);
    return parseListing(await res.json());
  },
  ["hub-cmc-coins-v1"],
  { revalidate: 21_600, tags: ["hub-cmc-coins"] },
);
async function listing(): Promise<Listing> {
  const seed = (seedJson as unknown as { list: Listing }).list;
  if (!process.env.CMC_API_KEY) return seed;
  return listCached().then((got) => ({ ...seed, ...got }), (e: unknown) => {
    console.warn(`[hub] ${(e as Error)?.message}; the committed reading stands in`);
    return seed;
  });
}

/** Everything the Crypto page shows, or null without Bitcoin's prices or the marks. */
export const getCoins = cache(async (): Promise<CoinsView | null> => {
  const [marks, list] = await Promise.all([getMarks(), listing()]);
  if (!marks.ok) return null;
  const at = marks.asOf;
  const today = Math.floor(at / DAY);
  const want: [perp: string, back: number][] = [["BTC", LONG], ["ETH", LONG], [STOCKS, LONG], [GOLD, LONG], ...COINS.filter((c) => c.s !== "BTC" && c.s !== "ETH").map((c): [string, number] => [c.perp, SHORT])];
  const days = new Map<string, Days | null>();
  // four at a time
  const next = want.values();
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (const [perp, back] of next) days.set(perp, await daysOf(perp, today, back));
  }));
  const mark = new Map(marks.data.coins.map((c) => [c.coin, c]));
  const reads = COINS.flatMap((coin): CoinRead[] => {
    const [d, m] = [days.get(coin.perp), mark.get(coin.perp)];
    if (!d || !m) return [];
    const px = m.midPx ?? m.markPx;
    const supply = supplyOf(list, coin.s, px / unitOf(coin.perp));
    return [{ coin, days: d, px, prev: m.prevDayPx, supply: supply && { ...supply, grew: grewOf(yearJson as unknown as YearSeed, coin.s, supply.out, today) } }];
  });
  if (reads.length < LEAST) {
    console.warn(`[hub] coins: only ${reads.length} of ${COINS.length} so far`);
    return null;
  }
  return coinsView({ at, reads, stocks: days.get(STOCKS) ?? null, gold: days.get(GOLD) ?? null });
});

const chartCached = cached(
  async (perp: string): Promise<CoinChart> => {
    const now = Date.now();
    const [days, quarters] = await Promise.all([candles(perp, "1d", 0, now), candles(perp, "4h", now - 31 * DAY, now)]);
    return sized("coin chart", chartOfCoin(parseBars(days, unitOf(perp)), parseBars(quarters, unitOf(perp)), Math.floor(now / HOUR) * HOUR));
  },
  ["hub-coin-chart-v1"],
  { revalidate: 3600, tags: ["hub-coins"] },
);
/** One coin's candles for every range, or null for a coin that is not on the page. When Hyperliquid does not answer, the
 * days the page itself is made of stand in, for the ranges they fill. */
export async function getCoinChart(s: string): Promise<CoinChart | null> {
  const coin = COINS.find((c) => c.s === s);
  if (!coin) return null;
  try {
    return await chartCached(coin.perp);
  } catch (e) {
    const now = Date.now();
    const days = await daysOf(coin.perp, Math.floor(now / DAY), s === "BTC" || s === "ETH" ? LONG : SHORT);
    if (!days) throw e;
    const u = unitOf(coin.perp);
    const chart = chartOfCoin(barsOf(days).map((b): SubCandle => [b[0], b[1] / u, b[2] / u, b[3] / u, b[4] / u, null]), [], now);
    return { ...chart, all: [], part: true };
  }
}
