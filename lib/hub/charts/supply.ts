// Supply and halving (Dec 14, 2026, PLAN 3.4, addendum "From P2"; redrawn Dec 15, 2026 after Jesus asked for a full
// steady line, a supply growth chart like the token unlock charts he named, and a toggle to see the inflation in
// dollars instead of in TAO; design-lab/landing/HUB-NOTES.md has his words): the panel's view of the
// snapshot (TAO issued, the runtime's block emission, the block time), the supply line (the committed seed and the
// archive's day blocks, lib/hub/supply.ts supplyLine) and the halving schedule, in TAO or in US dollars:
//   τ: TAO issued from Finney genesis (Mar 20, 2023) as a cumulative area, the three large one-block steps that are
//      not emission marked where they happened (smaller recounts at other upgrades are not), then the schedule (block emission halving at 15.75M and 18.375M, 12 s a
//      block) as a fainter line to Jan 1, 2034 (Jan 1, 2031 on phones), the thresholds and 21M as reference lines.
//   $: the TAO minted by block emission (1 τ a block to the first halving, 0.5 after) valued at each day's close
//      (MEXC TAO/USDT before Feb 19, 2024, lib/hub/taoEarly.ts; Hyperliquid's TAO daily closes from then), summed from
//      genesis, then the schedule at the live TAO price. The steps are not minting and are not in it.
// The stat tiles' text, the chart, How to read this, the table and the svg's summary for each unit. The browser picks
// the unit (the Bittensor section's one τ or $ choice, _components/unitStore.ts) and follows the live TAO mid for the
// dollar projection, the inflation tile and Market cap (_components/charts/SupplyLive.tsx).
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out (lib/hub/viz/model.ts). No React, no DOM;
// run-time imports only from the hub's pure modules by .ts path.
import { FIRST_HALVING, SUPPLY_CAP } from "../bittensor.ts";
import { BLOCKS_PER_DAY } from "../btHistory.ts";
import { compactUsd, num, share, signedCompactUsd, usdPrice, utcTime } from "../format.ts";
import { GENESIS_BLOCK, SUPPLY_STEPS, fullDate, mintedBetween, netIssued, netPlan, nextHalving, supplyLine, supplySchedule, supplySteps, supplyStepsAt, type BtNet, type Halving, type NetIssued, type SchedulePoint, type SupplyNow, type SupplyPoint, type SupplyStepAt } from "../supply.ts";
import { POOL_TAX_REMOVAL_MODE, type PoolBurnView } from "../poolBurn.ts";
import type { Candle } from "../types";
import { axisUsd, linear, linTicks, timeTicks } from "../viz/scale.ts";
import { areaPath, linePath, r1, textWidth } from "../viz/marks.ts";
import { emptyModel, type ChartModel, type Hit, type SvgNode } from "../viz/model.ts";

const DAY_MS = 86_400_000;

/** The chart's keys, per unit. */
export const SUPPLY_KEYS = {
  line: "TAO issued",
  schedule: "Schedule",
  ref: "Halving thresholds",
  usdLine: "Minted, $ at each day's close",
  usdSchedule: "Schedule at the live price",
} as const;
/**
 * The reference lines of the τ chart: the halving thresholds and the cap, each labelled at the left; `wide` only from
 * SUPPLY_WIDE. `short` is the label when the full one would reach the Today rule (review, Dec 15, 2026: at 320 px
 * "Halving 1 at 10.5M" and its halo covered the now point and the schedule's start, and "Halving 2 at 15.75M" cut the
 * Today rule); the value stays at the right.
 */
export const SUPPLY_REFS: readonly { v: number; label: string; short: string; tick: string; wide?: true }[] = [
  { v: SUPPLY_CAP / 2, label: "Halving 1 at 10.5M", short: "Halving 1", tick: "10.5M" },
  { v: SUPPLY_CAP * 0.75, label: "Halving 2 at 15.75M", short: "Halving 2", tick: "15.75M" },
  { v: SUPPLY_CAP * 0.875, label: "Halving 3 at 18.375M", short: "Halving 3", tick: "18.4M", wide: true },
  { v: SUPPLY_CAP, label: "Max 21M", short: "Max 21M", tick: "21M" },
];
/** An svg label's halo (.c-svg .halo: an 8 px stroke) reaches this far round its glyphs. */
const HALO = 4;
/** From this chart width the time axis runs to Jan 1, 2034 (Halving 3 inside) and Halving 3 is drawn; under it to 2031. */
export const SUPPLY_WIDE = 480;
/** From this chart width every step is labelled; from SUPPLY_WIDE only the first (Apr 2024); under it rings only. */
export const STEP_LABELS_ALL = 600;
export const SUPPLY_END = { wide: Date.UTC(2034, 0, 1), narrow: Date.UTC(2031, 0, 1) } as const;
const STEP_WORD: Record<SupplyStepAt["kind"], string> = { recount: "Recount", "root mint": "Root mint" };
/**
 * Why the counter stepped, after the date in the step's tooltip name, so the reason is read first under the size
 * (lib/hub/supply.ts SUPPLY_STEPS, HUB-NOTES Dec 15, 2026; review: it was the third line). Short enough for one line
 * of a phone's card (the root mint's "root mint, TAO minted into root's pool" took three and pushed the card past the
 * panel at 390 px).
 */
export const STEP_WHY: Record<SupplyStepAt["kind"], string> = { recount: "recount, no TAO moved", "root mint": "TAO minted into root's pool" };
/**
 * The drop's own words (Jesus, Dec 15, 2026: "if the dip is real I'd like a small explanation on why it dipped so people
 * can see it quickly"): the Apr 29, 2024 recount took 943,052 τ off the counter with no TAO burned or moved
 * (lib/hub/supply.ts SUPPLY_STEPS). The first set that clears every other label, the thresholds, the line and the Today
 * rule, under the step's end or over it (layoutSupply): from SUPPLY_WIDE one line, then two, then two shorter
 * ("Recount" alone where none does); on phones two short lines, then "Recount" alone.
 */
export const DROP_WORDS = {
  /** From SUPPLY_WIDE, the first of these that fits over the step: one line, then two, then two shorter. */
  wide: [["Recount, no TAO burned"], ["Recount", "no TAO burned"], ["Recount", "no burn"]],
  phone: ["Recount", "no burn"],
} as const;

/** The time axis's end at a chart width. */
export function supplyEnd(width: number): number {
  return Math.round(width) >= SUPPLY_WIDE ? SUPPLY_END.wide : SUPPLY_END.narrow;
}

