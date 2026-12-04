import { after } from "next/server";
import { RECENT_SPANS } from "@/lib/hub/bittensorRecent";
import { screenerItems } from "@/lib/hub/bittensorScreener";
import { changesByNetuid, historyFrame, type SnapshotRef } from "@/lib/hub/btHistory";
import type { ScreenerRow } from "@/lib/hub/screener";
import { getBittensor, getBtHistory } from "@/lib/hub/sources";
import { getSubnetIdentities, getSubnetRecent } from "@/lib/hub/sources-subnets";
import ScreenerTable, { type RecentInfo } from "./ScreenerTable";

/**
 * Panel H body (server): every subnet in one table, price and change columns (BUILD-SPEC 7.9, hub v3). It takes the
 * page's rows (the 5-minute snapshot with the history's 7D and 30D) and adds, from the server-side cached loaders,
 * the 1H, 4H and 1D changes (lib/hub/sources-subnets.ts, every 5 minutes from the archive node), each subnet's logo and
 * links (its on-chain identity, hourly) and the 30-day daily prices for the row's chart. Visitors never call a node.
 *
 * The page awaits its own sources first, so these loaders get at most WAIT_MS here: on a warm cache they answer at
 * once (a stale entry is served while it refreshes). A cold read that runs longer leaves its columns at n/a for this
 * render and keeps going after it (after()), so the next regeneration finds it cached.
 */
const WAIT_MS = 8_000;

async function capped<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  const out = await Promise.race([work, late]);
  clearTimeout(timer);
  if (out === null) after(() => work.then(() => undefined));
  return out;
}

export default async function Screener({
  rows,
  hist,
}: {
  rows: ScreenerRow[];
  /** When the archive history was read (null: none, or too old at render), and the page's render time. */
  hist: { asOf: number | null; renderedAt: number };
}) {
  const [snap, history, recent, ids] = await Promise.all([
    getBittensor(),
    hist.asOf !== null ? getBtHistory() : Promise.resolve(null),
    capped(getSubnetRecent(), WAIT_MS),
    capped(getSubnetIdentities(), WAIT_MS),
  ]);
  const snapshot: SnapshotRef | null = snap.ok ? { data: snap.data, ts: snap.asOf } : null;
  const registeredAt = snapshot ? new Map(snapshot.data.subnets.map((r) => [r.netuid, r.registeredAt])) : null;
  // the 30-day daily prices on one shared frame (the row chart's 1M), only alongside the page's own 7D and 30D
  const monthData = history && history.ok && snapshot ? history.data : null;
  const month = monthData && snapshot ? new Map([...changesByNetuid(monthData, snapshot)].map(([n, s]) => [n, s.prices])) : null;
  const monthT = monthData && snapshot ? historyFrame(monthData, snapshot).t : null;
  const r = recent && recent.ok ? recent.data : null;
  const items = screenerItems({ rows, registeredAt, recent: r, ids: ids && ids.ok ? ids.data : null, month });
  const recentInfo: RecentInfo | null =
    r && recent && recent.ok
      ? {
          asOf: recent.asOf,
          head: r.head,
          anchors: RECENT_SPANS.map((s) => {
            const a = r.anchors.find((x) => x.key === s.key);
            return { key: s.key, block: a && a.prices ? a.block : null, ts: a && a.prices ? a.ts : null };
          }),
        }
      : null;
  return <ScreenerTable items={items} monthT={monthT} recent={recentInfo} histAsOf={month ? hist.asOf : null} renderedAt={hist.renderedAt} />;
}
