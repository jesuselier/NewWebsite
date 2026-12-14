// Staking (Dec 14, 2026, PLAN 3.5): the stat tiles' values, the table, the info lines and "Daily emission by role", a
// horizontal bar per role in TAO a day (root's bar in the first categorical token, every other role neutral).
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out (lib/hub/viz/model.ts). No React, no DOM;
// run-time imports only from the hub's pure modules by .ts path.
import { num, share, signedPct, utcTime } from "../format.ts";
import { BLOCKS_PER_DAY, rootYield, type RootYield } from "../staking.ts";
import { barPath, fitText, r1, textWidth } from "../viz/marks.ts";
import type { BtRoles, BtRoot, BtStaking } from "../types";
import type { ChartModel, Hit, SvgNode } from "../viz/model";

/** The chart's unit line (over the bars). */
export const STAKING_UNIT = "τ a day, alpha at spot";
/** At this width and up the role names sit left of the bars; under it each name sits over its bar. */
export const STAKING_INLINE_W = 440;

export type RoleRow = { key: string; label: string; tao: number; share: number; root: boolean };

/**
 * The roles as rows, largest first: miners, the subnets' own stakers, owners, root stakers, gamma, burned alpha, and
 * recycled alpha only when there is any (it is 0 while the root gate is open and no subnet recycles). Root stays a row
 * at 0 while the gate is closed (its alpha is then recycled).
 */
export function roleRows(r: BtRoles): RoleRow[] {
  const rows: RoleRow[] = [
    { key: "miners", label: "Miners", tao: r.miners, share: 0, root: false },
    { key: "stakers", label: "Subnet stakers", tao: r.subnetStakers, share: 0, root: false },
    { key: "owners", label: "Owners", tao: r.owners, share: 0, root: false },
    { key: "root", label: "Root stakers", tao: r.root, share: 0, root: true },
    { key: "gamma", label: "Gamma", tao: r.gamma, share: 0, root: false },
    { key: "burned", label: "Burned alpha", tao: r.burned, share: 0, root: false },
    ...(r.recycled > 0 ? [{ key: "recycled", label: "Recycled alpha", tao: r.recycled, share: 0, root: false }] : []),
  ];
  for (const row of rows) row.share = r.total > 0 ? row.tao / r.total : 0;
  return rows.sort((a, b) => b.tao - a.tao || (a.root ? -1 : b.root ? 1 : 0));
}

/** "1,045.6 τ" */
export function taoDay(x: number): string {
  return `${num(x, 1)} τ`;
}

/** The panel's stat tiles, as text (null: n/a). The root yield split's second key names the take it is net of. */
export type StakingTiles = {
  gross: string | null;
  net: string | null;
  takeKey: string;
  afterInflation: string | null;
  afterTone: "up" | "down" | undefined;
  inflationSub: string;
  gate: string | null;
  gateSub: string | null;
  staked: string | null;
  stakedSub: string | null;
  half: string | null;
  halfSub: string | null;
};

export function stakingTiles(st: BtStaking, blockEmissionTao: number, root: BtRoot | null): StakingTiles & { y: RootYield } {
  const y = rootYield(st, blockEmissionTao);
  const staked = st.stakeTao === null || !(st.issuedTao > 0) ? null : st.stakeTao / st.issuedTao;
  return {
    y,
    gross: y.gross === null ? null : share(y.gross, 2),
    net: y.net === null ? null : share(y.net, 2),
    takeKey: st.maxTake === null ? "After take" : `${Math.round(st.maxTake * 100)}% take`,
    afterInflation: y.afterInflation === null ? null : signedPct(y.afterInflation, 2),
    afterTone: y.afterInflation === null || Number((Math.abs(y.afterInflation) * 100).toFixed(2)) === 0 ? undefined : y.afterInflation > 0 ? "up" : "down",
    inflationSub: `gross vs ${share(y.inflation, 2)}`,
    gate: st.gate ? (st.gate.open ? "Open" : "Closed") : null,
    gateSub: st.gate ? `EMA sum ${st.gate.sum.toFixed(3)}` : null,
    staked: staked === null ? null : share(staked, 2),
    stakedSub: st.stakeTao === null ? null : `${num(st.stakeTao)} τ`,
    // "3 of 64" over "validators on root": a short value that fits a third of a phone-width panel on one line
    half: root ? `${num(root.half)} of ${num(root.uids)}` : null,
    halfSub: root ? (root.uids === 1 ? "validator on root" : "validators on root") : null,
  };
}

/** The table view: every role with its TAO a day and share, then the total. */
export function stakingTable(r: BtRoles): string[][] {
  return [...roleRows(r).map((x) => [x.label, num(x.tao, 1), share(x.share, 1)]), ["Total", num(r.total, 1), "100.0%"]];
}

/**
 * "How to read this": the snapshot's block and time, root's TAO and weight, the take range, the root metagraph's counts
 * and concentration (with its own block), and what is minted against what the subnets emit a day at spot.
 */
