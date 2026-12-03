import { DEREG_WATCH, FIRST_HALVING, taoUsdFor } from "@/lib/hub/bittensor";
import { changesByNetuid, screenerRow, topSeries, type HistoryAnchor, type SnapshotRef } from "@/lib/hub/btHistory";
import { DAY_MS } from "@/lib/hub/candles";
import { DEREG_SOON_DAYS, deregAnswer, deregRows, deregSlots, deregTable } from "@/lib/hub/charts/dereg";
import { compactEmission, emissionAnswer, emissionHow, emissionInput, emissionTable } from "@/lib/hub/charts/emission";
import { multiplesAnswer, multiplesTable } from "@/lib/hub/charts/multiples";
import { bittensorDefinitions } from "@/lib/hub/definitions";
import { num, utcDay, utcTime } from "@/lib/hub/format";
import { freshnessState } from "@/lib/hub/freshness";
import type { BittensorData, BtHistory, Candle, MarksData, SourceResult, TaoCandles } from "@/lib/hub/types";
import ChartPanel from "./charts/ChartPanel";
import DeregChart from "./charts/DeregChart";
import EmissionShare from "./charts/EmissionShare";
import HowTo from "./charts/HowTo";
import Legend from "./charts/Legend";
import SubnetMultiples from "./charts/SubnetMultiples";
import { AnswerText } from "./charts/SubnetText";
import TableView from "./charts/TableView";
import TaoPrice, { type TaoDay } from "./charts/TaoPrice";
import PanelShell from "./PanelShell";
import Screener from "./Screener";
import Section from "./Section";

const BT_DOWN = "Unavailable. The Bittensor chain did not answer, so no numbers are shown.";
const HL_DOWN = "Unavailable. Hyperliquid did not answer, so no TAO price is shown.";
const ARCHIVE_DOWN = "Unavailable. The Bittensor archive node did not answer, so no history is shown.";

const Q_TAO = "Where is TAO now and how did it get here?";
const Q_SUBNETS = "How did the ten largest subnets move this month?";
const Q_EMISSION = "Which subnets earn the most TAO right now?";
const Q_DEREG = "Who is next in line to be removed?";

/** An empty frame at a chart's height: the body behind an Unavailable cover (no layout shift, no words). */
function Empty({ height }: { height: number }) {
  return <div className="bt-empty" aria-hidden="true" style={{ minHeight: `${height}px` }} />;
}

/**
 * 02 Bittensor hub (BUILD-SPEC section 4 and 7.5 to 7.9): TAO price (full), Largest subnets, 30 days (full), Emission
 * share and Deregistration watch (half and half), the Subnet screener (full), then the definitions. Each panel leads
 * with its chart: above the plot only the question, a one-sentence answer and the legend items the chart's labels do
 * not cover; definitions, method and source notes are in its "How to read this" under the plot. USD figures use the
 * page's one TAO price: Hyperliquid's TAO mark while it is fresh, otherwise the chain's own oracle (labelled), otherwise
 * n/a. Each chart takes its panel state from its PRIMARY source and degrades a secondary one in place (section 5).
 */
