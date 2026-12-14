"use client";

import { useMemo } from "react";
import { EMISSION_TOP, emissionHow, emissionTiles, emissionUnit, emissionUsdCell, type EmissionInput, type TaoPriceSource } from "@/lib/hub/charts/emission";
import { compactUsd, num, sharePct } from "@/lib/hub/format";
import { liveEmission, liveTaoUsd } from "@/lib/hub/live";
import { useLiveMids } from "../liveData";
import EmissionShare from "./EmissionShare";
import HowTo from "./HowTo";
import StatTiles, { TileUnit } from "./StatTiles";
import TableView from "./TableView";

// Emission share, the parts whose USD follows the live TAO price (lib/hub/live.ts liveTaoUsd: Hyperliquid's TAO mid,
// six significant digits, once it is newer than the server's price; `at` is when the server's was read, 0 for the
// chain's oracle). The shares and TAO amounts are the 5-minute snapshot's (the panel opts out of the live age note);
// only the dollars move, from the same rounded price in the tiles, the bars' labels, the table and How to read this.

type Priced = { input: EmissionInput; at: number };

function useLiveInput({ input, at }: Priced): { input: EmissionInput; live: boolean } {
  const hl = useLiveMids();
  return useMemo(() => {
    const usd = liveTaoUsd(input.taoUsd, at, hl);
    return { input: liveEmission(input, usd), live: usd !== input.taoUsd };
  }, [input, at, hl]);
}

export function EmissionTiles(props: Priced) {
  const { input } = useLiveInput(props);
  const tiles = emissionTiles(input);
  return (
    <StatTiles
      items={[
        { label: `Top ${tiles.count || EMISSION_TOP} share`, value: tiles.count ? sharePct(tiles.topShare) : null },
        {
          label: `Top ${tiles.count || EMISSION_TOP} daily`,
          value: tiles.count ? (
            <>
              {num(tiles.topTao)} <TileUnit>TAO</TileUnit>
            </>
          ) : null,
          sub: tiles.count && tiles.topUsd !== null ? compactUsd(tiles.topUsd) : undefined,
        },
        {
          label: "Earning zero",
          // "of 132" as a unit, so the value keeps to one line in a phone tile
          value: (
            <>
              {num(tiles.zero)} <TileUnit>of {num(tiles.total)}</TileUnit>
            </>
          ),
        },
      ]}
    />
  );
}

/** The unit line over the bars: "Emission share, TAO and USD a day" (no USD named without a TAO price). */
export function EmissionUnit(props: Priced) {
  const { input } = useLiveInput(props);
  return <p className="c-unit">{emissionUnit(input.taoUsd)}</p>;
}

export function EmissionFigure(props: Priced & { title: string; summary: string }) {
  const { input } = useLiveInput(props);
  return <EmissionShare input={input} title={props.title} summary={props.summary} />;
}

export function EmissionHow(props: Priced & { perBlockTao: number; source: TaoPriceSource | null }) {
  const { input, live } = useLiveInput(props);
  return <HowTo items={emissionHow(input, props.perBlockTao, live ? "hyperliquid" : props.source).map((h) => ({ term: h.dt, text: h.dd }))} />;
}

/** The table view: the server's rows (emissionTableParts) and the USD column at the page's TAO price. */
export function EmissionTable(props: Priced & { caption: string; rows: string[][]; tao: number[] }) {
  const { input } = useLiveInput(props);
  const price = input.taoUsd !== null && input.taoUsd > 0 ? input.taoUsd : null;
  const rows = useMemo(() => (price === null ? props.rows : props.rows.map((r, i) => [...r, emissionUsdCell(props.tao[i], price)])), [props.rows, props.tao, price]);
  return (
    <TableView
      caption={props.caption}
      summary="Show as table (all subnets)"
      columns={[
        { label: "SN" },
        { label: "Name" },
        { label: "Share", numeric: true },
        // "a day" kept together: on phones these headers take two lines (charts-bittensor.css, em-)
        { label: "TAO a\u00a0day", numeric: true },
        ...(price !== null ? [{ label: "USD a\u00a0day", numeric: true }] : []),
      ]}
      rows={rows}
    />
  );
}
