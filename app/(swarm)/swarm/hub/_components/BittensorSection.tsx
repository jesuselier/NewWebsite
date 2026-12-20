import { DEREG_WATCH, FIRST_HALVING, taoUsdFor } from "@/lib/hub/bittensor";
import { changesByNetuid, screenerRow, topSeries, type HistoryAnchor, type SnapshotRef } from "@/lib/hub/btHistory";
import { DAY_MS, withEarlyCandles } from "@/lib/hub/candles";
import { deregAnswer, deregRows, deregTable, deregTiles } from "@/lib/hub/charts/dereg";
import { compactEmission, emissionAnswer, emissionInput, emissionTableParts, subnetsPerDayTao, type EmissionInput } from "@/lib/hub/charts/emission";
import { MULTIPLES_UNIT, multiplesAnswer, multiplesTable, multiplesTiles } from "@/lib/hub/charts/multiples";
import { subnetVolume, sumSeries } from "@/lib/hub/charts/sumPrices";
import { taoBtcAge, taoBtcSeries, taoBtcWire, type TaoBtcSeries } from "@/lib/hub/charts/taoBtc";
import { dcaNow, dcaSeries, dcaWire, withEarly } from "@/lib/hub/dca";
import { registrationText } from "@/lib/hub/charts/staking";
import { EARLY_BTC, EARLY_D0, EARLY_TAO, EARLY_TAO_HIGH, EARLY_TAO_LOW, EARLY_TAO_OPEN, EARLY_TAO_VOL } from "@/lib/hub/taoEarly";
import { direction, num, signedPct, utcDay, utcTime } from "@/lib/hub/format";
import { pairNow } from "@/lib/hub/live";
import { change24h, shownPx } from "@/lib/hub/market";
import type { ScreenerRow } from "@/lib/hub/screener";
import type { BtcDaily } from "@/lib/hub/fng";
import type { BittensorData, BtHistory, BtRoot, Candle, MarksData, SourceResult, TaoCandles } from "@/lib/hub/types";
import type { BtNet } from "@/lib/hub/supply";
import type { Announcement } from "@/lib/hub/discord";
import Announcements from "./Announcements";
import BtJump from "./BtJump";
import ChartPanel from "./charts/ChartPanel";
import DeregChart from "./charts/DeregChart";
import { EmissionFigure, EmissionHow, EmissionTable, EmissionTiles, EmissionUnit } from "./charts/EmissionLive";
import HowTo from "./charts/HowTo";
import StatTiles, { type StatDelta } from "./charts/StatTiles";
import SubnetMultiples from "./charts/SubnetMultiples";
import { SumFigure, SumHow, SumLegend, SumTable, SumTiles } from "./charts/SumLive";
import TableView from "./charts/TableView";
import TaoDca from "./charts/TaoDca";
import HashLanding from "./HashLanding";
import type { TaoDay } from "./charts/TaoPrice";
import TaoView, { TaoShell, TaoSwitch } from "./charts/TaoView";
import PanelShell from "./PanelShell";
import Screener, { ScreenerHow } from "./Screener";
import { screenerData } from "./screenerData";
import Section from "./Section";
import type { Daily, TaoUsd } from "./SubnetDetail";
import ShortsPanel from "./ShortsPanel";
import StakeFlowPanel from "./StakeFlowPanel";
import StakingPanel from "./StakingPanel";
import SupplyPanel from "./SupplyPanel";
import SubnetHeatmap from "./SubnetHeatmap";

const BT_DOWN = "Unavailable. The Bittensor chain did not answer, so no numbers are shown.";
// the TAO price and TAO DCA panels stand on Hyperliquid's TAO daily candles alone: their line names that read (final
// review fixes, Dec 15, 2026: "Hyperliquid did not answer" while another of its reads, the marks, still answered)
const HL_DOWN = "Unavailable. Hyperliquid's TAO candles did not answer, so no TAO price is shown.";
const DCA_DOWN = "Unavailable. Hyperliquid's TAO candles did not answer, so no DCA is shown.";
const ARCHIVE_DOWN = "Unavailable. The Bittensor archive node did not answer, so no history is shown.";
const NO_SUBNET_LIST = "Unavailable. The Bittensor chain did not answer, so the ten largest subnets cannot be picked.";

/** The jump bar's chips' panels, in page order (BtJump.tsx BT_GROUPS); News's, #announcements, goes first when it shows. */
const BT_CHIPS = ["tao", "subnet-heatmap", "supply", "dca"];