export default function BittensorSection(props: {
  bittensor: SourceResult<BittensorData>;
  tao: SourceResult<TaoCandles>;
  marks: SourceResult<MarksData>;
  bthist: SourceResult<BtHistory>;
  /** Hyperliquid's TAO mark while the marks are fresh (under 3 minutes old at render), or null. */
  taoMark: number | null;
  renderedAt: number;
}) {
  const { bittensor, renderedAt } = props;
  const d = bittensor.ok ? bittensor.data : null;
  const asOf = bittensor.ok ? bittensor.asOf : null;
  const tao = d ? taoUsdFor(props.taoMark, d.network.oracleTaoUsd) : null;
  const n = d ? d.network : null;
  const mismatch = n ? n.deregCheck === "mismatch" : false;
  const live = n ? { subnetLimit: n.subnetLimit, immunityBlocks: n.immunityBlocks, blockEmissionTao: n.blockEmissionTao } : null;
  const snapshot: SnapshotRef | null = bittensor.ok ? { data: bittensor.data, ts: bittensor.asOf } : null;
  // the archive history, unless it is already past its band at render (then its panel is covered and the screener
  // leaves its three columns out, so nothing is computed or sent for it)
  const hist = props.bthist.ok && freshnessState("bthist", props.bthist.asOf, renderedAt) !== "expired" ? props.bthist.data : null;
  const byNetuid = hist && snapshot ? changesByNetuid(hist, snapshot) : null;
  return (
    <Section
      id="bittensor"
      index="02"
      title="Bittensor hub"
      line="TAO's price, and Bittensor's AI projects (subnets), each with its own token priced in TAO, read straight from the chain."
      definitions={bittensorDefinitions(live)}
    >
      <TaoPanel tao={props.tao} marks={props.marks} renderedAt={renderedAt} />
      <SubnetsPanel bthist={props.bthist} hist={hist} snapshot={snapshot} renderedAt={renderedAt} />
      <EmissionPanel d={d} asOf={asOf} taoUsd={tao ? tao.usd : null} renderedAt={renderedAt} />
      <DeregPanel d={d} asOf={mismatch ? null : asOf} mismatch={mismatch} renderedAt={renderedAt} />
      <PanelShell
        id="screener"
        title="Subnet screener"
        source="bittensor"
        sourceLabel="Bittensor chain"
        detail={d ? `${d.subnets.length} subnets` : undefined}
        asOf={asOf}
        renderedAt={renderedAt}
        unavailableText={BT_DOWN}
        className="c-scr"
      >
        {d ? (
          <>
            <Screener
              rows={d.subnets.map((r) => screenerRow(r, byNetuid ? byNetuid.get(r.netuid) : undefined))}
              taoUsd={tao ? tao.usd : null}
              hist={{ asOf: byNetuid && props.bthist.ok ? props.bthist.asOf : null, renderedAt }}
            />
            <div className="scr-more">
              <HowTo items={SCREENER_HOW} />
            </div>
          </>
        ) : (
          <div className="scr-empty" />
        )}
      </PanelShell>
    </Section>
  );
}

/** 7.5: TAO price, primary `tao` (daily candles), secondary `marks` (Now and its 24h change). */
function TaoPanel({ tao, marks, renderedAt }: { tao: SourceResult<TaoCandles>; marks: SourceResult<MarksData>; renderedAt: number }) {
  const candles: Candle[] | null = tao.ok ? tao.data.candles.map(([t, o, h, l, c, v]) => [t, o, h, l, c, Math.round(v)]) : null;
  const last = candles && candles.length ? candles[candles.length - 1] : null;
  const coin = marks.ok ? marks.data.coins.find((c) => c.coin === "TAO") : undefined;
  const mark = coin && marks.ok ? { px: coin.markPx, change24h: coin.change24h, asOf: marks.asOf } : null;
  // the footnote follows the range (the halving sentence only where its line is drawn): TaoPrice renders it
  return (
    <ChartPanel
      id="tao"
      title="TAO price"
      source="tao"
      sourceLabel="Hyperliquid"
      detail="daily"
      asOf={tao.ok ? tao.asOf : null}
      renderedAt={renderedAt}
      unavailableText={HL_DOWN}
      width="full"
      question={Q_TAO}
    >
      {candles && last ? (
        <TaoPrice
          t0={candles[0][0]}
          days={candles.map(([t, o, h, l, c, v]): TaoDay => [(t - candles[0][0]) / DAY_MS, o, h, l, c, v])}
          partial={last[0] + DAY_MS > (tao.ok ? tao.asOf : 0)}
          halving={{ ts: FIRST_HALVING.ts, block: FIRST_HALVING.block }}
          mark={mark}
          renderedAt={renderedAt}
          question={Q_TAO}
        />
      ) : (
        <Empty height={560} />
      )}
    </ChartPanel>
  );
}

