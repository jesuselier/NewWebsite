"use client";

import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { logoSrc, monogram, monogramSlot } from "@/lib/hub/bittensorScreener";
import { OTHER_KEY, layoutHeatmap } from "@/lib/hub/charts/heatmap";
import {
  MAP_SIDES,
  MAP_STEPS,
  inDollarDay,
  mapCaption,
  mapLabel,
  mapOtherWords,
  mapSides,
  shortsMapAnswer,
  shortsMapTiles,
  type MapSide,
  type ShortsMapItem,
} from "@/lib/hub/charts/shortsMap";
import { useUnit } from "../../../subnets/_components/unit";
import { HeatFigure, PHONE_W, openTable, type Mark } from "./Heatmap";
import Seg from "./Seg";

/**
 * The shorts heatmap (Dec 17, 2026), the Subnet shorts panel's figure above its table: the subnet heatmap's own figure
 * (charts/Heatmap.tsx HeatFigure: the treemap, the logos over it, the tooltip, the arrow keys, the phones' Other tile)
 * on the panel's subnets (lib/hub/charts/shortsMap.ts): area the TAO value of a subnet's open shorts, or in the Longs
 * view the TAO its open longs lifted; fill its 1D price change on the Subnet heatmap's 1D scale, with that scale's
 * legend under the tiles. Rendered on the server at the three design widths (Shorts), so it is there without
 * JavaScript; laid out again at the plot's width once it runs. The Shorts and Longs switch is there only when both have
 * a subnet (no switch with nothing to switch to; without JavaScript the section's switches show their chosen side
 * alone). The server's numbers only, as the rest of the panel: nothing here moves live. On a phone the Other tile
 * shows its subnets' TAO added up, as every tile shows its own (otherSized), and opens the panel's table view (in
 * Shorts: that table lists the shorted subnets).
 */
export default function ShortsHeatmap({ items: tao, day, tiles: numbers }: { items: ShortsMapItem[]; /** The panel's stat tiles, on whose row the switch sits. */ tiles: ReactNode; /** TAO's own day in dollars: its price now over a day ago's; null: not known, the changes stay in TAO. */ day: number | null }) {
  const usd = useUnit(day !== null) === "usd";
  const items = useMemo(() => (usd && day !== null ? inDollarDay(tao, day) : tao), [tao, usd, day]);
  const sides = useMemo(() => mapSides(items), [items]);
  const [picked, setPicked] = useState<MapSide>("shorts");
  const side: MapSide = sides.includes(picked) ? picked : (sides[0] ?? "shorts");
  const wrap = useRef<HTMLDivElement>(null);
  const tiles = useMemo(() => shortsMapTiles(items, side), [items, side]);
  const layout = useCallback(
    (w: number) => layoutHeatmap(tiles, w, { steps: MAP_STEPS, caption: mapCaption(side), merge: w < PHONE_W, otherWords: mapOtherWords(side), otherSized: true }),
    [tiles, side],
  );
  // the subnet heatmap's marks: its logo route, else the monogram disc of its name
  const marks = useMemo(
    () =>
      new Map<string, Mark>(
        items.map((it) => [`sn${it.netuid}`, { src: it.logo ? logoSrc(it.netuid, it.logo) : null, letter: monogram(it.name ?? `SN${it.netuid}`), slot: monogramSlot(it.netuid), alt: it.name ?? `SN${it.netuid}` }]),
      ),
    [items],
  );
  const onActivate = useCallback(
    (key: string) => {
      if (key === OTHER_KEY && side === "shorts") openTable(wrap.current);
    },
    [side],
  );
  const title = side === "shorts" ? "Shorts by subnet" : "Longs by subnet";
  const answer = useMemo(() => shortsMapAnswer(items, side), [items, side]);
  return (
    <>
      <div className="c-top">
        {numbers}
        {sides.length > 1 ? (
          <div className="ctrls">
            <Seg label="Heatmap of" options={MAP_SIDES} value={side} onChange={setPicked} />
          </div>
        ) : null}
      </div>
      <div className="hm sh-hm" ref={wrap}>
        <HeatFigure id="sh-hm-f" title={title} answer={answer} label={mapLabel(items, side)} layout={layout} marks={marks} onActivate={onActivate} />
      </div>
    </>
  );
}