/** A change chip for a tile: the signed percent at one decimal, teal up, coral down (as signedPct rounds it). */
function chip(x: number): StatDelta {
  return { text: signedPct(x, 1), dir: direction(x, 1) };
}

/** A tile value's colour for a signed change (none when it rounds to 0). */
function tone(x: number, decimals = 1): "up" | "down" | undefined {
  const d = direction(x, decimals);
  return d === "flat" ? undefined : d;
}

/** An empty frame at a chart's height: the body behind an Unavailable cover, no words (the section's CSS leaves an
 * unavailable panel's body out, so the panel is its title and its Unavailable line). */
function Empty({ height }: { height: number }) {
  return <div className="bt-empty" aria-hidden="true" style={{ minHeight: `${height}px` }} />;
}

/**
 * Bittensor (BUILD-SPEC section 4 and 7.5 to 7.9), in Jesus's order (Dec 16, 2026: "Bittensor announcements at top of
 * Bittensor section", "Tao vs btc ... should be a toggle in Tao price section", "Subnet heat map should be under Tao
 * price section", "Subnet screener should be under subnet heatmap", "Sum of subnets under subnet screener", "Staking
 * should be lower", "Tao DCA should be last"), in groups the jump bar names (BtJump.tsx): News (Bittensor
 * announcements, Announcements.tsx, when there are posts), Price (TAO price, its USD or BTC view, charts/TaoView.tsx),
 * Subnets (the Subnet heatmap, the Subnet screener, Sum of subnet prices), Supply (Supply and halving, SupplyPanel.tsx;
 * Stake flow, StakeFlowPanel.tsx; Subnet shorts, ShortsPanel.tsx: every open short on the chain; Staking,
 * StakingPanel.tsx; Largest subnets, 30 days; Emission share (top 5); Deregistration watch), then DCA (TAO DCA, the
 * section's last panel). Every panel full width. A shared link to any of them lands through HashLanding.tsx, an old
 * TAO vs BTC or TAO perp link on TAO price's BTC view. Dashboard style,
 * no sentences: each panel is its header (title, the info and table icons), 3 stat tiles computed from the same data
 * as the chart (lib/hub/charts/*.ts tiles builders) with the controls on their row, the unit the chart needs, then the chart with
 * nothing under it. Data lines are in the info disclosure; sources and definitions in the footer's "Sources and
 * method". USD figures use the page's one TAO price: Hyperliquid's TAO mark while it is
 * under 3 minutes old, otherwise the chain's own oracle, otherwise Hyperliquid's last mark (page.tsx, pageTaoMark), n/a
 * only without any. Each chart takes its panel state from its PRIMARY source and degrades a secondary one in place
 * (section 5) only when that one is missing altogether: the age of data never hides a number (Jesus, Dec 7, 2026).
 */
