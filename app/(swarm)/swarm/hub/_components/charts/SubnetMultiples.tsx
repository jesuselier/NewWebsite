"use client";

import type { HistoryChange } from "@/lib/hub/btHistory";
import { multiplesAnswer, multiplesTiles } from "@/lib/hub/charts/multiples";
import { direction, signedPct } from "@/lib/hub/format";
import { changeNow, priceText } from "@/lib/hub/subnetView";
import Logo from "../../../subnets/_components/Logo";
import Shape from "../../../subnets/_components/Shape";
import OpenOn from "../../../terminal/_components/OpenOn";
import { useCanOpen } from "../../../terminal/_components/store";
import { useLiveChain } from "../liveData";
import StatTiles, { type StatTile } from "./StatTiles";
import { SubnetChange } from "./SubnetText";

/** One of the ten: its 30 daily candles in TAO (subnetCandles.ts packShape, "" for too few), its price and its change then. */
export type SubnetMonth = { netuid: number; name: string; logo: string | null; px: number; ch30: HistoryChange; shape: string };

const way = (x: number): "up" | "down" | undefined => {
  const d = direction(x, 1);
  return d === "flat" ? undefined : d;
};
const tile = (label: string, best: { name: string; ch30: number } | null): StatTile => ({ label, value: best ? best.name : null, delta: best ? { text: signedPct(best.ch30, 1), dir: way(best.ch30) ?? "flat" } : undefined });

/**
 * Largest subnets, 30 days: a card for each of the ten, its daily candles in TAO, its price and its 30 days at the chain's
 * live price, as the tiles over them. A tap opens it on the Terminal's chart, where the candles can be read (Jan 2, 2027;
 * until then ten lines of % change on one scale, most of them flat). 5 x 2, or 2 x 5 under an 880 px panel body.
 */
export default function SubnetMultiples({ subnets, block, title, base }: { subnets: SubnetMonth[]; block: number; title: string; base: string }) {
  const can = useCanOpen();
  const bt = useLiveChain();
  const now = subnets.map((x) => {
    const px = (bt && bt.block > block ? bt.prices.get(x.netuid) : undefined) ?? x.px;
    return { ...x, px, ch30: typeof x.ch30 === "number" ? changeNow(x.ch30, x.px, px) : x.ch30 };
  });
  const t = multiplesTiles(now);
  return (
    <>
      <div className="c-top">
        <StatTiles
          items={[
            { label: "Beat TAO", value: t.known ? `${t.up} of ${t.known}` : null },
            { label: "Average 30D", value: t.avg === null ? null : signedPct(t.avg, 1), tone: t.avg === null ? undefined : way(t.avg) },
            tile("Best", t.best),
          ]}
        />
      </div>
      <div className="sm" role="group" aria-label={`${title}. ${multiplesAnswer(now)}`}>
        {now.map((x) => {
          const inside = (
            <>
              <span className="sm-h">
                <Logo netuid={x.netuid} name={x.name} logo={x.logo} size={28} />
                <span className="sm-name"><b>{x.name}</b><i>{priceText(x.px, "tao")}</i></span>
                <SubnetChange value={x.ch30} />
              </span>
              <span className="sm-c">{x.shape ? <Shape shape={x.shape} label={`${x.name}, 30 days of candles`} /> : null}</span>
            </>
          );
          return can ? <OpenOn key={x.netuid} n={x.netuid} name={x.name} base={base} className="sm-cell">{inside}</OpenOn> : <div key={x.netuid} className="sm-cell">{inside}</div>;
        })}
      </div>
    </>
  );
}
