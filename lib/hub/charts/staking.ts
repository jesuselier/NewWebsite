// Staking (Dec 14, 2026, PLAN 3.5): the stat tiles' values, the table, the info lines and "Daily emission by role", a
// horizontal bar per role in TAO a day (root's bar in the first categorical token, every other role neutral).
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out (lib/hub/viz/model.ts). No React, no DOM;
// run-time imports only from the hub's pure modules by .ts path.
import { num, share, signedPct, utcTime } from "../format.ts";
import { BLOCKS_PER_DAY, newSubnets, rootYield, windowBlocks, type RootYield } from "../staking.ts";
import { barPath, fitText, r1, textWidth } from "../viz/marks.ts";
import type { BtRegistration, BtRoles, BtRoot, BtStaking } from "../types";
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

/**
 * One stat tile as StatTiles.tsx takes it, plain data (no React here): `cols` makes a split tile, whose keys are its
 * visible label (`short` under a 300 px panel body).
 */
export type TileItem = {
  label: string;
  short?: string;
  value: string | null;
  tone?: "up" | "down";
  sub?: string;
  cols?: { key: string; short?: string; value: string | null }[];
};

/** The panel's stat tiles, as text (null: n/a). The root yield split's second key names the take it is net of. */
export type StakingTiles = {
  gross: string | null;
  net: string | null;
  /** The split's visible keys: "Root yield" (short "Root"), then the take ("18% take"). */
  grossKey: string;
  grossShort: string;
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
  /** The tiles in order. Hold half of root is left out (four tiles) when the hourly root read is missing, never n/a. */
  items: TileItem[];
};

/** A narrow no-break space (U+202F): keeps "1.15 > 1" on one line and narrow enough for a 320 px phone's tile. */
const NNBSP = "\u202f";

/**
 * The root gate's sub: the EMA sum against the 1 it must pass ("EMA 1.15 > 1", "EMA 0.98 < 1"). Two decimals, more
 * only while two would print 1.00, so the number always reads on the side of 1 the sign says. The sign is the sum's
 * own (open is above 1, gateOf); the How line has the sum at three decimals.
 */
export function gateSub(sum: number): string {
  let d = 2;
  while (d < 6 && Number(sum.toFixed(d)) === 1 && sum !== 1) d++;
  const sign = sum > 1 ? ">" : sum < 1 ? "<" : "=";
  return `EMA ${sum.toFixed(d)}${NNBSP}${sign}${NNBSP}1`;
}

export function stakingTiles(st: BtStaking, blockEmissionTao: number, root: BtRoot | null): StakingTiles & { y: RootYield } {
  const y = rootYield(st, blockEmissionTao);
  const staked = st.stakeTao === null || !(st.issuedTao > 0) ? null : st.stakeTao / st.issuedTao;
  const afterTone: "up" | "down" | undefined =
    y.afterInflation === null || Number((Math.abs(y.afterInflation) * 100).toFixed(2)) === 0 ? undefined : y.afterInflation > 0 ? "up" : "down";
  const t = {
    y,
    gross: y.gross === null ? null : share(y.gross, 2),
    net: y.net === null ? null : share(y.net, 2),
    grossKey: "Root yield",
    grossShort: "Root",
    takeKey: st.maxTake === null ? "After take" : `${Math.round(st.maxTake * 100)}% take`,
    afterInflation: y.afterInflation === null ? null : signedPct(y.afterInflation, 2),
    afterTone,
    inflationSub: `gross vs ${share(y.inflation, 2)}`,
    gate: st.gate ? (st.gate.open ? "Open" : "Closed") : null,
    gateSub: st.gate ? gateSub(st.gate.sum) : null,
    staked: staked === null ? null : share(staked, 2),
    stakedSub: st.stakeTao === null ? null : `${num(st.stakeTao)} τ`,
    // "3 of 64" over "root UIDs": the count is of root UIDs (48 of the 64 hold a validator permit), and both lines fit
    // a third of a 320 px phone's panel on one line each ("validators on root" took two, Dec 14, 2026 review)
    half: root ? `${num(root.half)} of ${num(root.uids)}` : null,
    halfSub: root ? (root.uids === 1 ? "root UID" : "root UIDs") : null,
  };
  const items: TileItem[] = [
    { label: "Root yield", value: null, sub: "a year, alpha at spot", cols: [{ key: t.grossKey, short: t.grossShort, value: t.gross }, { key: t.takeKey, value: t.net }] },
    { label: "After inflation", value: t.afterInflation, tone: t.afterTone, sub: t.inflationSub },
    { label: "Root gate", value: t.gate, sub: t.gateSub ?? undefined },
    { label: "Staked", value: t.staked, sub: t.stakedSub ?? undefined },
    ...(t.half === null ? [] : [{ label: "Hold half of root", short: "Hold half", value: t.half, sub: t.halfSub ?? undefined }]),
  ];
  return { ...t, items };
}

/** The table view: every role with its TAO a day and share, then the total. */
export function stakingTable(r: BtRoles): string[][] {
  return [...roleRows(r).map((x) => [x.label, num(x.tao, 1), share(x.share, 1)]), ["Total", num(r.total, 1), "100.0%"]];
}