export type SupplyView = {
  now: SupplyNow;
  /** The runtime's TAO a block (get_block_emission). */
  emissionTao: number;
  /** The line: genesis, the monthly blocks, the steps' blocks, then the snapshot (lib/hub/supply.ts supplyLine). */
  line: SupplyPoint[];
  /** Genesis and monthly points on the line, of those it wants (every one with the seed until a new month is read). */
  pointsIn: number;
  pointsWant: number;
  /** The three steps that are not emission, from their two blocks. */
  steps: SupplyStepAt[];
  halving: Halving | null;
  /** The first 30D day block (the window Net issued 30D counts from), null without the plan. */
  anchor30: number | null;
  net30: NetIssued | null;
  /** The next halving's date at the 30D net pace (null without Net issued 30D, or when that is not positive). */
  paceAt: number | null;
  /**
   * TAO minted over the same window at 1 τ a block before the first halving and 0.5 after, the window's own (final
   * review fixes, Dec 15, 2026: it was normalised to 30 days beside the window's measured net issued, so the two lines'
   * difference overstated what was not issued by about a quarter).
   */
  minted30: number | null;
  /**
   * Runtime 508's pool tax burn (Dec 17, 2026, lib/hub/poolBurn.ts poolBurnView, the server's): the key's Pool tax
   * burned line and its How lines; null without it (no rate at the head, or no snapshot after the start).
   */
  burn: PoolBurnView | null;
};

/**
 * The panel's numbers from the snapshot (`now`, the runtime's block emission), the seed and the day blocks filled so
 * far (none on a cold cache, or when the archive never answered: the plan's blocks are then the snapshot's own,
 * netPlan). Net issued 30D is left out until the first 30D day block is in. `burn`: the pool tax's (the server's).
 */
export function supplyView(net: BtNet | null, now: SupplyNow, emissionTao: number, burn: PoolBurnView | null = null): SupplyView {
  const days = net ? net.days : [];
  const plan = net ?? netPlan(now.block);
  const by = new Map(days.map((d) => [d.block, d]));
  const { points, have, want } = supplyLine(days, now);
  const halving = nextHalving(now.issuedTao, emissionTao, now.ts);
  const anchor30 = plan.d30.length ? plan.d30[0] : null;
  const net30 = anchor30 !== null ? netIssued(by.get(anchor30), now) : null;
  const paceAt = halving && net30 && net30.perDay > 0 ? now.ts + (halving.toGoTao / net30.perDay) * DAY_MS : null;
  const minted30 = net30 ? mintedBetween(net30.from.block, net30.to.block) : null;
  return { now, emissionTao, line: points, pointsIn: have, pointsWant: want, steps: supplyStepsAt(points), halving, anchor30, net30, paceAt, minted30, burn };
}

// ---------- dollars: TAO minted, valued at each day's close

/** TAO's daily closes, one per UTC day from `d0` (ms / DAY_MS), null for a day without one; `hlFrom` is Hyperliquid's first. */
export type DailyCloses = { d0: number; c: (number | null)[]; hlFrom: number | null };

/**
 * The closes the dollar view values the minted TAO at: the early seed's (MEXC TAO/USDT, lib/hub/taoEarly.ts, from its
 * first day) and then Hyperliquid's TAO daily candles (the last one is today's, in progress: its close is the latest
 * trade), Hyperliquid's winning on a day both have. Null without either.
 */
export function taoCloses(early: { d0: number; closes: readonly number[] } | null, candles: readonly Candle[] | null): DailyCloses | null {
  const map = new Map<number, number>();
  if (early) early.closes.forEach((c, i) => c > 0 && map.set(early.d0 + i, c));
  let hlFrom: number | null = null;
  for (const k of candles ?? []) {
    if (!(k[4] > 0)) continue;
    const d = Math.floor(k[0] / DAY_MS);
    if (hlFrom === null || d < hlFrom) hlFrom = d;
    map.set(d, k[4]);
  }
  if (!map.size) return null;
  const days = [...map.keys()];
  const d0 = Math.min(...days);
  const d1 = Math.max(...days);
  const c: (number | null)[] = [];
  for (let d = d0; d <= d1; d++) c.push(map.get(d) ?? null);
  return { d0, c, hlFrom };
}

/** A point of the dollar line: the period that ends at it (from the point before) and the running total. */
export type UsdPoint = {
  block: number;
  ts: number;
  now?: true;
  from: { block: number; ts: number } | null;
  mintedTao: number;
  /** The period's dollars over its TAO: its days' closes weighted by the time each day holds of it. */
  avgClose: number;
  mintedUsd: number;
  totalUsd: number;
};

export type SupplyUsd = {
  /** Genesis at $0, every monthly point, then the snapshot. */
  points: UsdPoint[];
  /** Days inside the line without a close of their own, valued at the close before (0 with both sources whole). */
  filledDays: number;
  hlFrom: number | null;
  /** Net issued 30D's TAO at its window's closes (null without Net issued 30D). */
  net30: { usd: number; avgClose: number } | null;
  /** The whole period with the most dollars minted. */
  peak: UsdPoint | null;
};

/**
 * The dollar line from the τ view: for each period between two points of the line (genesis, the monthly blocks, the
 * snapshot; the steps are not emission and are left out), the TAO block emission minted (mintedBetween) valued at each
 * day's close in proportion to the time that day holds of the period (the halving's period in its two parts), summed
 * from genesis. Null when the closes do not reach back to genesis.
 */
export function supplyUsd(v: SupplyView, closes: DailyCloses | null): SupplyUsd | null {
  if (!closes || !v.line.length) return null;
  const filled = new Set<number>();
  const closeOn = (d: number): number | null => {
    for (let i = Math.min(d - closes.d0, closes.c.length - 1); i >= 0; i--) {
      const c = closes.c[i];
      if (c !== null) {
        if (i !== d - closes.d0) filled.add(d);
        return c;
      }
    }
    return null;
  };
  // the dollars of `tao` minted evenly over [s, e]
  const valued = (tao: number, s: number, e: number): number | null => {
    if (!(e > s)) return 0;
    let sum = 0;
    for (let d = Math.floor(s / DAY_MS); d * DAY_MS < e; d++) {
      const c = closeOn(d);
      if (c === null) return null;
      sum += ((Math.min(e, (d + 1) * DAY_MS) - Math.max(s, d * DAY_MS)) / (e - s)) * c;
    }
    return tao * sum;
  };
  const steps = new Set(SUPPLY_STEPS.flatMap((s) => [s.before, s.after]));
  const ends = v.line.filter((p) => !steps.has(p.block));
  const points: UsdPoint[] = [];
  let total = 0;
  for (let i = 0; i < ends.length; i++) {
    const b = ends[i];
    if (i === 0) {
      points.push({ block: b.block, ts: b.ts, from: null, mintedTao: 0, avgClose: 0, mintedUsd: 0, totalUsd: 0 });
      continue;
    }
    const a = ends[i - 1];
    const h = FIRST_HALVING;
    const parts: [number, number, number][] =
      a.block < h.block && b.block > h.block
        ? [
            [mintedBetween(a.block, h.block), a.ts, h.ts],
            [mintedBetween(h.block, b.block), h.ts, b.ts],
          ]
        : [[mintedBetween(a.block, b.block), a.ts, b.ts]];
    let usd = 0;
    for (const [t, s, e] of parts) {
      const x = valued(t, s, e);
      if (x === null) return null;
      usd += x;
    }
    const tao = parts.reduce((s, p) => s + p[0], 0);
    total += usd;
    points.push({ block: b.block, ts: b.ts, now: b.now, from: { block: a.block, ts: a.ts }, mintedTao: tao, avgClose: tao > 0 ? usd / tao : 0, mintedUsd: usd, totalUsd: total });
  }
  let net30: SupplyUsd["net30"] = null;
  if (v.net30) {
    const one = valued(1, v.net30.from.ts, v.net30.to.ts);
    if (one !== null) net30 = { usd: v.net30.deltaTao * one, avgClose: one };
  }
  const whole = points.filter((p) => p.from && !p.now);
  const peak = whole.length ? whole.reduce((m, p) => (p.mintedUsd > m.mintedUsd ? p : m)) : null;
  return { points, filledDays: filled.size, hlFrom: closes.hlFrom, net30, peak };
}

