"use client";

import { compact } from "@/lib/hub/format";
import { useRate } from "./say";
import Term from "./Term";
import { useUnit } from "./unit";
import { useNow } from "./useNow";

/** One tile: `tao` is an amount shown in the chosen unit (`signed`: with its plus or minus; `grows`: it goes with the subnet's price, as its market cap does), else `text` as it is (`size`: its number, for a bar). `note` waits behind a tap on the label. */
export type Tile = { label: string; tao?: number; signed?: boolean; grows?: true; text?: string; size?: number; /** A warning: its value is red. */ watch?: boolean; /** A second line: the number next to its usual self. */ sub?: string; note: string };

export default function SubnetTiles({ netuid, tiles, server }: { netuid: number; tiles: Tile[]; server: { tao: number | null; taoUsd: number | null; at: number } }) {
  const rate = useRate(server);
  const px = useNow(netuid, server).tao;
  const unit = useUnit(rate !== null);
  const show = (t: Tile) => {
    if (t.tao === undefined) return t.text ?? "";
    const tao = t.grows && px !== null && server.tao ? (t.tao * px) / server.tao : t.tao;
    const v = unit === "usd" ? tao * rate! : tao;
    const sign = v < 0 ? "-" : t.signed ? "+" : "";
    return unit === "usd" ? `${sign}$${compact(Math.abs(v))}` : `${sign}${compact(Math.abs(v))} TAO`;
  };
  return (
    <dl className="st">
      {tiles.map((t) => (
        <div key={t.label}>
          <dt>{t.note ? <Term label={t.label}>{t.note}.</Term> : t.label}</dt>
          <dd className={t.watch ? "dn" : t.signed && t.tao !== undefined ? (t.tao >= 0 ? "up" : "dn") : undefined}>{show(t)}{t.sub ? <small>{t.sub}</small> : null}</dd>
        </div>
      ))}
    </dl>
  );
}