export default function BittensorSection(props: {
  bittensor: SourceResult<BittensorData>;
  tao: SourceResult<TaoCandles>;
  marks: SourceResult<MarksData>;
  bthist: SourceResult<BtHistory>;
  /** The root metagraph's concentration (hourly), for the Staking panel. */
  btroot: SourceResult<BtRoot>;
  /** The archive's day blocks (hub-bt-net-day-v1 and v2, the committed seed first), for Supply, Stake flow and Staking's Basket index 30D. */
  btnet: SourceResult<BtNet>;
  /** BTC's daily closes (the Bitcoin sentiment panel's, hub-hl-btc-1d-v3), for TAO price's BTC view. */
  btc: SourceResult<BtcDaily>;
  /** The page's TAO/USD price from Hyperliquid (lib/hub/freshness.ts pageTaoMark), or null for the chain's oracle. */
  taoMark: number | null;
  /** Bittensor's #announce posts (lib/hub/sources-discord.ts), newest first; [] leaves the panel and its chip out. */
  announcements: Announcement[];
  renderedAt: number;
  /** The burns page (lib/hub/links.ts hubLinks burns), linked from Supply and halving's pool tax burn. */
  burnsHref: string;
}) {
  const { bittensor, renderedAt } = props;
  const d = bittensor.ok ? bittensor.data : null;
  const asOf = bittensor.ok ? bittensor.asOf : null;
  const tao = d ? taoUsdFor(props.taoMark, d.network.oracleTaoUsd) : null;
  const n = d ? d.network : null;
  const mismatch = n ? n.deregCheck === "mismatch" : false;
  const snapshot: SnapshotRef | null = bittensor.ok ? { data: bittensor.data, ts: bittensor.asOf } : null;
  // the archive history at any age (the last good one the server has): its panels, the screener's 1W, 1M and Last 7
  // days, and the heatmap's 1W always show it
  const hist = props.bthist.ok ? props.bthist.data : null;
  const byNetuid = hist && snapshot ? changesByNetuid(hist, snapshot) : null;
  // one array for the screener and the heatmap, so their shared data (screenerData.ts) is computed once per render
  const rows = d ? d.subnets.map((r) => screenerRow(r, byNetuid ? byNetuid.get(r.netuid) : undefined)) : null;
  const histAsOf = byNetuid && props.bthist.ok ? props.bthist.asOf : null;
  // the Emission share panel's input, and from it a subnet detail's TAO a day (its share of what the chain pays all
  // subnets a day, the panel's table number) with its USD at that panel's one TAO price (rounded as the panel has it)
  const emission = d ? compactEmission(emissionInput(d, tao ? tao.usd : null)) : null;
  // when that price was read: the marks' read time for Hyperliquid's, 0 for the chain's oracle (the browser's live TAO
  // mid replaces it once newer, lib/hub/live.ts liveTaoUsd)
  const usdAt = tao && tao.source === "hyperliquid" && props.marks.ok ? props.marks.asOf : 0;
  const daily: Daily | null = d && emission ? { tao: subnetsPerDayTao(d), usd: emission.taoUsd, at: usdAt } : null;
  // the screener's τ or $ switch and the detail's dollar figures: the same TAO price, at the same six significant
  // digits (the browser's live TAO mid replaces it once newer)
  const taoUsd: TaoUsd | null = tao && tao.usd > 0 ? { px: Number(tao.usd.toPrecision(6)), at: usdAt } : null;
  const block = d ? d.network.block : 0;
  // TAO price's BTC view (TaoPanel): the days TAO's candles and BTC's closes both have, the seed's MEXC closes in
  // front. Without them the view is not offered, and an old TAO vs BTC or TAO perp link opens TAO price in USD
  // (HashLanding)
  const taoBtc =
    props.tao.ok && props.btc.ok
      ? taoBtcSeries(props.tao.data.candles, props.tao.asOf, props.btc.data.days, props.btc.asOf, { d0: EARLY_D0, tao: EARLY_TAO, btc: EARLY_BTC })
      : null;
  // TAO price's day rows, made once: its USD view, its BTC view's TAO closes and TAO DCA's closes all read this one
  // array, so the page sends TAO's daily closes once (Dec 20, 2026)
  const taoDays = taoRows(props.tao);
  return (
    // Updated: the chain's snapshot, else TAO's candles. Not the marks: with the chain and the candles down no panel
    // shows them (the TAO perp panel did until it was removed, Dec 15, 2026). The heading names the search phrase
    // (Dec 16, 2026); the sidebar, the menu and the jump bar keep "Bittensor"
    <Section id="bittensor" title="Bittensor subnet analytics" updated={asOf ?? (props.tao.ok ? props.tao.asOf : null)} live={asOf !== null ? "bittensor" : undefined}>
      {/* the jump bar: one chip per group whose first panel is on the page (News only with the announcements) */}
      <BtJump present={props.announcements.length ? ["announcements", ...BT_CHIPS] : BT_CHIPS} />
      {/* the news first, the section's overview (Dec 16, 2026): absent without posts */}
      <Announcements posts={props.announcements} />
      <TaoPanel tao={props.tao} btc={props.btc} series={taoBtc} rows={taoDays} marks={props.marks} renderedAt={renderedAt} />
      <HashLanding btc={taoBtc !== null} />
      {/* the subnets under the price (Jesus, Dec 16, 2026): the heatmap, the screener's rows under it, then their prices added up */}
      <SubnetHeatmap rows={rows} block={block} asOf={asOf} histAsOf={histAsOf} daily={daily} taoUsd={taoUsd} renderedAt={renderedAt} />
      <PanelShell
        id="screener"
        title="Subnet screener"
        source="bittensor"
        asOf={asOf}
        renderedAt={renderedAt}
        unavailableText={BT_DOWN}
        className="c-scr"
      >
        {d && rows ? (
          <>
            <Screener rows={rows} block={block} hist={{ asOf: histAsOf }} daily={daily} taoUsd={taoUsd} />
            <div className="scr-more">
              <ScreenerHow rows={rows} histAsOf={histAsOf} block={block} />
            </div>
          </>
        ) : (
          <div className="scr-empty" />
        )}
      </PanelShell>
      <SumPanel bthist={props.bthist} hist={hist} snapshot={snapshot} rows={rows} histAsOf={histAsOf} taoUsd={taoUsd} renderedAt={renderedAt} />
      {/* Stake flow (and Subnet shorts, the pool moves it counts) under Sum of subnet prices; Staking under Supply and
          halving (Jesus, Dec 16, 2026: "stakeflow should be under sum of subnets", "staking should be under supply and
          halving") */}
      <StakeFlowPanel d={d} btnet={props.btnet} taoUsd={taoUsd} renderedAt={renderedAt} />
      <ShortsPanel d={d} rows={rows} histAsOf={histAsOf} renderedAt={renderedAt} />
      <SupplyPanel d={d} asOf={asOf} btnet={props.btnet} tao={props.tao} taoUsd={taoUsd} renderedAt={renderedAt} burnsHref={props.burnsHref} />
      <StakingPanel d={d} asOf={asOf} btroot={props.btroot} btnet={props.btnet} renderedAt={renderedAt} />
      <SubnetsPanel bthist={props.bthist} hist={hist} snapshot={snapshot} renderedAt={renderedAt} />
      <EmissionPanel d={d} input={emission} asOf={asOf} tao={tao} usdAt={usdAt} renderedAt={renderedAt} />
      <DeregPanel d={d} asOf={mismatch ? null : asOf} mismatch={mismatch} renderedAt={renderedAt} />
      {/* the calculator last (Jesus, Dec 16, 2026: "Tao DCA should be last") */}
      <DcaPanel tao={props.tao} rows={taoDays} marks={props.marks} renderedAt={renderedAt} />
    </Section>
  );
}

