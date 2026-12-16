import { Fragment } from "react";
import { SUBNET_COLUMNS, shortsHow, shortsLimits, shortsRows, shortsSubnetRows, shortsTiles, type ShortsLimits, type ShortsTile } from "@/lib/hub/charts/shorts";
import { num } from "@/lib/hub/format";
import { SHORTERS_TOP, topShorters, type BtShorts } from "@/lib/hub/shorts";
import { lastGood } from "@/lib/hub/sources";
import { getShorts } from "@/lib/hub/sources-subnets";
import type { BittensorData } from "@/lib/hub/types";
import { WAIT_MS, capped } from "./capped";
import ChartPanel from "./charts/ChartPanel";
import HowTo from "./charts/HowTo";
import { InfoIcon } from "./charts/Icons";
import ShortsTable from "./charts/ShortsTable";
import StatTiles, { TileUnit, type StatTile } from "./charts/StatTiles";
import TableView from "./charts/TableView";

const CHAIN_DOWN = "Unavailable. The Bittensor chain did not answer, so no shorts are shown.";

/** A tile's value: the subnet as name then muted number, or the number then its muted unit. */
function tileValue(t: ShortsTile) {
  if (t.subnet) {
    if (!t.subnet.name) return <>{t.subnet.sn}</>;
    return (
      <span className="sh-cap">
        {t.subnet.name} <span className="tile-u">{t.subnet.sn}</span>
      </span>
    );
  }
  return t.unit ? (
    <>
      {t.value} <TileUnit>{t.unit}</TileUnit>
    </>
  ) : (
    <>{t.value}</>
  );
}

/**
 * Subnet limits (Dec 16, 2026, Jesus: "can u have a little footnote on the shorting panel I can click and it explains
 * the subnet limits etc."): the footnote under the table (or under No open shorts), linkable as #shorts-limits. A native
 * details, closed by default, so it opens and closes by click, Enter or Space, without JavaScript and for screen readers
 * (the summary's text is its name; the info mark and the chevron are decorative). Closed: one muted line, the label and
 * the live limits, each phrase kept whole where the line wraps, the chevron after the last one (so on a phone it stays
 * by the text), the info mark on the first line. Open: the rules in place under it, a term, then its number in ink,
 * then the rule muted (lib/hub/charts/shorts.ts shortsLimits; charts-bittensor.css, sh-lim).
 */
function Limits({ l }: { l: ShortsLimits }) {
  return (
    <details className="sh-lim" id="shorts-limits">
      <summary>
        <span className="sh-lim-in">
          <InfoIcon />
          <span className="sh-lim-t">
            <span className="sh-lim-k">{l.label}:</span>{" "}
            {l.facts.map((f, i) => (
              <Fragment key={f}>
                {i ? " " : null}
                <span className="sh-lim-f">
                  {f}
                  {i < l.facts.length - 1 ? "," : <span className="sh-lim-c" aria-hidden="true" />}
                </span>
              </Fragment>
            ))}
          </span>
        </span>
      </summary>
      <dl>
        {l.items.map((it) => (
          <div key={it.term}>
            <dt>{it.term}</dt>
            <dd>
              <span className="sh-lim-v">{it.lead}</span> {it.text}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/**
 * Subnet shorts (Dec 16, 2026, Jesus: "see if it can find shorting on Bittensor & the current active trades for
 * shorting"), after Stake flow: every open short on the chain's Lending pallet (hub-bt-shorts-v2, lib/hub/shorts.ts),
 * read at the public node's head. Up to five tiles (lib/hub/charts/shorts.ts shortsTiles), the table of open shorts
 * (charts/ShortsTable.tsx), the Subnet limits footnote under it, whose limits are the read's own parameters, the per
 * subnet table view and How to read this. Names are the chain snapshot's (`d`), joined here. The read gets at most
 * WAIT_MS more than the page's own sources (capped.ts), else this instance's last good answer, as Stake flow. The
 * server's numbers only: nothing here moves live, so the age note follows the read's block time. No read, no
 * footnote: the Unavailable cover alone.
 */
export default async function ShortsPanel({ d, renderedAt }: { d: BittensorData | null; renderedAt: number }) {
  const read = await capped(getShorts(), WAIT_MS).then((r) => r ?? lastGood<BtShorts>("bt-shorts"));
  const ok = read && read.ok ? read : null;
  const data = ok ? ok.data : null;
  const names = new Map(d ? d.subnets.map((s) => [s.netuid, s.name] as const) : []);
  const tiles: StatTile[] | null = data
    ? shortsTiles(data, names).map((t) => ({ label: t.label, short: t.short, value: tileValue(t), sub: t.sub, tone: t.tone }))
    : null;
  const any = data !== null && data.shorts.length > 0;
  const subnetRows = data && any ? shortsSubnetRows(data, names) : [];
  return (
    <ChartPanel
      id="shorts"
      title="Subnet shorts"
      source="bittensor"
      liveAge={false}
      asOf={data && ok ? ok.asOf : null}
      renderedAt={renderedAt}
      unavailableText={CHAIN_DOWN}
      width="full"
      className="bt-shorts"
      tiles={tiles ? <StatTiles items={tiles} /> : undefined}
      table={
        data && subnetRows.length ? (
          <TableView caption={`Shorts by subnet at block ${num(data.block)}`} columns={SUBNET_COLUMNS} rows={subnetRows} />
        ) : undefined
      }
      how={data ? <HowTo items={shortsHow(data)} /> : undefined}
    >
      {data ? (
        <>
          {any ? (
            <ShortsTable
              rows={shortsRows(data, names)}
              caption={`Open shorts by value now, at block ${num(data.block)}`}
              wallets={topShorters(data, SHORTERS_TOP).map((t) => t.owner)}
            />
          ) : (
            <div className="sh-none">No open shorts</div>
          )}
          <Limits l={shortsLimits(data, names)} />
        </>
      ) : (
        <div className="bt-empty" aria-hidden="true" style={{ minHeight: "320px" }} />
      )}
    </ChartPanel>
  );
}
