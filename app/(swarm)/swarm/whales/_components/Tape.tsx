"use client";

import { num } from "@/lib/hub/format";
import { memo, useState } from "react";
import { since } from "@/lib/hub/activity";
import { SIZES, tapeFlow, type SizeKey } from "@/lib/hub/tape";
import type { WhaleView } from "@/lib/hub/whales";
import { useStillNow } from "../../hub/_components/liveData";
import Choice from "../../subnets/_components/Pick";
import { Amount, Net, usePrices } from "./bits";
import { useNames } from "./names";
import { useTape } from "./tapeStore";

/** Every purchase and sale of a subnet's token as its block arrives: beside Trending, and in the Terminal. One subnet's own: NetTrades.tsx. */
function Tape({ view, rows = 12, onNet }: { view: Pick<WhaleView, "at" | "taoUsd" | "price" | "nets" | "who" | "codes">; rows?: number; onNet: (n: number) => void }) {
  const tape = useTape(view.codes);
  const { usd, amount } = usePrices(view);
  const [size, setSize] = useState<SizeKey>("100");
  const name = useNames(view);
  const min = Number(size) / (usd ?? 200);
  const shown = tape.trades.filter((t) => t.tao >= min).slice(0, rows);
  const { bought, sold } = tapeFlow(tape.trades, 0);
  const all = bought + sold;
  // the newest block's time, so the ages move on with the chain when nobody trades; the time it is when the chain stands still
  const last = Math.max(tape.at ?? 0, tape.trades[0]?.ts ?? 0);
  const still = useStillNow();
  const now = still ?? last;
  const minutes = tape.since === null ? 0 : Math.max(1, Math.round((Math.max(last, tape.since) - tape.since) / 60_000));
  return (
    <div className="wh-tape">
      <div className="wh-bar">
        <p className="wh-live" data-on={tape.on || undefined}>{tape.on && tape.block ? <>Block {num(tape.block)}</> : "Connecting to Bittensor"}</p>
        <Choice label="Smallest trade shown" value={size} options={SIZES} onPick={setSize} />
      </div>
      {all > 0 ? (
        <div className="wh-flow">
          <p><span>Bought <b className="up"><Amount says={amount(bought)} /></b></span><i>{still ? "Last trades" : `Past ${minutes} min`}</i><span>Sold <b className="dn"><Amount says={amount(sold)} /></b></span></p>
          <div aria-hidden="true"><i style={{ width: `${(bought / all) * 100}%` }} /></div>
        </div>
      ) : null}
      {shown.length ? (
        <ul className="wh-trades">
          {shown.map((t) => (
            <li key={t.id}>
              <button type="button" data-peek={t.n} onClick={() => onNet(t.n)}>
                <span className="wh-t">{since(now - t.ts)}</span>
                <b className={t.buy ? "up" : "dn"}>{t.buy ? "Bought" : "Sold"}</b>
                <Net n={t.n} nets={view.nets} size={24} />
                <strong>{amount(t.tao)}</strong>
                <i>{name(t.w)}</i>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="wh-none">{tape.block && tape.ready ? "No trade this size yet. New ones show up here on their own." : "Trades show up here once the chain answers."}</p>
      )}
    </div>
  );
}

export default memo(Tape);
