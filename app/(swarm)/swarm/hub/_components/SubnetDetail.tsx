"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PRICE_RANGES, PRICE_UNIT, layoutSubnetPrice, parseRangeAnswer, priceAnswer, priceRows, type PriceInput, type PriceRange } from "@/lib/hub/bittensorChart";
import { changeCell, monthPrices, type ScreenerItem } from "@/lib/hub/bittensorScreener";
import { compact, compactAmount, compactUsd, num, sharePct, signedAmount, usdAmount, usdPrice } from "@/lib/hub/format";
import { liveTaoUsd } from "@/lib/hub/live";
import { COST_SIZE, COST_SIZES } from "@/lib/hub/tradeCost";
import { emissionCell, priceTau, rootPropCell } from "@/lib/hub/screener";
import { flowDir } from "@/lib/hub/bittensorScreener";
import type { FlowValue, FlowWindow } from "@/lib/hub/subnetFlows";
import { emptyModel } from "@/lib/hub/viz/model";
import ChartFigure from "./charts/ChartFigure";
import Seg from "./charts/Seg";
import StatTiles, { TileUnit, type StatTile } from "./charts/StatTiles";
import { useLiveMids } from "./liveData";

type Fetched = "1d" | "1w";
type Got = { status: "loading" } | { status: "failed" } | { status: "ok"; t: number[]; p: number[]; complete: boolean };

/** What a subnet earns a day at the Emission share panel's rate: TAO paid to all subnets a day, and that panel's TAO
 * price (null: no USD) with when it was read (`at`, ms; 0 for the chain's oracle): Hyperliquid's live TAO mid replaces
 * it once newer (lib/hub/live.ts liveTaoUsd). */
export type Daily = { tao: number; usd: number | null; at: number };

/** The page's TAO price for the screener's τ or $ switch and the detail's dollars: Hyperliquid's mark, else the chain's
 * oracle, at six significant digits (`px`), and when it was read (`at`, ms; 0 for the oracle). The browser's live TAO
 * mid replaces it once newer (lib/hub/live.ts liveTaoUsd). */
export type TaoUsd = { px: number; at: number };

/** A partial or not-yet-read range is asked for again after these delays (the route keeps reading after it answers;
 * its partial answers are cached 10 s at the CDN). */
const RETRY_MS = [12_000, 30_000];

/**
 * A screener row's detail (opened by the Subnet button): at most five tiles, the readings that belong together in one
 * split tile (price and the shown range's change; market cap, liquidity and what a 100 τ buy costs; emission share and Root Prop with the
 * subnet's TAO a day and its USD; Vol 24h and Vol/Cap, the row's own numbers; Flow 1D and Flow 7D, stake in minus stake
 * out, each only while its window passed the pool check), price, market cap, Vol 24h and liquidity in τ with their $
 * under them at the page's TAO price (both at once, whatever the table's switch says; Jesus, Dec 14, 2026: "build them
 * out"), the alpha price in TAO over 1D, 1W or 1M, and the subnet's website and GitHub from its on-chain identity.
 * 1M is the page's own 30-day history (no request); 1D and 1W come from our cached history route
 * (/swarm/api/hub/subnet/{netuid}/history), asked for once when the row opens. A range the route cannot give reads
 * n/a: its button is disabled (muted) and the chart stays on 1M. The chart's text equivalent is a visually hidden
 * table of the shown range.
 */