/** The schedule in dollars at `px`: the dollars so far plus the TAO still to be issued on the schedule at that price. */
export function usdSchedule(v: SupplyView, usd: SupplyUsd, px: number, until: number): { ts: number; usd: number; tao: number; halving?: number }[] {
  const now = usd.points[usd.points.length - 1];
  return supplySchedule(v.now, v.emissionTao, until).map((s) => ({ ts: s.ts, tao: s.issuedTao - v.now.issuedTao, usd: now.totalUsd + (s.issuedTao - v.now.issuedTao) * px, halving: s.halving }));
}

// ---------- tiles

/**
 * A tile as text (a null value: the tile is left out, never n/a; review, Dec 15, 2026); `unit` is drawn small after
 * the value; `compact` is the value on phones (a panel body under `under` px: "+103K" for "+103,073"), so five tiles
 * keep two rows there; the full value stays for screen readers.
 * `subCompact` is the same for the sub line ("3,600 τ a day" for "3,600 τ minted a day"), so every sub keeps one line
 * in a three tile row on a phone (integration fixes, Dec 15, 2026: "day" wrapped alone at 390 px). Its body is 520 px,
 * not 440: a tile of a three tile row needs about 140 px for the full sub, a body of 462 (fix round: it wrapped at 474 to
 * 494 px wide windows); four tiles in one row take it from 600 to 679 px (charts-bittensor.css). `live`: the value
 * follows the live TAO mid, so it keeps the served text's width (StatTile.room).
 */
export type SupplyTile = {
  label: string;
  short?: string;
  value: string | null;
  unit?: string;
  sub?: string;
  compact?: { text: string; under: 440 | 300 };
  subCompact?: { text: string; under: 520 };
  live?: true;
};

/** "+103K", "11.8M": a value's phone form (three significant digits). */
export function compactTao(x: number, signed = false): string {
  const a = Math.abs(x);
  const [d, u] = a >= 1e6 ? [1e6, "M"] : a >= 1e3 ? [1e3, "K"] : [1, ""];
  const v = a / d;
  const t = `${num(v, v >= 100 ? 0 : v >= 10 ? 1 : 2)}${u}`;
  return `${x < 0 ? "-" : signed && x > 0 ? "+" : ""}${t}`;
}

/** "+103,182", "-743,401": a signed whole TAO amount. */
export function signedTao(x: number): string {
  const t = num(x);
  return x > 0 && t !== "0" ? `+${t}` : t;
}

/** The Next halving tile, the same in both units. */
function halvingTile(v: SupplyView): SupplyTile {
  return { label: "Next halving", value: v.halving ? fullDate(v.halving.at) : null, sub: v.halving ? `in ${num(v.halving.days)} days` : undefined };
}

/**
 * The τ tiles that are the snapshot's and the archive's (Market cap, the last, follows the live price: supplyCap). Net
 * issued 30D only once its 30D day block is in (until then four tiles, never n/a). Its value is the window's measured
 * TAO, the same number as How to read this's window line, and its sub the window's pace a day (final review fixes, Dec
 * 15, 2026: the tile was the window scaled to 30 days, +103,089 beside a window line of +101,915 τ).
 */
export function supplyTiles(v: SupplyView): SupplyTile[] {
  const perDay = v.emissionTao * BLOCKS_PER_DAY;
  const inflation = v.now.issuedTao > 0 ? (perDay * 365) / v.now.issuedTao : null;
  const tiles: SupplyTile[] = [
    { label: "TAO issued", value: num(v.now.issuedTao), unit: "τ", sub: `${share(v.now.issuedTao / SUPPLY_CAP, 2)} of 21M`, compact: { text: compactTao(v.now.issuedTao), under: 300 } },
    halvingTile(v),
    {
      label: "Yearly inflation",
      short: "Inflation",
      value: inflation === null ? null : share(inflation, 2),
      sub: v.emissionTao > 0 ? `${num(perDay)} τ minted a day` : undefined,
      subCompact: v.emissionTao > 0 ? { text: `${num(perDay)} τ a day`, under: 520 } : undefined,
    },
  ];
  if (v.net30) {
    tiles.push({
      label: "Net issued 30D",
      short: "Net 30D",
      value: signedTao(v.net30.deltaTao),
      unit: "τ",
      sub: `${num(v.net30.perDay)} τ a day`,
      compact: { text: compactTao(v.net30.deltaTao, true), under: 440 },
    });
  }
  return tiles.filter((t) => t.value !== null);
}

/**
 * The $ tiles at TAO price `px` (Market cap, the last, is the same in both units): the dollars minted since genesis at
 * each day's close, Next halving, the yearly inflation in dollars at `px` (live), and Net issued 30D's TAO at its
 * window's closes (left out until its day block is in, as in τ; its sub "at $170.46" on phones, where "$170.46 avg
 * close" wrapped at 320 and 390 px).
 */
export function supplyUsdTiles(v: SupplyView, usd: SupplyUsd, px: number): SupplyTile[] {
  const perDay = v.emissionTao * BLOCKS_PER_DAY;
  const total = usd.points[usd.points.length - 1].totalUsd;
  const tiles: SupplyTile[] = [
    { label: "Minted since Mar 2023", short: "Minted", value: compactUsd(total), sub: "at each day's close" },
    halvingTile(v),
    {
      label: "Yearly inflation",
      short: "Inflation",
      value: v.emissionTao > 0 ? compactUsd(perDay * 365 * px) : null,
      sub: v.emissionTao > 0 ? `${compactUsd(perDay * px)} minted a day` : undefined,
      subCompact: v.emissionTao > 0 ? { text: `${compactUsd(perDay * px)} a day`, under: 520 } : undefined,
      live: true,
    },
  ];
  if (usd.net30) {
    const avg = usdPrice(usd.net30.avgClose);
    tiles.push({ label: "Net issued 30D", short: "Net 30D", value: signedCompactUsd(usd.net30.usd), sub: `${avg} avg close`, subCompact: { text: `at ${avg}`, under: 520 } });
  }
  return tiles.filter((t) => t.value !== null);
}

/** Market cap and FDV at a TAO price: TAO issued and 21M times it (null without a price). */
export function supplyCap(issuedTao: number, taoUsd: number | null): { cap: string; fdv: string } | null {
  if (taoUsd === null || !(taoUsd > 0) || !(issuedTao > 0)) return null;
  return { cap: compactUsd(issuedTao * taoUsd), fdv: compactUsd(SUPPLY_CAP * taoUsd) };
}

// ---------- How to read this, the table, the summary

/** "0.25", "0.125": a block emission. */
function rate(x: number): string {
  return String(Number(x.toPrecision(6)));
}

