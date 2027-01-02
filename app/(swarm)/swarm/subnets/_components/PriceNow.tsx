"use client";

import { moveTone, signedPct } from "@/lib/hub/format";
import { priceText, type Opens } from "@/lib/hub/subnetView";
import { useUnit } from "./unit";
import { useNow } from "./useNow";

/** The price at the top of a subnet's page, moving with the live feed: in the chosen unit, the other one under it. */
export default function PriceNow({ netuid, server, opens }: { netuid: number; server: { tao: number | null; taoUsd: number | null; at: number }; opens: { usd: Opens; tao: Opens } }) {
  const hasUsd = server.taoUsd !== null;
  const unit = useUnit(hasUsd);
  const now = useNow(netuid, server);
  const big = unit === "usd" ? now.usd : now.tao;
  const other = unit === "usd" ? now.tao : now.usd;
  if (big === null) return null;
  const open = opens[unit]["1d"];
  const d = open === null ? null : big / open - 1;
  return (
    <div className="pn">
      <p className="pn-big">{priceText(big, unit)}</p>
      <p className="pn-sub">
        {d === null ? null : <b className={moveTone(d)}>{signedPct(d)}<i> past day</i></b>}
        {other === null ? null : <span>{priceText(other, unit === "usd" ? "tao" : "usd")}</span>}
      </p>
    </div>
  );
}
