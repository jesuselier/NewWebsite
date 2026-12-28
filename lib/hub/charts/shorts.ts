// Subnet shorts (Dec 16, 2026): the panel's tiles, the table of open shorts, the Subnet limits footnote, the per subnet
// table view and How to read this, from the cached read (lib/hub/shorts.ts BtShorts) and the snapshot's subnet names.
// Strings and tones only: the panel (app/(swarm)/swarm/hub/_components/ShortsPanel.tsx) and its table
// (charts/ShortsTable.tsx) render them. Every limit in the footnote is the read's own (ShortParamsStore,
// LendingParamsStore at the read's block); no figure from the launch announcement is written here.
// Pure: run-time imports from pure hub modules only, by .ts path.
import { compact, compactAmount, compactUsd, num, share, sig, signedAmount, signedPct, usdAmount, usdPrice, utcClock, utcDay, utcTime } from "../format.ts";
import { BLOCK_MS, SHORTERS_TOP, SHORTS_ROWS, estUtc, shortOwner, topShorters, type BtShort, type BtShorts } from "../shorts.ts";
import type { WalletView } from "../shorters.ts";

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
  /** The owner's place among the SHORTERS_TOP largest shorters (topShorters): its owner opens the wallet's breakdown. */
  w?: number;
  /** With `w`: the row's netuid, which with the wallet names the row across the hub's refresh (its place does not). */
  n?: number;
  value: string;
  pnl: { text: string; tone?: "up" | "down"; muted?: boolean };
  collateral: string;
  rate: string;
  entry: string;
  price: string;
  opened: string;
  ends: { text: string; overdue?: boolean };
};

/** A short runs a year, so the day it ends is never read without its year: "Dec 27, 2027". */
const endDay = (ms: number): string => `${utcDay(ms)}, ${new Date(ms).getUTCFullYear()}`;

/** Ends: the UTC day of the end window's first block; "Ending" inside the window; "Overdue" once the chain's close failed. */
function endsCell(s: BtShort, data: BtShorts): ShortRow["ends"] {
  if (s.overdue) return { text: "Overdue", overdue: true };
  const from = s.endsFrom ?? s.openedAt + data.params.durationBlocks;
  if (data.block >= from) return { text: "Ending" };
  return { text: endDay(estUtc(from, data.block, data.ts)) };
}

/** The rows that show before the table's button is pressed (Dec 21, 2026); the rest wait behind it (charts/ShortsFold.tsx). */
export const SHORTS_FIRST = 8;

/** The button's words: "Show all 14"; "Show top 25" when more shorts are open than the table lists. */
export function shortsMoreWords(rows: number, total: number): string {
  return total > rows ? `Show top ${num(rows)}` : `Show all ${num(rows)}`;
}

/**
 * The table's rows: the SHORTS_ROWS largest shorts by value now (all of them were viewed and quoted, VIEW_MAX >=
 * SHORTS_ROWS, so no cell is empty): Subnet, Owner, Value, P&L (or "No quote" when the runtime refused the quote),
 * Collateral, Rate, Entry (proceeds over alpha), Price (the pool's spot), Opened, Ends. A row of one of the
 * SHORTERS_TOP largest shorters carries its place among them (w): its owner opens that wallet's breakdown.
 */