/** The lines both units start with: the block, the emission, the next halving and the 30D window. */
function howBase(v: SupplyView): { term: string; text: string }[] {
  const items: { term: string; text: string }[] = [
    { term: "Block", text: `${num(v.now.block)}, ${utcTime(v.now.ts)}` },
    { term: "Block emission", text: `${rate(v.emissionTao)} τ a block` },
  ];
  if (v.halving) {
    items.push({ term: "To go", text: `${num(v.halving.toGoTao)} τ to ${num(v.halving.threshold)}` });
    items.push({ term: "Date at 12 s a block", text: `${fullDate(v.halving.at)}, ${num(v.halving.blocks)} blocks` });
  }
  return items;
}

/** How to read this, τ: label and number lines (the steps in TotalIssuance that are not emission last). */
export function supplyHow(v: SupplyView): { term: string; text: string }[] {
  const items = howBase(v);
  if (v.paceAt !== null) items.push({ term: "At the 30D net pace", text: fullDate(v.paceAt) });
  if (v.net30) {
    items.push({
      term: "Net issued window",
      text: `block ${num(v.net30.from.block)} to ${num(v.net30.to.block)}, ${num(v.net30.spanDays, 2)} days, ${signedTao(v.net30.deltaTao)} τ`,
    });
  } else if (v.anchor30 !== null) {
    items.push({ term: "Net issued window", text: `from block ${num(v.anchor30)}, not read yet` });
  }
  if (v.minted30 !== null) items.push({ term: "Minted in window", text: `${num(v.minted30)} τ` });
  const first = v.line[0];
  if (first && first.block === GENESIS_BLOCK) items.push({ term: "Line from", text: `Finney genesis, ${fullDate(first.ts)}, ${num(first.issuedTao)} τ` });
  items.push({ term: "Points", text: `every 216,000 blocks, ${num(v.pointsIn)} of ${num(v.pointsWant)}` });
  items.push({ term: "Schedule", text: "halves at 10.5M, 15.75M, 18.375M, toward 21M" });
  for (const s of supplySteps(v.line)) items.push(s);
  // review, Dec 15, 2026: the marked steps are not the only recounts (lib/hub/supply.ts SUPPLY_STEPS)
  if (v.steps.length) items.push({ term: "Other recounts", text: "each runtime upgrade, mid 2024 into 2026, not marked" });
  if (v.steps.some((s) => s.after.block === SUPPLY_STEPS[0].after)) items.push({ term: `Before ${fullDate(v.steps[0].after.ts)}`, text: "staking and unstaking moved the count" });
  items.push(...burnHow(v));
  return items;
}

/** "Feb 16 to Mar 19, 2024": a period's two dates, the first year only when it differs. */
function span(a: number, b: number): string {
  const ya = new Date(a).getUTCFullYear();
  const yb = new Date(b).getUTCFullYear();
  const first = fullDate(a);
  return `${ya === yb ? first.replace(/, \d{4}$/, "") : first} to ${fullDate(b)}`;
}

/** How to read this, $: the price sources and method, the totals, the peak period, the schedule at `px`. */
export function supplyUsdHow(v: SupplyView, usd: SupplyUsd, px: number): { term: string; text: string }[] {
  const items = howBase(v).slice(0, 1);
  items.push({ term: "TAO price", text: `Hyperliquid daily closes${usd.hlFrom !== null ? ` from ${fullDate(usd.hlFrom * DAY_MS)}` : ""}, MEXC TAO/USDT before` });
  items.push({ term: "Valued at", text: "each day's close" });
  items.push({ term: "Minted", text: `1 τ a block to block ${num(FIRST_HALVING.block)}, 0.5 τ after` });
  const now = usd.points[usd.points.length - 1];
  const tao = usd.points.reduce((s, p) => s + p.mintedTao, 0);
  items.push({ term: "Since genesis", text: `${num(tao)} τ, ${compactUsd(now.totalUsd)}` });
  // a period is 216,000 blocks, 30 days only at 12 s a block (review, Dec 15, 2026: the peak, Feb 16 to Mar 19, 2024,
  // is 31.6 days, its tooltip "in 32 days", so "Peak 30 days" was wrong)
  if (usd.peak && usd.peak.from) items.push({ term: "Peak period", text: `${compactUsd(usd.peak.mintedUsd)}, ${span(usd.peak.from.ts, usd.peak.ts)}` });
  const last = [...usd.points].reverse().find((p) => p.from && !p.now);
  if (last && last.from) items.push({ term: "Latest period", text: `${compactUsd(last.mintedUsd)}, ${num(last.mintedTao)} τ at ${usdPrice(last.avgClose)}` });
  if (usd.net30) items.push({ term: "Net issued 30D", text: `${signedTao(v.net30 ? v.net30.deltaTao : 0)} τ at ${usdPrice(usd.net30.avgClose)}` });
  items.push({ term: "Schedule", text: `at ${usdPrice(px)}, live` });
  if (v.halving) {
    const n = Math.round(Math.log2(SUPPLY_CAP / (SUPPLY_CAP - v.halving.threshold)));
    items.push({ term: `To Halving ${n}`, text: `+${compactUsd(v.halving.toGoTao * px)}, ${fullDate(v.halving.at)}` });
  }
  items.push({ term: "Steps", text: "recounts and root mint not in $" });
  if (usd.filledDays > 0) items.push({ term: "Days without a close", text: `${num(usd.filledDays)}, at the close before` });
  items.push(...burnHow(v, px));
  return items;
}

// ---------- the pool tax burn (Dec 17, 2026): the key's line and How's lines

/** A yearly rate in bps: "18%", "18.5%". */
function bpsRate(bps: number): string {
  return `${Number((bps / 100).toFixed(2))}%`;
}

/** TAO burned: whole TAO from 100, else one decimal ("812", "64.3"). */
function burnTao(x: number): string {
  return num(x, x >= 100 ? 0 : 1);
}

/** "Dec 16": the tax's first day, for the key. */
function shortDay(ms: number): string {
  return fullDate(ms).replace(/, \d{4}$/, "");
}

/** The key's Pool tax burned line: its lead and label and value pairs. */
export type BurnKey = { lead: string; items: { label: string; value: string }[] };

/**
 * The key's line under the chart's keys (Supply and halving has five tiles, the most a panel holds, so the burn is a
 * line of the key, not a tile): what the pool tax burned in the stake flow's 1D window and since its start, the 1D burn
 * over the TAO minted in the same blocks, and the rate (each only when the view has it: since the start and the rate
 * hide while the chain reads a rate POOL_TAX_RATES does not hold). In $ (`px`, the live TAO price), the two burns at
 * it; the rest as in τ. Null without the burn.
 */
export function burnKey(v: SupplyView, px: number | null = null): BurnKey | null {
  const b = v.burn;
  if (!b) return null;
  const amt = (t: number) => (px !== null ? compactUsd(t * px) : `${burnTao(t)} τ`);
  const items: BurnKey["items"] = [];
  if (b.d1) items.push({ label: "1D", value: amt(b.d1.tao) });
  if (b.since) items.push({ label: `Since ${shortDay(b.startTs)}`, value: amt(b.since.tao) });
  if (b.d1 && b.d1.minted !== null && b.d1.minted > 0) items.push({ label: "Of TAO minted 1D", value: share(b.d1.tao / b.d1.minted, 1) });
  if (b.bps !== null) items.push({ label: "Rate", value: `${bpsRate(b.bps)} a year` });
  return { lead: "Pool tax burned", items };
}

