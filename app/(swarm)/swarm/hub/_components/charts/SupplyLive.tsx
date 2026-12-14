"use client";

import { useCallback, useMemo } from "react";
import { layoutSupply, supplyCap, type SupplyLinePoint, type SupplyTile } from "@/lib/hub/charts/supply";
import { liveTaoUsd } from "@/lib/hub/live";
import { useLiveMids } from "../liveData";
import ChartFigure from "./ChartFigure";
import StatTiles, { TileUnit } from "./StatTiles";

// Supply and halving, the client parts (Dec 14, 2026): the five tiles, whose Market cap follows Hyperliquid's live TAO
// mid (lib/hub/live.ts liveTaoUsd, six significant digits, once newer than the server's price; `at` is when the
// server's was read, 0 for the chain's oracle), and the "TAO issued" line. Every other number is the snapshot's or
// the archive's and never moves between refreshes.

/** A live value's room: the served text's width, its digits as 0s. */
function room(text: string): string {
  return text.replace(/\d/g, "0");
}

export function SupplyTiles({ tiles, issuedTao, taoUsd }: { tiles: SupplyTile[]; issuedTao: number; taoUsd: { px: number; at: number } | null }) {
  const hl = useLiveMids();
  const px = useMemo(() => (taoUsd ? liveTaoUsd(taoUsd.px, taoUsd.at, hl) : null), [taoUsd, hl]);
  const cap = supplyCap(issuedTao, px);
  // the server's own text: the room the live value keeps, so a tick never widens the tile
  const served = taoUsd ? supplyCap(issuedTao, taoUsd.px) : null;
  return (
    <StatTiles
      items={[
        ...tiles.map((t) => ({
          label: t.label,
          short: t.short,
          value:
            t.value === null ? null : t.unit ? (
              <>
                {t.value} <TileUnit>{t.unit}</TileUnit>
              </>
            ) : (
              t.value
            ),
          sub: t.sub,
        })),
        { label: "Market cap", short: "Mkt cap", value: cap ? cap.cap : null, room: cap && served ? [room(served.cap)] : undefined, sub: cap ? `FDV ${cap.fdv}` : undefined },
      ]}
    />
  );
}

/** The "TAO issued" line: every monthly point plus the snapshot, the keyboard starting on the newest. */
export function SupplyFigure({ line, title, summary }: { line: SupplyLinePoint[]; title: string; summary: string }) {
  const layout = useCallback((w: number) => layoutSupply(line, w), [line]);
  return <ChartFigure id="sup-f" question={title} answer={summary} layout={layout} design="full" className="bt-ts" focusStart="last" />;
}
