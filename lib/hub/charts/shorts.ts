// Subnet shorts (Dec 16, 2026): the panel's tiles, the table of open shorts, the per subnet table view and How to read
// this, from the cached read (lib/hub/shorts.ts BtShorts) and the snapshot's subnet names. Strings and tones only: the
// panel (app/(swarm)/swarm/hub/_components/ShortsPanel.tsx) and its table (charts/ShortsTable.tsx) render them.
// Every limit in How to read this is the read's own (ShortParamsStore, LendingParamsStore at the read's block); no
// figure from the launch announcement is written here.
// Pure: run-time imports from pure hub modules only, by .ts path.
import { compact, compactAmount, num, share, sig, signedAmount, utcClock, utcDay, utcTime } from "../format.ts";
import { BLOCK_MS, SHORTS_ROWS, estUtc, shortOwner, type BtShort, type BtShorts } from "../shorts.ts";

/** Subnet names by netuid, from the chain snapshot (a subnet without a name on chain is named SN<n> there). */
export type SubnetNames = ReadonlyMap<number, string>;

/** A subnet as the hub shows it: its name, then its number muted ("SayGM SN28"); no name: the number alone. */
export type NameSn = { name: string | null; sn: string };

export function nameSn(netuid: number, names: SubnetNames): NameSn {
  const sn = `SN${netuid}`;
  const n = names.get(netuid);
  return { name: n && n.trim() && n !== sn ? n : null, sn };
}

/** "kitani SN132", or "SN16" without a name (the table view's text cells). */
export function nameSnText(x: NameSn): string {
  return x.name ? `${x.name} ${x.sn}` : x.sn;
}

export type ShortsTile = {
  label: string;
  /** A shorter label for phones, 2 words at most. */
  short?: string;
  /** The value's text; `unit` follows it muted ("82.45" then "τ"). */
  value: string;
  unit?: string;
  /** For the Fullest cap tile: the subnet, name then muted number. */
  subnet?: NameSn;
  sub?: string;
  tone?: "up" | "down";
};

/** A signed TAO amount at two decimals that never reads 0 when it is not: "+1.39", "-0.05", "+<0.01", "0.00". */
export function signedTao(x: number): string {
  if (x === 0) return "0.00";
  const sign = x < 0 ? "-" : "+";
  const a = Math.abs(x);
  return a < 0.005 ? `${sign}<0.01` : `${sign}${num(a, 2)}`;
}

const toneOf = (x: number): "up" | "down" | undefined => (x > 0 ? "up" : x < 0 ? "down" : undefined);
const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
/** Spaces that may not break: a tile's sub on a phone wraps between its phrases ("12 subnets," over "9 holders"),
 * never inside one, and a τ stays with its number. */
const keep = (s: string) => s.replace(/ /g, "\u00a0");

/** A tile's τ amount: two decimals, none from 1,000 τ ("1,235"), so it keeps to one line in a phone's tile. */
export function taoTile(x: number): string {
  return num(x, x >= 1000 ? 0 : 2);
}

/** A cap's share used, one decimal, the same in the Fullest cap tile and the table view's Cap used; never "100.0%"
 * while the count is under the cap. */
export function capUsed(used: number): string {
  const s = share(used, 1);
  return used < 1 && s === "100.0%" ? "99.9%" : s;
}

/** The subnet whose shorts use the largest share of its cap, with that share (null: no subnet has a market). */
export function fullestCap(data: BtShorts): { netuid: number; used: number } | null {
  let best: { netuid: number; used: number } | null = null;
  for (const s of data.subnets) {
    if (!(s.capTao > 0)) continue;
    const used = s.countedTao / s.capTao;
    if (!best || used > best.used || (used === best.used && s.netuid < best.netuid)) best = { netuid: s.netuid, used };
  }
  return best;
}

/**
 * The panel's tiles, five at most: Open shorts (always; its sub the subnets and holders, or "Opening off"), Shorted
 * value and Collateral (always, "0 τ" with none), P&L if closed (only when every short was quoted and every quote
 * answered), Fullest cap (only with a short and a market). Never a value of n/a.
 */
