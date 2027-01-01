"use client";

import { useState, type ReactNode } from "react";
import { BAG_RANGES } from "@/lib/hub/bags";
import { etTime } from "@/lib/hub/format";
import Pick from "../../subnets/_components/Pick";
import { Pct, Tick } from "../../terminal/_components/bits";
import { toggleHidden } from "./store";
import type { Bagful } from "./useBags";
import Safe from "../../terminal/_components/Safe";
import Blocks from "./Blocks";
import WorthChart from "./WorthChart";

/** What it is all worth, what it made, its line over the range and the choice of ranges: the page's, the Terminal's and, with the choice somewhere else, a whale's. `side`: beside the total. `about`: what somebody else's is worth by the page's own numbers, until it has been read. */
export default function WorthNow({ b, side, about = 0 }: { b: Bagful; side?: ReactNode; about?: number }) {
  const [at, setAt] = useState<number | null>(null);
  const { w, grid, drawn, sure, money, signed, range, spec, past, theirs } = b;
  const total = theirs && b.out ? about : b.total;
  const done = Math.round((past.busy ?? 0.97) * 100);
  const slow = past.failed ? "The chain is slow, asking again" : null;
  const shown = at === null || at >= grid.length ? null : { worth: w.worth[at], made: w.made[at], t: grid[at] };
  // the total moved by more than what was made: money came in or went out. Said from a hundredth of the most there was
  const moved = Math.abs(w.moved) >= Math.max(...w.worth) / 100;
  const words = `${money(shown?.worth ?? total)}${shown ? `, ${etTime(shown.t)}` : ""}`;
  return (
    <>
      <div className="pf-sum">
        <p className="pf-total"><Tick value={shown || theirs ? null : total}>{money(shown?.worth ?? total, true)}</Tick></p>
        {side}
      </div>
      <p className="pf-by">
        {shown ? <>{sure ? <b className={shown.made >= 0 ? "up" : "dn"}>{signed(shown.made)}</b> : null}<i>{etTime(shown.t)}</i></>
          : b.out && !theirs ? <i role="status">Without {b.out < b.wallets.length ? `${b.out} of ${b.wallets.length} wallets` : b.out > 1 ? "your wallets" : "your wallet"}: the chain didn&rsquo;t answer</i>
          // what it made waits for every trade in the range: half of them would be a wrong number
          : drawn && !sure ? <><i role="status">{slow ?? (theirs ? "Finding every trade" : "Finding your trades")}</i><s aria-hidden="true"><u style={{ width: `${done}%` }} /></s></>
          : drawn ? <><b className={w.gain >= 0 ? "up" : "dn"}>{signed(w.gain)}</b><Pct by={w.by} none="" /><i>{spec.label}</i>{moved && !theirs ? <i>{money(Math.abs(w.moved))} {w.moved > 0 ? "added" : "taken out"}</i> : null}</> : <i>&nbsp;</i>}
      </p>
      {drawn ? <Safe><WorthChart b={b} finding={!sure} up={w.gain >= 0} at={shown ? at : null} onAt={setAt} words={words} /></Safe> : b.none ? null : (
        <div className="pf-read"><Blocks part={past.busy ?? 0} /><p role="status">{past.line ? "Reading the prices" : (slow ?? (theirs ? "Reading the wallet" : "Reading your wallet"))}</p><i><u style={{ width: `${past.line ? 90 : 40}%` }} /></i></div>
      )}
      {theirs ? null : <Pick wide label="Range" value={range} options={BAG_RANGES} onPick={(k) => { setAt(null); b.onRange(k); }} />}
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
const toneOf = (words: string): "up" | "dn" | "tm-flat" => (words.startsWith("+") ? "up" : words.startsWith("-") ? "dn" : "tm-flat");

/** What was made in all: only once every entry behind it is known, for half of them would be a wrong number. Those that nobody can know are counted out. */
export function Made({ m, of, seeking, signed, children }: { m: { gain: number; known: number; of: number }; of: string; seeking: boolean; signed: (x: number) => string; children: ReactNode }) {
  const part = `${m.known} of ${m.of} ${of}s`;
  if (m.known < m.of && (seeking || !m.known)) return <><i className="wh-flat">{seeking ? "Reading" : "Not known"}</i>{seeking && m.known ? <small>{part}</small> : null}</>;
  return <><b className={toneOf(signed(m.gain))}>{signed(m.gain)}</b><small>{m.known < m.of ? part : children}</small></>;
}
export { toneOf };
export const walletsWord = (n: number): string => (n ? `${n} wallet${n > 1 ? "s" : ""}` : "What I hold");
