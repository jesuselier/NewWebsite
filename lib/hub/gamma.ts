// Gamma on Bittensor (joinswarm.ai/gamma, Dec 21, 2026; design-lab/landing/HUB-NOTES.md "Dec 21, 2026: Gamma page"):
// storage keys, decoding and the page's numbers, for the server, the seed script and the browser alike.
//
// Gamma is prepaid credit for one subnet's services, in US dollars: 1 gamma is $1 of the subnet's alpha, burned to make
// it. The chain keeps it in three SubtensorModule maps (runtime 601, checked against the chain's own metadata codecs):
//   GammaDeposits (netuid, hotkey) -> { coldkey, balance }       held at a hotkey, ready to spend
//   GammaBalances (netuid, coldkey) -> balance                   held by a coldkey at no hotkey
//   GammaSpent    (netuid, service, hotkey) -> gamma             all the hotkey has spent at the service so far
// Gamma is made only by burning alpha (mint_gamma with TAO, mint_gamma_with_stake with staked alpha, or a subnet's
// gamma share, which spends part of its own emissions on another subnet's gamma) and leaves only by being spent, so
//   bought so far = deposits + balances + spent
// needs no event log, and the difference between two days' first blocks is what was bought that day.
//
// It holds since the runtime upgrade of Nov 20, 2026 (GAMMA_SINCE). Before it the chain kept no GammaSpent at all, and
// a deposit had a second account before its balance (spec 492): gamma bought and spent by then is on no record that can
// be read at a block, so the page counts from that day and says so.
//
// Pure: no I/O and no run-time imports but the burns page's helpers (the tests load it with Node's type stripping).
import { datesBetween, dayLabel, midnightOf, utcDate } from "./burns.ts";

const PALLET = "0x658faa385070e074c85bf6b568cf0555";
/** The three maps' prefixes: twox128("SubtensorModule") ++ twox128(item). */
export const GAMMA_MAPS = {
  deposits: `${PALLET}f7fe2bf2b19494ed43d9fc0fe2283c37`,
  balances: `${PALLET}42c19b3684acde3391c5cce19fae98e3`,
  spent: `${PALLET}958e86927966026dd71e9509d19ea6ce`,
} as const;
type GammaMap = keyof typeof GAMMA_MAPS;

/** Key bytes after the prefix: netuid (Identity u16), then each account as Blake2_128Concat (16 + 32). */
const TAIL_BYTES: Record<GammaMap, number> = { deposits: 50, balances: 50, spent: 98 };
/** Where a value's u64 little endian balance starts (a deposit's coldkey is before it; a spend cap can follow it). */
const BALANCE_AT: Record<GammaMap, number> = { deposits: 32, balances: 0, spent: 0 };
/** A value's whole length in bytes: a u64, or a deposit without and with its spend cap. Any other is another layout. */
const VALUE_BYTES: Record<GammaMap, readonly number[]> = { deposits: [41, 65], balances: [8], spent: [8] };

/** The UTC day the chain began recording spent gamma: the count's first day. */
export const GAMMA_SINCE = "2026-11-20";

/** Raw gamma units in one gamma (one US dollar), and in one stored mill (a thousandth of a dollar). */
export const GAMMA_UNITS = 1_000_000_000;
const MILL_UNITS = BigInt(1_000_000);

export const GAMMA_PAGE = 1000;

/** One subnet's totals, in mills (thousandths of a gamma, so of a dollar): held now, spent so far; the keys that spent. */
export type GammaRow = readonly [netuid: number, heldMills: number, spentMills: number, users: number];
/** One reading of all gamma at a block. */
export type GammaTotals = { rows: GammaRow[]; users: number };
/** A UTC day's first block and the totals there (hub-gamma-day-v1 and the committed seed). */
export type GammaDay = { date: string; block: number; ts: number; rows: GammaRow[] };

/** The same at the newest block read (hub-gamma-head-v1). */
export type GammaHead = GammaTotals & { block: number; ts: number };
/** A subnet's name and its logo's version, by netuid (hub-gamma-names-v1). */
export type GammaNames = Record<number, readonly [name: string, logoV: string]>;

