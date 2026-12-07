// Emission share: top 5 subnets plus Other, ranked bars (BUILD-SPEC 7.7).
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out (lib/hub/viz/model.ts): plain numbers and
// strings, the stat tiles' values, the svg's hidden summary, hit regions with tooltips, table rows. No React, no DOM; run-time imports only from the
// hub's pure modules by .ts path.
import { compact, compactUsd, num, sharePct, usdPrice } from "../format.ts";
import { barPath, fitText, r1, textWidth } from "../viz/marks.ts";
import type { BittensorData } from "../types";
import type { ChartModel, Hit, SvgNode } from "../viz/model";

export const EMISSION_TOP = 5;
/** Blocks a day (12 s blocks). */
const BLOCKS_PER_DAY = 7200;

export type EmissionRow = { netuid: number; name: string; share: number; taoPerDay: number; poolTao: number; marketCapTao: number | null };
/** The top 5 by share and one "Other, N subnets" bar (props of EmissionShare.tsx). */
export type EmissionInput = {
  rows: EmissionRow[];
  other: { count: number; share: number; taoPerDay: number; zero: number };
  /** Subnets that earned in the block, and those that earned nothing. */
  earning: number;
  zero: number;
  /** TAO paid to all subnets a day at the block's rate. */
  perDayTao: number;
  /** TAO/USD for every USD figure in the panel (the section's one TAO price), or null: then no USD is shown. */
  taoUsd: number | null;
};

/** Where the section's TAO price came from (lib/hub/bittensor.ts taoUsdFor), for its line in "How to read this". */
export type TaoPriceSource = "hyperliquid" | "oracle";

/** A TAO amount in USD at the panel's TAO price, 3 significant digits ("$94.5K", "$92.2"); null without a price, and
 * for no TAO (Other when fewer than 5 subnets earn: its 0.00% stands alone, never "$0.00"). */
export function taoInUsd(tao: number, taoUsd: number | null): string | null {
  return taoUsd !== null && taoUsd > 0 && Number.isFinite(tao) && tao > 0 ? compactUsd(tao * taoUsd) : null;
}

const shareOf = (x: number | null) => (x !== null && Number.isFinite(x) && x > 0 ? x : 0);

/** TAO paid to all subnets a day at the latest block's rate; a subnet's TAO a day is its share of this. */
export function subnetsPerDayTao(data: Pick<BittensorData, "network">): number {
  return data.network.paidToSubnetsPerBlockTao * BLOCKS_PER_DAY;
}

/** Ranked by share (ties by netuid): the top 5, and everything else folded into Other (kept last). */
export function emissionInput(data: BittensorData, taoUsd: number | null): EmissionInput {
  const perDayTao = subnetsPerDayTao(data);
  const ranked = [...data.subnets].sort((a, b) => shareOf(b.emissionShare) - shareOf(a.emissionShare) || a.netuid - b.netuid);
  const top = ranked.slice(0, EMISSION_TOP).filter((r) => shareOf(r.emissionShare) > 0);
  const rest = ranked.slice(top.length);
  const row = (r: (typeof ranked)[number]): EmissionRow => ({
    netuid: r.netuid,
    name: r.name,
    share: shareOf(r.emissionShare),
    taoPerDay: shareOf(r.emissionShare) * perDayTao,
    poolTao: r.poolTao,
    marketCapTao: r.marketCapTao,
  });
  const restShare = rest.reduce((s, r) => s + shareOf(r.emissionShare), 0);
  const zero = data.subnets.filter((r) => shareOf(r.emissionShare) === 0).length;
  return {
    rows: top.map(row),
    other: { count: rest.length, share: restShare, taoPerDay: restShare * perDayTao, zero: rest.filter((r) => shareOf(r.emissionShare) === 0).length },
    earning: data.subnets.length - zero,
    zero,
    perDayTao,
    taoUsd,
  };
}

/**
 * Props travel twice (HTML and RSC): shares, the TAO price and each bar's TAO a day to 6 significant digits (the bars'
 * TAO a day are then exactly the table's, emissionTableParts, so a bar's USD and its table row's USD agree at any TAO
 * price, the live one too), the day's total TAO to 0.1, names as they are.
 */
export function compactEmission(input: EmissionInput): EmissionInput {
  const s6 = (x: number) => Number(x.toPrecision(6));
  const t1 = (x: number) => Math.round(x * 10) / 10;
  return {
    ...input,
    rows: input.rows.map((r) => ({ ...r, share: s6(r.share), taoPerDay: s6(r.taoPerDay), poolTao: Math.round(r.poolTao), marketCapTao: r.marketCapTao === null ? null : Math.round(r.marketCapTao) })),
    other: { ...input.other, share: s6(input.other.share), taoPerDay: s6(input.other.taoPerDay) },
    perDayTao: t1(input.perDayTao),
    taoUsd: input.taoUsd === null ? null : s6(input.taoUsd),
  };
}