/** "How to read this" under the screener: what its columns mean (every term is also in the section's definitions). */
const SCREENER_HOW = [
  { term: "Market cap", text: "The alpha price times its supply, in TAO." },
  { term: "30D and 7D", text: "The alpha price change against TAO; the 30-day line is teal above its starting price, coral below." },
  { term: "Pool TAO", text: "The TAO held in the subnet's pool. Thin pool: under 1,000 TAO, so it moves a lot on small trades." },
  { term: "vs EMA", text: "The price now against the chain's slow moving average of it (the EMA that decides who is removed). On wide screens it is left out with Price USD; both are in the narrower, scrolling table." },
  { term: "Protection", text: "Days left before a new subnet can be removed." },
];

/** "Nov 2, 10:43 UTC", or "n/a (the chain's archive did not answer for that day)". */
function anchorWords(a: HistoryAnchor | null): string {
  return a ? utcTime(a.ts) : "n/a (the chain's archive did not answer for that day)";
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
  const since = t.length ? utcDay(t[0]) : "";
  const how = top ? (
    <HowTo
      items={[
        { term: "Subnet", text: "One of Bittensor's AI projects. Each has its own token, alpha, priced in TAO; the ten largest are by market cap now." },
        {
          term: "Each panel",
          text: `Starts at 0% on ${since}, and all ten share one scale, so they compare. Above 0 it gained; below 0 it lost. Every change is against TAO, not dollars.`,
        },
        {
          term: "30D and 7D",
          text: `The price now against ${anchorWords(top.frame.anchor30)} and ${anchorWords(top.frame.anchor7)}; new means the subnet registered after that day.`,
        },
        {
          term: "Readings",
          text: "Read straight from the Bittensor chain once a day, plus the live price from the 5-minute chain read. A day the archive could not answer is a gap, never filled in. The table lists the exact block of every reading.",
        },
      ]}
    />
  ) : undefined;
  return (
    <ChartPanel
      id="subnets30d"
      title="Largest subnets, 30 days"
      source="bthist"
      sourceLabel="Bittensor archive"
      detail="daily"
      asOf={bthist.ok ? bthist.asOf : null}
      renderedAt={renderedAt}
      unavailableText={ARCHIVE_DOWN}
      width="full"
      question={Q_SUBNETS}
      answer={
        top ? (
          <AnswerText text={answer} />
        ) : hist ? (
          "The subnet list from the chain is unavailable right now, so the ten largest cannot be picked."
        ) : undefined
      }
      legend={
        top ? (
          <Legend
            items={[
              { label: `Above its ${since} price in TAO`, key: "up", shape: "line" },
              { label: "Below it", key: "down", shape: "line" },
            ]}
          />
        ) : undefined
      }
      table={
        top ? (
          <TableView
            caption={`Alpha price in TAO of the ten largest subnets, one reading a day since ${since}, with the chain block of each reading. Each panel plots the change from its first price in this table.`}
            columns={[{ label: "Time (UTC)" }, { label: "Block", numeric: true }, ...series.map((s) => ({ label: `SN${s.netuid}`, numeric: true }))]}
            rows={multiplesTable(series, t, top.frame.blocks, top.frame.live)}
          />
        ) : undefined
      }
      how={how}
    >
      {top ? <SubnetMultiples t={t} series={series} question={Q_SUBNETS} answer={answer} /> : <Empty height={hist ? 120 : 420} />}
    </ChartPanel>
  );
}

