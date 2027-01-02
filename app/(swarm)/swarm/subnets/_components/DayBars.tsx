"use client";

import { utcDay } from "@/lib/hub/format";
import { rangeOf } from "@/lib/hub/marketDay";
import { DAY, type SubCandle } from "@/lib/hub/subnetCandles";
import Term from "./Term";

/** Where the price stands between its lowest and highest of 90 days, or since it opened. `p`: a price in the chosen unit. */
export function RangeBar({ candles, now, p }: { candles: readonly SubCandle[] | null; now: number | null; p: (v: number) => string }) {
  const r = rangeOf(candles, now);
  if (!r || !candles) return null;
  const [first, last] = [candles[0][0], candles[candles.length - 1][0]];
  const whole = last - first > 85 * DAY;
  // the dot moves with the price and stays inside the bar at both ends
  const at = (r.at * 100).toFixed(1);
  return (
    <div className="dy-c">
      <p><Term label={whole ? "90-day range" : `Range since ${utcDay(first)}`}>{whole ? "The lowest and highest price of the past 90 days, and where it is now." : "The lowest and highest price since trading opened, and where it is now."}</Term><b>{r.under < 0.005 ? "At its high" : `${Math.round(r.under * 100)}% under its high`}</b></p>
      <div className="dy-r" aria-hidden="true"><i style={{ left: `${at}%`, translate: `-${at}% -50%` }} /></div>
      <p><span>Low <b>{p(r.low)}</b></span><span>High <b>{p(r.high)}</b></span></p>
    </div>
  );
}

/** What people bought and sold in the past day (marketDay.ts sidesOf), in TAO. */
export function Sides({ bought, sold, amount }: { bought: number; sold: number; amount: (tao: number) => string }) {
  const part = bought / (bought + sold);
  const buying = part >= 0.5;
  return (
    <div className="dy-c">
      <p><Term label="Bought and sold 24H">What people put into the token in the past day, and what they took out. What Bittensor itself buys with emissions is left out.</Term><b className={buying ? "up" : "dn"}>{Math.round((buying ? part : 1 - part) * 100)}% {buying ? "bought" : "sold"}</b></p>
      <div className="dy-s" aria-hidden="true"><i style={{ width: `${(part * 100).toFixed(1)}%` }} /></div>
      <p><span>Bought <b>{amount(bought)}</b></span><span>Sold <b>{amount(sold)}</b></span></p>
    </div>
  );
}
