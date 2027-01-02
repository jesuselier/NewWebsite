"use client";

import { useEffect, useState } from "react";
import type { TopRow, Unlock, WalletRow } from "@/lib/hub/subnetWallets";
import { useLabels } from "../../_member/labels";
import TopTenList from "../../_member/TopTenList";
import Window from "../../_member/Window";
import Logo from "./Logo";
import { useHas } from "./NetRooms";
import { useRate, useSay } from "./say";
import { useNow } from "./useNow";

/** After this long the chain is not answering, and there is no box for what it does not say. */
const WAIT_MS = 55_000;
const whole = (x: number) => `${Math.round(x * 100)}%`;

/** Whose the biggest wallets are, how much of each is locked, and the price if the rest were sold; next to them, when the
    team's locked tokens come free. Green is locked; what can be sold is orange or red only when it would move the price.
    A tap on one opens the ten biggest with that one lit up (Jesus: "I should be able to see top 10 wallets by clicking on
    it with the whale in question being highlighted"). `late`: the chain has not said yet, and the page is made again in a moment (KeepFresh). */
export default function Wallets({ rows, top, net, unlock, server, late }: { rows: WalletRow[]; top: TopRow[]; net: { n: number; name: string; logo: string | null }; unlock: Unlock | null; server: { tao: number | null; taoUsd: number | null; at: number }; late: boolean }) {
  const { say, amount } = useSay(useRate(server));
  const price = useNow(net.n, server).tao;
  const labels = useLabels();
  const [mark, setMark] = useState<string[] | null>(null);
  const [wait, setWait] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setWait(false), WAIT_MS);
    return () => clearTimeout(t);
  }, []);
  useHas("wallets", rows.length > 0 || (late && wait));
  if (!rows.length) {
    return late && wait ? (
      <section className="sw" data-room="wallets" aria-labelledby="sw-h">
        <h2 id="sw-h">Biggest wallets</h2>
        <p className="sw-soon" role="status">Reading the chain</p>
      </section>
    ) : null;
  }
  const opens = top.length > 0 && price !== null;
  return (
    <section className="sw" data-room="wallets" aria-labelledby="sw-h">
      <div className="sw-g">
        <div className="sw-c">
        <header>
          <h2 id="sw-h">Biggest wallets</h2>
          {opens ? <button type="button" onClick={() => setMark([])}>See the top 10</button> : null}
        </header>
        <ol className="sw-list">
          {rows.map((r, i) => {
            const inside = (
              <>
                <span className="sw-n">{r.place ?? ""}</span>
                <span className="sw-l"><b>{(r.ws.length === 1 ? labels[r.ws[0]] : undefined) ?? r.who}</b><i>{r.words}</i></span>
                <span className="sw-b" data-tone={r.tone ?? undefined} aria-hidden="true"><i style={{ width: whole(r.locked) }} /></span>
                <span className="sw-v"><strong>{r.tone === null ? (r.share < 0.01 ? "under 1%" : whole(r.share)) : r.fall < 0.0005 ? "0%" : r.fall < 0.01 ? "-0." + Math.max(1, Math.round(r.fall * 1000)) + "%" : `-${whole(r.fall)}`}</strong><i>{r.tone === null ? "of all tokens" : "if it sells"}</i></span>
              </>
            );
            return <li key={i} data-kind={r.kind}>{opens ? <button type="button" className="sw-row" onClick={() => setMark(r.ws)}>{inside}</button> : <div className="sw-row">{inside}</div>}</li>;
          })}
        </ol>
        </div>
        {unlock ? (
          <div className="sw-u" data-tone={unlock.endless ? "good" : "mid"}>
            <h3>Team unlock schedule</h3>
            <p><strong>{unlock.endless ? "No unlock date" : `Half every ${unlock.half} days`}</strong><i>{say([{ tao: unlock.worth * (price !== null && server.tao ? price / server.tao : 1) }, " locked"])}</i></p>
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
      <Window open={mark !== null} label={`${net.name}'s biggest wallets`} at="" onClose={() => setMark(null)}>
        <header className="mw-top"><div className="sw-net"><Logo netuid={net.n} name={net.name} logo={net.logo} size={48} /><h2>{net.name}</h2></div></header>
        <h3>The 10 biggest wallets</h3>
        <TopTenList rows={top} mark={mark ?? []} value={(tokens) => amount(tokens * (price ?? 0))} />
      </Window>
    </section>
  );
}