/**
 * TAO's daily candles as the TAO price panel draws them: MEXC spot's from the committed seed in front of Hyperliquid's
 * (withEarlyCandles, `h0` Hyperliquid's first candle's open time, or null), volumes whole, and the rows the browser gets,
 * days after the first candle (`t0`). One object for the section (Dec 20, 2026): TaoView and TaoDca get the same `days`
 * array, which the page then sends once. null without candles.
 */
type TaoRows = { candles: Candle[]; h0: number | null; t0: number; days: TaoDay[] };

function taoRows(tao: SourceResult<TaoCandles>): TaoRows | null {
  if (!tao.ok) return null;
  const joined = withEarlyCandles(tao.data.candles, { d0: EARLY_D0, o: EARLY_TAO_OPEN, h: EARLY_TAO_HIGH, l: EARLY_TAO_LOW, c: EARLY_TAO, v: EARLY_TAO_VOL });
  const candles: Candle[] = joined.candles.map(([t, o, h, l, c, v]) => [t, o, h, l, c, Math.round(v)]);
  if (!candles.length) return null;
  const t0 = candles[0][0];
  return { candles, h0: joined.h0, t0, days: candles.map(([t, o, h, l, c, v]): TaoDay => [(t - t0) / DAY_MS, o, h, l, c, v]) };
}

/**
 * 7.5: TAO price, primary `tao` (daily candles), secondary `marks` (Now and its 24h change), in two views (Jesus, Dec 16,
 * 2026: "Tao vs btc on mobile and desktop should be a toggle in Tao price section instead of having its own section"):
 * USD (charts/TaoPrice.tsx) and BTC (charts/TaoBtc.tsx, the TAO vs BTC panel until then), switched by the USD or BTC
 * control in the header (charts/TaoView.tsx), USD first. Before Hyperliquid's first TAO candle (Feb 19, 2024) the
 * candles are MEXC spot's from the committed seed (lib/hub/taoEarly.ts, Mar 4, 2023 on), put in front here on the
 * server as TAO DCA's closes are (Jesus, Dec 15, 2026: "tao price & tao vs btc should be the same"); the browser gets
 * one series and `h0`, Hyperliquid's first day. The BTC view stands on the same TAO candles, the Bitcoin sentiment
 * panel's BTC daily closes (hub-hl-btc-1d-v3) and the marks' TAO and BTC mids for now: reads the page already makes,
 * no new request. The days both have go to the browser as two close columns (`series`, lib/hub/charts/taoBtc.ts
 * taoBtcSeries, made by the section, which also tells HashLanding whether the view is offered), the seed's MEXC
 * TAO/USDT and BTC/USDT closes in front (Jesus, Dec 15, 2026: "same for TAO BTC"), so ALL reaches back and the 200D
 * average and every stat run on the joined days. Without BTC's closes the BTC view is not offered (its
 * switch disabled); without TAO's candles the panel is Unavailable. The age note follows TAO's candles, and in the BTC
 * view whichever of them and BTC's closes turns clearly old first (TaoShell, taoBtcAge).
 */
