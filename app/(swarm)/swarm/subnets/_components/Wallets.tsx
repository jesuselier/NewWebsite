"use client";

import type { Unlock, WalletRow } from "@/lib/hub/subnetWallets";
import { useSay } from "./say";

const whole = (x: number) => `${Math.round(x * 100)}%`;

/** Whose the biggest wallets are, how much of each is locked, and the price if the rest were sold; next to them, when the
    team's locked tokens come free. Green is locked; what can be sold is orange or red only when it would move the price. */
export default function Wallets({ rows, unlock, taoUsd }: { rows: WalletRow[]; unlock: Unlock | null; taoUsd: number | null }) {
  const { say } = useSay(taoUsd);
  if (!rows.length) return null;
  return (
    <section className="sw" aria-labelledby="sw-h">
      <h2 id="sw-h">Biggest wallets</h2>
      <div className="sw-g">
        <ol className="sw-list">
          {rows.map((r, i) => (
            <li key={i} data-kind={r.kind}>
              <span className="sw-n">{r.place ?? ""}</span>
              <span className="sw-l"><b>{r.who}</b><i>{r.words}</i></span>
              <span className="sw-b" data-tone={r.tone} aria-hidden="true"><i style={{ width: whole(r.locked) }} /></span>
              <span className="sw-v"><strong>{r.fall < 0.0005 ? "0%" : r.fall < 0.01 ? "-0." + Math.max(1, Math.round(r.fall * 1000)) + "%" : `-${whole(r.fall)}`}</strong><i>if it sells</i></span>
            </li>
          ))}
        </ol>
        {unlock ? (
          <div className="sw-u" data-tone={unlock.endless ? "good" : "mid"}>
            <h3>Team unlock schedule</h3>
            <p><strong>{unlock.endless ? "No unlock date" : `Half every ${unlock.half} days`}</strong><i>{say([{ tao: unlock.worth }, " locked"])}</i></p>
            <p className="sw-cap" id="sw-cap">Still locked</p>
            <ol aria-labelledby="sw-cap">
              {unlock.steps.map((s) => (
                <li key={s.when}><b>{whole(s.part)}</b><span aria-hidden="true"><i style={{ height: whole(s.part) }} /></span><em>{s.when}</em></li>
              ))}
            </ol>
            {unlock.endless ? <p className="sw-if">If the team starts to unlock, half comes free every {unlock.half} days.</p> : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
