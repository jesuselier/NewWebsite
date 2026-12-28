"use client";

import { shortWallet } from "@/lib/hub/whales";
import type { TopRow } from "@/lib/hub/subnetWallets";
import "./window.css";

const whole = (x: number) => (x > 0 && x < 0.01 ? "under 1%" : `${Math.round(x * 100)}%`);

/** A subnet's ten biggest wallets: whose, how much, how much is locked. The marked ones are lit up. */
export default function TopTenList({ rows, mark, value, onWallet, onPick }: { rows: readonly TopRow[]; mark: readonly string[]; value: (tokens: number) => string; /** Which can be opened. */ onWallet?: (w: string) => boolean; onPick?: (w: string) => void }) {
  const most = Math.max(...rows.map((r) => r.total), 1);
  const lit = rows.filter((r) => mark.includes(r.w)).length;
  return (
    <ol className="tt">
      {rows.map((r, i) => {
        const on = mark.includes(r.w);
        const inside = (
          <>
            <span className="tt-n">{i + 1}</span>
            <span className="tt-l"><b>{r.who}{on ? <em>{lit > 1 ? "Counted together" : "This wallet"}</em> : null}</b><i>{shortWallet(r.w)}</i></span>
            <span className="tt-v"><strong>{value(r.total)}</strong><i>{whole(r.share)} of all tokens</i></span>
            <span className="tt-b" aria-hidden="true"><i style={{ width: `${(r.total / most) * 100}%` }}><u style={{ width: `${Math.round(r.locked * 100)}%` }} /></i></span>
            {r.locked >= 0.005 ? <span className="tt-k">{whole(r.locked)} locked</span> : null}
          </>
        );
        return (
          <li key={r.w} data-on={on || undefined} data-kind={r.kind}>
            {onPick && !on && onWallet?.(r.w) ? <button type="button" onClick={() => onPick(r.w)}>{inside}</button> : <div>{inside}</div>}
          </li>
        );
      })}
    </ol>
  );
}
