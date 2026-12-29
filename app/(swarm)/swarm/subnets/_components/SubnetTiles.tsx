"use client";

import { compact } from "@/lib/hub/format";
import Term from "./Term";
import { useUnit } from "./unit";

/** One tile: `tao` is an amount shown in the chosen unit (`signed`: with its plus or minus), else `text` as it is (`size`: its number, for a bar). `note` waits behind a tap on the label. */
export type Tile = { label: string; tao?: number; signed?: boolean; text?: string; size?: number; /** A warning: its value is red. */ watch?: boolean; /** A second line: the number next to its usual self. */ sub?: string; note: string };

export default function SubnetTiles({ tiles, taoUsd }: { tiles: Tile[]; taoUsd: number | null }) {
  const unit = useUnit(taoUsd !== null);
  const show = (t: Tile) => {
    if (t.tao === undefined) return t.text ?? "";
    const v = unit === "usd" ? t.tao * taoUsd! : t.tao;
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
