"use client";

import { useState, type ReactNode } from "react";
import { BAG_RANGES, type BagRange } from "@/lib/hub/bags";
import { utcClock, utcDay } from "@/lib/hub/format";
import Pick from "../../subnets/_components/Pick";
import { Pct, Tick } from "../../terminal/_components/bits";
import { toggleHidden } from "./store";
import type { Bagful } from "./useBags";
import WorthChart from "./WorthChart";

/** What it is all worth, what it made, its line over the range and the choice of ranges: the page's and the Terminal's. `side`: beside the total. */
export default function WorthNow({ b, range, onRange, side }: { b: Bagful; range: BagRange; onRange: (next: BagRange) => void; side?: ReactNode }) {
  const [at, setAt] = useState<number | null>(null);
  const { w, grid, total, drawn, money, signed, spec, past } = b;
  const shown = at === null || at >= grid.length ? null : { worth: w.worth[at], made: w.made[at], t: grid[at] };
  const words = `${money(shown?.worth ?? total)}${shown ? `, ${utcDay(shown.t)}, ${utcClock(shown.t)}` : ""}`;
  return (
    <>
      <div className="pf-sum">
        <p className="pf-total"><Tick value={shown ? null : total}>{money(shown?.worth ?? total, true)}</Tick></p>
        {side}
      </div>
      <p className="pf-by">
        {shown ? <><b className={shown.made >= 0 ? "up" : "dn"}>{signed(shown.made)}</b><i>{utcDay(shown.t)}, {utcClock(shown.t)}</i></>
          : drawn ? <><b className={w.gain >= 0 ? "up" : "dn"}>{signed(w.gain)}</b><Pct by={w.by} none="" /><i>{spec.label}</i></> : <i>&nbsp;</i>}
      </p>
      {drawn ? <WorthChart grid={grid} worth={w.worth} trades={b.trades} up={w.gain >= 0} at={shown ? at : null} onAt={setAt} words={words} /> : (
        <div className="pf-read"><p role="status">{past.busy === null ? "Reading the prices" : "Reading your wallet\u2019s past"}</p><i><u style={{ width: `${Math.round((past.busy ?? 0.9) * 100)}%` }} /></i></div>
      )}
      <Pick wide label="Range" value={range} options={BAG_RANGES} onPick={(k) => { setAt(null); onRange(k); }} />
    </>
  );
}

/** Hides every amount, here and on the other page. */
export function Hide({ on }: { on: boolean }) {
  return (
    <button type="button" className="pf-eye" aria-pressed={on} onClick={toggleHidden}>
      <span className="sr-only">Hide the amounts</span>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
        <path d="M2.5 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z" /><circle cx="12" cy="12" r="3" />{on ? <path d="M4 20L20 4" /> : null}
      </svg>
    </button>
  );
}
export const walletsWord = (n: number): string => (n ? `${n} wallet${n > 1 ? "s" : ""}` : "What I hold");
