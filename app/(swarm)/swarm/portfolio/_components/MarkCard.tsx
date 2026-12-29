"use client";

import type { CSSProperties } from "react";
import { atMark } from "@/lib/hub/bags";
import TradeMark from "../../subnets/_components/TradeMark";
import { Mark, Pct } from "../../terminal/_components/bits";
import { priceWords } from "./Trades";
import type { Bagful, Trade } from "./useBags";

const MOST = 3;
const nameOf = (t: Trade): string => t.row?.name ?? `Subnet ${t.n}`;
const didWord = (t: Trade, times: number): string => (times > 1 ? `${times} ${t.buy ? "buys" : "sells"}` : t.buy ? "Bought" : "Sold");
const atWord = (price: number | null, times: number, unit: "usd" | "tao"): string => (price === null ? "" : `${times > 1 ? "avg" : "at"} ${priceWords(price, unit)}`);

/** The same, for who hears the page. */
export const markWords = (on: readonly Trade[], b: Pick<Bagful, "unit" | "signed">): string =>
  atMark(on, MOST).rows.map((r) => `${nameOf(r.last)}, ${didWord(r.last, r.times)} ${atWord(r.price, r.times, b.unit)}${r.gain === null ? "" : `, ${b.signed(r.gain)}`}`).join(". ");

/**
 * What was bought and sold at a mark of the chart (Jesus, Dec 29, 2026: "we should have the logo of the coin you bought
 * and at what price you bought it at when you scroll over it / like how much ur up / or down"): a buy says what it is up
 * or down by now, a sale what it made. `x` and `y`: where the mark is, 0 to 100.
 */
export default function MarkCard({ on, x, y, b }: { on: readonly Trade[]; x: number; y: number; b: Pick<Bagful, "unit" | "signed"> }) {
  const { rows, more } = atMark(on, MOST);
  return (
    <div className="pf-tip" data-low={y < 50 || undefined} style={{ "--x": `${x}%` } as CSSProperties} aria-hidden="true">
      {rows.map(({ last, times, price, gain, by }) => {
        const said = gain === null ? "" : b.signed(gain);
        return (
          <p key={`${last.n}${last.buy}`}>
            <Mark row={last.row ?? { n: last.n, name: nameOf(last), logo: null }} size={32} />
            <b>{nameOf(last)}</b>
            <i><TradeMark buy={last.buy} size={12} />{didWord(last, times)} {atWord(price, times, b.unit)}</i>
            {gain === null ? null : <><strong><b className={/^[+]/.test(said) ? "up" : /^-/.test(said) ? "dn" : "tm-flat"}>{said}</b></strong><u><Pct by={by} none="" /></u></>}
          </p>
        );
      })}
      {more ? <small>{more} more</small> : null}
    </div>
  );
}
