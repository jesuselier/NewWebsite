import { cache } from "react";
import { screenerItems } from "@/lib/hub/bittensorScreener";
import { changesByNetuid, historyFrame, type SnapshotRef } from "@/lib/hub/btHistory";
import type { ScreenerRow } from "@/lib/hub/screener";
import { getBittensor, getBtHistory } from "@/lib/hub/sources";
import { getSubnetIdentities, getSubnetRecent } from "@/lib/hub/sources-subnets";
import { WAIT_MS, capped } from "./capped";

/**
 * The screener's items from the page's rows (the 5-minute snapshot with the history's 7D and 30D) plus, from the
 * server-side cached loaders, the 1H, 4H and 1D changes (every 5 minutes from the archive node), each subnet's logo and
 * links (its on-chain identity, hourly) and the 30-day daily prices on one shared frame (the row chart's 1M, the
 * heatmap's 1W). Once per render for the same rows (React cache): the Subnet screener and the Subnet heatmap show the
 * same numbers from one computation. `histAsOf`: when the archive history was read (null: none, or too old at render).
 */
export const screenerData = cache(async (rows: ScreenerRow[], histAsOf: number | null) => {
  const [snap, history, recent, ids] = await Promise.all([
    getBittensor(),
    histAsOf !== null ? getBtHistory() : Promise.resolve(null),
    capped(getSubnetRecent(), WAIT_MS),
    capped(getSubnetIdentities(), WAIT_MS),
  ]);
  const snapshot: SnapshotRef | null = snap.ok ? { data: snap.data, ts: snap.asOf } : null;
  const registeredAt = snapshot ? new Map(snapshot.data.subnets.map((r) => [r.netuid, r.registeredAt])) : null;
  // the 30-day daily prices on one shared frame, only alongside the page's own 7D and 30D
  const monthData = history && history.ok && snapshot ? history.data : null;
  const month = monthData && snapshot ? new Map([...changesByNetuid(monthData, snapshot)].map(([n, s]) => [n, s.prices])) : null;
  const monthT = monthData && snapshot ? historyFrame(monthData, snapshot).t : null;
  const ok = recent && recent.ok ? recent : null;
  const items = screenerItems({ rows, registeredAt, recent: ok ? ok.data : null, ids: ids && ids.ok ? ids.data : null, month });
  return { items, monthT, recent: ok, histAsOf: month ? histAsOf : null };
});