type Batch = { batch: (calls: [string, unknown[]][]) => Promise<unknown[]> };

export class GammaData extends Error {
  constructor(message: string) {
    super(`gamma: ${message}`);
    this.name = "GammaData";
  }
}

function u64At(hex: string, byte: number, what: string): bigint {
  const h = hex.slice(2 + byte * 2, 2 + byte * 2 + 16);
  if (!/^0x([0-9a-f]{2})+$/i.test(hex) || h.length !== 16) throw new GammaData(`${what} did not decode`);
  let v = BigInt(0);
  for (let i = 14; i >= 0; i -= 2) v = (v << BigInt(8)) | BigInt(parseInt(h.slice(i, i + 2), 16));
  return v;
}

/** One entry's netuid, amount and (for a spend) the hotkey's bytes; throws on a key or value of another shape. */
export function gammaEntry(map: GammaMap, key: string, value: string): { netuid: number; amount: bigint; hotkey: string | null } {
  const prefix = GAMMA_MAPS[map];
  const k = key.toLowerCase();
  if (!k.startsWith(prefix) || k.length !== prefix.length + TAIL_BYTES[map] * 2) throw new GammaData(`a ${map} key has another shape`);
  if (!VALUE_BYTES[map].includes(value.length / 2 - 1)) throw new GammaData(`a ${map} value has another shape`);
  const tail = k.slice(prefix.length);
  const netuid = parseInt(tail.slice(0, 2), 16) | (parseInt(tail.slice(2, 4), 16) << 8);
  return { netuid, amount: u64At(value, BALANCE_AT[map], `a ${map} value`), hotkey: map === "spent" ? tail.slice(-64) : null };
}

/** The totals by subnet, largest bought first, from every entry of the three maps. */
export function gammaTotals(entries: readonly { map: GammaMap; key: string; value: string }[]): GammaTotals {
  const by = new Map<number, { held: bigint; spent: bigint; keys: Set<string> }>();
  const all = new Set<string>();
  for (const e of entries) {
    const { netuid, amount, hotkey } = gammaEntry(e.map, e.key, e.value);
    let r = by.get(netuid);
    if (!r) by.set(netuid, (r = { held: BigInt(0), spent: BigInt(0), keys: new Set() }));
    if (hotkey === null) r.held += amount;
    else {
      r.spent += amount;
      if (amount > BigInt(0)) {
        r.keys.add(hotkey);
        all.add(hotkey);
      }
    }
  }
  // held and spent add up to what was bought, rounded once: rounded apart, a spend alone could move their sum by a mill
  // and look like a purchase (seen Dec 22, 2026, block 9,774,555)
  const rows = [...by].map(([n, r]): GammaRow => [n, Number((r.held + r.spent) / MILL_UNITS) - Number(r.spent / MILL_UNITS), Number(r.spent / MILL_UNITS), r.keys.size]);
  return { rows: rows.sort((a, b) => b[1] + b[2] - a[1] - a[2] || a[0] - b[0]), users: all.size };
}

/**
 * Every gamma entry at a block, read by `rpc` pinned to `hash`: the three maps' keys, then their values. Two POSTs
 * while each map has under GAMMA_PAGE keys, one more for each further page. Throws when a key has no value or another
 * shape, so nothing partial is ever kept.
 */