/**
 * The panel's stat tiles, plain values: the top earner (null when no subnet earned in the block; the svg summary names
 * it), how many bars there are (`count`, 5), their combined share and TAO a day (and that in USD, null without a TAO
 * price), and how many subnets earned nothing, of all. Dec 2: the top 5 38.05%, 28 of 132 earning nothing.
 */
export function emissionTiles(input: EmissionInput): {
  top: { netuid: number; name: string; share: number } | null;
  count: number;
  topShare: number;
  topTao: number;
  topUsd: number | null;
  zero: number;
  total: number;
} {
  const first = input.rows[0];
  const topTao = input.rows.reduce((s, r) => s + r.taoPerDay, 0);
  return {
    top: first ? { netuid: first.netuid, name: first.name, share: first.share } : null,
    count: input.rows.length,
    topShare: input.rows.reduce((s, r) => s + r.share, 0),
    topTao,
    topUsd: input.taoUsd !== null && input.taoUsd > 0 ? topTao * input.taoUsd : null,
    zero: input.zero,
    total: input.earning + input.zero,
  };
}

/** The bars' unit, one caption over the plot (3 words). */
export const EMISSION_UNIT = "Daily TAO share";

/** The svg's hidden summary (its <desc>): "SN51 lium.io earns the most, 14.24% of all subnet emission; the top 5 take 38.05%." */
export function emissionAnswer(input: EmissionInput): string {
  const { top, count, topShare } = emissionTiles(input);
  if (!top) return "No subnet earned emission in the latest block.";
  return `SN${top.netuid} ${top.name} earns the most, ${sharePct(top.share)} of all subnet emission; the top ${count} take ${sharePct(topShare)}.`;
}

/**
 * "How to read this" (the info icon): data lines only. TAO paid to subnets a block and a day (each with its USD), who
 * earns, and the TAO price the USD figures use with where it came from (n/a without one: no USD anywhere).
 */
export function emissionHow(input: EmissionInput, perBlockTao: number, source: TaoPriceSource | null): { dt: string; dd: string }[] {
  const total = input.earning + input.zero;
  const usd = (tao: number) => {
    const u = taoInUsd(tao, input.taoUsd);
    return u ? `, ${u}` : "";
  };
  const price = input.taoUsd !== null && input.taoUsd > 0 ? input.taoUsd : null;
  return [
    { dt: "Per block", dd: `${num(perBlockTao, 2)} TAO${usd(perBlockTao)}` },
    { dt: "Per day", dd: `${num(input.perDayTao)} TAO${usd(input.perDayTao)}` },
    { dt: "Earning", dd: `${num(input.earning)} of ${num(total)} subnets` },
    { dt: "TAO price", dd: price === null ? "n/a" : source ? `${usdPrice(price)}, ${source === "oracle" ? "chain oracle" : "Hyperliquid"}` : usdPrice(price) },
  ];
}

/**
 * The table view without its USD column: every subnet by share (SN, name, share, TAO a day at one decimal), and each
 * row's TAO a day to six significant digits, which the USD column multiplies by the TAO price (emissionUsdCell): the
 * server's table and the browser's live one (charts/EmissionLive.tsx, at the live TAO price) multiply the same numbers.
 */
export function emissionTableParts(data: BittensorData): { rows: string[][]; tao: number[] } {
  const perDay = subnetsPerDayTao(data);
  const ranked = [...data.subnets].sort((a, b) => shareOf(b.emissionShare) - shareOf(a.emissionShare) || a.netuid - b.netuid);
  return {
    rows: ranked.map((r) => [`SN${r.netuid}`, r.name, sharePct(shareOf(r.emissionShare)), num(shareOf(r.emissionShare) * perDay, 1)]),
    tao: ranked.map((r) => Number((shareOf(r.emissionShare) * perDay).toPrecision(6))),
  };
}

/** A row's USD a day, whole dollars: its TAO a day (emissionTableParts) at the TAO price. */
export function emissionUsdCell(tao: number, taoUsd: number): string {
  return num(tao * taoUsd);
}

/** The table view: every subnet by share (SN, name, share, TAO a day, and USD a day in whole dollars with a TAO price). */
export function emissionTable(data: BittensorData, taoUsd: number | null): string[][] {
  const { rows, tao } = emissionTableParts(data);
  const price = taoUsd !== null && taoUsd > 0 ? taoUsd : null;
  return price === null ? rows : rows.map((row, i) => [...row, emissionUsdCell(tao[i], price)]);
}

/** Below this plot width each label sits on its own line above its bar (indented 10 px, clear of the baseline). */
export const EMISSION_INLINE_W = 440;
/** The gap between a bar's share and its USD a day at the bar's tip. */
const USD_GAP = 4;