export function stakingHow(st: BtStaking, block: number, asOf: number, blockEmissionTao: number, root: BtRoot | null): { term: string; text: string }[] {
  const items: { term: string; text: string }[] = [{ term: "Block", text: `${num(block)}, ${utcTime(asOf)}` }, { term: "Root τ", text: num(st.rootTao) }];
  if (st.taoWeight !== null) items.push({ term: "TaoWeight", text: String(Number(st.taoWeight.toFixed(4))) });
  if (st.minTake !== null && st.maxTake !== null) items.push({ term: "Take range", text: `${share(st.minTake)} to ${share(st.maxTake)}` });
  if (st.gate) items.push({ term: "Gate subnets", text: `${num(st.gate.subnets)} the chain emits to` });
  if (st.roles) items.push({ term: "Minted vs alpha", text: `${num(blockEmissionTao * BLOCKS_PER_DAY)} τ vs ${num(st.roles.total)} τ a day` });
  if (root) {
    items.push({ term: "Root UIDs", text: root.permits === null ? num(root.uids) : `${num(root.uids)}, ${num(root.permits)} with a validator permit` });
    items.push({ term: "Top 1, 5, 10", text: `${share(root.top1, 1)}, ${share(root.top5, 1)}, ${share(root.top10, 1)} of the ${num(root.uids)} UIDs' root stake` });
    items.push({ term: "Root read", text: `block ${num(root.block)}, hourly` });
  }
  return items;
}

/** The svg's hidden summary (its <desc>, never shown): who is paid most, and root's part. */
export function stakingAnswer(r: BtRoles): string {
  const rows = roleRows(r);
  const top = rows[0];
  const root = rows.find((x) => x.root)!;
  return `${top.label} are paid the most: ${taoDay(top.tao)} of ${taoDay(r.total)} a day; root stakers get ${taoDay(root.tao)} (${share(root.share, 1)}).`;
}

const TAIL_GAP = 4;

/**
 * The bars: one row per role, largest first. From STAKING_INLINE_W the names sit in a left column and each bar's value
 * and share at its end; under it each name sits over its bar. Root's bar is m-cat1, every other m-other.
 */
export function layoutStaking(r: BtRoles, width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const inline = W >= STAKING_INLINE_W;
  const rows = roleRows(r);
  const LW = inline ? Math.min(150, Math.round(W * 0.3)) : 0;
  const rowH = inline ? 30 : 42;
  const barT = 14;
  const lab = rows.map((x) => ({ x, v: taoDay(x.tao), s: share(x.share, 1) }));
  const VW = 6 + Math.max(...lab.map((l) => textWidth(l.v, 12) + TAIL_GAP + textWidth(l.s, 11))) + 4;
  const max = Math.max(...rows.map((x) => x.tao), 1e-12);
  const x0 = LW;
  const len = (v: number) => (v / max) * (W - LW - VW);
  const nodes: SvgNode[] = [];
  const hits: Hit[] = [];
  let bottom = 0;
  lab.forEach(({ x, v, s }, i) => {
    const top = i * rowH;
    const by = inline ? top + rowH / 2 : top + 22 + barT / 2;
    const ly = inline ? top + rowH / 2 + 4 : top + 14;
    nodes.push({ t: "text", x: 0, y: ly, s: fitText(x.label, inline ? LW - 12 : W - 4, 13, "body"), c: "t-name", k: x.key });
    const L = x.tao > 0 ? Math.max(2, len(x.tao)) : 0;
    if (L > 0) nodes.push({ t: "path", d: barPath(x0, by, L, barT, 1), c: x.root ? "m-cat1" : "m-other", k: x.key });
    const sx = x0 + L + 6;
    nodes.push({ t: "text", x: r1(sx), y: r1(by + 4), s: v, c: "t-lab", k: x.key });
    nodes.push({ t: "text", x: r1(sx + textWidth(v, 12) + TAIL_GAP), y: r1(by + 4), s: s, c: "t-tick", k: x.key });
    bottom = by + barT / 2;
    hits.push({
      key: x.key,
      x: 0,
      y: top,
      w: W,
      h: rowH,
      cx: r1(Math.min(sx + 2 + textWidth(v, 12) + TAIL_GAP + textWidth(s, 11), W - 40)),
      cy: r1(by),
      tip: {
        value: `${v} a day`,
        name: x.label,
        rows: [
          { key: x.root ? "cat1" : "other", a: s, b: "of the alpha emission" },
          { a: `${num(r.subnets)} subnets`, b: "the chain emits to" },
        ],
      },
    });
  });
  if (rows.length) nodes.push({ t: "line", x1: x0 + 0.5, x2: x0 + 0.5, y1: 0, y2: r1(bottom + 4), c: "viz-axis" });
  return { w: W, h: rows.length * rowH + 4, nodes, hits, hitMode: "y" };
}
