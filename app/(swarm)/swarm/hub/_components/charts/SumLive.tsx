"use client";

import { useMemo } from "react";
import { liveSumSeries } from "@/lib/hub/live";
import { SUM_UNIT, sumAnswer, sumTable, sumText, type SumSeries } from "@/lib/hub/charts/sumPrices";
import { direction, num, signedPct, utcTime } from "@/lib/hub/format";
import { useLiveChain } from "../liveData";
import HowTo from "./HowTo";
import StatTiles, { TileUnit } from "./StatTiles";
import SumPrices from "./SumPrices";
import TableView from "./TableView";

// Sum of subnet prices, the parts that follow the chain's live block (lib/hub/live.ts liveSumSeries: the newest block's
// prices added up as the last point, the 1D and 30D changes measured from the same archive readings with the server's
// formula). The server section (BittensorSection.tsx SumPanel) renders each part with the server's series; the browser
// moves them together, so the tiles, the line, the table and How to read this always show the same "Now".

/** The series with the live block as its last point once it is newer (the server's series until then). */
function useLiveSum(s: SumSeries): SumSeries {
  const bt = useLiveChain();
  return useMemo(() => liveSumSeries(s, bt), [s, bt]);
}

function tone(x: number): "up" | "down" | undefined {
  const d = direction(x, 2);
  return d === "flat" ? undefined : d;
}

export function SumTiles({ s: served }: { s: SumSeries }) {
  const s = useLiveSum(served);
  const now = s.now.sum;
  return (
    <StatTiles
      items={[
        {
          label: "Now",
          value:
            now === null ? null : (
              <>
                {sumText(now)} <TileUnit>τ</TileUnit>
              </>
            ),
        },
        { label: "1D change", value: s.ch1 === null ? null : signedPct(s.ch1, 2), tone: s.ch1 === null ? undefined : tone(s.ch1) },
        { label: "30D change", value: s.ch30 === null ? null : signedPct(s.ch30, 2), tone: s.ch30 === null ? undefined : tone(s.ch30) },
      ]}
    />
  );
}

export function SumLegend() {
  return (
    <>
      <p className="c-unit">{SUM_UNIT}</p>
      <p className="c-src">Bittensor chain</p>
    </>
  );
}

export function SumTable({ s: served, since }: { s: SumSeries; since: string }) {
  const s = useLiveSum(served);
  return (
    <TableView
      caption={`Sum of every subnet's alpha price in TAO since ${since}, newest first; "No reading" marks a day the archive did not answer`}
      columns={[{ label: "Day (UTC)" }, { label: "Sum τ", numeric: true }, { label: "Subnets", numeric: true }]}
      rows={sumTable(s.points)}
    />
  );
}

export function SumHow({ s: served }: { s: SumSeries }) {
  const s = useLiveSum(served);
  const readings = s.points.length - s.missing;
  const from = (p: { t: number } | null) => (p ? utcTime(p.t) : "n/a");
  return (
    <HowTo
      items={[
        { term: "Sum", text: "every subnet's alpha price in TAO, root left out" },
        { term: "Source", text: "Bittensor chain, Opentensor's archive node; live point from its public node, every block" },
        { term: "Readings", text: num(readings) },
        { term: "Missing days", text: s.missing ? `${num(s.missing)}, no archive answer: no sum, the line breaks` : "none" },
        {
          term: "Now",
          text: (
            <>
              block <span className="num">{num(s.now.block)}</span>, {utcTime(s.now.t)}, {num(s.now.n)} subnets
            </>
          ),
        },
        { term: "1D vs", text: from(s.from1) },
        { term: "30D vs", text: from(s.from30) },
      ]}
    />
  );
}

export function SumFigure({ s: served, title }: { s: SumSeries; title: string }) {
  const s = useLiveSum(served);
  return <SumPrices points={s.points} title={title} summary={sumAnswer(s)} />;
}
