"use client";

import { compact } from "@/lib/hub/format";
import { useUnit } from "./unit";

/** One tile: `tao` is an amount shown in the chosen unit (`signed`: with its plus or minus), else `text` as it is (`size`: its number, for a bar). */
export type Tile = { label: string; tao?: number; signed?: boolean; text?: string; size?: number; note: string };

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
          <dt>{t.label}</dt>
          <dd className={t.signed && t.tao !== undefined ? (t.tao >= 0 ? "up" : "dn") : undefined}>{show(t)}</dd>
          <dd className="st-note">{t.note}</dd>
        </div>
      ))}
    </dl>
  );
}