/**
 * How to read this, the pool tax burn's lines (both units; `px` adds the dollars at the live price): the rate and its
 * first block, the 1D window's burn and its share of the TAO minted in it, the burn since the start, the model, and
 * which supply number it lowers (subtensor v508: the TAO goes through recycle_or_burn_tao, and RemovalMode, Burn on
 * chain since runtime 508, leaves TotalIssuance as it is; lib/hub/poolBurn.ts, HUB-NOTES "Pool tax burn").
 */
export function burnHow(v: SupplyView, px: number | null = null): { term: string; text: string }[] {
  const b = v.burn;
  if (!b) return [];
  const usd = (t: number) => (px !== null ? `${compactUsd(t * px)}, ` : "");
  // the rate now and the block it burns from (the tax's first block when it is the first rate), else as read on chain
  const began = `${num(b.first)}, ${fullDate(b.startTs)}`;
  const rate =
    b.bps === null
      ? `rate not known: the stake flow's 1D window read two rates at its ends; first burned in block ${began}`
      : `${bpsRate(b.bps)} a year of each subnet pool's TAO, root's excluded, ${
          b.rateFrom === null
            ? `as read at block ${num(b.readAt ?? 0)}; first burned in block ${began}`
            : b.rateFrom === b.first
              ? `burned every block from block ${began}`
              : `every block from block ${num(b.rateFrom)}; first burned in block ${began}`
        }`;
  const items: { term: string; text: string }[] = [{ term: "Pool tax", text: rate }];
  if (b.d1) {
    const of = b.d1.minted !== null && b.d1.minted > 0 ? `, ${share(b.d1.tao / b.d1.minted, 1)} of the ${num(b.d1.minted)} τ minted in its taxed blocks` : "";
    items.push({ term: "Burned 1D", text: `${usd(b.d1.tao)}${burnTao(b.d1.tao)} τ from ${num(b.d1.pools)} pools, block ${num(b.d1.from)} to ${num(b.d1.to)}${of}` });
    // Stake flow's Pool tax: the same window and model over the pools its check counted (lib/hub/subnetFlows.ts)
    if (b.d1.flowTax !== null) items.push({ term: "In Stake flow 1D", text: `${usd(b.d1.flowTax)}${burnTao(b.d1.flowTax)} τ of it, on the subnets it compared` });
  }
  if (b.since) {
    const days = b.since.dayBlocks === 0 ? "" : `, through ${b.since.dayBlocks === 1 ? "1 day block" : `${num(b.since.dayBlocks)} day blocks`}`;
    items.push({ term: "Burned since the start", text: `${usd(b.since.tao)}${burnTao(b.since.tao)} τ, block ${num(b.start)} to ${num(b.since.to)}${days}` });
  } else items.push({ term: "Burned since the start", text: "not shown while the rate read on chain is not one this burn follows yet" });
  items.push({ term: "Burn figures", text: "modelled, not read: each pool's TAO at both ends of a span times the chain's rate a block, summed; the chain keeps no total of the tax" });
  items.push({ term: "Burn and TAO issued", text: `TAO issued still counts burned TAO (the chain's removal mode is ${POOL_TAX_REMOVAL_MODE}); balances and TotalStake fall by it` });
  return items;
}

/** The schedule's halvings inside the wide axis, for the tables. */
function scheduleRows(v: SupplyView): SchedulePoint[] {
  return supplySchedule(v.now, v.emissionTao, SUPPLY_END.wide).filter((s) => s.halving !== undefined);
}

/** The table view, τ: every point of the line, oldest first, then the schedule's halvings. */
export function supplyTable(v: SupplyView): { caption: string; columns: { label: string; numeric?: boolean }[]; rows: string[][] } {
  const stepAfter = new Map(v.steps.map((s) => [s.after.block, s]));
  const rows = v.line.map((p) => {
    const s = stepAfter.get(p.block);
    const note = p.now ? ", now" : p.block === GENESIS_BLOCK ? ", genesis" : s ? `, ${s.kind}` : "";
    return [`${fullDate(p.ts)}${note}`, num(p.block), num(p.issuedTao, 1)];
  });
  for (const s of scheduleRows(v)) rows.push([`${fullDate(s.ts)}, schedule`, num(s.block), num(s.issuedTao, 1)]);
  const first = v.line[0];
  return {
    caption: `TAO issued from ${first && first.block === GENESIS_BLOCK ? `Finney genesis, ${fullDate(first.ts)}` : "the first point"}, every 216,000 blocks and at each step, then the schedule at 12 s a block`,
    columns: [{ label: "Date (UTC)" }, { label: "Block", numeric: true }, { label: "Issued τ", numeric: true }],
    rows,
  };
}

/** The table view, $: one row per period, the snapshot's part period, then the schedule's halvings at `px`. */
export function supplyUsdTable(v: SupplyView, usd: SupplyUsd, px: number): { caption: string; columns: { label: string; numeric?: boolean }[]; rows: string[][] } {
  const rows = usd.points.filter((p) => p.from).map((p) => [`${fullDate(p.ts)}${p.now ? ", now" : ""}`, num(p.mintedTao), usdPrice(p.avgClose), compactUsd(p.mintedUsd), compactUsd(p.totalUsd)]);
  const now = usd.points[usd.points.length - 1];
  let at = v.now.issuedTao;
  for (const s of scheduleRows(v)) {
    const tao = s.issuedTao - at;
    at = s.issuedTao;
    rows.push([`${fullDate(s.ts)}, schedule`, num(tao), usdPrice(px), compactUsd(tao * px), compactUsd(now.totalUsd + (s.issuedTao - v.now.issuedTao) * px)]);
  }
  return {
    caption: `TAO minted by block emission each 216,000 blocks from Finney genesis, valued at each day's close (MEXC TAO/USDT, then Hyperliquid), then the schedule at ${usdPrice(px)}`,
    columns: [{ label: "Period end (UTC)" }, { label: "Minted τ", numeric: true }, { label: "Avg close", numeric: true }, { label: "Minted $", numeric: true }, { label: "Total $", numeric: true }],
    rows,
  };
}

/** The svg's hidden summary (its <desc>, never shown), τ. */
export function supplyAnswer(v: SupplyView): string {
  const h = v.halving ? `; next halving at ${num(v.halving.threshold)} τ, ${fullDate(v.halving.at)} at 12 s a block` : "";
  return `${num(v.now.issuedTao)} τ issued at block ${num(v.now.block)}, ${share(v.now.issuedTao / SUPPLY_CAP, 2)} of 21M${h}.`;
}

/** The svg's hidden summary, $. */
export function supplyUsdAnswer(usd: SupplyUsd, px: number): string {
  const now = usd.points[usd.points.length - 1];
  return `${compactUsd(now.totalUsd)} of TAO minted since Finney genesis at each day's close; the schedule at ${usdPrice(px)} a TAO.`;
}

// ---------- the chart