export async function readGamma(rpc: Batch, hash: string): Promise<GammaTotals> {
  const maps = Object.keys(GAMMA_MAPS) as GammaMap[];
  const keys: { map: GammaMap; key: string }[] = [];
  let ask = maps.map((map) => ({ map, from: null as string | null }));
  while (ask.length) {
    const pages = await rpc.batch(ask.map(({ map, from }) => ["state_getKeysPaged", [GAMMA_MAPS[map], GAMMA_PAGE, from, hash]]));
    const next: typeof ask = [];
    pages.forEach((page, i) => {
      if (!Array.isArray(page) || page.some((k) => typeof k !== "string")) throw new GammaData("state_getKeysPaged gave no list");
      for (const key of page as string[]) keys.push({ map: ask[i].map, key });
      if (page.length === GAMMA_PAGE) next.push({ map: ask[i].map, from: page[page.length - 1] as string });
    });
    ask = next;
  }
  if (!keys.length) return { rows: [], users: 0 };
  const chunks: string[][] = [];
  for (let i = 0; i < keys.length; i += GAMMA_PAGE) chunks.push(keys.slice(i, i + GAMMA_PAGE).map((k) => k.key));
  const sets = await rpc.batch(chunks.map((c) => ["state_queryStorageAt", [c, hash]]));
  const values = new Map<string, string>();
  for (const s of sets) {
    const changes = (s as { changes?: [string, string | null][] }[] | null)?.[0]?.changes;
    if (!Array.isArray(changes)) throw new GammaData("state_queryStorageAt gave no changes");
    for (const [k, v] of changes) if (typeof v === "string") values.set(k.toLowerCase(), v);
  }
  return gammaTotals(
    keys.map(({ map, key }) => {
      const value = values.get(key.toLowerCase());
      if (value === undefined) throw new GammaData(`a ${map} key has no value`);
      return { map, key, value };
    }),
  );
}

// ---------- the time of any block, from its body (every node keeps these, so finding a day's first block costs the archive nothing)

/** The block's Timestamp.set time in ms from chain_getBlock's answer; null when the block is not there. */
export function blockTime(answer: unknown): number | null {
  const ex = (answer as { block?: { extrinsics?: unknown } } | null)?.block?.extrinsics;
  if (!Array.isArray(ex)) return null;
  for (const x of ex) {
    // a 10-byte bare extrinsic: version, pallet 2, call 0, then the time as a 6-byte SCALE compact
    const m = typeof x === "string" ? /^0x280[45]02000b([0-9a-f]{12})$/i.exec(x) : null;
    if (m) return parseInt(m[1].match(/../g)!.reverse().join(""), 16);
  }
  return null;
}

// ---------- the page's numbers

export const dollars = (mills: number): number => mills / 1000;
const sum = (rows: readonly GammaRow[], f: (r: GammaRow) => number): number => rows.reduce((a, r) => a + f(r), 0);
export const boughtOf = (rows: readonly GammaRow[]): number => sum(rows, (r) => r[1] + r[2]);
export const spentOf = (rows: readonly GammaRow[]): number => sum(rows, (r) => r[2]);

/**
 * What was bought and spent between two readings, by subnet, in mills. A subnet that left the chain takes its gamma
 * entries with it, so a total that fell counts as nothing bought, never as a negative.
 */
export function gammaBetween(from: readonly GammaRow[], to: readonly GammaRow[]): Map<number, { bought: number; spent: number }> {
  const was = new Map(from.map((r) => [r[0], r]));
  const out = new Map<number, { bought: number; spent: number }>();
  for (const r of to) {
    const p = was.get(r[0]);
    out.set(r[0], { bought: Math.max(0, r[1] + r[2] - (p ? p[1] + p[2] : 0)), spent: Math.max(0, r[2] - (p ? p[2] : 0)) });
  }
  return out;
}

/**
 * One bar of the chart: a UTC day (or several, when a day's reading is missing), in mills; `open` for today so far;
 * `top` the subnet most was bought on, null when nothing was.
 */
export type GammaBar = { from: string; to: string; label: string; bought: number; spent: number; days: number; open: boolean; top: readonly [netuid: number, bought: number] | null };