export function shortsRows(data: BtShorts, names: SubnetNames): ShortRow[] {
  const price = new Map(data.subnets.map((s) => [s.netuid, s.price]));
  const top = new Map(topShorters(data, SHORTERS_TOP).map((t, i) => [t.owner, i] as const));
  return data.shorts.slice(0, SHORTS_ROWS).map((s) => {
    const spot = price.get(s.netuid) ?? (s.alpha > 0 ? s.valueTao / s.alpha : 0);
    const w = top.get(s.owner);
    return {
      key: `${s.netuid}-${s.owner}`,
      subnet: nameSn(s.netuid, names),
      owner: shortOwner(s.owner),
      ...(w === undefined ? {} : { w, n: s.netuid }),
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

/** A span of blocks in whole days at BLOCK_MS a block, rounded, at least 1: 50,400 -> 7. */
function dayCount(blocks: number): number {
  return Math.max(1, Math.round((blocks * BLOCK_MS) / 86_400_000));
}

/** A span of blocks in days at BLOCK_MS a block, rounded: 50,400 -> "7 days". */
function blockDays(blocks: number): string {
  return plural(dayCount(blocks), "day", "days");
}

/** A span of blocks in hours at BLOCK_MS a block, one decimal at most: 1,800 -> "6 hours", 150 -> "0.5 hours". */
function blockHours(blocks: number): string {
  const h = Math.round((blocks * BLOCK_MS) / 360_000) / 10;
  return `${num(h, Number.isInteger(h) ? 0 : 1)} ${h === 1 ? "hour" : "hours"}`;
}

/**
 * The longest end window, one day: subtensor v507 pallets/lending/src/schedule.rs `END_WINDOW_BLOCKS` ("Its end window
 * starts at `opened_at + duration` and runs for at most END_WINDOW_BLOCKS, one day ... So the window of a position is
 * its day 8"). A runtime constant, not a stored parameter, so the read has no field for it; every viewed short's own
 * `ends_from` and `ends_by` (the chain's PositionView) bear it out, `ends_by - ends_from` under it (tests 9 and 14).
 */
export const END_WINDOW_BLOCKS = 7_200;

/** How long a short can run, in days: from the end window's first block to its last ("7 to 8 days"). */
function lengthDays(durationBlocks: number): string {
  const lo = dayCount(durationBlocks);
  const hi = dayCount(durationBlocks + END_WINDOW_BLOCKS);
  return hi > lo ? `${num(lo)} to ${num(hi)} days` : `about ${blockDays(durationBlocks)}`;
}

/** A footnote item: its term, the number it leads with (in ink), then the rule in plain words (muted). */
export type ShortsLimitItem = { term: string; lead: string; text: string };

export type ShortsLimits = {
  /** The closed line: its label, then its phrases ("1% of pool TAO,"), each kept whole where the line wraps. */
  label: string;
  facts: string[];
  /** The open list, a term, then its number, then the rule in plain words, every number from the read. */
  items: ShortsLimitItem[];
};

/** A footnote item as one line of text, as a reader hears it: "Cap: 1% of pool TAO per subnet. All of ...". */
export function limitText(it: ShortsLimitItem): string {
  return `${it.lead} ${it.text}`;
}

/**
 * Subnet limits (Dec 16, 2026, Jesus: "can u have a little footnote on the shorting panel I can click and it explains
 * the subnet limits etc."): the footnote under the table. Closed, one line of the live limits; open, the rules on
 * shorting, each led by its number from the read's own parameters (ShortParamsStore, LendingParamsStore) and, for the
 * fullest subnet, its pool, cap, count and room from the same read (the Fullest cap tile's subnet, in the table view's
 * figures). Every rule as subtensor v507 has it (pallets/lending): the cap is checked only at an open, `within_share`
 * in `fund_and_check` (refused with ShortInterestCapExceeded, the whole open rolled back, never partly filled), so a
 * pool that shrinks later can leave a subnet over its cap; the room is market_v2 `cap_room` (views.rs
 * `short_cap_room`: the largest protected principal one more short can add), and the minimum `floor(q x start-of-block
 * spot) >= min_notional` (BelowMinNotional) runs before the cap check, so room under the minimum fits no new short; one
 * short per coldkey and subnet (`Positions::contains_key` refuses PositionExists; no call adds to a short, and a close
 * buys back all of it); the cover is `short_cover` (math.rs), checked only at open; a default only at a scheduled
 * charge that leaves no collateral with interest due (interest.rs `charge_due`); the end window from `opened_at +
 * duration` for at most END_WINDOW_BLOCKS, a random block in it (schedule.rs, expiry.rs), an overdue short retried at
 * each charge; the rate is `min(cap, base x max(1, q x slow / (C + P)))` with `base = min(max(apr, y_short), cap)` and
 * `y_short` from the subnet's root proportion (math.rs, types.rs, staking/lending.rs). Zero shorts: every rule, no
 * worked example. How to read this keeps only what each figure means.
 */
export function shortsLimits(data: BtShorts, names: SubnetNames): ShortsLimits {
  const p = data.params;
  const share = bpsPct(p.shareBps);
  const rateCap = bpsPct(p.rateCapBps);
  const cover = bpsPct(p.coverBps);
  const min = `${plainTao(p.minNotionalTao)} τ`;
  // in the open list a τ stays with its number where a line wraps (the closed line keeps each phrase whole)
  const tau = (x: string) => `${x}\u00a0τ`;
  const minNb = tau(plainTao(p.minNotionalTao));
  const length = lengthDays(p.durationBlocks);
  const lift = data.funding === "Lift";
  const items: ShortsLimitItem[] = [
    {
      term: "Cap",
      lead: `${share} of pool TAO per subnet.`,
      text: `For all of a subnet's shorts together, checked at each open: an open that would pass it is refused, never partly filled. ${
        lift ? "A short counts its principal plus the TAO lifted with it, about twice its size." : "A minted short counts its principal; a lifted one counts that plus the TAO lifted with it."
      }`,
    },
  ];
  const full = data.total > 0 ? fullestCap(data) : null;
  const s = full ? data.subnets.find((x) => x.netuid === full.netuid) : undefined;
  if (full && s) {
    const shown = compactAmount(s.roomTao);
    const room = shown.startsWith("<") ? `less than ${shown.slice(1)}` : `about ${shown}`;
    // a lifted short counts about twice its size, so the room (in principal) is about half what is left of the cap
    const leaves = lift ? "As a new short counts about twice its size, that leaves" : "That leaves";
    const tail = !(s.roomTao > 0)
      ? "No new short fits there now."
      : s.roomTao < p.minNotionalTao
        ? `${leaves} room for ${tau(room)}: under the ${minNb} minimum, so no new short fits there now.`
        : `${leaves} room for a new short of ${tau(room)}.`;
    items.push({
      term: "Fullest cap",
      lead: `${nameSnText(nameSn(s.netuid, names))}, ${capUsed(full.used)} of cap used.`,
      text: `Pool ${tau(compact(s.poolTao))}, cap ${tau(compactAmount(s.capTao))}, its shorts count ${tau(compactAmount(s.countedTao))}. ${tail}`,
    });
  }
  items.push(
    { term: "Minimum", lead: `${minNb}.`, text: "The alpha shorted must be worth at least that at open, at the pool's price at the start of the block." },
    {
      term: "Per holder",
      lead: "One short on each subnet.",
      text: "A second open there is refused until the first one ends, and a short is closed whole, never in part.",
    },
    {
      term: "Collateral",
      lead: `${cover} at open, and only at open.`,
      text: `Collateral plus the TAO from the sale must be at least ${cover} of the larger of that TAO and the alpha's worth at the higher of the pool's price and its slow average price. No liquidation price. Interest comes out of the collateral; if that runs out at a charge with interest still owed, the short is closed as a default.`,
    },
    {
      term: "Length",
      lead: `${length.replace(/^about /, "About ")}.`,
      text: `The chain closes a short at a random block in its end window, which starts ${num(p.durationBlocks)} blocks (about ${blockDays(p.durationBlocks)}) after it opens and lasts up to ${
        dayCount(END_WINDOW_BLOCKS) === 1 ? "a day" : blockDays(END_WINDOW_BLOCKS)
      }; the holder can close it sooner. If that close fails, the short is Overdue and the close is retried at each charge.`,
    },
    {
      term: "Interest",
      lead: `${bpsPct(p.aprBps)} to ${rateCap} a year.`,
      text: `Each subnet's base rate follows its root proportion, within that range. A short pays more, in proportion, when the alpha it shorted, at its slow average price, is worth more than its collateral plus the TAO from the sale; overdue, it pays ${rateCap}. Charged once in each ${num(p.chargeBlocks)}-block window, about ${blockHours(p.chargeBlocks)} at ${BLOCK_MS / 1000} s blocks.`,
    },
    data.enabled
      ? { term: "Shorting", lead: "On.", text: "A short can open on any trading subnet except root, and not on one being dissolved." }
      : { term: "Shorting", lead: "Off.", text: "No new short can open; open shorts can still be closed, and end as above." },
  );
  return { label: "Subnet limits", facts: [`${share} of pool TAO`, `${min} minimum`, length], items };
}

/** Who opens a wallet's breakdown: "The 10 holders with the most open short value open" (fewer while fewer hold shorts). */
function ownerOpens(n: number): string {
  if (n === 1) return "The holder opens";
  return `The ${num(n || SHORTERS_TOP)} holders with the most open short value open`;
}

/** How to read this: what each figure is (the rules are under Subnet limits), then the read's block and time. */
export function shortsHow(data: BtShorts): ShortsHowItem[] {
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
    { term: "Collateral", text: "TAO the holder posted, less the interest charged from it so far." },
    { term: "Rate", text: "The yearly rate the chain charges the short now; in the table view, the subnet's base rate." },
    { term: "Cap used and Room", text: "Cap used is what a subnet's shorts count, over its cap. Room is how much new short, in TAO, still fits." },
    { term: "Ends", text: "The UTC day the short's end window opens; Ending inside the window; Overdue once the chain's close has failed." },
    { term: "Limits", text: "See Subnet limits, just above this list." },
    {
      term: "Entry and Price",
      text: "Entry is TAO received per alpha at open, after slippage (proceeds over alpha, our division). Price is the pool's alpha price now.",
    },
    {
      term: "Owner",
      text: `The coldkey that holds the short, its first and last 5 characters. ${ownerOpens(topShorters(data, SHORTERS_TOP).length)} a breakdown of their wallet: what it holds now and how its value changed over 30 days.`,
    },
    {
      term: "Times",
      text: `Read at block ${num(data.block)} (${utcTime(data.ts)}). Opened and Ends are UTC, estimated from block numbers at ${BLOCK_MS / 1000} s a block.`,
    },
  ];
  if (data.total > SHORTS_ROWS) items.push({ term: "Rows", text: `The ${num(SHORTS_ROWS)} largest of ${num(data.total)} shorts by value; the tiles count all ${num(data.total)}.` });
  return items;
}

// ---------- A shorter's wallet (Dec 16, 2026): the breakdown the 10 largest shorters' owners open
// (charts/ShortWalletDetail.tsx), formatted from the route's answer (lib/hub/shorters.ts walletView). Strings only, so
// the tests check exactly what the detail prints.

/** Rows a holdings table shows before its Show all button; the open shorts table's. */
export const WALLET_FOLD = 8;
export const WALLET_SHORTS_FOLD = 5;

/**
 * A TAO amount in a wallet table: 2 decimals, none from 1,000 (rounded first, so 999.995 reads "1,000"); a positive
 * amount under 0.005 reads "<0.01", and a value that is 0 but for float noise (-1e-12) reads "0".
 */
export function walletTao(x: number): string {
  if (x > 0 && x < 0.005) return "<0.01";
  if (Math.abs(x) < 0.005) return "0";
  const r = Math.round(x * 100) / 100;
  return num(r, Math.abs(r) >= 1000 ? 0 : 2);
}

/** A signed TAO change in a wallet table: "+2,459", "-863.64", "+<0.01", "0.00". */
export function walletSigned(x: number): string {
  if (x === 0) return "0.00";
  const a = Math.abs(x);
  return `${x < 0 ? "-" : "+"}${a < 0.005 ? "<0.01" : walletTao(a)}`;
}

/** A share of value now, one decimal; above 0 but under 0.05% reads "<0.1%". */
export function walletShare(x: number): string {
  return x > 0 && x < 0.0005 ? "<0.1%" : share(x, 1);
}

const alphaText = (x: number) => (x === 0 ? "0" : compact(x));

export type WalletTone = "up" | "down" | undefined;
export type WalletTile = {
  label: string;
  short?: string;
  /** The value's text; the τ unit follows it when `tau`. */
  value?: string;
  tau?: boolean;
  sub?: string;
  tone?: WalletTone;
  cols?: { key: string; value: string; sub?: string }[];
};

/** The day block's UTC day ("Nov 17"): the tiles' key, the switch's header and the 30D table's columns. */
export function walletDay(v: WalletView): string | null {
  return v.then ? utcDay(v.then.ts) : null;
}

const usdOf = (tao: number, usd: number | null) => (usd === null ? undefined : compactUsd(tao * usd));

/**
 * At most 5 tiles: Value then and now (a split tile, dollars at each block's own TAO price), Change 30D (signed, its
 * percent of value then), Price move, Amount change, Shorts P&L if closed (2 decimals, the open shorts counted). A
 * wallet that held nothing at the day block: Value, Change 30D "New" ("Empty on Nov 17") and Shorts P&L. Without the
 * 30D part: Value now and Shorts P&L.
 */
export function walletTiles(v: WalletView): WalletTile[] {
  const pnl: WalletTile = {
    label: "Shorts P&L if closed",
    short: "Shorts P&L",
    value: signedTao(v.shortsPnl),
    tau: true,
    tone: toneOf(v.shortsPnl),
    sub: `${num(v.shorts.length)} open`,
  };
  const day = walletDay(v);
  if (!day || v.totalThen === null || v.change === null || !v.then) {
    return [{ label: "Value", value: compact(v.totalNow), tau: true, sub: usdOf(v.totalNow, v.now.usd) }, pnl];
  }
  const value: WalletTile = {
    label: `Value on ${day} and now`,
    cols: [
      v.isNew ? { key: day, value: v.totalThen > 0 ? "<0.01" : "0" } : { key: day, value: compact(v.totalThen), sub: usdOf(v.totalThen, v.then.usd) },
      { key: "Now", value: compact(v.totalNow), sub: usdOf(v.totalNow, v.now.usd) },
    ],
  };
  if (v.isNew) return [value, { label: "Change 30D", value: "New", sub: v.totalThen > 0 ? `Under 0.01 τ on ${day}` : `Empty on ${day}` }, pnl];
  const tiles: WalletTile[] = [value, { label: "Change 30D", value: signedAmount(v.change), tau: true, tone: toneOf(v.change), sub: v.totalThen > 0 ? signedPct(v.change / v.totalThen, 1) : undefined }];
  if (v.priceMove !== null) tiles.push({ label: "Price move", value: signedAmount(v.priceMove), tau: true, tone: toneOf(v.priceMove) });
  if (v.amountChange !== null) tiles.push({ label: "Amount change", value: signedAmount(v.amountChange), tau: true, tone: toneOf(v.amountChange) });
  tiles.push(pnl);
  return tiles;
}

/** The composition of value now: Alpha (Root included), Free TAO, In shorts, each with its share as text. */
export type WalletPart = { label: "Alpha" | "Free TAO" | "In shorts"; share: number; text: string; token: string };
export function walletBar(v: WalletView): WalletPart[] {
  if (!(v.totalNow > 0)) return [];
  return [
    { label: "Alpha" as const, x: v.alphaNow, token: "--viz-cat-1" },
    { label: "Free TAO" as const, x: v.freeNow, token: "--viz-cat-5" },
    { label: "In shorts" as const, x: v.shortsNow, token: "--viz-cat-2" },
  ]
    .filter((p) => p.x > 0)
    .map((p) => ({ label: p.label, share: p.x / v.totalNow, text: walletShare(p.x / v.totalNow), token: p.token }));
}

export type WalletHolding = {
  key: string;
  /** A subnet (name then muted number), or a row's own words ("Free TAO", "In shorts", "3 under 0.01 τ"). */
  label: NameSn | string;
  dereg?: boolean;
  /** The phone's muted second line under the holding. */
  sub?: string;
  /** Muted words in the Alpha column (In shorts: "17 open"). */
  note?: string;
};

export type WalletNowRow = WalletHolding & { alpha: string; price: string; value: string; usd: string };
export type WalletNow = { rows: WalletNowRow[]; shares: string[]; total: { value: string; usd: string } };

const holdingLabel = (r: WalletView["rows"][number], names: SubnetNames): NameSn | string =>
  r.kind === "free" ? "Free TAO" : r.kind === "shorts" ? "In shorts" : r.netuid === 0 ? { name: "Root", sn: "SN0" } : r.dereg ? `SN${r.netuid}` : nameSn(r.netuid!, names);
const dustLabel = (n: number) => `${num(n)} under 0.01 τ`;

/**
 * Holdings now, by value: Free TAO, In shorts (what the open shorts return if closed), Root, each subnet's alpha summed
 * over hotkeys; the holdings under 0.01 τ are one row, counted in the total.
 */
export function walletNowRows(v: WalletView, names: SubnetNames): WalletNow {
  const usd = (x: number) => (v.now.usd === null ? "" : usdAmount(x * v.now.usd));
  const held = v.rows.filter((r) => r.now > 0);
  const dust = held.filter((r) => r.kind === "sn" && r.now < 0.01);
  const big = held.filter((r) => !dust.includes(r)).sort((a, b) => b.now - a.now);
  const rows: { now: number; row: WalletNowRow }[] = big.map((r) => {
    const label = holdingLabel(r, names);
    if (r.kind === "sn") {
      return { now: r.now, row: { key: `sn${r.netuid}`, label, sub: `${compact(r.aNow)} α`, alpha: compact(r.aNow), price: r.netuid === 0 ? "1" : sig(r.pNow ?? 0, 4), value: walletTao(r.now), usd: usd(r.now) } };
    }
    const note = r.kind === "shorts" ? `${num(v.shorts.length)} open` : undefined;
    return { now: r.now, row: { key: r.kind, label, sub: note, note, alpha: "", price: "", value: walletTao(r.now), usd: usd(r.now) } };
  });
  if (dust.length) {
    const t = dust.reduce((a, r) => a + r.now, 0);
    rows.push({ now: t, row: { key: "dust", label: dustLabel(dust.length), alpha: "", price: "", value: walletTao(t), usd: usd(t) } });
  }
  return {
    rows: rows.map((r) => r.row),
    shares: rows.map((r) => walletShare(v.totalNow > 0 ? r.now / v.totalNow : 0)),
    total: { value: walletTao(v.totalNow), usd: v.now.usd === null ? "" : compactUsd(v.totalNow * v.now.usd) },
  };
}

export type WalletSigned = { text: string; tone: WalletTone };
export type Wallet30Row = WalletHolding & { aThen: string; aNow: string; then: string; now: string; change: WalletSigned; pm: WalletSigned | null };
export type Wallet30 = { rows: Wallet30Row[]; total: { then: string; now: string; change: WalletSigned; pm: WalletSigned } };

const signed = (x: number): WalletSigned => ({ text: walletSigned(x), tone: toneOf(x) });

/**
 * Every holding at the day block or now, by the size of its change; Price move only where the alpha was held then on
 * the same subnet (empty for TAO, shorts, Root, a subnet not held then and a deregistered one). Holdings under 0.01 τ
 * at both blocks are one row, last.
 */
export function wallet30Rows(v: WalletView, names: SubnetNames): Wallet30 | null {
  if (!v.has30 || v.totalThen === null || v.change === null || v.priceMove === null) return null;
  const all = v.rows.filter((r) => r.then > 0 || r.now > 0 || r.kind === "free");
  const dust = all.filter((r) => r.kind === "sn" && r.then < 0.01 && r.now < 0.01);
  const rows = all
    .filter((r) => !dust.includes(r))
    .map((r) => ({ ch: r.now - r.then, r }))
    .sort((a, b) => Math.abs(b.ch) - Math.abs(a.ch))
    .map(({ ch, r }): Wallet30Row => ({
      key: r.kind === "sn" ? `sn${r.netuid}${r.dereg ? "d" : ""}` : r.kind,
      label: holdingLabel(r, names),
      dereg: r.dereg,
      sub: `${walletTao(r.then)} → ${walletTao(r.now)}`,
      aThen: r.kind === "sn" ? alphaText(r.aThen) : "",
      aNow: r.kind === "sn" ? alphaText(r.aNow) : "",
      then: walletTao(r.then),
      now: walletTao(r.now),
      change: signed(ch),
      pm: r.pm === null ? null : signed(r.pm),
    }));
  if (dust.length) {
    const t = dust.reduce((a, r) => a + r.then, 0);
    const n = dust.reduce((a, r) => a + r.now, 0);
    const pm = dust.some((r) => r.pm !== null) ? dust.reduce((a, r) => a + (r.pm ?? 0), 0) : null;
    rows.push({ key: "dust", label: dustLabel(dust.length), sub: `${walletTao(t)} → ${walletTao(n)}`, aThen: "", aNow: "", then: walletTao(t), now: walletTao(n), change: signed(n - t), pm: pm === null ? null : signed(pm) });
  }
  return { rows, total: { then: walletTao(v.totalThen), now: walletTao(v.totalNow), change: signed(v.change), pm: signed(v.priceMove) } };
}

export type WalletShortRow = { key: string; subnet: NameSn; value: string; pnl: { text: string; tone?: WalletTone; muted?: boolean }; collateral: string; rate: string; opened: string; ends: { text: string; overdue?: boolean } };
export type WalletShorts = { rows: WalletShortRow[]; total: { value: string; pnl: WalletSigned; collateral: string } };

/** The wallet's open shorts by value now: the panel's columns and words, amounts to 2 decimals; the Total row. */
export function walletShortRows(v: WalletView, names: SubnetNames): WalletShorts {
  const est = (block: number) => estUtc(block, v.now.block, v.now.ts);
  const rows = v.shorts.map((s): WalletShortRow => ({
    key: `${s.netuid}`,
    subnet: nameSn(s.netuid, names),
    value: num(s.value, 2),
    pnl: s.pnl === null ? { text: "No quote", muted: true } : { text: signedTao(s.pnl), tone: toneOf(s.pnl) },
    collateral: num(s.collateral, 2),
    rate: s.rateBps === null ? "" : share(s.rateBps / 10_000, 1),
    opened: dayClock(est(s.openedAt)),
    ends: s.overdue ? { text: "Overdue", overdue: true } : v.now.block >= s.endsFrom ? { text: "Ending" } : { text: endDay(est(s.endsFrom)) },
  }));
  const pnl = v.shorts.reduce((a, s) => a + (s.pnl ?? 0), 0);
  return {
    rows,
    total: { value: num(v.shorts.reduce((a, s) => a + s.value, 0), 2), pnl: { text: signedTao(pnl), tone: toneOf(pnl) }, collateral: num(v.shorts.reduce((a, s) => a + s.collateral, 0), 2) },
  };
}

/** The wallet's How to read this (closed under the detail): what each figure is, the two blocks and their TAO prices. */
export function walletHow(v: WalletView): ShortsHowItem[] {
  const nowAt = `block ${num(v.now.block)} (${utcTime(v.now.ts)})`;
  const usdLine =
    v.then && v.then.usd !== null && v.now.usd !== null
      ? ` Dollars at the chain's own TAO price at each block: ${usdPrice(v.then.usd)} then, ${usdPrice(v.now.usd)} now.`
      : v.now.usd !== null
        ? ` Dollars at the chain's own TAO price: ${usdPrice(v.now.usd)}.`
        : "";
  const items: ShortsHowItem[] = [
    {
      term: "Wallet",
      text: v.then
        ? `The coldkey in full. Read at ${nowAt} and at block ${num(v.then.block)} (${utcTime(v.then.ts)}), the day block 29 to 30 days back.`
        : `The coldkey in full. Read at ${nowAt}.`,
    },
    {
      term: "Value",
      text: `Free TAO, the TAO value of its alpha at each pool's price, and what its open shorts would return if closed. Beta basket and long positions are not counted.${usdLine}`,
    },
  ];
  if (v.then) {
    items.push(
      { term: "Change 30D", text: "Value now less value then. It is Price move plus Amount change plus Shorts P&L." },
      {
        term: "Price move",
        text: "What the change in each pool's price did to the alpha the wallet already held then: alpha then times the price change. Stake moved between hotkeys on one subnet is not a trade.",
      },
      {
        term: "Amount change",
        text: "Everything else: alpha bought, sold or moved, rewards earned, TAO sent or received, and TAO posted as collateral. Two snapshots cannot tell these apart, and alpha that changed is valued at today's price.",
      },
    );
  }
  items.push({
    term: "Shorts P&L",
    text: v.pnlSince
      ? "The P&L column of its open shorts added up, the chain's quote for closing them now, less the same quote at the day block for the shorts open then. Interest charged in between is not in it."
      : "The P&L column of its open shorts added up: the chain's quote for closing them now. Interest charged earlier is not in it.",
  });
  if (v.then) {
    items.push(
      { term: "Deregistered", text: "A subnet number that now belongs to a newer subnet: what the wallet held in the old one counts under Amount change." },
      { term: "New", text: "A wallet that held nothing then, or under 0.01 τ, shows New in place of a change." },
    );
  }
  items.push({ term: "Under 0.01 τ", text: "Holdings under 0.01 τ are one row, counted in the totals." });
  return items;
}