/** The frame both units share: size, margins, the time scale, the year ticks and the Today rule with its label. */
function frame(width: number, rightLabels: string[], nowTs: number, t0: number) {
  const W = Math.max(240, Math.round(width));
  const H = W < SUPPLY_WIDE ? 220 : 300;
  const labelW = Math.max(...rightLabels.map((s) => textWidth(s, 11)));
  const m = { l: 6, r: Math.ceil(labelW) + 18, t: 26, b: 26 };
  const t1 = supplyEnd(W);
  const X = linear(t0, t1, m.l + 6, W - m.r - 10);
  const nodes: SvgNode[] = [];
  const labels: SvgNode[] = [];
  const maxTicks = Math.max(2, Math.floor((W - m.r - m.l) / 56));
  for (const tk of timeTicks(t0, t1, maxTicks)) {
    const tx = X(tk.t);
    const half = textWidth(tk.label, 11, "body") / 2;
    if (tx - half < m.l || tx + half > W - m.r) continue;
    labels.push({ t: "text", x: r1(tx), y: H - 7, s: tk.label, c: "t-tick", a: "middle" });
  }
  // Today: a 1 px rule from the baseline to the plot's top, labelled over the plot (right-aligned near the edge)
  const tx = r1(X(nowTs));
  nodes.push({ t: "line", x1: tx, x2: tx, y1: m.t, y2: H - m.b, c: "viz-ref" });
  const tw = textWidth("Today", 11, "body");
  const near = tx + tw / 2 > W - m.r;
  labels.push({ t: "text", x: near ? r1(W - m.r) : tx, y: m.t - 9, s: "Today", c: "t-tick halo", a: near ? "end" : "middle" });
  return { W, H, m, t1, X, nodes, labels };
}

/** One hit per x, each from halfway to its neighbours. */
type HitItem = { x: number; y: number; dots: { x: number; y: number }[]; tip: Hit["tip"]; snap?: number };
function hitsAt(items: HitItem[], m: { l: number; r: number; t: number; b: number }, W: number, H: number): Hit[] {
  return items.map((it, i) => {
    const left = i > 0 ? (items[i - 1].x + it.x) / 2 : m.l;
    const right = i < items.length - 1 ? (it.x + items[i + 1].x) / 2 : W - m.r;
    const hit: Hit = { key: `p${i}`, x: r1(left), y: m.t, w: r1(Math.max(1, right - left)), h: H - m.b - m.t, cx: r1(it.x), cy: r1(it.y), dots: it.dots, tip: it.tip };
    if (it.snap) hit.snap = it.snap;
    return hit;
  });
}
/**
 * How far a marked hit (a step, Today, a halving) pulls the pointer, in px (model.ts Hit.snap): a finger on a phone
 * (review, Dec 15, 2026: at 390 px the root mint sat 0.05 px from the Sep 15, 2026 monthly point, which won every tap,
 * and the other steps' tap zones were 1 to 2 px wide), less from SUPPLY_WIDE where the points are 9 px apart.
 */
export function supplySnap(width: number): number {
  return Math.round(width) < SUPPLY_WIDE ? 8 : 5;
}

/**
 * The τ chart at a width: TAO issued from genesis as a 1.5 px line over a 10% wash down to 0 (the steps vertical at
 * their own block), then the schedule from the snapshot as a fainter 1 px line, on 0 to 21M (no gridlines: the
 * thresholds and 21M are the reference lines, labelled at the left, their values at the right). Today is a 1 px rule;
 * rings where the line meets each threshold and at the end of each step (labelled from 600 px, the first from 480 px).
 * One hit per point ("x" mode), a step's two blocks one hit; the keyboard starts on Today.
 */
