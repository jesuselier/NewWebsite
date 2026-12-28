import "server-only";
import { cache } from "react";
import { shownPx } from "./market";
import { taoOf } from "./burns";
import { withEarlyCandles } from "./candles";
import { getMarks, getTaoCandles } from "./sources";
import { getBurnsHead } from "./sources-burns";
import { getTaoHours } from "./sources-candles";
import { DAY, HOUR, type SubCandle } from "./subnetCandles";
import { EARLY_D0, EARLY_TAO, EARLY_TAO_HIGH, EARLY_TAO_LOW, EARLY_TAO_OPEN, EARLY_TAO_VOL } from "./taoEarly";
import { priceAgo, rangeOf, taoCharts, type ArtBar, type Bar, type TaoRange, type PriceView } from "./taoPrice";

// The free price page's reading of TAO (Dec 28, 2026, lib/hub/taoPrice.ts). No entry of its own: Hyperliquid's marks and
// its daily and hourly candles, which the hub and the subnet pages keep already, and the burns page's head for how many
// TAO there are.

const ART_DAYS = 45;

/** TAO now, or null when Hyperliquid has not answered since this page was first made. */
export const getPrice = cache(async (): Promise<PriceView | null> => {
  const [marks, tao, hours, burns] = await Promise.all([getMarks(), getTaoCandles(), getTaoHours(), getBurnsHead().catch(() => null)]);
  const m = marks.ok ? marks.data.coins.find((c) => c.coin === "TAO") : undefined;
  if (!marks.ok || !m) return null;
  const usd = shownPx(m);
  const at = marks.asOf;
  const hourBars = hours.map(([t, o, c, h, l]): Bar => [t, o, h, l, c]);
  const early = { d0: EARLY_D0, o: EARLY_TAO_OPEN, h: EARLY_TAO_HIGH, l: EARLY_TAO_LOW, c: EARLY_TAO, v: EARLY_TAO_VOL };
  const dayBars = (tao.ok ? withEarlyCandles(tao.data.candles, early).candles : []).map(([t, o, h, l, c]): Bar => [t, o, h, l, c]);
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
