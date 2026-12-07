"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PRICE_RANGES, PRICE_UNIT, layoutSubnetPrice, parseRangeAnswer, priceAnswer, priceRows, type PriceInput, type PriceRange } from "@/lib/hub/bittensorChart";
import { changeCell, monthPrices, type ScreenerItem } from "@/lib/hub/bittensorScreener";
import { compact, compactAmount, compactUsd, num, sharePct } from "@/lib/hub/format";
import { liveTaoUsd } from "@/lib/hub/live";
import { emissionCell, priceTau } from "@/lib/hub/screener";
import { emptyModel } from "@/lib/hub/viz/model";
import ChartFigure from "./charts/ChartFigure";
import Seg from "./charts/Seg";
import StatTiles, { TileUnit } from "./charts/StatTiles";
import { useLiveMids } from "./liveData";

type Fetched = "1d" | "1w";
type Got = { status: "loading" } | { status: "failed" } | { status: "ok"; t: number[]; p: number[]; complete: boolean };

/** What a subnet earns a day at the Emission share panel's rate: TAO paid to all subnets a day, and that panel's TAO
 * price (null: no USD) with when it was read (`at`, ms; 0 for the chain's oracle): Hyperliquid's live TAO mid replaces
 * it once newer (lib/hub/live.ts liveTaoUsd). */
export type Daily = { tao: number; usd: number | null; at: number };

/** A partial or not-yet-read range is asked for again after these delays (the route keeps reading after it answers;
 * its partial answers are cached 10 s at the CDN). */
const RETRY_MS = [12_000, 30_000];

/**
 * A screener row's detail (opened by the Subnet button): eight tiles (price, market cap, the shown range's change,
 * emission share with the subnet's TAO a day and its USD; Vol 24h, Vol/Cap, liquidity and Root Prop, the row's own
 * numbers), the alpha price in TAO over 1D, 1W or 1M, and the subnet's website and GitHub from its on-chain identity.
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
}: {
  item: ScreenerItem;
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
  const usd = liveTaoUsd(daily ? daily.usd : null, daily ? daily.at : 0, useLiveMids());
  const usdDay = taoDay !== null && usd !== null && usd > 0 ? compactUsd(taoDay * usd) : null;
  const flow = (x: number | null) => (recentGone ? null : x);

  return (
    <div className="scr-d" id={`scr-d-${netuid}`} role="region" aria-label={`SN${netuid} ${name}`}>
      <div className="c-top">
        <StatTiles
          items={[
            {
              label: "Price",
              value:
                item.priceTao === null ? null : (
                  <>
                    {priceTau(item.priceTao)} <TileUnit>τ</TileUnit>
                  </>
                ),
            },
            {
              label: "Market cap",
              value:
                item.marketCapTao === null ? null : (
                  <>
                    {compact(item.marketCapTao)} <TileUnit>τ</TileUnit>
                  </>
                ),
            },
            {
              label: `${label} change`,
              value: ch.dir === "na" ? null : ch.text,
              tone: ch.dir === "up" || ch.dir === "down" ? ch.dir : undefined,
            },
            {
              label: "Emission share",
              value: on && item.emissionShare === null ? null : emissionCell(item),
              sub: taoDay !== null ? `${num(taoDay, 1)} TAO a day${usdDay ? `, ${usdDay}` : ""}` : undefined,
            },
            {
              label: "Vol 24h",
              value:
                flow(item.vol24h) === null ? null : (
                  <>
                    {compactAmount(item.vol24h)} <TileUnit>τ</TileUnit>
                  </>
                ),
            },
            { label: "Vol/Cap", value: flow(item.volCap) === null ? null : sharePct(item.volCap) },
            {
              label: "Liquidity",
              value:
                item.poolTao === null ? null : (
                  <>
                    {compact(item.poolTao)} <TileUnit>τ</TileUnit>
                  </>
                ),
            },
            { label: "Root Prop", value: flow(item.rootProp) === null ? null : sharePct(item.rootProp) },
          ]}
        />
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
