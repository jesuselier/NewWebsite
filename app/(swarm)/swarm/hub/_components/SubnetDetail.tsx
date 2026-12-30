"use client";

import { useMemo, useState } from "react";
import type { ScreenerItem } from "@/lib/hub/bittensorScreener";
import { compact, compactAmount, compactUsd, num, sharePct, signedAmount, usdAmount, usdPrice } from "@/lib/hub/format";
import { liveTaoUsd } from "@/lib/hub/live";
import { COST_SIZE, COST_SIZES } from "@/lib/hub/tradeCost";
import { emissionCell, priceTau, rootPropCell } from "@/lib/hub/screener";
import { flowDir } from "@/lib/hub/bittensorScreener";
import type { FlowValue, FlowWindow } from "@/lib/hub/subnetFlows";
import { withLive, type RangeKey } from "@/lib/hub/subnetCandles";
import { subnetSlug } from "@/lib/hub/subnetNames";
import { amountText, priceText } from "@/lib/hub/subnetView";
import CandleView from "../../subnets/_components/CandleView";
import { useUnit } from "../../subnets/_components/unit";
import Finder from "../../subnets/_components/Finder";
import { useChart } from "../../terminal/_components/live";
import OpenOn from "../../terminal/_components/OpenOn";
import StatTiles, { TileUnit, type StatTile } from "./charts/StatTiles";
import { useLiveChain, useLiveMids } from "./liveData";

/** What a subnet earns a day at the Emission share panel's rate: TAO paid to all subnets a day, and that panel's TAO
 * price (null: no USD) with when it was read (`at`, ms; 0 for the chain's oracle): Hyperliquid's live TAO mid replaces
 * it once newer (lib/hub/live.ts liveTaoUsd). */
export type Daily = { tao: number; usd: number | null; at: number };

/** The page's TAO price for the screener's τ or $ switch and the detail's dollars: Hyperliquid's mark, else the chain's
 * oracle, at six significant digits (`px`), and when it was read (`at`, ms; 0 for the oracle). The browser's live TAO
 * mid replaces it once newer (lib/hub/live.ts liveTaoUsd). */
export type TaoUsd = { px: number; at: number };

/**
 * A screener row's detail (opened by the Subnet button): at most five tiles, the readings that belong together in one
 * split tile (price; market cap, liquidity and what a 100 τ buy costs; emission share and Root Prop with the
 * subnet's TAO a day and its USD; Vol 24H and Vol/Cap, the row's own numbers; Flow 1D and Flow 7D, stake in minus stake
 * out, each only while its window passed the pool check), price, market cap, Vol 24H and liquidity in τ with their $
 * under them at the page's TAO price (both at once, whatever the table's switch says; Jesus, Dec 14, 2026: "build them
 * out"), then its candlesticks, the subnet pages' own chart (Dec 28, 2026: "candlesticks not base lines"), and where to
 * go from here: its page, another subnet beside it, its website and GitHub from its on-chain identity.
 */
