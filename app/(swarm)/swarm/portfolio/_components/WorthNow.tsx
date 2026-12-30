"use client";

import { useState, type ReactNode } from "react";
import { BAG_RANGES } from "@/lib/hub/bags";
import { utcClock, utcDay } from "@/lib/hub/format";
import Pick from "../../subnets/_components/Pick";
import { Pct, Tick } from "../../terminal/_components/bits";
import { putRange, toggleHidden } from "./store";
import type { Bagful } from "./useBags";
import WorthChart from "./WorthChart";

/** What it is all worth, what it made, its line over the range and the choice of ranges: the page's and the Terminal's. `side`: beside the total. */
export default function WorthNow({ b, side }: { b: Bagful; side?: ReactNode }) {
  const [at, setAt] = useState<number | null>(null);
  const { w, grid, total, drawn, sure, money, signed, range, spec, past } = b;
  const done = Math.round((past.busy ?? 0.97) * 100);
  const slow = past.failed ? "The chain is slow, asking again" : null;
  const shown = at === null || at >= grid.length ? null : { worth: w.worth[at], made: w.made[at], t: grid[at] };
  // the total moved by more than what was made: money came in or went out. Said from a hundredth of the most there was
  const moved = Math.abs(w.moved) >= Math.max(...w.worth) / 100;
  const words = `${money(shown?.worth ?? total)}${shown ? `, ${utcDay(shown.t)}, ${utcClock(shown.t)}` : ""}`;
  return (
    <>
      <div className="pf-sum">
        <p className="pf-total"><Tick value={shown ? null : total}>{money(shown?.worth ?? total, true)}</Tick></p>
        {side}
      </div>
      <p className="pf-by">
        {shown ? <>{sure ? <b className={shown.made >= 0 ? "up" : "dn"}>{signed(shown.made)}</b> : null}<i>{utcDay(shown.t)}, {utcClock(shown.t)}</i></>
          : b.out ? <i role="status">Without {b.out < b.wallets.length ? `${b.out} of ${b.wallets.length} wallets` : b.out > 1 ? "your wallets" : "your wallet"}: the chain didn&rsquo;t answer</i>
          // what it made waits for every trade in the range: half of them would be a wrong number
          : drawn && !sure ? <><i role="status">{slow ?? "Finding your trades"}</i><s aria-hidden="true"><u style={{ width: `${done}%` }} /></s></>
          : drawn ? <><b className={w.gain >= 0 ? "up" : "dn"}>{signed(w.gain)}</b><Pct by={w.by} none="" /><i>{spec.label}</i>{moved ? <i>{money(Math.abs(w.moved))} {w.moved > 0 ? "added" : "taken out"}</i> : null}</> : <i>&nbsp;</i>}
      </p>
      {drawn ? <WorthChart b={b} up={w.gain >= 0} at={shown ? at : null} onAt={setAt} words={words} /> : (
        <div className="pf-read"><p role="status">{past.line ? "Reading the prices" : (slow ?? "Reading your wallet")}</p><i><u style={{ width: `${past.line ? 90 : 40}%` }} /></i></div>
      )}
      <Pick wide label="Range" value={range} options={BAG_RANGES} onPick={(k) => { setAt(null); putRange(k); }} />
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