/** 7.7: Emission share, primary `bittensor`. */
function EmissionPanel({ d, asOf, taoUsd, renderedAt }: { d: BittensorData | null; asOf: number | null; taoUsd: number | null; renderedAt: number }) {
  const input = d ? compactEmission(emissionInput(d, taoUsd)) : null;
  const answer = input ? emissionAnswer(input) : "";
  const n = d ? d.network : null;
  return (
    <ChartPanel
      id="emission"
      title="Emission share"
      source="bittensor"
      sourceLabel=""
      detail={n ? `${num(d!.subnets.length)} subnets` : undefined}
      asOf={asOf}
      renderedAt={renderedAt}
      unavailableText={BT_DOWN}
      width="half"
      question={Q_EMISSION}
      answer={input && n ? <AnswerText text={answer} /> : undefined}
      table={
        d ? (
          <TableView
            caption={`Emission share of every subnet in the latest block (${n ? num(n.block) : "n/a"}), largest first`}
            summary="Show as table (all subnets)"
            columns={[{ label: "SN" }, { label: "Name" }, { label: "Emission share", numeric: true }, { label: "TAO a day", numeric: true }, { label: "Pool TAO", numeric: true }]}
            rows={emissionTable(d)}
          />
        ) : undefined
      }
      how={input && n ? <HowTo items={emissionHow(input, n.paidToSubnetsPerBlockTao).map((h) => ({ term: h.dt, text: h.dd }))} /> : undefined}
    >
      {input ? <EmissionShare input={input} question={Q_EMISSION} answer={answer} /> : <Empty height={480} />}
    </ChartPanel>
  );
}

/** 7.8: Deregistration watch, primary `bittensor` (no ranks, and no chart, when our line does not match the chain's). */
function DeregPanel({ d, asOf, mismatch, renderedAt }: { d: BittensorData | null; asOf: number | null; mismatch: boolean; renderedAt: number }) {
  const n = d ? d.network : null;
  const dr = d && !mismatch ? deregRows(d, DEREG_WATCH) : null;
  const answer = dr && n ? deregAnswer(n, dr.rows, dr.next) : "";
  const days = n ? Math.round((n.immunityBlocks * 12) / 86_400) : 0;
  return (
    <ChartPanel
      id="dereg"
      title="Deregistration watch"
      source="bittensor"
      sourceLabel=""
      detail={n ? `${n.subnetsUsed}/${n.subnetLimit} slots` : undefined}
      asOf={dr ? asOf : null}
      renderedAt={renderedAt}
      unavailableText={
        mismatch
          ? "Unavailable. Our ranking does not match the chain's own answer right now, so no line is shown."
          : d
            ? "No subnet is in line right now: every subnet is still protected."
            : BT_DOWN
      }
      width="half"
      question={Q_DEREG}
      answer={dr ? <AnswerText text={answer} /> : undefined}
      table={
        dr ? (
          <TableView
            caption="The protected subnets the chart shows, then every unprotected subnet in the order it would be removed"
            summary="Show as table (the whole line)"
            columns={[{ label: "Place" }, { label: "Subnet" }, { label: "EMA TAO", numeric: true }, { label: "Price TAO", numeric: true }, { label: "vs next out", numeric: true }, { label: "Pool TAO", numeric: true }]}
            rows={deregTable(dr.line, dr.next, dr.rows)}
          />
        ) : undefined
      }
      how={
        dr && n ? (
          <HowTo
            items={[
              {
                term: "EMA",
                text: "The chain's slow moving average of a subnet's price. When a slot is needed, the unprotected subnet with the lowest EMA is removed and its pool is paid out to its holders.",
              },
              {
                term: "Dots",
                text: `Filled: in line, no longer protected (#1 goes first). Hollow: still protected (the days left are under its name), as every new subnet is for about ${days} days; shown when that ends within ${DEREG_SOON_DAYS} days and it already sits low.`,
              },
              { term: "Slots", text: deregSlots(n) },
              {
                term: `vs SN${dr.next.netuid}`,
                text: `The axis and the right-hand column: each subnet's EMA against SN${dr.next.netuid}'s, in %. Below 0% it is lower, so it would go first once its protection ends. The chain itself also names SN${dr.next.netuid} as next out, the same as this ranking.`,
              },
            ]}
          />
        ) : undefined
      }
    >
      {dr ? <DeregChart rows={dr.rows} next={dr.next} question={Q_DEREG} answer={answer} /> : <Empty height={480} />}
    </ChartPanel>
  );
}