/** The chart's bars: each day from its first block to the next day's, then today from its first block to the head. */
export function gammaBars(days: readonly GammaDay[], head: Pick<GammaHead, "ts" | "rows">): GammaBar[] {
  const sorted = [...days].filter((d) => d.ts < head.ts).sort((a, b) => a.ts - b.ts);
  return sorted.map((d, i) => {
    const next = sorted[i + 1];
    const end = next ? next.date : utcDate(head.ts);
    const span = next ? Math.round((midnightOf(next.date) - midnightOf(d.date)) / 86_400_000) : datesBetween(d.date, end).length;
    let bought = 0;
    let spent = 0;
    let top: GammaBar["top"] = null;
    for (const [n, v] of gammaBetween(d.rows, next ? next.rows : head.rows)) {
      bought += v.bought;
      spent += v.spent;
      if (v.bought > (top ? top[1] : 0)) top = [n, v.bought];
    }
    const last = next ? utcDate(midnightOf(next.date) - 1) : end;
    return { from: d.date, to: last, label: span > 1 ? `${dayLabel(midnightOf(d.date))} to ${dayLabel(midnightOf(last))}` : dayLabel(midnightOf(d.date)), bought, spent, days: span, open: !next, top };
  });
}

/** The first block of the last 7 UTC days, today so far included (the chart's last 7 bars); null when that day is not in. */
export function weekStart(days: readonly GammaDay[], headTs: number): GammaDay | null {
  const date = utcDate(midnightOf(utcDate(headTs)) - 6 * 86_400_000);
  return days.find((d) => d.date === date) ?? null;
}