/**
 * Ranked bars, one colour (cat-1) plus Other (--viz-other, same scale, last, 10 px more air above it), the share at
 * each bar's tip and, with a TAO price, its USD a day beside it in tick colour ("14.24%  $94.5K"). Labels "SN51" (tick
 * colour, mono) then the name: an inline column (34% of the width, at most 172 px) from 440 px, else on their own line.
 * The bars leave room right of the longest for the widest tip label, so no tip runs past the plot. One hit per row.
 */
export function layoutEmission(input: EmissionInput, width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const inline = W >= EMISSION_INLINE_W;
  const LW = inline ? Math.min(172, Math.round(W * 0.34)) : 0;
  const rowH = inline ? 28 : 42;
  const barT = 14;
  const OG = 10;
  const usdOf = (tao: number) => taoInUsd(tao, input.taoUsd);
  const items = [
    ...input.rows.map((r) => ({ key: `sn${r.netuid}`, sn: `SN${r.netuid}`, name: r.name, share: r.share, usd: usdOf(r.taoPerDay), other: false, r })),
    { key: "other", sn: "", name: `Other, ${input.other.count} subnets`, share: input.other.share, usd: usdOf(input.other.taoPerDay), other: true, r: null },
  ];
  // a tip label's width: the share (12 px), then the USD (11 px) after a gap
  const tipW = (it: (typeof items)[number]) => textWidth(sharePct(it.share), 12) + (it.usd ? USD_GAP + textWidth(it.usd, 11) : 0);
  const VW = Math.max(58, 6 + Math.max(...items.map(tipW)) + 4);
  const H = items.length * rowH + OG + 4;
  const max = Math.max(...items.map((it) => it.share), 1e-12);
  const x0 = LW;
  const len = (v: number) => (v / max) * (W - LW - VW);
  const snW = Math.max(...input.rows.map((r) => textWidth(`SN${r.netuid}`, 11)), 0);
  const nodes: SvgNode[] = [];
  const hits: Hit[] = [];
  items.forEach((it, i) => {
    const top = i * rowH + (it.other ? OG : 0);
    const by = inline ? top + rowH / 2 : top + 22 + barT / 2;
    const ly = inline ? top + rowH / 2 + 4 : top + 14;
    const lx = inline ? 0 : 10;
    const nameX = it.other ? lx : lx + snW + 6;
    const room = inline ? LW - 12 - nameX : W - nameX - 4;
    if (!it.other) nodes.push({ t: "text", x: lx, y: ly, s: it.sn, c: "t-tick", k: it.key });
    nodes.push({ t: "text", x: nameX, y: ly, s: fitText(it.name, room, 13, "body"), c: "t-name", k: it.key });
    const L = Math.max(2, len(it.share));
    nodes.push({ t: "path", d: barPath(x0, by, L, barT, 1), c: it.other ? "m-other" : "m-cat1", k: it.key });
    const shareText = sharePct(it.share);
    nodes.push({ t: "text", x: r1(x0 + L + 6), y: r1(by + 4), s: shareText, c: "t-lab", k: it.key });
    if (it.usd) nodes.push({ t: "text", x: r1(x0 + L + 6 + textWidth(shareText, 12) + USD_GAP), y: r1(by + 4), s: it.usd, c: "t-tick", k: it.key });
    const usdRow = it.usd ? [{ a: it.usd, b: "a day in USD" }] : [];
    const tip = it.other
      ? {
          value: sharePct(it.share),
          name: it.name,
          rows: [
            { key: "other" as const, a: `${num(input.other.taoPerDay, 1)} TAO`, b: "a day, together" },
            ...usdRow,
            { a: String(input.other.zero), b: "of them earn nothing now" },
          ],
        }
      : {
          value: sharePct(it.share),
          name: `${it.sn} ${it.name}`,
          rows: [
            { key: "cat1" as const, a: `${num(it.r!.taoPerDay, 1)} TAO`, b: "a day" },
            ...usdRow,
            { a: `${num(it.r!.poolTao)} TAO`, b: "in its pool" },
            { a: `${compact(it.r!.marketCapTao)} TAO`, b: "market cap" },
            ...(input.taoUsd && it.r!.marketCapTao !== null ? [{ a: compactUsd(it.r!.marketCapTao * input.taoUsd), b: "market cap in USD" }] : []),
          ],
        };
    // the card opens right of the printed share and USD, so the hovered bar and its numbers stay in view
    hits.push({ key: it.key, x: 0, y: top, w: W, h: rowH, cx: r1(Math.min(x0 + L + 8 + tipW(it), W - 40)), cy: r1(by), tip });
  });
  nodes.push({ t: "line", x1: x0 + 0.5, x2: x0 + 0.5, y1: 0, y2: H - 2, c: "viz-axis" });
  return { w: W, h: H, nodes, hits, hitMode: "y" };
}
