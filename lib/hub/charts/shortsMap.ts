// The shorts heatmap (Dec 17, 2026, Jesus: "instead of just shorting and longing u can have a heatmap instead of the
// amount of money being shorted and longed on subnets / biggest one is most shorted subnet, etc."): one tile per
// subnet in the Subnet shorts panel, above its table. The subnet heatmap's own treemap, tiles, logos and colour scale
// (lib/hub/charts/heatmap.ts layoutHeatmap, SUBNET_STEPS["1d"]): the area is the TAO value of the subnet's open shorts
// (BtShort.valueTao added up, so the tiles together are the Shorted value tile), or, in the Longs view, the TAO its open
// longs lifted out of its pool (Lending.LongLiftTotal at the archive head, lib/hub/subnetFlows.ts SubnetFlows.longs);
// the fill is the subnet's 1D price change as the Subnet heatmap shows it (the screener's item, the same number). A
// tile's lines are the subnet heatmap's, its number, its name and, where the change would be, the TAO it is sized by.
// The data is the panel's own read and the screener's items (no new read, no new cache entry). Strings and tiles only:
// the panel (ShortsPanel.tsx) builds the items, the figure (charts/ShortsHeatmap.tsx) lays them out.
// Pure: run-time imports from pure hub modules only, by .ts path.
import { compactAmount, direction, num, signedPct } from "../format.ts";
import type { HistoryChange } from "../btHistory.ts";
import type { BtShorts } from "../shorts.ts";
import { SUBNET_STEPS, edgeWords, type HeatOptions, type HeatTile } from "./heatmap.ts";
import { nameSn, nameSnText, type ShortsHowItem, type SubnetNames } from "./shorts.ts";

/** One subnet as the server hands it to the figure (props travel twice, HTML and RSC: only what the tiles need). */
export type ShortsMapItem = {
  netuid: number;
  /** Its name on chain (the snapshot's), null when it has none: the tile shows its number alone. */
  name: string | null;
  /** Its logo's version (the subnet heatmap's own logo route, bittensorScreener.ts logoSrc), null: the monogram. */
  logo: string | null;
  /** The TAO value of its open shorts now (their Value added up, to the rao) and how many; 0 and 0 with none. */
  shortTao: number;
  shorts: number;
  /** The TAO its open longs lifted out of its pool (Lending.LongLiftTotal), 0 with none. */
  longTao: number;
  /** Its 1D price change (a fraction) as the Subnet heatmap has it; "new": registered inside the day; null: none. */
  d1: HistoryChange;
};

/** What the panel knows of a subnet from the screener's items (screenerData.ts): its 1D change and its logo. */
export type MapSubnet = { netuid: number; d1: HistoryChange; logo: string | null };

export type MapSide = "shorts" | "longs";
/** The Shorts and Longs switch, Shorts first (the default). */
export const MAP_SIDES: { value: MapSide; label: string }[] = [
  { value: "shorts", label: "Shorts" },
  { value: "longs", label: "Longs" },
];

/** The colour's window and its shade edges: the Subnet heatmap's default window, 1D, on its own scale. */
export const MAP_WINDOW = "1D";
export const MAP_STEPS = SUBNET_STEPS["1d"];
/** The legend's caption (1 or 2 words), as the Subnet heatmap's. */
export const MAP_CAPTION = `${MAP_WINDOW} change`;

const RAO = 1e9;
const rao = (tao: number) => Math.round(tao * RAO);

/**
 * The panel's subnets, netuid ascending: every subnet with an open short (the TAO value of its shorts added up in whole
 * rao, so the subnets together are the Shorted value tile to the rao) and every non-root subnet whose open longs
 * lifted TAO, each with its name, logo and 1D change (null without the screener's item). `longs` null: none read.
 */
