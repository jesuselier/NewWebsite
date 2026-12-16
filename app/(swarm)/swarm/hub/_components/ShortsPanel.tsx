import { SUBNET_COLUMNS, shortsHow, shortsRows, shortsSubnetRows, shortsTiles, type ShortsTile } from "@/lib/hub/charts/shorts";
import { num } from "@/lib/hub/format";
import type { BtShorts } from "@/lib/hub/shorts";
import { lastGood } from "@/lib/hub/sources";
import { getShorts } from "@/lib/hub/sources-subnets";
import type { BittensorData } from "@/lib/hub/types";
import { WAIT_MS, capped } from "./capped";
import ChartPanel from "./charts/ChartPanel";
import HowTo from "./charts/HowTo";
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
 * Subnet shorts (Dec 16, 2026, Jesus: "see if it can find shorting on Bittensor & the current active trades for
 * shorting"), after Stake flow: every open short on the chain's Lending pallet (hub-bt-shorts-v1, lib/hub/shorts.ts),
 * read at the public node's head. Up to five tiles (lib/hub/charts/shorts.ts shortsTiles), the table of open shorts
 * (charts/ShortsTable.tsx), the per subnet table view and How to read this, whose limits are the read's own
 * parameters. Names are the chain snapshot's (`d`), joined here. The read gets at most WAIT_MS more than the page's
 * own sources (capped.ts), else this instance's last good answer, as Stake flow. The server's numbers only: nothing
 * here moves live, so the age note follows the read's block time.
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
        any ? (
          <ShortsTable rows={shortsRows(data, names)} caption={`Open shorts by value now, at block ${num(data.block)}`} />
        ) : (
          <div className="sh-none">No open shorts</div>
        )
      ) : (
        <div className="bt-empty" aria-hidden="true" style={{ minHeight: "320px" }} />
      )}
    </ChartPanel>
  );
}