function TaoPanel({
  tao,
  btc,
  series,
  rows,
  marks,
  renderedAt,
}: {
  tao: SourceResult<TaoCandles>;
  btc: SourceResult<BtcDaily>;
  /** The BTC view's days (BittensorSection's taoBtc), or null when that view is not offered. */
  series: TaoBtcSeries | null;
  /** The candles and their rows (BittensorSection's taoRows), or null without candles. */
  rows: TaoRows | null;
  marks: SourceResult<MarksData>;
  renderedAt: number;
}) {
  const candles = rows ? rows.candles : null;
  const last = candles && candles.length ? candles[candles.length - 1] : null;
  const coin = marks.ok ? marks.data.coins.find((c) => c.coin === "TAO") : undefined;
  // the mid, the price the live mids keep current (shownPx), against the mark 24 hours ago
  const px = coin ? shownPx(coin) : null;
  const mark = coin && marks.ok && px !== null ? { px, change24h: change24h(px, coin.prevDayPx), prev: coin.prevDayPx, asOf: marks.asOf } : null;
  // the BTC view: TAO and BTC now (the mids the live mids keep current, with each one's mark 24 hours ago for the 24H
  // chip: lib/hub/live.ts pairNow)
  const pair = marks.ok ? pairNow(marks.data.coins, marks.asOf) : null;
  // the BTC view's age note: the read that turns clearly old first, TAO's candles or BTC's closes, at its own time
  const btcAge = series && tao.ok && btc.ok ? taoBtcAge(tao.asOf, btc.asOf) : null;
  // the tiles and the notes follow the range (the halving line only where it is drawn): TaoPrice and TaoBtc render them
  return (
    <TaoShell
      id="tao"
      title="TAO price"
      source="tao"
      asOf={tao.ok ? tao.asOf : null}
      renderedAt={renderedAt}
      unavailableText={HL_DOWN}
      width="full"
      className="bt-tao"
      head={candles && last ? <TaoSwitch btc={series !== null} /> : undefined}
      btcAge={btcAge}
    >
      {rows && last ? (
        <TaoView
          usd={{
            t0: rows.t0,
            days: rows.days,
            h0: rows.h0 !== null ? (rows.h0 - rows.t0) / DAY_MS : undefined,
            partial: last[0] + DAY_MS > (tao.ok ? tao.asOf : 0),
            asOf: tao.ok ? tao.asOf : 0,
            halving: { ts: FIRST_HALVING.ts, block: FIRST_HALVING.block },
            mark,
            title: "TAO price",
          }}
          btc={series ? { series: taoBtcWire(series, rows.t0, rows.days), now: pair, title: "TAO price in BTC" } : null}
        />
      ) : (
        <Empty height={560} />
      )}
    </TaoShell>
  );
}

/**
 * TAO DCA (Jesus, Dec 14, 2026: "TAO DCA calculator, how much would you have if you had dca'd would be nice"), primary
 * `tao` (the TAO price panel's own daily candles: the same read, no new request, sent on as day numbers and closes),
 * secondary `marks` (the current price: Hyperliquid's TAO mid, the TAO price's Now, else the latest close). The server
 * renders $100 every week over 1Y; the browser keeps the reader's choice and follows the live TAO mid
 * (charts/TaoDca.tsx, lib/hub/dca.ts).
 */
