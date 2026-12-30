"use client";

import type { CSSProperties } from "react";
import { atMark } from "@/lib/hub/bags";
import TradeMark from "../../subnets/_components/TradeMark";
import { Mark, Pct } from "../../terminal/_components/bits";
import { priceWords } from "./Trades";
import type { Bagful, Trade } from "./useBags";

type Money = Pick<Bagful, "unit" | "signed" | "money">;
const MOST = 3;
const nameOf = (t: Trade): string => t.row?.name ?? `Subnet ${t.n}`;
const didWord = (t: Trade, times: number): string => (times > 1 ? `${times} ${t.buy ? "buys" : "sells"}` : t.buy ? "Bought" : "Sold");
/** "$38 at $0.9574"; of several, all of them and the price they came to. */
const forWords = (worth: number | null, price: number | null, times: number, b: Money): string => (worth === null || price === null ? "" : `${b.money(worth)} ${times > 1 ? "avg" : "at"} ${priceWords(price, b.unit)}`);
const at = (t: number): string => `${new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })} ET`;

/** The same, for who hears the page. */
export const markWords = (on: readonly Trade[], b: Money): string =>
  atMark(on, MOST).rows.map((r) => `${nameOf(r.last)}, ${didWord(r.last, r.times)} ${forWords(r.worth, r.price, r.times, b)}${r.gain === null ? "" : `, ${b.signed(r.gain)}`}`).join(". ");

/**
 * What was bought and sold at a mark of a chart (Jesus, Dec 29, 2026: "we should have the logo of the coin you bought
 * and at what price you bought it at when you scroll over it / like how much ur up / or down"; Dec 30: "with buy amount and
 * price"): a buy says what it is up or down by now, a sale what it made. `one`: a coin's own chart, where its logo and name
 * are said, so the card has the mark and the time in their place. `x`: where the mark is, 0 to 100; `low`: the card goes
 * under it.
 */
export default function MarkCard({ on, x, low, b, one }: { on: readonly Trade[]; x: number; low: boolean; b: Money; one?: boolean }) {
  const { rows, more } = atMark(on, MOST);
  return (
    <div className="td-tip" data-low={low || undefined} data-one={one || undefined} style={{ "--x": `${x}%` } as CSSProperties} aria-hidden="true">
      {rows.map(({ last, times, worth, price, gain, by }) => {
        const said = gain === null ? "" : b.signed(gain);
        const made = gain === null ? null : <b className={/^[+]/.test(said) ? "up" : /^-/.test(said) ? "dn" : "tm-flat"}>{said}</b>;
        const paid = forWords(worth, price, times, b);
        return one ? (
          <p key={`${last.n}${last.buy}`}><TradeMark buy={last.buy} size={32} /><b>{didWord(last, times)}</b><i>{paid}</i><time>{at(last.t)}</time>{made ? <u>{made}</u> : null}</p>
        ) : (
          <p key={`${last.n}${last.buy}`}>
            <Mark row={last.row ?? { n: last.n, name: nameOf(last), logo: null }} size={32} />
            <b>{nameOf(last)}</b>
            <i><TradeMark buy={last.buy} />{times > 1 ? `${times} for ` : ""}{paid}</i>
            {made ? <><strong>{made}</strong><u><Pct by={by} none="" /></u></> : null}
          </p>
        );
      })}
      {more ? <small>{more} more</small> : null}
    </div>
  );
}
