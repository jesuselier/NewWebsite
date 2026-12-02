import { DEREG_WATCH, halvingProjection, taoUsdFor } from "@/lib/hub/bittensor";
import { bittensorDefinitions } from "@/lib/hub/definitions";
import { num, share, sig, usdPrice, utcMonthYear } from "@/lib/hub/format";
import type { ScreenerRow } from "@/lib/hub/screener";
import type { BittensorData, BittensorNetIssuance, SourceResult, SubnetRow } from "@/lib/hub/types";
import { Val } from "./Num";
import PanelShell from "./PanelShell";
import Screener from "./Screener";
import Section from "./Section";

const BT_DOWN = "Unavailable. The Bittensor chain did not answer, so no numbers are shown.";

/** Millions with two decimals, so thresholds read exactly: 15,750,000 -> "15.75M", 11,786,879 -> "11.79M". */
function millions(x: number): string {
  return `${num(x / 1e6, 2)}M`;
}
/** The 24 hour net issuance is shown only while its hourly read is this recent. */
const NET_MAX_AGE = 6 * 3_600_000;

/**
 * 03 Bittensor hub: network stats, the deregistration watch and the subnet screener, all from one finalized block read
 * from the chain itself (lib/hub/chain.ts, cached 5 minutes). USD figures use the page's one TAO price: Hyperliquid's
 * TAO mark (the Market pulse's) while it is fresh, otherwise the chain's own oracle (labelled), otherwise n/a.
 */
export default function BittensorSection(props: {
  bittensor: SourceResult<BittensorData>;
  net: SourceResult<BittensorNetIssuance>;
  /** Hyperliquid's TAO mark price from the Market pulse while the pulse is fresh, or null. */
  taoMark: number | null;
  renderedAt: number;
}) {
  const { bittensor, renderedAt } = props;
  const d = bittensor.ok ? bittensor.data : null;
  const asOf = bittensor.ok ? bittensor.asOf : null;
  const tao = d ? taoUsdFor(props.taoMark, d.network.oracleTaoUsd) : null;
  const net = props.net.ok && renderedAt - props.net.asOf < NET_MAX_AGE ? props.net.data : null;
  const live = d ? { subnetLimit: d.network.subnetLimit, immunityBlocks: d.network.immunityBlocks, blockEmissionTao: d.network.blockEmissionTao } : null;
  return (
    <Section
      id="bittensor"
      index="03"
      title="Bittensor hub"
      line="Read from the Bittensor chain through a public node every few minutes."
      definitions={bittensorDefinitions(live)}
    >
      <NetworkPanel d={d} asOf={asOf} tao={tao} net={net} renderedAt={renderedAt} />
      <DeregWatch d={d} asOf={asOf} renderedAt={renderedAt} />
      <PanelShell
        id="screener"
        title="Subnet screener"
        source="bittensor"
        sourceLabel="Bittensor chain"
        detail={d ? `${d.subnets.length} subnets` : undefined}
        asOf={asOf}
        renderedAt={renderedAt}
        unavailableText={BT_DOWN}
        className="c-full c-scr"
      >
        {d ? <Screener rows={d.subnets.map(screenerRow)} taoUsd={tao ? tao.usd : null} /> : <div className="scr-empty" />}
      </PanelShell>
    </Section>
  );
}

/** n significant digits (null stays null): the screener's props travel in the page twice (HTML and RSC payload), so
 * they carry the precision the table shows and sorts by, not 17 digits. */
function sig6(x: number | null, digits = 6): number | null {
  return x === null || !Number.isFinite(x) ? null : Number(x.toPrecision(digits));
}

function screenerRow(r: SubnetRow): ScreenerRow {
  return {
    netuid: r.netuid,
    name: r.name,
    priceTao: r.priceTao, // exact already: rao per alpha / 1e9
    priceVsEma: sig6(r.priceVsEma),
    marketCapTao: r.marketCapTao === null ? null : Math.round(r.marketCapTao),
    poolTao: Math.round(r.poolTao * 1000) / 1000,
    emissionShare: sig6(r.emissionShare),
    protectedDaysLeft: r.protectedDaysLeft === null ? null : Math.max(0.01, Math.round(r.protectedDaysLeft * 100) / 100),
    started: r.started,
    emissionOn: r.emissionOn,
    deregRank: r.deregRank,
    thinPool: r.thinPool,
  };
}

type Tao = { usd: number; source: "hyperliquid" | "oracle" } | null;