export function layoutSupply(v: SupplyView, width: number): ChartModel {
  const pts = v.line;
  const W0 = Math.max(240, Math.round(width));
  if (!pts.length) return emptyModel(W0, W0 < SUPPLY_WIDE ? 220 : 300, "No readings");
  const wide = W0 >= SUPPLY_WIDE;
  const refs = SUPPLY_REFS.filter((r) => wide || !r.wide);
  const ticks = [{ v: 0, s: "0" }, ...refs.map((r) => ({ v: r.v, s: r.tick }))];
  const { W, H, m, t1, X, nodes, labels } = frame(W0, ticks.map((t) => t.s), v.now.ts, pts[0].ts);
  const Y = linear(0, SUPPLY_CAP, H - m.b, m.t);
  const xy = (ts: number, tao: number): [number, number] => [X(ts), Y(tao)];
  const hist = pts.map((p) => xy(p.ts, p.issuedTao));
  const wash = areaPath(hist, H - m.b);
  const lines: SvgNode[] = [];
  ticks.forEach((tk) => labels.push({ t: "text", x: W - m.r + 8, y: r1(Y(tk.v) + 4), s: tk.s, c: "t-tick" }));
  const todayX = X(v.now.ts);
  // every threshold's short label when any full one and its halo would reach 6 px before the Today rule, so they read
  // alike (review, Dec 15, 2026: "Halving 1 at 10.5M" over a plain "Halving 2" at 390 px)
  const short = refs.some((ref) => m.l + 2 + textWidth(ref.label, 11, "body") + HALO > todayX - 6);
  for (const ref of refs) {
    const ry = r1(Y(ref.v));
    lines.push({ t: "line", x1: m.l, x2: W - m.r, y1: ry, y2: ry, c: "viz-ref" });
    // 8 px over its line, so the halo under "g" never cuts it (review: at 6 px it notched each threshold line)
    labels.push({ t: "text", x: m.l + 2, y: r1(ry - 8), s: short ? ref.short : ref.label, c: "t-tick halo" });
  }
  const base = r1(Y(0));
  lines.push({ t: "line", x1: m.l, x2: W - m.r, y1: base, y2: base, c: "viz-axis" });
  const refYs = refs.map((r) => Y(r.v));
  if (wash) nodes.unshift({ t: "path", d: wash, c: "bt-sup-wash", k: "s" });
  nodes.unshift(...lines);
  nodes.push({ t: "path", d: linePath(hist), c: "viz-price", k: "s" });
  const sched = supplySchedule(v.now, v.emissionTao, t1);
  const now = pts[pts.length - 1];
  if (sched.length) nodes.push({ t: "path", d: linePath([xy(now.ts, now.issuedTao), ...sched.map((s) => xy(s.ts, s.issuedTao))]), c: "bt-sup-proj", k: "s" });
  // the halvings: where the line meets each threshold (the first on the history, the next ones on the schedule)
  const rings: [number, number][] = [];
  if (FIRST_HALVING.ts >= pts[0].ts && FIRST_HALVING.ts <= now.ts) rings.push(xy(FIRST_HALVING.ts, SUPPLY_CAP / 2));
  for (const s of sched) if (s.halving !== undefined) rings.push(xy(s.ts, s.issuedTao));
  for (const [x, y] of rings) nodes.push({ t: "circle", cx: r1(x), cy: r1(y), r: 4, c: "bt-sup-ring" });
  // the steps: a 3 px ring at the end of each, its word over the higher end (all from 600 px, the first from 480)
  // a word's band over its baseline (11 px caps, about 8 px) and its halo: true when a threshold line runs through it
  const onRef = (baseline: number) => refYs.some((ry) => ry > baseline - 8 - HALO - 1 && ry < baseline + HALO + 1);
  // a label's box (its halo included): `middle` labels centred on x, the others starting at x
  type Box = { l: number; r: number; t: number; b: number };
  const boxOf = (n: { x: number; y: number; s: string; a?: string }): Box => {
    const w = textWidth(n.s, 11, "body");
    const l = n.a === "middle" ? n.x - w / 2 : n.a === "end" ? n.x - w : n.x;
    return { l: l - HALO, r: l + w + HALO, t: n.y - 8 - HALO, b: n.y + 3 + HALO };
  };
  const hit = (a: Box, b: Box) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  // true when a label clears every other label (but `skip`), every threshold line and the history line itself (each
  // segment sampled 24 times: at 1344 and 760 px the line ran through the end of "burned" centred)
  const clear = (node: { x: number; y: number; s: string; a?: string }, skip?: SvgNode) => {
    const box = boxOf(node);
    const inBox = (px: number, py: number) => px > box.l && px < box.r && py > box.t && py < box.b;
    const onLine = hist.some(([x0, y0], k) => {
      if (k === 0) return false;
      const [x1, y1] = hist[k - 1];
      for (let j = 0; j <= 24; j++) if (inBox(x1 + ((x0 - x1) * j) / 24, y1 + ((y0 - y1) * j) / 24)) return true;
      return false;
    });
    return !onRef(node.y) && !onLine && !labels.some((n) => n.t === "text" && n !== skip && hit(box, boxOf(n)));
  };
  // a step's words are a shade lighter than the ticks: under a step they sit on the wash, where the ticks' colour reads
  // 4.34:1 (review, Dec 15, 2026); --viz-tick-wash reads 5.44:1 there
  const WHY = "t-tick bt-sup-why";
  const placed: { i: number; node: SvgNode & { t: "text" } }[] = [];
  v.steps.forEach((s, i) => {
    const [x, y] = xy(s.after.ts, s.after.issuedTao);
    nodes.push({ t: "circle", cx: r1(x), cy: r1(y), r: 3, c: "bt-sup-step" });
    // phones: only the drop, placed after every step's ring (below)
    if (W < SUPPLY_WIDE) return;
    if (W < STEP_LABELS_ALL && i > 0) return;
    const word = STEP_WORD[s.kind];
    const w = textWidth(word, 11, "body");
    const top = Y(Math.max(s.before.issuedTao, s.after.issuedTao));
    // under the step's end, to its right (only the wash is there: the line runs from that end up and to the right),
    // when a threshold line runs where the word would sit over the step (review, Dec 15, 2026: Jul 2025's recount ends
    // 13 px under the 10.5M line, so its word sat on that line from 600 px); no halo there, only the wash is under it
    // (a halo drew a dark box on the wash at 1440 px)
    const under = y + 14;
    if (onRef(top - 9) && !onRef(under) && x + 8 + w + HALO <= todayX - 6) {
      const node = { t: "text" as const, x: r1(x + 8), y: r1(under), s: word, c: WHY };
      labels.push(node);
      placed.push({ i, node });
      return;
    }
    // clear of the Today rule: right-aligned before it when centred would reach it
    const cx = x + w / 2 + 6 > todayX ? todayX - 6 - w / 2 : x;
    const node = { t: "text" as const, x: r1(cx), y: r1(top - 9), s: word, c: `${WHY} halo`, a: "middle" as const };
    labels.push(node);
    placed.push({ i, node });
  });
  // the drop's own words: the first place inside the plot and before the Today rule that clears every other label (the
  // other steps', the thresholds', Today's), every threshold line and the line itself. In order: under the step's end on
  // the wash (no halo there, it drew a dark box on the wash), from 8 px right of the ring leftward in 2 px steps to
  // centred under it (review, Dec 15, 2026: at a 320 px phone the 254 px chart had no room 8 px right of the ring, so
  // the drop had no words); else over the step, centred on it or ending just past it (the line left of the drop is
  // lower), the last line 9 then 13 px over its higher end, with a halo; each set's lines 13 px apart
  const dropAt = v.steps.findIndex((s) => s.deltaTao < 0);
  if (dropAt >= 0) {
    const s = v.steps[dropAt];
    const x = X(s.after.ts);
    const y = Y(s.after.issuedTao);
    const top = Y(Math.max(s.before.issuedTao, s.after.issuedTao));
    const drop = placed.find((p) => p.i === dropAt);
    const fit = (words: readonly string[]) => {
      const w = Math.max(...words.map((t) => textWidth(t, 11, "body")));
      for (let dx = 8; dx >= -Math.ceil(w / 2); dx -= 2) {
        const l = x + dx;
        if (l - HALO < m.l || l + w + HALO > todayX - 6) continue;
        const under = words.map((t, k) => ({ t: "text" as const, x: r1(l), y: r1(y + 14 + k * 13), s: t, c: WHY }));
        if (under.every((n) => clear(n, drop?.node))) return under;
      }
      const lo = m.l + 2 + HALO + w / 2;
      const hi = todayX - 6 - HALO - w / 2;
      if (lo > hi) return null;
      for (const up of [9, 13]) {
        for (const c of [x, x + 24 - w / 2]) {
          const cx = Math.min(Math.max(c, lo), hi);
          const over = words.map((t, k) => ({ t: "text" as const, x: r1(cx), y: r1(top - up - (words.length - 1 - k) * 13), s: t, c: `${WHY} halo`, a: "middle" as const }));
          if (over.every((n) => clear(n, drop?.node))) return over;
        }
      }
      return null;
    };
    const sets = W < SUPPLY_WIDE ? [DROP_WORDS.phone, DROP_WORDS.phone.slice(0, 1)] : DROP_WORDS.wide;
    for (const words of sets) {
      const got = fit(words);
      if (!got) continue;
      if (drop) labels.splice(labels.indexOf(drop.node), 1, ...got);
      else labels.push(...got);
      break;
    }
  }
  nodes.push({ t: "circle", cx: r1(X(now.ts)), cy: r1(Y(now.issuedTao)), r: 4, c: "m-price ring2", k: "s" });
  // hits: every point (a step's two blocks as one) with Halving 1's ring in its place, then the schedule's halvings
  // inside the axis
  const stepAfter = new Map(v.steps.map((s) => [s.after.block, s]));
  const stepBefore = new Set(v.steps.map((s) => s.before.block));
  const items: HitItem[] = [];
  const snap = supplySnap(W);
  let start = 0;
  // the ring on the history (review, Dec 15, 2026: it had no hit, so a tap on it read the next monthly point, or at
  // 320 px the Jul 2025 recount's snap), at the threshold it is drawn on, before the first point after it
  let ring1 = FIRST_HALVING.ts >= pts[0].ts && FIRST_HALVING.ts <= now.ts;
  const pushRing1 = () => {
    const [x, y] = xy(FIRST_HALVING.ts, SUPPLY_CAP / 2);
    items.push({
      x,
      y,
      snap,
      dots: [{ x: r1(x), y: r1(y) }],
      tip: { value: `${num(SUPPLY_CAP / 2)} τ`, name: `${fullDate(FIRST_HALVING.ts)}, Halving 1`, rows: [{ a: `block ${num(FIRST_HALVING.block)}` }, { a: `${rate(0.5)} τ a block after` }] },
    });
    ring1 = false;
  };
  for (const p of pts) {
    if (stepBefore.has(p.block)) continue;
    if (ring1 && p.ts > FIRST_HALVING.ts) pushRing1();
    const [x, y] = xy(p.ts, p.issuedTao);
    const s = stepAfter.get(p.block);
    if (s) {
      const [bx, by] = xy(s.before.ts, s.before.issuedTao);
      items.push({
        x,
        y,
        snap,
        dots: [
          { x: r1(bx), y: r1(by) },
          { x: r1(x), y: r1(y) },
        ],
        tip: {
          value: `${s.deltaTao < 0 ? "-" : "+"}${num(Math.abs(s.deltaTao))} τ`,
          // why, first (Jesus, Dec 15, 2026: "a small explanation on why it dipped"), then where
          name: `${fullDate(s.after.ts)}, ${STEP_WHY[s.kind]}`,
          rows: [
            { a: `block ${num(s.after.block)}` },
            { a: s.before.spec !== null && s.after.spec !== null ? `runtime ${s.before.spec} to ${s.after.spec}` : "a runtime upgrade" },
          ],
        },
      });
      continue;
    }
    if (p.now) start = items.length;
    items.push({
      x,
      y,
      ...(p.now ? { snap } : {}),
      dots: [{ x: r1(x), y: r1(y) }],
      tip: {
        value: `${num(p.issuedTao)} τ`,
        name: `${fullDate(p.ts)}${p.now ? ", now" : p.block === GENESIS_BLOCK ? ", Finney genesis" : ""}`,
        rows: [{ a: `block ${num(p.block)}` }, { key: "price", a: share(p.issuedTao / SUPPLY_CAP, 2), b: "of 21M" }],
      },
    });
  }
  if (ring1) pushRing1();
  for (const s of sched) {
    if (s.halving === undefined) continue;
    const [x, y] = xy(s.ts, s.issuedTao);
    items.push({
      x,
      y,
      snap,
      dots: [{ x: r1(x), y: r1(y) }],
      tip: { value: `${num(s.issuedTao)} τ`, name: `${fullDate(s.ts)}, Halving ${s.halving}`, rows: [{ a: "schedule, 12 s a block" }, { a: `${rate(s.rateAfter)} τ a block after` }] },
    });
  }
  return { w: W, h: H, nodes: [...nodes, ...labels], hits: hitsAt(items, m, W, H), hitMode: "x", crosshair: { y0: m.t, y1: H - m.b }, start };
}

