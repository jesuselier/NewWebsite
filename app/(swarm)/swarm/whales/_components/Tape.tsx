"use client";

import { useMemo, useState } from "react";
import { addressStart, rawOfAddress, tapeFlow } from "@/lib/hub/tape";
import type { WhaleView } from "@/lib/hub/whales";
import { useLabels } from "../../_member/labels";
import Pick from "../../subnets/_components/Pick";
import { Net, usePrices } from "./bits";
import { useTape } from "./tapeStore";

const SIZES = [
  { key: "100", label: "$100+" },
  { key: "1000", label: "$1K+" },
  { key: "10000", label: "$10K+" },
] as const;
type Size = (typeof SIZES)[number]["key"];

const ago = (s: number): string => (s < 12 ? "Now" : s < 60 ? `${Math.floor(s / 12) * 12}s` : `${Math.floor(s / 60)}m`);

/** Every purchase and sale of a subnet's token as its block arrives. `only`: one subnet's. */
export default function Tape({ view, only, rows = 12, onNet }: { view: WhaleView; only?: number | null; rows?: number; onNet: (n: number) => void }) {
  const tape = useTape(view.codes);
  const { usd, amount } = usePrices(view);
  const [size, setSize] = useState<Size>("100");
  const labels = useLabels();
  const names = useMemo(() => new Map([...Object.entries(view.who).flatMap(([w, x]) => (x.name ? [[w, x.name] as const] : [])), ...Object.entries(labels)].map(([w, name]) => [rawOfAddress(w), name] as const)), [view.who, labels]);
  const min = Number(size) / (usd ?? 200);
  const mine = only ? tape.trades.filter((t) => t.n === only) : tape.trades;
  const shown = mine.filter((t) => t.tao >= min).slice(0, rows);
  const { bought, sold } = tapeFlow(mine, 0);
  const all = bought + sold;
  const now = tape.trades[0]?.ts ?? 0;
  const minutes = tape.since === null ? 0 : Math.max(1, Math.round((Math.max(now, tape.since) - tape.since) / 60_000));
  return (
    <div className="wh-tape">
      <div className="wh-bar">
        <p className="wh-live" data-on={tape.on || undefined}>{tape.on && tape.block ? <>Block {tape.block.toLocaleString("en-US")}</> : "Connecting to Bittensor"}</p>
        <Pick label="Smallest trade shown" value={size} options={SIZES} onPick={setSize} />
      </div>
      {all > 0 ? (
        <div className="wh-flow">
          <p><span>Bought <b className="up">{amount(bought)}</b></span><i>Past {minutes} min</i><span>Sold <b className="dn">{amount(sold)}</b></span></p>
          <div aria-hidden="true"><i style={{ width: `${(bought / all) * 100}%` }} /></div>
        </div>
      ) : null}
      {shown.length ? (
        <ul className="wh-trades">
          {shown.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => onNet(t.n)}>
                <span className="wh-t">{ago((now - t.ts) / 1000)}</span>
                <b className={t.buy ? "up" : "dn"}>{t.buy ? "Bought" : "Sold"}</b>
                <Net n={t.n} nets={view.nets} size={24} />
                <strong>{amount(t.tao)}</strong>
                <i>{names.get(t.w) ?? `${addressStart(t.w)}…`}</i>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="wh-none">{tape.block ? "No trade this size yet. New ones show up here on their own." : "Trades show up here once the chain answers."}</p>
      )}
    </div>
  );
}