/** Panel F: TAO price, TAO issued, emission, next halving (a projection), root vs subnet pools, subnet slots. */
function NetworkPanel({ d, asOf, tao, net, renderedAt }: { d: BittensorData | null; asOf: number | null; tao: Tao; net: BittensorNetIssuance | null; renderedAt: number }) {
  const n = d ? d.network : null;
  const perDay = net ? net.netPerDayTao : n ? n.emissionPerDayTao : null;
  const halvingAt = n && asOf !== null ? halvingProjection(n.taoToNextHalving, perDay, asOf) : null;
  const staked = n ? n.rootStakeTao + n.subnetPoolsTao : 0;
  return (
    <PanelShell
      id="bt-network"
      title="Network"
      source="bittensor"
      sourceLabel="Bittensor chain"
      detail={n ? `block ${num(n.block)}` : undefined}
      asOf={asOf}
      renderedAt={renderedAt}
      unavailableText={BT_DOWN}
      className="c-full"
    >
      <ul className="tiles bt-tiles">
        <li className="tile">
          <p className="t-head">
            <span className="lab">TAO price</span>
          </p>
          {n ? (
            <>
              <p className="t-val">
                <Val value={tao ? tao.usd : null}>{usdPrice(tao ? tao.usd : null)}</Val>
              </p>
              <p className="t-sub">{tao ? (tao.source === "hyperliquid" ? "Hyperliquid mark price" : "Bittensor chain oracle") : "No TAO price right now"}</p>
            </>
          ) : null}
        </li>
        <li className="tile">
          <p className="t-head">
            <span className="lab">TAO issued</span>
          </p>
          {n ? (
            <>
              <p className="t-val">
                <Val value={n.taoIssued}>{millions(n.taoIssued)}</Val>
              </p>
              <p className="t-sub">
                <Val value={n.taoIssued}>{num(n.taoIssued)}</Val> of 21M
              </p>
            </>
          ) : null}
        </li>
        <li className="tile">
          <p className="t-head">
            <span className="lab">Emission a day</span>
          </p>
          {n ? (
            <>
              <p className="t-val">
                <Val value={n.emissionPerDayTao}>{`${num(n.emissionPerDayTao)} TAO`}</Val>
              </p>
              <p className="t-sub">
                <Val value={n.blockEmissionTao}>{String(n.blockEmissionTao)}</Val> TAO a block
              </p>
              {net ? (
                <p className="t-sub">
                  Net <Val value={net.netPerDayTao}>{num(net.netPerDayTao)}</Val> after recycling, last 24 h
                </p>
              ) : null}
            </>
          ) : null}
        </li>
        <li className="tile">
          <p className="t-head">
            <span className="lab">Next halving</span>
          </p>
          {n ? (
            <>
              <p className="t-val">
                <Val value={halvingAt}>{utcMonthYear(halvingAt)}</Val>
              </p>
              <p className="t-sub">
                <span className="chip">Projection</span> {net ? "at the last day's net issuance" : "at today's emission"}
              </p>
              <p className="t-sub">
                Halves at <Val value={n.nextHalvingAt}>{millions(n.nextHalvingAt)}</Val> TAO issued,{" "}
                <Val value={n.taoToNextHalving}>{millions(n.taoToNextHalving)}</Val> to go
              </p>
            </>
          ) : null}
        </li>
        <li className="tile t-wide">
          <p className="t-head">
            <span className="lab">Root and subnet pools</span>
          </p>
          {n ? (
            <>
              <div className="bt-pair">
                <p>
                  <span className="t-sub">Root</span>
                  <Val value={n.rootStakeTao} className="t-mid">{`${millions(n.rootStakeTao)} TAO`}</Val>
                  <span className="t-sub">
                    <Val value={n.rootStakeTao / n.taoIssued}>{share(n.rootStakeTao / n.taoIssued, 1)}</Val> of issued
                  </span>
                </p>
                <p className="bt-pair-r">
                  <span className="t-sub">Subnet pools</span>
                  <Val value={n.subnetPoolsTao} className="t-mid">{`${millions(n.subnetPoolsTao)} TAO`}</Val>
                  <span className="t-sub">
                    <Val value={n.subnetPoolsTao / n.taoIssued}>{share(n.subnetPoolsTao / n.taoIssued, 1)}</Val> of issued
                  </span>
                </p>
              </div>
              <div className="split" aria-hidden="true">
                <span className="s-long" style={{ flexGrow: staked ? n.rootStakeTao : 1 }} />
                <span className="s-short" style={{ flexGrow: staked ? n.subnetPoolsTao : 1 }} />
              </div>
            </>
          ) : null}
        </li>
        <li className="tile t-wide">
          <p className="t-head">
            <span className="lab">Subnet slots</span>
          </p>
          {n ? (
            <>
              <p className="t-val">
                <Val value={n.subnetsUsed}>{num(n.subnetsUsed)}</Val> <span className="t-of">of</span>{" "}
                <Val value={n.subnetLimit}>{num(n.subnetLimit)}</Val>
              </p>
              <div className="meter bt-meter" role="img" aria-label={`${n.subnetsUsed} of ${n.subnetLimit} subnet slots used`}>
                <span className="meter-fill" style={{ width: `${Math.min(100, (100 * n.subnetsUsed) / n.subnetLimit)}%` }} />
              </div>
              <p className="t-sub">
                {n.subnetsUsed >= n.subnetLimit ? "No free slots" : `${num(n.subnetLimit - n.subnetsUsed)} free`}. New subnets are protected for{" "}
                {Math.round((n.immunityBlocks * 12) / 86_400)} days.
              </p>
            </>
          ) : null}
        </li>
      </ul>
    </PanelShell>
  );
}

