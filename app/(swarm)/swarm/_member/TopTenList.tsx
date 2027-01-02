"use client";

import { useState } from "react";
import { shortWallet } from "@/lib/hub/whales";
import type { TopRow } from "@/lib/hub/subnetWallets";
import { Amount } from "../whales/_components/bits";
import LabelForm from "./LabelForm";
import { useLabels } from "./labels";
import "./window.css";

const whole = (x: number) => (x > 0 && x < 0.01 ? "under 1%" : `${Math.round(x * 100)}%`);

/** A subnet's ten biggest wallets: whose, how much, how much is locked. The marked ones are lit up. A tap opens the wallet
    where the page can show it, and otherwise names it (Jesus: "Add the ability to label a whale wallet"). */
export default function TopTenList({ rows, mark, value, onPick }: { rows: readonly TopRow[]; mark: readonly string[]; value: (tokens: number) => string; onPick?: (w: string) => void }) {
  const most = Math.max(...rows.map((r) => r.total), 1);
  const labels = useLabels();
  const [naming, setNaming] = useState<string | null>(null);
  const lit = rows.filter((r) => mark.includes(r.w)).length;
  return (
    <ol className="tt">
      {rows.map((r, i) => {
        const on = mark.includes(r.w);
        const label = labels[r.w];
        const opens = !!onPick && !on && r.kind !== "chain";
        const about = label ? (r.kind === "whale" && r.who === "Whale" ? null : r.who) : r.note;
        const inside = (
          <>
            <span className="tt-n">{i + 1}</span>
            <span className="tt-l"><b>{label ?? r.who}{on ? <em>{lit > 1 ? "Counted together" : "This wallet"}</em> : null}</b><i>{about ? `${about} · ` : ""}<span>{shortWallet(r.w)}{opens || r.kind === "chain" ? null : <u>{label ? "Edit label" : "Label"}</u>}</span></i></span>
            <span className="tt-v"><strong><Amount says={value(r.total)} /></strong><i>{whole(r.share)}<span> of all tokens</span></i></span>
            <span className="tt-b" aria-hidden="true"><i style={{ width: `${(r.total / most) * 100}%` }}><u style={{ width: `${Math.round(r.locked * 100)}%` }} /></i></span>
            {r.locked >= 0.005 ? <span className="tt-k">{whole(r.locked)} locked</span> : null}
          </>
        );
        return (
          <li key={r.w} data-on={on || undefined} data-kind={r.kind}>
            {opens ? <button type="button" onClick={() => onPick(r.w)}>{inside}</button> : r.kind === "chain" ? <div>{inside}</div> : <button type="button" aria-expanded={naming === r.w} onClick={() => setNaming(naming === r.w ? null : r.w)}>{inside}</button>}
            {naming === r.w ? <LabelForm w={r.w} onDone={() => setNaming(null)} /> : null}
          </li>
        );
      })}
    </ol>
  );
}
