import "server-only";
import { cache } from "react";
import { shownPx } from "./market";
import { taoOf } from "./burns";
import { withEarlyCandles } from "./candles";
import { getMarks, getTaoCandles } from "./sources";
import { getBurnsHead } from "./sources-burns";
import { getTaoHours } from "./sources-candles";
import { closesBefore, DAY, HOUR, type Point } from "./subnetCandles";
import { EARLY_D0, EARLY_TAO, EARLY_TAO_HIGH, EARLY_TAO_LOW, EARLY_TAO_OPEN, EARLY_TAO_VOL } from "./taoEarly";
import { priceAgo, rangeOf, TAO_RANGES, taoCharts, type ArtBar, type Bar, type PriceView } from "./taoPrice";

// The free price page's reading of TAO (Dec 28, 2026, lib/hub/taoPrice.ts). No entry of its own: Hyperliquid's marks and
// its daily and hourly candles, which the hub and the subnet pages keep already, and the burns page's head for how many
// TAO there are.

const ART_DAYS = 45;
const EARLY = { d0: EARLY_D0, o: EARLY_TAO_OPEN, h: EARLY_TAO_HIGH, l: EARLY_TAO_LOW, c: EARLY_TAO, v: EARLY_TAO_VOL };

/** TAO's daily closes in dollars since March 2023, the last one still running; none when Hyperliquid has not answered. */
export const getTaoDays = cache(async (): Promise<[t: number, close: number][]> => {
  const tao = await getTaoCandles();
  return tao.ok ? withEarlyCandles(tao.data.candles, EARLY).candles.map((c) => [c[0], c[4]]) : [];
});

/** TAO now, or null when Hyperliquid has not answered since this page was first made. */
export const getPrice = cache(async (): Promise<PriceView | null> => {
  const [marks, tao, hours, burns] = await Promise.all([getMarks(), getTaoCandles(), getTaoHours(), getBurnsHead().catch(() => null)]);
  const m = marks.ok ? marks.data.coins.find((c) => c.coin === "TAO") : undefined;
  if (!marks.ok || !m) return null;
  const usd = shownPx(m);
  const at = marks.asOf;
  const hourBars = hours.map(([t, o, c, h, l]): Bar => [t, o, h, l, c]);
  const dayBars = (tao.ok ? withEarlyCandles(tao.data.candles, EARLY).candles : []).map(([t, o, h, l, c]): Bar => [t, o, h, l, c]);
  const day = m.prevDayPx;
  const r = rangeOf(hourBars, at - DAY);
  const hi = Math.max(usd, day, r?.hi ?? usd);
  const lo = Math.min(usd, day, r?.lo ?? usd);
  return {
    usd,
    at,
    ago: { day, week: priceAgo(hourBars, 7 * DAY, HOUR, at), month: priceAgo(hourBars, 30 * DAY, HOUR, at) },
    hi,
    lo,
    issued: burns ? taoOf(burns.head.issued) : null,
    charts: taoCharts(hourBars, dayBars, at),
    // the whole days before today, then the last 24 hours: a UTC day that has just begun has hardly a candle
    art: [...dayBars.slice(-ART_DAYS, -1).map(([, o, h, l, c]): ArtBar => [o, h, l, c]), [day, hi, lo, usd]],
  };
});

/** The closes before each of TAO's charts, for the averages drawn over them on the Terminal. */
export async function getTaoLead(charts: PriceView["charts"]): Promise<Record<string, number[]>> {
  const [tao, hours] = await Promise.all([getTaoCandles(), getTaoHours()]);
  const byHour = hours.map(([t, , c]): Point => [t + HOUR - 1, c, null]);
  const byDay = (tao.ok ? withEarlyCandles(tao.data.candles, EARLY).candles : []).map((c): Point => [c[0] + DAY - 1, c[4], null]);
  return Object.fromEntries(TAO_RANGES.map((r) => {
    const first = charts[r.key]?.[0][0];
    return [r.key, first === undefined ? [] : closesBefore(r.step >= DAY ? byDay : byHour, r.step, first)];
  }));
}
