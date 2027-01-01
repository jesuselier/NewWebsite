import "server-only";
import { after } from "next/server";
import { cache } from "react";
import { cached } from "./cached";
import { DAY_RETRY_MS, DAY_WAIT_MS, hlInfo, sized } from "./sources";
import { parseCandles } from "./candles";
import { midnightOf, utcDate } from "./burns";
import { daysSince, readDay, readHead, readMonthly, veniceView, type Burn, type VeniceCandle, type VeniceDay, type VeniceHead, type VeniceView } from "./venice";
import { PAID_DAYS, STATS_90, joinPaid, paidDays, type PaidDay } from "./venicePaid";
import { seedBurns, seedCandles, seedDays, seedPaid } from "./veniceSeed";

// The Venice page's server data (joinswarm.ai/venice, Dec 28, 2026; design-lab/landing/HUB-NOTES.md "Dec 28, 2026: Venice
// page"). The page (app/(swarm)/swarm/venice/page.tsx) reads only these entries, all of them small:
//   hub-venice-head-v1   VVV burned, made and staked, DIEM and the sales burns now, on Base   6 h    one request
//   hub-venice-day-v1    the same as one UTC day began, and the day before's monthly burn     never  three or four requests
//   hub-venice-price-v1  VVV's daily candles since the committed ones, Hyperliquid's          6 h    one request
//   hub-venice-paid-v1   new paid plans and credits by day, VeniceStats' (Jan 1, 2027)        6 h    one request
// The days up to the committed seed (lib/hub/veniceSeed.ts, scripts/build-venice-seed.mjs) are never looked up. The open
// page reads Base itself for everything newer (_components/useVenice.ts), at no cost here.

const SECONDS = 20;
const limit = () => AbortSignal.timeout(SECONDS * 1000);

const headCached = cached(async (): Promise<VeniceHead> => sized("venicehead", await readHead(limit())), ["hub-venice-head-v1"], { revalidate: 21600, tags: ["hub-venice"] });

type DayEntry = { day: VeniceDay; burns: Burn[] };
const dayCached = cached(
  async (d: string, block: number, ts: number): Promise<DayEntry> => {
    const day = await readDay(d, { block, ts }, limit());
    // the day before's own burn: a node that no longer has it leaves the day to splitDay's rule
    const burns = await readMonthly(block, day.block, limit()).catch(() => []);
    return sized("veniceday", { day, burns });
  },
  ["hub-venice-day-v1"],
  { revalidate: false, tags: ["hub-venice-day"] },
);

const candleSeed = seedCandles();
const priceCached = cached(
  async (): Promise<VeniceCandle[]> => {
    const raw = await hlInfo({ type: "candleSnapshot", req: { coin: "VVV", interval: "1d", startTime: candleSeed[candleSeed.length - 1][0], endTime: Date.now() } });
    return sized("veniceprice", parseCandles(raw).map((c): VeniceCandle => [c[0], c[1], c[2], c[3], c[4]]));
  },
  ["hub-venice-price-v1"],
  { revalidate: 21600, tags: ["hub-venice"] },
);

const paidCached = cached(
  async (): Promise<PaidDay[]> => {
    const res = await fetch(STATS_90, { headers: { accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return sized("venicepaid", paidDays(await res.json(), Date.now()));
  },
  ["hub-venice-paid-v1"],
  { revalidate: 21600, tags: ["hub-venice"] },
);

/** This instance's days and monthly burns: the seed's, then each read or cache hit. */
const days = seedDays();
const burns = seedBurns();
let retryAt = 0;

async function moreDays(now: number): Promise<void> {
  if (Date.now() < retryAt) return;
  for (const d of daysSince(days[days.length - 1].d, now)) {
    const was = days[days.length - 1];
    if (midnightOf(d) <= was.ts) continue;
    try {
      const got = await dayCached(d, was.block, was.ts);
      if (days[days.length - 1].d !== was.d) return;
      days.push(got.day);
      for (const b of got.burns) if (!burns.some((x) => x.tx === b.tx)) burns.push(b);
    } catch (error) {
      retryAt = Date.now() + DAY_RETRY_MS;
      console.warn(`[hub] venice day ${d} not read: ${(error as Error)?.message}`);
      return;
    }
  }
}

let headMemo: VeniceHead | null = null;
let candleMemo: readonly VeniceCandle[] = [];
let paid: readonly PaidDay[] = seedPaid();

/** The page's numbers, what people paid for by day, and VVV's daily candles; the newest committed days if nobody answers. */
export const getVenice = cache(async (): Promise<{ view: VeniceView; candles: VeniceCandle[]; paid: readonly PaidDay[] }> => {
  const [head, fresh, more] = await Promise.all([
    headCached().catch((error) => {
      console.error(`[hub] venice head: ${(error as Error)?.message}`);
      return headMemo;
    }),
    priceCached().catch((error) => {
      console.warn(`[hub] venice price: ${(error as Error)?.message}`);
      return candleMemo;
    }),
    paidCached()
      .then((got) => joinPaid(paid, got))
      .catch((error) => {
        console.warn(`[hub] venice plans and credits: ${(error as Error)?.message}`);
        return paid;
      }),
  ]);
  paid = more;
  if (head && (!headMemo || head.block > headMemo.block)) headMemo = head;
  candleMemo = fresh;
  const last = days[days.length - 1];
  const now: VeniceHead = headMemo ?? { ...last, staked: 0, diem: 0 };
  const work = moreDays(now.ts);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = await Promise.race([work.then(() => false), new Promise<boolean>((r) => (timer = setTimeout(() => r(true), DAY_WAIT_MS)))]);
  clearTimeout(timer);
  if (late) after(() => work);
  const candles = [...candleSeed.filter((c) => !fresh.length || c[0] < fresh[0][0]), ...fresh].filter((c) => c[0] <= midnightOf(utcDate(Date.now())));
  // a head older than the newest day (an instance that has only the seed) is moved up to it, never back
  const from = days[days.length - 1];
  return { view: veniceView(now.ts >= from.ts ? now : { ...now, ...from }, days, burns, candles), candles, paid: paid.slice(-PAID_DAYS) };
});