/**
 * The $ chart at a width and TAO price: the dollars minted since genesis at each day's close as the same line and wash,
 * then the schedule at `px` as the fainter line, on $0 to a round top with a gridline at each step (axisUsd labels at
 * the right); Today as in τ, rings where the schedule halves. No thresholds and no steps (they are TAO counts, not
 * minting). One hit per point, then the schedule's halvings; the keyboard starts on Today.
 */
export function layoutSupplyUsd(v: SupplyView, usd: SupplyUsd, px: number, width: number): ChartModel {
  const pts = usd.points;
  const W0 = Math.max(240, Math.round(width));
  if (!pts.length || !(px > 0)) return emptyModel(W0, W0 < SUPPLY_WIDE ? 220 : 300, "No readings");
  const now = pts[pts.length - 1];
  const sched = usdSchedule(v, usd, px, supplyEnd(W0));
  const top = Math.max(now.totalUsd, ...sched.map((s) => s.usd));
  const H0 = W0 < SUPPLY_WIDE ? 220 : 300;
  const lt = linTicks(0, top, Math.max(3, Math.floor((H0 - 52) / 44) + 1));
  const tickText = lt.ticks.map(axisUsd);
  const { W, H, m, X, nodes, labels } = frame(W0, tickText, now.ts, pts[0].ts);
  const Y = linear(0, lt.hi, H - m.b, m.t);
  const lines: SvgNode[] = [];
  lt.ticks.forEach((tv, k) => {
    const gy = r1(Y(tv));
    lines.push({ t: "line", x1: m.l, x2: W - m.r, y1: gy, y2: gy, c: k === 0 ? "viz-axis" : "viz-grid" });
    labels.push({ t: "text", x: W - m.r + 8, y: r1(gy + 4), s: tickText[k], c: "t-tick" });
  });
  const xy = (ts: number, x: number): [number, number] => [X(ts), Y(x)];
  const hist = pts.map((p) => xy(p.ts, p.totalUsd));
  const wash = areaPath(hist, H - m.b);
  if (wash) nodes.unshift({ t: "path", d: wash, c: "bt-sup-wash", k: "s" });
  nodes.unshift(...lines);
  nodes.push({ t: "path", d: linePath(hist), c: "viz-price", k: "s" });
  if (sched.length) nodes.push({ t: "path", d: linePath([xy(now.ts, now.totalUsd), ...sched.map((s) => xy(s.ts, s.usd))]), c: "bt-sup-proj", k: "s" });
  for (const s of sched) if (s.halving !== undefined) nodes.push({ t: "circle", cx: r1(X(s.ts)), cy: r1(Y(s.usd)), r: 4, c: "bt-sup-ring" });
  nodes.push({ t: "circle", cx: r1(X(now.ts)), cy: r1(Y(now.totalUsd)), r: 4, c: "m-price ring2", k: "s" });
  // Today and the halvings pull the pointer as in τ (review, Dec 15, 2026: a tap 2 px left of Today read the month before)
  const snap = supplySnap(W);
  const items: HitItem[] = pts.map((p) => {
    const [x, y] = xy(p.ts, p.totalUsd);
    const days = p.from ? Math.round((p.ts - p.from.ts) / DAY_MS) : 0;
    return {
      x,
      y,
      ...(p.now ? { snap } : {}),
      dots: [{ x: r1(x), y: r1(y) }],
      tip: p.from
        ? {
            value: compactUsd(p.totalUsd),
            name: `${fullDate(p.ts)}${p.now ? ", now" : ""}`,
            rows: [{ a: `+${compactUsd(p.mintedUsd)} in ${days <= 1 ? "1 day" : `${num(days)} days`}` }, { a: `${num(p.mintedTao)} τ at ${usdPrice(p.avgClose)} avg` }],
          }
        : { value: compactUsd(0), name: `${fullDate(p.ts)}, Finney genesis`, rows: [{ a: `block ${num(p.block)}` }] },
    };
  });
  const start = items.length - 1;
  for (const s of sched) {
    if (s.halving === undefined) continue;
    const [x, y] = xy(s.ts, s.usd);
    items.push({
      x,
      y,
      snap,
      dots: [{ x: r1(x), y: r1(y) }],
      tip: { value: compactUsd(s.usd), name: `${fullDate(s.ts)}, Halving ${s.halving}`, rows: [{ a: `schedule at ${usdPrice(px)}` }, { a: `+${compactUsd(s.usd - now.totalUsd)} from now` }] },
    });
  }
  return { w: W, h: H, nodes: [...nodes, ...labels], hits: hitsAt(items, m, W, H), hitMode: "x", crosshair: { y0: m.t, y1: H - m.b }, start };
}