export default function SubnetDetail({
  item,
  monthT,
  recentGone,
  monthGone,
  initial,
  daily,
  taoUsd = null,
  flowOn = { d1: false, w1: false },
}: {
  item: ScreenerItem;
  /** The page's TAO price for the $ under the τ amounts (null or absent: τ only). */
  taoUsd?: TaoUsd | null;
  /** The flow windows shown (read, and at least one subnet passed the pool check); absent: none. */
  flowOn?: Record<FlowWindow, boolean>;
  /** TAO paid to all subnets a day and the Emission share panel's TAO price, for this subnet's TAO a day (null or
   * absent: no daily line). */
  daily?: Daily | null;
  /** The range to open on (the subnet heatmap's window); 1M, or 1D without a month, when not given. */
  initial?: PriceRange;
  /** The 30-day frame's times (null: no history). */
  monthT: number[] | null;
  /** 1H, 4H and 1D are missing (their cells read n/a). */
  recentGone: boolean;
  /** The 30-day history is missing. */
  monthGone: boolean;
}) {
  const { netuid, name } = item;
  const hasMonth = !monthGone && !!monthT && !!item.m && item.m.some((p) => p !== null);
  const [got, setGot] = useState<Record<Fetched, Got>>({ "1d": { status: "loading" }, "1w": { status: "loading" } });
  const [picked, setPicked] = useState<PriceRange>(initial ?? (hasMonth ? "1m" : "1d"));

  useEffect(() => {
    const ctl = new AbortController();
    const timers: ReturnType<typeof setTimeout>[] = [];
    const fail = (range: Fetched) => setGot((g) => (g[range].status === "ok" ? g : { ...g, [range]: { status: "failed" } }));
    const load = (range: Fetched, attempt: number) => {
      const again = attempt < RETRY_MS.length ? () => timers.push(setTimeout(() => load(range, attempt + 1), RETRY_MS[attempt])) : null;
      fetch(`/swarm/api/hub/subnet/${netuid}/history?range=${range}`, { signal: ctl.signal, headers: { accept: "application/json" } })
        .then(async (res) => {
          if (res.status === 503) {
            // nothing read yet (a cold range or a busy archive): ask again while the route keeps reading
            if (again) again();
            else fail(range);
            return;
          }
          const parsed = res.ok ? parseRangeAnswer(await res.json(), netuid, range) : null;
          if (!parsed || !parsed.t.length) {
            fail(range);
            return;
          }
          setGot((g) => ({ ...g, [range]: { status: "ok", ...parsed } }));
          if (!parsed.complete && again) again();
        })
        .catch(() => {
          if (!ctl.signal.aborted) fail(range);
        });
    };
    load("1d", 0);
    load("1w", 0);
    return () => {
      ctl.abort();
      timers.forEach(clearTimeout);
    };
  }, [netuid]);

  const failed = (r: PriceRange) => (r === "1m" ? !hasMonth : got[r].status === "failed");
  // a range that turned out unavailable falls back to 1M (when there is one)
  const shown: PriceRange = failed(picked) && picked !== "1m" && hasMonth ? "1m" : picked;
  const state = shown === "1m" ? null : got[shown];
  const input: PriceInput | null = useMemo(() => {
    if (shown === "1m") return hasMonth && monthT && item.m ? { t: monthT, p: monthPrices(item.m), range: "1m" } : null;
    return state && state.status === "ok" ? { t: state.t, p: state.p, range: shown } : null;
  }, [shown, hasMonth, monthT, item.m, state]);
  const loading = !!state && state.status === "loading";
  const layout = useCallback(
    (w: number) => (input ? layoutSubnetPrice(input, w) : emptyModel(Math.max(240, Math.round(w)), w < 480 ? 200 : 240, loading ? "Loading" : "No readings")),
    [input, loading],
  );
  const label = PRICE_RANGES.find((r) => r.value === shown)!.label;
  const subject = `SN${netuid} ${name} alpha price in TAO, ${label}`;
  // the change tile follows the range: 1D from the 5-minute archive read, 1W and 1M from the 30-day history (the
  // table's own numbers, so the tile and the row always agree)
  const ch = changeCell(shown === "1d" ? (recentGone ? null : item.d1) : monthGone ? null : shown === "1w" ? item.w1 : item.m1);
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
  // split tile, price with the shown range's change, market cap with liquidity, emission share with Root Prop (the
  // subnet's TAO a day under both), Vol 24h with Vol/Cap, Flow 1D with Flow 7D; a τ amount's dollars under it
  const cost = item.tc ? item.tc[COST_SIZES.indexOf(COST_SIZE)] : null;
  const tiles: StatTile[] = [
    {
      label: `Price and ${label} change`,
      cols: [
        { key: "Price", value: tau(item.priceTao, priceTau), sub: inUsd(item.priceTao, usdPrice) },
        // short keys ("1M", "MCap", the screener's own headers): a 5-across tile from a 1,040 px panel body has 61 px
        // columns, where "1M change" and "Market cap" were cut (Dec 14, 2026 review)
        { key: label, value: ch.dir === "na" ? null : ch.text, tone: ch.dir === "up" || ch.dir === "down" ? ch.dir : undefined },
      ],
      value: undefined,
    },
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
      label: "Vol 24h and Vol/Cap",
      cols: [
        { key: "Vol 24h", value: tau(flow(item.vol24h), compactAmount), sub: inUsd(flow(item.vol24h), usdAmount) },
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
      <div className="c-top">
        <StatTiles items={tiles} />
        <div className="ctrls">
          <Seg
            label={`Price range for SN${netuid}`}
            options={PRICE_RANGES.map((r) => ({ value: r.value, label: r.label, disabled: failed(r.value) }))}
            value={shown}
            onChange={setPicked}
          />
        </div>
      </div>
      <p className="c-unit">{shown === "1m" ? PRICE_UNIT : `${PRICE_UNIT} · UTC`}</p>
      <ChartFigure
        id={`scr-${netuid}-${shown}`}
        question={subject}
        answer={input ? priceAnswer(input, subject) : `${subject}: no readings.`}
        layout={layout}
        design="full"
        focusStart="last"
        className="scr-plot"
      />
      {input ? (
        <table className="sr-only">
          <caption>{subject}</caption>
          <thead>
            <tr>
              <th scope="col">Time (UTC)</th>
              <th scope="col">Price τ</th>
            </tr>
          </thead>
          <tbody>
            {priceRows(input).map(([t, p]) => (
              <tr key={t}>
                <th scope="row">{t}</th>
                <td>{p}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {item.web || item.gh ? (
        <div className="scr-links">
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
      ) : null}
    </div>
  );
}