export default function SubnetDetail({
  item,
  recentGone,
  initial = "7d",
  daily,
  taoUsd = null,
  flowOn = { d1: false, w1: false },
  base,
}: {
  item: ScreenerItem;
  /** The page's TAO price for the $ under the τ amounts (null or absent: τ only). */
  taoUsd?: TaoUsd | null;
  /** The flow windows shown (read, and at least one subnet passed the pool check); absent: none. */
  flowOn?: Record<FlowWindow, boolean>;
  /** TAO paid to all subnets a day and the Emission share panel's TAO price, for this subnet's TAO a day (null or
   * absent: no daily line). */
  daily?: Daily | null;
  /** The range the chart opens on (the subnet heatmap's window). */
  initial?: RangeKey;
  /** 1H, 4H and 1D are missing (their cells read n/a). */
  recentGone: boolean;
  /** The subnet pages' address on this host. */
  base: string;
}) {
  const { netuid, name } = item;
  const on = item.emissionOn && item.started;
  // the subnet's TAO a day at the block's rate (the Emission share table's number) and its USD at that panel's price
  const taoDay = on && daily && item.emissionShare !== null && item.emissionShare > 0 ? item.emissionShare * daily.tao : null;
  const mids = useLiveMids();
  const usd = liveTaoUsd(daily ? daily.usd : null, daily ? daily.at : 0, mids);
  const usdDay = taoDay !== null && usd !== null && usd > 0 ? compactUsd(taoDay * usd) : null;
  const flow = (x: number | null) => (recentGone ? null : x);
  // the $ under each τ amount: the page's TAO price, live (none without a price)
  const px = liveTaoUsd(taoUsd ? taoUsd.px : null, taoUsd ? taoUsd.at : 0, mids);
  const inUsd = (x: number | null, fmt: (v: number) => string): string | undefined => (x !== null && px !== null && px > 0 ? fmt(x * px) : undefined);
  // a flow reading: signed, teal in and coral out, "new" for a subnet younger than the window (τ only, no $)
  const flowCol = (key: string, v: Exclude<FlowValue, "out">) => {
    if (v === "new" || v === null) return { key, value: v };
    const dir = flowDir(v);
    return {
      key,
      value: (
        <>
          {signedAmount(v)} <TileUnit>τ</TileUnit>
        </>
      ),
      tone: dir === "flat" ? undefined : dir,
    };
  };
  // a window that left this subnet out by its pool check (the screener's How names it) leaves its column out, never n/a
  const flows = [...(flowOn.d1 && !recentGone && item.flow1d !== "out" ? [flowCol("Flow 1D", item.flow1d)] : []), ...(flowOn.w1 && !recentGone && item.flow7d !== "out" ? [flowCol("Flow 7D", item.flow7d)] : [])];
  const tau = (x: number | null, fmt: (v: number) => string) =>
    x === null ? null : (
      <>
        {fmt(x)} <TileUnit>τ</TileUnit>
      </>
    );
  // at most five tiles (the hub's cap; Dec 14, 2026: the detail had ten): the readings that belong together share a
  // split tile, market cap with liquidity, emission share with Root Prop (the
  // subnet's TAO a day under both), Vol 24H with Vol/Cap, Flow 1D with Flow 7D; a τ amount's dollars under it
  const cost = item.tc ? item.tc[COST_SIZES.indexOf(COST_SIZE)] : null;
  const tiles: StatTile[] = [
    { label: "Price", value: tau(item.priceTao, priceTau), sub: inUsd(item.priceTao, usdPrice) },
    {
      label: "Market cap and liquidity",
      cols: [
        { key: "MCap", value: tau(item.marketCapTao, compact), sub: inUsd(item.marketCapTao, compactUsd) },
        { key: "Liquidity", value: tau(item.poolTao, compact), sub: inUsd(item.poolTao, compactUsd) },
        // what a 100 τ buy loses against spot, the fee in, from the snapshot's own pool (lib/hub/tradeCost.ts; B4, Dec
        // 15, 2026); a pool that cannot be priced leaves the column out, never an n/a (scr-d3: the detail's layout for it)
        ...(cost === null ? [] : [{ key: `Cost ${COST_SIZE}\u00a0τ`, value: sharePct(cost) }]),
      ],
      value: undefined,
    },
    {
      label: "Emission and Root Prop",
      cols: [
        // a subnet switched off or not started gets none: "0%", with why on the muted line under it (the table's "not
        // started" in the value printed over Root Prop in a split column; Dec 14, 2026 review)
        {
          key: "Emission",
          value: !on ? "0%" : item.emissionShare === null ? null : emissionCell(item),
          sub: !item.emissionOn ? "off" : !item.started ? "not started" : undefined,
        },
        // left out for a subnet not started or switched off with no value read (rootPropCell), never n/a
        ...(rootPropCell(item) === "" ? [] : [{ key: "Root Prop", value: flow(item.rootProp) === null ? null : sharePct(item.rootProp) }]),
      ],
      value: undefined,
      sub: taoDay !== null ? `${num(taoDay, 1)} τ a day${usdDay ? `, ${usdDay}` : ""}` : undefined,
    },
    {
      label: "Vol 24H and Vol/Cap",
      cols: [
        { key: "Vol 24H", value: tau(flow(item.vol24h), compactAmount), sub: inUsd(flow(item.vol24h), usdAmount) },
        { key: "Vol/Cap", value: flow(item.volCap) === null ? null : sharePct(item.volCap) },
      ],
      value: undefined,
    },
    ...(flows.length > 1
      ? [{ label: "Stake flow", cols: flows, value: undefined }]
      : flows.map((f) => ({ label: f.key, value: f.value, tone: "tone" in f ? f.tone : undefined }))),
  ];

  return (
    <div className={cost === null ? "scr-d" : "scr-d scr-d3"} id={`scr-d-${netuid}`} role="region" aria-label={`SN${netuid} ${name}`}>
      <StatTiles items={tiles} />
      <Candles key={netuid} n={netuid} name={name} initial={initial} usd={px} />
      <div className="scr-links">
        <a className="btn-out scr-link" href={`${base}/${subnetSlug(netuid, name)}`} data-net={name}>
          Open its page
        </a>
        <OpenOn n={netuid} name={name} base={base} className="btn-out scr-link" />
        <Finder base={base} keep={{ n: netuid, name, side: "a" }} label="Compare" className="btn-out scr-link" />
        {item.web ? (
          <a className="btn-out scr-link" href={item.web} target="_blank" rel="noopener nofollow">
            Website<span className="sr-only">{`, SN${netuid}, opens in a new tab`}</span>
          </a>
        ) : null}
        {item.gh ? (
          <a className="btn-out scr-link" href={item.gh} target="_blank" rel="noopener nofollow">
            GitHub<span className="sr-only">{`, SN${netuid}, opens in a new tab`}</span>
          </a>
        ) : null}
      </div>
    </div>
  );
}