export function shortsTiles(data: BtShorts, names: SubnetNames): ShortsTile[] {
  const n = data.total;
  const value = data.shorts.reduce((a, s) => a + s.valueTao, 0);
  const proceeds = data.shorts.reduce((a, s) => a + s.proceedsTao, 0);
  const collateral = data.shorts.reduce((a, s) => a + s.collateralTao, 0);
  const subnets = new Set(data.shorts.map((s) => s.netuid)).size;
  const holders = new Set(data.shorts.map((s) => s.owner)).size;
  const tiles: ShortsTile[] = [
    { label: "Open shorts", value: num(n), sub: !data.enabled ? "Opening off" : n ? `${keep(plural(subnets, "subnet", "subnets"))}, ${keep(plural(holders, "holder", "holders"))}` : undefined },
    { label: "Shorted value", value: n ? taoTile(value) : "0", unit: "τ", sub: n ? `Sold for ${keep(`${taoTile(proceeds)} τ`)}` : undefined },
    { label: "Collateral", value: n ? taoTile(collateral) : "0", unit: "τ" },
  ];
  if (n > 0 && data.quotedAll && data.shorts.every((s) => s.pnlTao !== null)) {
    const pnl = data.shorts.reduce((a, s) => a + (s.pnlTao as number), 0);
    tiles.push({ label: "P&L if closed", short: "P&L", value: signedTao(pnl), unit: "τ", tone: toneOf(pnl) });
  }
  const full = n > 0 ? fullestCap(data) : null;
  if (full) tiles.push({ label: "Fullest cap", value: nameSnText(nameSn(full.netuid, names)), subnet: nameSn(full.netuid, names), sub: `${capUsed(full.used)} of cap used` });
  return tiles;
}

/** "Dec 15 19:22", UTC (the table's Opened). */
function dayClock(ms: number): string {
  return `${utcDay(ms)} ${utcClock(ms).replace(" UTC", "")}`;
}

export type ShortRow = {
  key: string;
  subnet: NameSn;
  owner: string;
  value: string;
  pnl: { text: string; tone?: "up" | "down"; muted?: boolean };
  collateral: string;
  rate: string;
  entry: string;
  price: string;
  opened: string;
  ends: { text: string; overdue?: boolean };
};

/** Ends: the UTC day of the end window's first block; "Ending" inside the window; "Overdue" once the chain's close failed. */
function endsCell(s: BtShort, data: BtShorts): ShortRow["ends"] {
  if (s.overdue) return { text: "Overdue", overdue: true };
  const from = s.endsFrom ?? s.openedAt + data.params.durationBlocks;
  if (data.block >= from) return { text: "Ending" };
  return { text: utcDay(estUtc(from, data.block, data.ts)) };
}

/**
 * The table's rows: the SHORTS_ROWS largest shorts by value now (all of them were viewed and quoted, VIEW_MAX >=
 * SHORTS_ROWS, so no cell is empty): Subnet, Owner, Value, P&L (or "No quote" when the runtime refused the quote),
 * Collateral, Rate, Entry (proceeds over alpha), Price (the pool's spot), Opened, Ends.
 */
export function shortsRows(data: BtShorts, names: SubnetNames): ShortRow[] {
  const price = new Map(data.subnets.map((s) => [s.netuid, s.price]));
  return data.shorts.slice(0, SHORTS_ROWS).map((s) => {
    const spot = price.get(s.netuid) ?? (s.alpha > 0 ? s.valueTao / s.alpha : 0);
    return {
      key: `${s.netuid}-${s.owner}`,
      subnet: nameSn(s.netuid, names),
      owner: shortOwner(s.owner),
      value: compactAmount(s.valueTao),
      pnl: s.pnlTao === null ? { text: "No quote", muted: true } : { text: signedAmount(s.pnlTao), tone: toneOf(s.pnlTao) },
      collateral: compactAmount(s.collateralTao),
      rate: share((s.rateBps ?? 0) / 10_000, 1),
      entry: sig(s.alpha > 0 ? s.proceedsTao / s.alpha : 0, 4),
      price: sig(spot, 4),
      opened: dayClock(estUtc(s.openedAt, data.block, data.ts)),
      ends: endsCell(s, data),
    };
  });
}

/** The table view's columns. */
export const SUBNET_COLUMNS = [
  { label: "Subnet" },
  { label: "Shorts", numeric: true },
  { label: "Alpha shorted", numeric: true },
  { label: "Value τ", numeric: true },
  { label: "Pool τ", numeric: true },
  { label: "Cap used", numeric: true },
  { label: "Room τ", numeric: true },
  { label: "Rate", numeric: true },
];

