"use client";

import { memo } from "react";
import { since } from "@/lib/hub/activity";
import { addressOf } from "@/lib/hub/myWallet";
import { SIZES, tapeFlow, type SizeKey } from "@/lib/hub/tape";
import type { WhaleView } from "@/lib/hub/whales";
import { useStillNow } from "../../hub/_components/liveData";
import { Amount, usePrices } from "./bits";
import { useNames } from "./names";
import { useNetTrades } from "./netTrades";

const DAY = 86_400_000;
/** "40 min", "3 hours", "24 hours". */
const long = (ms: number): string => (ms < 5_400_000 ? `${Math.max(1, Math.round(ms / 60_000))} min` : `${Math.min(24, Math.round(ms / 3_600_000))} hours`);

/** The trades of the subnet that is loaded (Jesus, Dec 29, 2026: "a recent trades tab for the subnet that's loaded"), the newest on top; a tap opens the wallet. */
function NetTrades({ view, n, min = SIZES[0].key, rows, onWallet }: { view: Pick<WhaleView, "at" | "taoUsd" | "price" | "who" | "codes">; n: number; min?: SizeKey; rows: number; onWallet: (w: string) => void }) {
  const { trades, since: from, now, wait, read } = useNetTrades(n, view.codes);
  const still = useStillNow();
  const { usd, amount } = usePrices(view);
  const name = useNames(view);
  const least = Number(min) / (usd ?? 200);
  const shown = trades.filter((t) => t.tao >= least).slice(0, rows);
  const start = Math.max(from ?? now, now - DAY);
  const { bought, sold } = tapeFlow(trades, start);
  const all = bought + sold;
  // each trade's size next to the biggest one shown: its root, so a small one is seen beside it
  const most = Math.max(...shown.map((t) => t.tao));
  return (
    <div className="wh-tape wh-own">
      {!read && trades.length ? (
        // the live ones alone are minutes, not its day
        <div className="wh-flow" data-wait=""><p>Reading its trades</p><div /></div>
      ) : all > 0 ? (
        <div className="wh-flow">
          <p><span>Bought <b className="up"><Amount says={amount(bought)} /></b></span><i>{still ? "Last trades" : `Past ${long(now - start)}`}</i><span>Sold <b className="dn"><Amount says={amount(sold)} /></b></span></p>
          <div aria-hidden="true"><i style={{ width: `${(bought / all) * 100}%` }} /></div>
        </div>
      ) : null}
      {shown.length ? (
        <ul className="wh-trades">
          {shown.map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => onWallet(addressOf(t.w))}>
                <span className="wh-t">{since((still ?? now) - t.ts)}</span>
                <b className={t.buy ? "up" : "dn"}>{t.buy ? "Bought" : "Sold"}</b>
                <strong><Amount says={amount(t.tao)} /></strong>
                <s aria-hidden="true" data-buy={t.buy || undefined} style={{ width: `${(Math.sqrt(t.tao / most) * 100).toFixed(1)}%` }} />
                <i>{name(t.w)}</i>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="wh-none">{trades.length ? "No trade this big lately." : wait ? "Reading its trades" : "No trade lately. New ones show up here on their own."}</p>}
    </div>
  );
}

export default memo(NetTrades);