export function shortsMapItems(
  data: Pick<BtShorts, "shorts">,
  names: SubnetNames,
  subnets: readonly MapSubnet[] | null,
  longs: readonly (readonly [number, number])[] | null,
): ShortsMapItem[] {
  const sub = new Map((subnets ?? []).map((s) => [s.netuid, s] as const));
  const by = new Map<number, { it: ShortsMapItem; short: number; long: number }>();
  const at = (n: number) => {
    let x = by.get(n);
    if (!x) {
      const s = sub.get(n);
      const d1 = s ? s.d1 : null;
      x = {
        it: {
          netuid: n,
          name: nameSn(n, names).name,
          logo: s && s.logo ? s.logo : null,
          shortTao: 0,
          shorts: 0,
          longTao: 0,
          d1: d1 === "new" || (typeof d1 === "number" && Number.isFinite(d1)) ? d1 : null,
        },
        short: 0,
        long: 0,
      };
      by.set(n, x);
    }
    return x;
  };
  for (const s of data.shorts) {
    const x = at(s.netuid);
    x.short += rao(s.valueTao);
    x.it.shorts += 1;
  }
  for (const [n, tao] of longs ?? []) {
    if (n === 0 || !(tao > 0)) continue;
    at(n).long += rao(tao);
  }
  return [...by.values()]
    .map((x) => ({ ...x.it, shortTao: x.short / RAO, longTao: x.long / RAO }))
    .sort((a, b) => a.netuid - b.netuid);
}

const sizeOf = (it: Pick<ShortsMapItem, "shortTao" | "longTao">, side: MapSide) => (side === "shorts" ? it.shortTao : it.longTao);

/**
 * The sides that have a tile to draw, Shorts first: the switch is offered only when both do. The panel draws the
 * heatmap only when Shorts is one of them (ShortsPanel.tsx mapOn).
 */
export function mapSides(items: readonly Pick<ShortsMapItem, "shortTao" | "longTao">[]): MapSide[] {
  return MAP_SIDES.map((s) => s.value).filter((side) => items.some((it) => sizeOf(it, side) > 0));
}

/** A tile's TAO line and the Other tile's sum: the table's Value figures ("103 τ", "45.2 τ", "3.00 τ", "<0.01 τ"). */
export function mapTao(x: number): string {
  return `${compactAmount(x)} τ`;
}

/** The subnets of one side, largest first (ties by netuid): the tiles' order, the keyboard's and the hits'. */
export function mapOrder<T extends Pick<ShortsMapItem, "netuid" | "shortTao" | "longTao">>(items: readonly T[], side: MapSide): T[] {
  return items.filter((it) => sizeOf(it, side) > 0).sort((a, b) => sizeOf(b, side) - sizeOf(a, side) || a.netuid - b.netuid);
}

/**
 * The tiles of one side, largest first: area the side's TAO, fill the 1D change (null: the no-reading fill), lines the
 * subnet heatmap's (its number, its name on a big tile, then the TAO it is sized by where the change would be), a logo
 * slot when the subnet has a logo (else its monogram). The tooltip: the TAO to 2 decimals, the shorts' count, the 1D
 * change (left out when there is none).
 */
export function shortsMapTiles(items: readonly ShortsMapItem[], side: MapSide): HeatTile[] {
  return mapOrder(items, side).map((it) => {
    const size = sizeOf(it, side);
    const sn = `SN${it.netuid}`;
    return {
      key: `sn${it.netuid}`,
      label: sn,
      ...(it.name ? { name: it.name } : {}),
      size,
      change: typeof it.d1 === "number" ? it.d1 : null,
      text: mapTao(size),
      logo: !!it.logo,
      tip: {
        value: sn,
        ...(it.name ? { name: it.name } : {}),
        rows: [
          side === "shorts" ? { a: "Shorted", b: `${num(size, 2)} τ` } : { a: "Longs lifted", b: `${num(size, 2)} τ` },
          ...(side === "shorts" ? [{ a: "Shorts", b: num(it.shorts) }] : []),
          ...(it.d1 === null ? [] : [{ a: MAP_WINDOW, b: it.d1 === "new" ? "new" : signedPct(it.d1, 2) }]),
        ],
      },
    };
  });
}

/** The phones' Other tile: what its subnets are sized by, summed (its second line too: HeatOptions.otherSized), and
 * their size weighted 1D change (its tooltip and fill). */