function DcaPanel({
  tao,
  rows,
  marks,
  renderedAt,
}: {
  tao: SourceResult<TaoCandles>;
  /** The TAO price panel's rows (BittensorSection's taoRows): the browser takes the closes from them (dcaWire). */
  rows: TaoRows | null;
  marks: SourceResult<MarksData>;
  renderedAt: number;
}) {
  // the days before Hyperliquid listed TAO from the committed seed (lib/hub/taoEarly.ts, MEXC spot closes from Mar 4,
  // 2023), put in front here on the server so ALL reaches back (Jesus, Dec 15, 2026); the browser gets one series
  const series = tao.ok ? withEarly(dcaSeries(tao.data.candles), { d0: EARLY_D0, c: EARLY_TAO }) : null;
  const coin = marks.ok ? marks.data.coins.find((c) => c.coin === "TAO") : undefined;
  const now = series && tao.ok ? dcaNow(coin && marks.ok ? { px: shownPx(coin), asOf: marks.asOf } : null, series, tao.asOf) : null;
  return (
    <ChartPanel
      id="dca"
      title="TAO DCA"
      source="tao"
      asOf={tao.ok && now ? tao.asOf : null}
      renderedAt={renderedAt}
      unavailableText={DCA_DOWN}
      width="full"
      className="dca-p"
    >
      {series && now ? (
        <TaoDca series={rows ? dcaWire(series, rows.t0, rows.days) : series} t0={rows ? rows.t0 : 0} days={rows ? rows.days : []} now={now} title="TAO DCA" />
      ) : (
        <Empty height={640} />
      )}
    </ChartPanel>
  );
}

/**
 * Sum of subnet prices, primary `bthist` (the archive's daily price lists), secondary `bittensor` (today's live point,
 * when it is newer than the archive head). lib/hub/charts/sumPrices.ts: every subnet's alpha price in TAO added up,
 * root left out; a day the archive did not answer has no sum (a gap, never filled in). The tiles, the line, the table
 * and How to read this are client parts (charts/SumLive.tsx) rendered here with the server's series: in the browser
 * they take the chain's live block as the last point, together. A fourth tile (B4, Dec 15, 2026), Subnet vol 24h: the
 * subnet screener's Vol 24h column added up (sumPrices.ts subnetVolume), its $ at the page's TAO price.
 */
async function SumPanel({
  bthist,
  hist,
  snapshot,
  rows,
  histAsOf,
  taoUsd,
  renderedAt,
}: {
  bthist: SourceResult<BtHistory>;
  hist: BtHistory | null;
  snapshot: SnapshotRef | null;
  /** The screener's rows and history time (B4, Dec 15, 2026): Subnet vol 24h adds up its Vol 24h column. */
  rows: ScreenerRow[] | null;
  histAsOf: number | null;
  /** The page's TAO price for the tile's $ (the browser's live TAO mid replaces it once newer). */
  taoUsd: TaoUsd | null;
  renderedAt: number;
}) {
  const s = hist ? sumSeries(hist, snapshot) : null;
  const ok = s && s.now.sum !== null ? s : null;
  // Subnet vol 24h: the screener's own rows (screenerData.ts, the same cached computation), their Vol 24h added up,
  // and the archive blocks behind them; left out when no row has one
  const scr = rows ? await screenerData(rows, histAsOf) : null;
  const sum = scr ? subnetVolume(scr.items) : null;
  const f = scr && scr.recent && scr.recent.data.flows ? scr.recent.data.flows : null;
  const vol = sum && f && f.from ? { ...sum, from: f.from.block, head: f.head } : null;
  return (
    <ChartPanel
      id="sumprices"
      title="Sum of subnet prices"
      source="bthist"
      asOf={bthist.ok ? bthist.asOf : null}
      renderedAt={renderedAt}
      unavailableText={ARCHIVE_DOWN}
      width="full"
      className="sum-p"
      tiles={ok ? <SumTiles s={ok} vol={vol} taoUsd={taoUsd} /> : undefined}
      legend={ok ? <SumLegend /> : undefined}
      table={ok ? <SumTable s={ok} since={utcDay(ok.points[0].t)} /> : undefined}
      how={ok ? <SumHow s={ok} vol={vol} /> : undefined}
    >
      {ok ? <SumFigure s={ok} title="Sum of subnet prices" /> : <Empty height={280} />}
    </ChartPanel>
  );
}

/** "Nov 2, 10:43 UTC", or "n/a" when the chain's archive did not answer for that day. */
function anchorWords(a: HistoryAnchor | null): string {
  return a ? utcTime(a.ts) : "n/a";
}