/** A dollar figure of the page: cents under $10, whole dollars above, no sign for a true zero. */
export function gammaUsd(mills: number): string {
  const d = dollars(mills);
  const decimals = d > 0 && d < 9.995 ? 2 : 0;
  return `$${d.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

/** An axis or tile figure: $1.2K, $608K, $1.2M; whole dollars under a thousand. */
export function gammaShort(mills: number): string {
  const d = dollars(mills);
  if (d < 1000) return `$${Math.round(d)}`;
  const [v, unit] = d < 999_500 ? [d / 1000, "K"] : [d / 1_000_000, "M"];
  return `$${v >= 99.95 || Number.isInteger(v) ? v.toFixed(0) : v.toFixed(1)}${unit}`;
}

/**
 * Everything bought and spent since gamma began, in mills: the first day's readings, then what each day added. The
 * chain's own totals are smaller once a subnet has left (its entries go with it); this keeps what was bought there.
 */
export function gammaAll(days: readonly GammaDay[], head: Pick<GammaHead, "ts" | "rows">): { bought: number; spent: number } {
  const first = [...days].filter((d) => d.ts < head.ts).sort((a, b) => a.ts - b.ts)[0];
  if (!first) return { bought: boughtOf(head.rows), spent: spentOf(head.rows) };
  let bought = boughtOf(first.rows);
  let spent = spentOf(first.rows);
  for (const b of gammaBars(days, head)) {
    bought += b.bought;
    spent += b.spent;
  }
  return { bought, spent };
}

// ---- the same in TAO (Jesus, Dec 22, 2026: "put the amount in TAO"). The chain prices gamma in dollars only, so each UTC
// day's purchases are turned into TAO at TAO's price as that day began: a day that is over never changes again, and the
// total only grows. (At the price of the moment instead, it would fall whenever TAO rose.)

/** TAO's dollar price at 00:00 UTC, by date. */
export type GammaPrices = Readonly<Record<string, number>>;

/** The price `date` began with; the nearest day's before it when that one is not in, else the first there is. */
export function taoPriceAt(prices: GammaPrices, date: string): number {
  const dates = Object.keys(prices).sort();
  const at = dates.filter((d) => d <= date).at(-1) ?? dates[0];
  if (!at) throw new GammaData("no TAO price");
  return prices[at];
}
const taoOfMills = (mills: number, prices: GammaPrices, date: string): number => dollars(mills) / taoPriceAt(prices, date);

/** The spent part of what was bought, 0 to 100, with one decimal. */
export const spentPct = (t: { bought: number; spent: number }): number => (t.bought > 0 ? Math.round(Math.min(1, t.spent / t.bought) * 1000) / 10 : 0);

/** One row of the subnet table, in mills; `week` null when the reading 7 days back is missing. */
export type GammaTableRow = { netuid: number; name: string; logoV: string; bought: number; spent: number; week: number | null; users: number };

/** The subnets with at least a dollar of gamma bought, most first, with the last 7 UTC days' (today's so far included). */
export function gammaTable(head: GammaHead, days: readonly GammaDay[], names: GammaNames): GammaTableRow[] {
  const start = weekStart(days, head.ts);
  const week = start ? gammaBetween(start.rows, head.rows) : null;
  return head.rows
    .filter((r) => r[1] + r[2] >= 1000)
    .map(([netuid, held, spent, users]) => ({
      netuid,
      name: names[netuid]?.[0] ?? `SN${netuid}`,
      logoV: names[netuid]?.[1] ?? "",
      bought: held + spent,
      spent,
      week: week ? (week.get(netuid)?.bought ?? 0) : null,
      users,
    }));
}

// ---- what the page shows

/** Everything the page shows, for the server's HTML and the browser's newer answers alike; amounts in mills. */
export type GammaView = {
  /** the block the chain was read at, and its time (ms) */
  block: number;
  at: number;
  users: number;
  bought: number;
  spent: number;
  /** what was bought, in TAO: each day's at the price it began with */
  tao: number;
  bars: (GammaBar & { tao: number })[];
  rows: GammaTableRow[];
  /** names of the subnets the bars' tooltips can show */
  names: Record<number, string>;
};

export function gammaView(head: GammaHead, days: readonly GammaDay[], names: GammaNames, prices: GammaPrices): GammaView {
  const bars = gammaBars(days, head).map((b) => ({ ...b, tao: taoOfMills(b.bought, prices, b.from) }));
  const all = gammaAll(days, head);
  // what the first reading already held was bought on the count's first day
  const before = all.bought - bars.reduce((a, b) => a + b.bought, 0);
  const tao = bars.reduce((a, b) => a + b.tao, taoOfMills(before, prices, GAMMA_SINCE));
  const shown = bars.flatMap((b) => (b.top && names[b.top[0]] ? [[b.top[0], names[b.top[0]][0]] as const] : []));
  return { block: head.block, at: head.ts, users: head.users, ...all, tao, bars, rows: gammaTable(head, days, names), names: Object.fromEntries(shown) };
}

/** Each subnet's gamma bought over the last 30 days and gamma used in them, as dollars a year (the scores,
 * lib/hub/holdScore.ts): from the day nearest 30 days back in the days given. A count that fell (the subnet changed
 * hands) starts from nothing. */
export function gammaPace(days: readonly GammaDay[], head: { rows: readonly GammaRow[]; ts: number }): Map<number, { bought: number; used: number }> {
  const want = head.ts - 30 * 86_400_000;
  const from = days.reduce((best, d) => (Math.abs(d.ts - want) < Math.abs(best.ts - want) ? d : best), days[0]);
  const span = (head.ts - from.ts) / 86_400_000;
  if (!(span >= 7)) return new Map();
  const then = new Map(from.rows.map((r) => [r[0], r]));
  return new Map(
    head.rows.map((r) => {
      const [, held, spent] = then.get(r[0]) ?? [0, 0, 0];
      const pace = (now: number, was: number) => ((now >= was ? now - was : now) / 1000) * (365 / span);
      return [r[0], { bought: pace(r[1] + r[2], held + spent), used: pace(r[2], spent) }];
    }),
  );
}

/** The newest numbers for an open page (app/(swarm)/swarm/api/gamma), and how often the browser and the CDN ask (s). */
export const GAMMA_PATH = "/swarm/api/gamma";
export const GAMMA_EVERY_S = 120;

/** The browser's own check of an answer: a whole view, newer than the one shown, or null (the page keeps what it has). */
export function newerView(raw: unknown, shown: GammaView): GammaView | null {
  const v = raw as GammaView | null;
  if (typeof v !== "object" || v === null || !Array.isArray(v.bars) || !Array.isArray(v.rows)) return null;
  if (typeof v.names !== "object" || v.names === null) return null;
  if (![v.block, v.at, v.users, v.bought, v.spent, v.tao].every((x) => Number.isFinite(x) && x >= 0)) return null;
  // fewer days than the page already shows: an instance that has not read them yet
  if (v.at <= shown.at || !v.rows.length || v.bars.length < shown.bars.length) return null;
  return v;
}