/** The subnet's candlesticks, asked for once when the row opens (terminal/_components/live.ts), in the table's own unit. */
function Candles({ n, name, initial, usd }: { n: number; name: string; initial: RangeKey; usd: number | null }) {
  const data = useChart(n);
  const chain = useLiveChain();
  const unit = useUnit(usd !== null);
  const [picked, setPicked] = useState(initial);
  const ranges = typeof data === "object" ? data.ranges : [];
  const range = ranges.some((r) => r.key === picked) ? picked : (ranges[0]?.key ?? initial);
  const step = ranges.find((r) => r.key === range)?.step;
  const set = typeof data === "object" ? data[unit] : null;
  const now = chain?.prices.get(n) ?? null;
  const price = now === null ? null : unit === "usd" ? now * usd! : now;
  const at = chain?.t ?? 0;
  const candles = useMemo(() => (set && step ? withLive(set[range] ?? null, step, at, price) : null), [set, step, range, at, price]);
  if (typeof data !== "object" || !ranges.length)
    return (
      <p className="scr-wait" role="status" data-end={data === "wait" ? undefined : ""}>
        {data === "wait" ? "Reading the prices" : data === "failed" ? "The prices didn\u2019t load" : "Too new for a chart"}
      </p>
    );
  return (
    <div className="sn scr-cc">
      <CandleView
        key={unit}
        name={name}
        ranges={ranges}
        range={range}
        onRange={(k) => setPicked(k as RangeKey)}
        candles={candles}
        open={data.opens[unit][range] ?? null}
        p={(v) => priceText(v, unit, true)}
        full={(v) => priceText(v, unit)}
        amount={(v) => amountText(v, unit)}
      />
    </div>
  );
}