export function mapOtherWords(side: MapSide): NonNullable<HeatOptions["otherWords"]> {
  return side === "shorts"
    ? { many: "subnets", sizeLabel: "Shorted", size: mapTao, changeLabel: `${MAP_WINDOW}, value weighted` }
    : { many: "subnets", sizeLabel: "Longs lifted", size: mapTao, changeLabel: `${MAP_WINDOW}, lift weighted` };
}

/** The unit over the figure, as the subnet heatmap's "Area: market cap". */
export function mapUnit(side: MapSide): string {
  return side === "shorts" ? "Area: shorted value" : "Area: TAO lifted";
}

/** The figure's accessible name: "Shorts by subnet, 50 subnets." */
export function mapLabel(items: readonly ShortsMapItem[], side: MapSide): string {
  const n = mapOrder(items, side).length;
  return `${side === "shorts" ? "Shorts" : "Longs"} by subnet, ${num(n)} ${n === 1 ? "subnet" : "subnets"}.`;
}

/** The svg's summary sentence (its <desc>, never shown): how many, the total, the largest, and how many fell over 1D. */
export function shortsMapAnswer(items: readonly ShortsMapItem[], side: MapSide): string {
  const order = mapOrder(items, side);
  if (!order.length) return side === "shorts" ? "No open shorts." : "No open longs.";
  const total = order.reduce((a, it) => a + sizeOf(it, side), 0);
  const top = order[0];
  const topName = nameSnText({ name: top.name, sn: `SN${top.netuid}` });
  const known = order.filter((it) => typeof it.d1 === "number");
  const fell = known.filter((it) => direction(it.d1 as number, 2) === "down").length;
  const what =
    side === "shorts"
      ? `${num(order.length)} shorted subnets sized by the TAO value of their open shorts, ${num(total, 2)} TAO in all`
      : `${num(order.length)} subnets with open longs sized by the TAO their longs lifted, ${num(total, 2)} TAO in all`;
  const most = side === "shorts" ? "most shorted" : "most longed";
  return `${what}, coloured by their ${MAP_WINDOW} price change: the ${most} is ${topName} at ${num(sizeOf(top, side), 2)} TAO; ${num(fell)} of ${num(known.length)} fell over ${MAP_WINDOW}.`;
}

/**
 * How to read the heatmap, for the panel's How list: what a tile's area and colour are, the Longs view's source when it
 * is offered (`longs`: the head block the longs were read at), and the phones' Other tile.
 */
export function shortsMapHow(items: readonly ShortsMapItem[], longs: { block: number } | null): ShortsHowItem[] {
  const sides = mapSides(items);
  const out: ShortsHowItem[] = [
    {
      term: "Heatmap",
      text: "One tile per shorted subnet, its area the TAO value of its open shorts (their Value added up; all of them together are Shorted value), so the largest tile is the most shorted subnet. A tile shows the subnet's number, its name and that TAO where they fit; the tooltip gives each one's.",
    },
    {
      term: "Colour",
      text: `The subnet's ${MAP_WINDOW} price change as the Subnet heatmap shows it at the page's last refresh: grey at 0.0%, coral down, teal up; lighter from ${edgeWords(MAP_STEPS)}. A short gains when the price falls.`,
    },
  ];
  if (longs && sides.includes("longs")) {
    const order = mapOrder(items, "longs");
    const total = order.reduce((a, it) => a + it.longTao, 0);
    out.push({
      term: "Longs",
      text: `Each subnet with open longs, by the TAO they lifted out of its pool: the chain's own total, at block ${num(longs.block)}. A buying long spends that TAO on the subnet's alpha at once. ${num(order.length)} ${order.length === 1 ? "subnet" : "subnets"}, ${num(total, 2)} τ in all.`,
    });
  }
  out.push({ term: "Phones", text: `Tiles too small to see join one outlined Other tile, coloured by their ${MAP_WINDOW} change weighted by their TAO; their TAO added up shows on it where it fits, and in its tooltip. In Shorts it opens the table view.` });
  return out;
}