/** Panel G: the five unprotected subnets with the lowest EMA price, first in line first, checked against the chain. */
function DeregWatch({ d, asOf, renderedAt }: { d: BittensorData | null; asOf: number | null; renderedAt: number }) {
  const n = d ? d.network : null;
  const line = d ? d.subnets.filter((s) => s.deregRank !== null && s.deregRank <= DEREG_WATCH).sort((a, b) => a.deregRank! - b.deregRank!) : [];
  const mismatch = n ? n.deregCheck === "mismatch" : false;
  const free = n ? n.subnetLimit - n.subnetsUsed - n.cleanupQueue : 0;
  return (
    <PanelShell
      id="dereg"
      title="Deregistration watch"
      source="bittensor"
      sourceLabel="Bittensor chain"
      detail={n ? `${num(n.subnetsUsed)} of ${num(n.subnetLimit)} slots used` : undefined}
      asOf={mismatch ? null : asOf}
      renderedAt={renderedAt}
      unavailableText={
        mismatch ? "Unavailable. Our ranking does not match the chain's own answer right now, so no list is shown." : BT_DOWN
      }
      className="c-full"
    >
      <div className="dw">
        <p className="dw-note">
          {n
            ? n.pruneRequiredNow
              ? `All ${num(n.subnetLimit)} subnet slots are taken, so the next subnet to register removes number 1 below. The TAO in its pool is paid out to its token holders.`
              : `When all ${num(n.subnetLimit)} subnet slots are full and a new subnet registers, the unprotected subnet with the lowest average (EMA) price is removed and the TAO in its pool is paid out to its token holders. ${num(n.subnetsUsed)} slots are used now, so none is at risk until ${num(free)} more ${free === 1 ? "registers" : "register"}. These five are next in line.`
            : ""}
        </p>
        {n && !line.length ? <p className="dw-none">Every subnet is protected right now, so none can be removed.</p> : null}
        <ol className="dw-list">
          {(n ? line : Array.from({ length: DEREG_WATCH }, () => null)).map((s, i) =>
            s ? (
              <li className="dw-it" key={s.netuid}>
                <p className="dw-head">
                  <span className="dw-rank num" aria-hidden="true">
                    {s.deregRank}
                  </span>
                  <span className="lab">SN{s.netuid}</span>
                  <span className="dw-name">{s.name}</span>
                </p>
                <dl className="dw-stats">
                  <div>
                    <dt>EMA price</dt>
                    <dd>
                      <Val value={s.emaTao}>{sig(s.emaTao)}</Val> TAO
                    </dd>
                  </div>
                  <div>
                    <dt>Price now</dt>
                    <dd>
                      <Val value={s.priceTao}>{sig(s.priceTao)}</Val> TAO
                    </dd>
                  </div>
                  <div>
                    <dt>Pool</dt>
                    <dd>
                      <Val value={s.poolTao}>{num(s.poolTao)}</Val> TAO{s.thinPool ? <span className="chip">Thin pool</span> : null}
                    </dd>
                  </div>
                </dl>
              </li>
            ) : (
              <li className="dw-it" key={i} />
            ),
          )}
        </ol>
        {n && n.chainToPrune !== null && line.length ? (
          <p className="dw-check">
            Checked on chain: the chain&apos;s own answer for next in line is SN{n.chainToPrune}, the same as number 1 here.
          </p>
        ) : null}
      </div>
    </PanelShell>
  );
}
