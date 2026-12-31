import { cache } from "react";
import { hiddenCols, screenerItems, type ColKey } from "@/lib/hub/bittensorScreener";
import { anchorTimes, hourAnchors, priceChange, type AnchorTimes } from "@/lib/hub/bittensorRecent";
import { flowsOn, type FlowWindow } from "@/lib/hub/subnetFlows";
import { changesByNetuid, historyFrame, screenerRow, type SnapshotRef } from "@/lib/hub/btHistory";
import type { ScreenerRow } from "@/lib/hub/screener";
import type { BittensorData, BtHistory, SourceResult } from "@/lib/hub/types";
import type { Identities } from "@/lib/hub/bittensorIdentity";
import type { SubnetRecent } from "@/lib/hub/bittensorRecent";
import type { TaoThen } from "@/lib/hub/live";
import { DAY, openPoint, taoAt } from "@/lib/hub/subnetCandles";
import { sig6 } from "@/lib/hub/format";
import { getBittensor, getBtHistory, lastGood } from "@/lib/hub/sources";
import { getCandleBook } from "@/lib/hub/sources-candles";
import { getSubnetIdentities, getSubnetRecent } from "@/lib/hub/sources-subnets";
import { getTrendReadings } from "@/lib/hub/sources-trend";
import { WAIT_MS, capped } from "./capped";

/**
 * The screener's rows (the snapshot's subnets with the history's 7D and 30D; null without a snapshot) and when that
 * history was read. Once per render for the page's own two reads (React cache), so Trending, the Subnet screener and
 * the Subnet heatmap hand screenerData the same array and share its one computation.
 */
export const subnetRows = cache((bittensor: SourceResult<BittensorData>, bthist: SourceResult<BtHistory>): { rows: ScreenerRow[] | null; histAsOf: number | null } => {
  if (!bittensor.ok) return { rows: null, histAsOf: null };
  const by = bthist.ok ? changesByNetuid(bthist.data, { data: bittensor.data, ts: bittensor.asOf }) : null;
  return { rows: bittensor.data.subnets.map((r) => screenerRow(r, by ? by.get(r.netuid) : undefined)), histAsOf: by && bthist.ok ? bthist.asOf : null };
});

/**
 * The screener's items from the page's rows (the 5-minute snapshot with the history's 7D and 30D) plus, from the
 * server-side cached loaders, the 1H, 4H and 1D changes (from the archive node), each subnet's logo and
 * links (its on-chain identity, hourly) and the week's candles (the subnet pages' own readings, sources-candles.ts);
 * `monthAnchors`: the 1W and 1M comparison blocks for the headers' hover titles. Once per render for the
 * same rows (React cache): the Subnet screener and the Subnet heatmap show the same numbers from one computation.
 * `histAsOf`: when the archive history was read (null: none).
 */
export const screenerData = cache(async (rows: ScreenerRow[], histAsOf: number | null) => {
  const [snap, history, recent, ids, book] = await Promise.all([
    getBittensor(),
    histAsOf !== null ? getBtHistory() : Promise.resolve(null),
    // a read still running after WAIT_MS: this instance's last good answer meanwhile (n/a only without one)
    capped(getSubnetRecent(), WAIT_MS).then((r) => r ?? lastGood<SubnetRecent>("bt-recent")),
    capped(getSubnetIdentities(), WAIT_MS).then((r) => r ?? lastGood<Identities>("bt-identity")),
    // the week's candles have no older answer to give way to, and a build reads them cold
    capped(getCandleBook(), 20_000),
  ]);
  const snapshot: SnapshotRef | null = snap.ok ? { data: snap.data, ts: snap.asOf } : null;
  const registeredAt = snapshot ? new Map(snapshot.data.subnets.map((r) => [r.netuid, r.registeredAt])) : null;
  const monthData = history && history.ok && snapshot ? history.data : null;
  const frame = monthData && snapshot ? historyFrame(monthData, snapshot) : null;
  const monthAnchors = frame ? { w1: frame.anchor7, m1: frame.anchor30 } : null;
  // the 1H from an hour before the rows' own prices, and what it is measured from as they move on
  const read = recent && recent.ok ? recent : null;
  const from = read && snapshot && snapshot.ts !== null ? hourAnchors(read.data, await getTrendReadings(snapshot.data.network.block), snapshot.ts) : null;
  const ok = read && from ? { ...read, data: from.recent } : read;
  const anchors: AnchorTimes = { ...anchorTimes(ok ? ok.data : null), ...(from?.hour.length ? { hour: from.hour.map((s) => s.ts) } : {}) };
  const items = screenerItems({ rows, registeredAt, recent: ok ? ok.data : null, ids: ids && ids.ok ? ids.data : null, priceTs: snapshot ? snapshot.ts : null, hour: from?.hour });
  // the day, the week and the month from the readings every other page measures them from (openPoint; Dec 31, 2026: this
  // panel counted 7,200 blocks back, and one subnet's day read -12.4% here and -13.5% on the Subnets page)
  const spans = [["d1", 1, 2], ["w1", 7, 3], ["m1", 30, 4]] as const;
  const began: { d1?: number; w1?: number; m1?: number } = {};
  if (book) for (const it of items) {
    const points = book.points(it.netuid);
    for (const [key, days, i] of spans) {
      const from = typeof it[key] === "number" && it.a && it.priceTao ? openPoint(points, days * DAY, book.at) : null;
      if (!from) continue;
      it.a![i] = Math.round(from[1] * 1e9);
      it[key] = priceChange(it.priceTao!, it.a![i]! / 1e9);
      began[key] ??= from[0];
    }
  }
  if (began.d1) anchors.d1 = began.d1;
  // TAO's dollar price where each change began, so the browser can show every change in dollars (live.ts inDollars)
  const px = (ts: number | null | undefined): number | null => (typeof ts === "number" && book ? sig6(taoAt(book.rate, ts)) : null);
  const then: TaoThen = { h1: px(anchors.h1), h4: px(anchors.h4), d1: px(anchors.d1), w1: px(began.w1 ?? monthAnchors?.w1?.ts), m1: px(began.m1 ?? monthAnchors?.m1?.ts), hour: (anchors.hour ?? []).map(px) };
  // the flows each window may show (read, and at least one subnet passed the pool check; a subnet that missed is left
  // out on its own, its cell empty), and the columns to hide: a 1H or 4H column with no number on any row or an anchor
  // about to outlive its label (E1), the Flow column without its 1D
  const flows = ok ? ok.data.flows : null;
  const flowOn: Record<FlowWindow, boolean> = { d1: flowsOn(flows, "d1"), w1: flowsOn(flows, "w1") };
  const hide: ColKey[] = [...hiddenCols(items, anchors, snapshot ? snapshot.ts : null), ...(flowOn.d1 ? [] : (["flow1d"] as const))];
  return { items, monthAnchors, recent: ok, anchors, histAsOf: monthData ? histAsOf : null, hide, flowOn, book, then };
});