/**
 * "How to read this": the snapshot's block and time, root's TAO and weight, the take range, the root metagraph's counts
 * and concentration (with its own block), what is minted against what the subnets emit a day at spot, and (Dec 14,
 * 2026, B3) the basket index's change over 30 days from the archive's day blocks.
 */
export function stakingHow(
  st: BtStaking,
  block: number,
  asOf: number,
  blockEmissionTao: number,
  root: BtRoot | null,
  /** The basket index's change since the first 30D day block (lib/hub/supply.ts basketChange), that block, and whether
   * its entry is in yet; null, or an entry with no basket index, leaves the line out. */
  basket30: { change: number | null; from: number; read: boolean } | null = null,
): { term: string; text: string }[] {
  const items: { term: string; text: string }[] = [{ term: "Block", text: `${num(block)}, ${utcTime(asOf)}` }, { term: "Root τ", text: num(st.rootTao) }];
  if (st.taoWeight !== null) items.push({ term: "TaoWeight", text: String(Number(st.taoWeight.toFixed(4))) });
  if (st.minTake !== null && st.maxTake !== null) items.push({ term: "Take range", text: `${share(st.minTake)} to ${share(st.maxTake)}` });
  if (st.gate) items.push({ term: "Gate subnets", text: `${num(st.gate.subnets)} the chain emits to, EMA sum ${st.gate.sum.toFixed(3)}` });
  if (st.roles) items.push({ term: "Minted vs alpha", text: `${num(blockEmissionTao * BLOCKS_PER_DAY)} τ vs ${num(st.roles.total)} τ a day` });
  // never n/a (fix round): the block not read yet is said so; a block read without a basket index leaves the line out
  if (basket30 && (basket30.change !== null || !basket30.read)) {
    const text = basket30.change !== null ? `${signedPct(basket30.change, 4)} since block ${num(basket30.from)}` : `block ${num(basket30.from)} not read yet`;
    items.push({ term: "Basket index 30D", text });
  }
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
/** Phones: a role's name over its bar starts this far right of the axis line (Emission share's labels do the same). */
export const NAME_INSET = 10;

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
    // on phones the name sits over its bar 10 px in, clear of the axis line at the bars' start (as Emission share)
    nodes.push({ t: "text", x: inline ? 0 : NAME_INSET, y: ly, s: fitText(x.label, inline ? LW - 12 : W - NAME_INSET - 4, 13, "body"), c: "t-name", k: x.key });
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

/** "71 h": the hours of a block count (12 s blocks), rounded to `decimals`. */
export function blockHours(blocks: number, decimals = 0): string {
  return `${num((blocks * 12) / 3600, decimals)} h`;
}

/**
 * The Deregistration watch's registration text (Dec 14, 2026): the Registration cost tile's value and its floor sub,
 * the "16 new in 30D" under Open slots, and the How lines (the next registration window, the cost's decay and its
 * interval, the floor, the last registration). `block` is the snapshot's block, `subnets` its subnets (their
 * registration blocks). The tile reads n/a without the chain's cost; a line whose numbers are unknown is left out.
 */
export function registrationText(
  reg: BtRegistration | null,
  block: number,
  subnets: { registeredAt: number }[],
): { cost: string | null; floorSub: string | undefined; freshSub: string; how: { term: string; text: string }[] } {
  const how: { term: string; text: string }[] = [];
  if (reg) {
    const wait = windowBlocks(reg, block);
    if (reg.nextWindowBlock !== null && wait !== null) {
      how.push({ term: "Next window", text: wait > 0 ? `${blockHours(wait, 1)}, block ${num(reg.nextWindowBlock)}` : `open since block ${num(reg.nextWindowBlock)}` });
    }
    if (reg.decayPerBlockTao !== null) how.push({ term: "Cost decay", text: `${num(reg.decayPerBlockTao, 4)} τ a block` });
    if (reg.decayIntervalBlocks !== null) how.push({ term: "Decay interval", text: `${num(reg.decayIntervalBlocks)} blocks` });
    if (reg.floorBlocks !== null && reg.minTao !== null) {
      how.push({
        term: "Floor",
        text: reg.floorBlocks === 0 ? `${num(reg.minTao)} τ, reached` : `${num(reg.minTao)} τ at block ${num(block + reg.floorBlocks)}, ${blockHours(reg.floorBlocks, 1)}`,
      });
    }
    if (reg.lastRegBlock !== null) how.push({ term: "Last registered", text: `block ${num(reg.lastRegBlock)}` });
  }
  const floorSub =
    reg && reg.minTao !== null && reg.floorBlocks !== null
      ? reg.floorBlocks === 0
        ? `at the ${num(reg.minTao)} τ floor`
        : `${num(reg.minTao)} τ floor in ${blockHours(reg.floorBlocks)}`
      : undefined;
  return { cost: reg ? `${num(reg.costTao, 2)} τ` : null, floorSub, freshSub: `${num(newSubnets(subnets, block))} new in 30D`, how };
}