/** 7.6: Largest subnets, 30 days, primary `bthist` (archive history), secondary `bittensor` (who is largest, the live price). */
function SubnetsPanel({
  bthist,
  hist,
  snapshot,
  renderedAt,
}: {
  bthist: SourceResult<BtHistory>;
  hist: BtHistory | null;
  snapshot: SnapshotRef | null;
  renderedAt: number;
}) {
  const top = hist && snapshot ? topSeries(hist, snapshot) : null;
  // prices and changes go to the browser exactly as read (rounded once, where they are printed)
  const series = top ? top.series : [];
  const t = top ? top.frame.t : [];
  const answer = top ? multiplesAnswer(series) : "";
  const tiles = top ? multiplesTiles(series) : null;
  const since = t.length ? utcDay(t[0]) : "";
  const how = top ? (
    <HowTo
      items={[
        { term: "Since", text: since },
        { term: "30D vs", text: anchorWords(top.frame.anchor30) },
        { term: "7D vs", text: anchorWords(top.frame.anchor7) },
        { term: "Readings", text: `${num(t.length)}, one a day plus live` },
      ]}
    />
  ) : undefined;
  // the archive answered but the chain's subnet list did not: nothing to pick the ten from, so the Unavailable cover
  const noList = Boolean(hist) && !top;
  return (
    <ChartPanel
      id="subnets30d"
      title="Largest subnets, 30 days"
      source="bthist"
      // its numbers are the server's (the live chain moves only the Sum of subnet prices' point)
      liveAge={false}
      asOf={bthist.ok && !noList ? bthist.asOf : null}
      renderedAt={renderedAt}
      unavailableText={noList ? NO_SUBNET_LIST : ARCHIVE_DOWN}
      width="full"
      tiles={
        tiles ? (
          <StatTiles
            items={[
              { label: "Beat TAO", value: tiles.known ? `${tiles.up} of ${tiles.known}` : null },
              { label: "Average 30D", value: tiles.avg === null ? null : signedPct(tiles.avg, 1), tone: tiles.avg === null ? undefined : tone(tiles.avg) },
              { label: "Best", value: tiles.best ? `SN${tiles.best.netuid}` : null, delta: tiles.best ? chip(tiles.best.ch30) : undefined },
            ]}
          />
        ) : undefined
      }
      legend={top ? <p className="c-unit">{MULTIPLES_UNIT}</p> : undefined}
      table={
        top ? (
          <TableView
            caption={`Alpha price in TAO of the ten largest subnets, daily since ${since}`}
            columns={[{ label: "Time (UTC)" }, { label: "Block", numeric: true }, ...series.map((s) => ({ label: `SN${s.netuid}`, numeric: true }))]}
            rows={multiplesTable(series, t, top.frame.blocks, top.frame.live)}
          />
        ) : undefined
      }
      how={how}
    >
      {top ? <SubnetMultiples t={t} series={series} title="Largest subnets, 30 days" summary={answer} /> : <Empty height={420} />}
    </ChartPanel>
  );
}

/** 7.7: Emission share, primary `bittensor`. Every TAO amount has its USD beside it at the section's one TAO price
 * (`tao`; none, and the How line reads n/a, without one), which the browser moves with Hyperliquid's live TAO mid
 * (charts/EmissionLive.tsx; `usdAt`: when the server's price was read, 0 for the chain's oracle). The shares and TAO
 * amounts are the snapshot's, so the panel's age note follows the snapshot alone. */
function EmissionPanel({
  d,
  input,
  asOf,
  tao,
  usdAt,
  renderedAt,
}: {
  d: BittensorData | null;
  /** compactEmission(emissionInput(d, the section's TAO price)), null without the chain's snapshot. */
  input: EmissionInput | null;
  asOf: number | null;
  tao: ReturnType<typeof taoUsdFor>;
  usdAt: number;
  renderedAt: number;
}) {
  const answer = input ? emissionAnswer(input) : "";
  const n = d ? d.network : null;
  const table = d ? emissionTableParts(d) : null;
  return (
    <ChartPanel
      id="emission"
      title="Emission share"
      source="bittensor"
      liveAge={false}
      asOf={asOf}
      renderedAt={renderedAt}
      unavailableText={BT_DOWN}
      width="full"
      className="em-p"
      tiles={input ? <EmissionTiles input={input} at={usdAt} /> : undefined}
      legend={input ? <EmissionUnit input={input} at={usdAt} /> : undefined}
      table={
        table && input ? (
          <EmissionTable input={input} at={usdAt} caption={`Emission share of every subnet in block ${n ? num(n.block) : "n/a"}, largest first`} rows={table.rows} tao={table.tao} />
        ) : undefined
      }
      how={input && n ? <EmissionHow input={input} at={usdAt} perBlockTao={n.paidToSubnetsPerBlockTao} source={tao ? tao.source : null} /> : undefined}
    >
      {input ? <EmissionFigure input={input} at={usdAt} title="Emission share" summary={answer} /> : <Empty height={200} />}
    </ChartPanel>
  );
}