/** The table view: one row per shorted subnet with a market, the fullest cap first. Text cells only. */
export function shortsSubnetRows(data: BtShorts, names: SubnetNames): string[][] {
  return data.subnets
    .map((s) => ({ s, used: s.capTao > 0 ? s.countedTao / s.capTao : 0 }))
    .sort((a, b) => b.used - a.used || a.s.netuid - b.s.netuid)
    .map(({ s, used }) => [
      nameSnText(nameSn(s.netuid, names)),
      num(s.shorts),
      compact(s.alpha),
      compactAmount(s.valueTao),
      compact(s.poolTao),
      capUsed(used),
      compactAmount(s.roomTao),
      share(s.baseRateBps / 10_000, 1),
    ]);
}

/** Basis points as a percent with no trailing zeros: 40,000 -> "400%", 150 -> "1.5%". */
function bpsPct(bps: number): string {
  return `${num(bps / 100, 2).replace(/\.?0+$/, "")}%`;
}

/** A TAO amount with no trailing zeros: 0.25 -> "0.25", 1 -> "1". */
function plainTao(x: number): string {
  return num(x, 9).replace(/\.?0+$/, "");
}

export type ShortsHowItem = { term: string; text: string };

/** How to read this: what each figure is, every limit from the read's own parameters, then the read's block and time. */
export function shortsHow(data: BtShorts): ShortsHowItem[] {
  const p = data.params;
  const days = Math.round((p.durationBlocks * BLOCK_MS) / 86_400_000);
  const funding =
    data.funding === "Lift"
      ? "Lift, the alpha and matching TAO taken out of the pool and put back at the close; nothing is minted"
      : "Mint, the alpha minted at the open and burned at the close";
  const items: ShortsHowItem[] = [
    {
      term: "Short",
      text: `Sells a subnet's alpha into its pool for TAO and buys the same alpha back to close, so it gains when the alpha's price falls. Funding now: ${funding}.`,
    },
    { term: "Value", text: "The alpha shorted at the pool's price now: the chain's own figure for the short's size." },
    {
      term: "P&L",
      text: "The chain's quote for closing now: proceeds, less the TAO to buy the alpha back (slippage and fee included), less interest owed. Interest charged earlier and the transaction fee are not in it.",
    },
    {
      term: "Collateral",
      text: `TAO the holder posted. At open, collateral plus the TAO from the sale had to be at least ${bpsPct(p.coverBps)} of the larger of that TAO and the alpha's worth at the higher of the pool's price and its slow average price. Interest is taken from the collateral. Cover is checked only at open, so there is no liquidation price; a short whose collateral runs out at a charge with interest still owed is closed as a default.`,
    },
    {
      term: "Rate",
      text: `Yearly interest: the subnet's short staker yield, which follows its root proportion, at least ${bpsPct(p.aprBps)}; higher in proportion when the alpha shorted, at its slow average price, is worth more than the collateral and the TAO from the sale together; at most ${bpsPct(p.rateCapBps)}, and ${bpsPct(p.rateCapBps)} once a short is overdue. Charged once in each ${num(p.chargeBlocks)}-block window.`,
    },
    {
      term: "Cap",
      text: `All shorts on one subnet may count up to ${bpsPct(p.shareBps)} of its pool's TAO; a lifted short counts its principal and the TAO lifted. Cap used is that count over the limit; Room is how much new short, in TAO, still fits.`,
    },
    {
      term: "Ends",
      text: `A short ends ${num(p.durationBlocks)} blocks (about ${plural(days, "day", "days")}) after it opens: the chain closes it at a random block in its end window, and Ends shows the window's first day. A close that fails marks it Overdue and is tried again.`,
    },
    { term: "Limits", text: `Minimum size ${plainTao(p.minNotionalTao)} τ of value. Opening is ${data.enabled ? "on" : "off"}.` },
    {
      term: "Entry and Price",
      text: "Entry is TAO received per alpha at open, after slippage (proceeds over alpha, our division). Price is the pool's alpha price now.",
    },
    { term: "Owner", text: "The coldkey that holds the short, its first and last 5 characters." },
    {
      term: "Times",
      text: `Read at block ${num(data.block)} (${utcTime(data.ts)}). Opened and Ends are UTC, estimated from block numbers at ${BLOCK_MS / 1000} s a block.`,
    },
  ];
  if (data.total > SHORTS_ROWS) items.push({ term: "Rows", text: `The ${num(SHORTS_ROWS)} largest of ${num(data.total)} shorts by value; the tiles count all ${num(data.total)}.` });
  return items;
}