/**
 * 7.8: Deregistration watch, primary `bittensor` (no ranks, and no chart, when our line does not match the chain's).
 * Dec 14, 2026: a fourth tile, the cost to register a subnet (the chain's own answer; its floor time from root.rs's
 * formula when that equals it to the rao), the subnets registered in 30 days under Open slots, and the registration
 * window and the cost's decay in How to read this.
 */
/**
 * The Next out tile's value: the subnet's name in full, then its number as the muted unit ("Ralph SN40"; Jesus, Dec 15,
 * 2026). A subnet without a name on chain is named SN<n> already (lib/hub/bittensor.ts), so it shows its number once.
 */
function NextOut({ netuid, name }: { netuid: number; name: string }) {
  const sn = `SN${netuid}`;
  if (!name || name === sn) return <>{sn}</>;
  return (
    <span className="dr-next">
      {name} <span className="tile-u">{sn}</span>
    </span>
  );
}

function DeregPanel({ d, asOf, mismatch, renderedAt }: { d: BittensorData | null; asOf: number | null; mismatch: boolean; renderedAt: number }) {
  const n = d ? d.network : null;
  const dr = d && !mismatch ? deregRows(d, DEREG_WATCH) : null;
  const answer = dr && n ? deregAnswer(n, dr.rows, dr.next) : "";
  const tiles = dr && n ? deregTiles(n, dr.rows, dr.next) : null;
  const days = n ? Math.round((n.immunityBlocks * 12) / 86_400) : 0;
  // the registration cost tile, "16 new in 30D" and the registration How lines (lib/hub/charts/staking.ts, pure)
  const reg = d && n ? registrationText(d.staking ? d.staking.registration : null, n.block, d.subnets) : null;
  return (
    <ChartPanel
      id="dereg"
      title="Deregistration watch"
      source="bittensor"
      // the snapshot's numbers only: the live prices do not keep it current
      liveAge={false}
      asOf={dr ? asOf : null}
      renderedAt={renderedAt}
      unavailableText={
        mismatch
          ? "Unavailable. Our ranking does not match the chain's own answer right now, so no line is shown."
          : d
            ? "No subnet is in line right now: every subnet is still protected."
            : BT_DOWN
      }
      width="full"
      className="bt-dereg"
      legend={
        dr && dr.rows.some((r) => r.protectedDaysLeft !== null) ? (
          <ul className="legend" aria-label="Key">
            <li>
              <span className="lk lk-dot k-cat1" aria-hidden="true" />
              In line
            </li>
            <li>
              <span className="lk lk-ring k-cat1" aria-hidden="true" />
              Immune
            </li>
          </ul>
        ) : undefined
      }
      tiles={
        tiles ? (
          <StatTiles
            items={[
              { label: "Open slots", value: num(tiles.free), sub: reg ? reg.freshSub : undefined },
              { label: tiles.full ? "Next out" : "Next out if full", value: <NextOut netuid={tiles.next.netuid} name={tiles.next.name} /> },
              { label: "#2 margin", value: tiles.margin === null ? null : signedPct(tiles.margin, 1) },
              { label: "Registration cost", short: "Reg. cost", value: reg ? reg.cost : null, sub: reg ? reg.floorSub : undefined },
            ]}
          />
        ) : undefined
      }
      table={
        dr ? (
          <TableView
            caption="Protected subnets shown, then the whole line in removal order"
            summary="Show as table (the whole line)"
            columns={[{ label: "Place" }, { label: "Subnet" }, { label: "EMA τ", numeric: true }, { label: "Price τ", numeric: true }, { label: `vs SN${dr.next.netuid}`, numeric: true }, { label: "Pool τ", numeric: true }]}
            rows={deregTable(dr.line, dr.next, dr.rows)}
          />
        ) : undefined
      }
      how={
        dr && n && tiles ? (
          <HowTo
            items={[
              { term: "Slots", text: `${num(tiles.used)} of ${num(tiles.limit)}` },
              { term: "Protection", text: `${days} days` },
              ...(tiles.below.length ? [{ term: "Protected below", text: tiles.below.map((id) => `SN${id}`).join(", ") }] : []),
              ...(reg ? reg.how : []),
            ]}
          />
        ) : undefined
      }
    >
      {dr ? <DeregChart rows={dr.rows} next={dr.next} title="Deregistration watch" summary={answer} /> : <Empty height={480} />}
    </ChartPanel>
  );
}
