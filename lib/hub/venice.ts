// The Venice page's numbers (joinswarm.ai/venice; Jesus, Dec 28, 2026: "we should have a venice AI tab ... breaking down
// its daily burns, revenue over the year, etc."; design-lab/landing/HUB-NOTES.md "Dec 28, 2026: Venice page"). VVV is
// Venice's token on Base. One module for the server, the browser and the seed script, so a number means the same to all.
// Pure: imports only other pure modules by .ts path; the one function that asks a node takes nothing from the page.
//
// What the chain says, checked in full on Dec 28, 2026:
// - VVV is burned by sending it to the zero address. The contract keeps what is there as that address's balance and
//   leaves totalSupply alone, so what exists is totalSupply less that balance.
// - Sales: for each new paid plan and each $100 of credits, one of Venice's wallets (SALES) buys $2, $5 or $10 of VVV and
//   the pool sends it straight to the zero address. That wallet does nothing else, so its transaction count is the count
//   of these burns (10,696 transactions against 10,682 burns over a day).
// - Once a month, since Dec 8, 2025, another wallet (MONTHLY) burns what was bought with part of the month's revenue.
// - Before both, on Mar 12, 2025, 33.5 million VVV went there: mostly the launch's giveaway that nobody claimed. The
//   page's total starts after it (BEFORE).
import { dayLabel, midnightOf, nextDate, utcDate } from "./burns.ts";
import type { SubCandle } from "./subnetCandles.ts";
import { joinBars } from "./taoPrice.ts";

const DAY_MS = 86_400_000;

export const VVV = "0xacfE6019Ed1A7Dc6f7B508C02d1b04ec88cC21bf";
export const STAKING = "0x321b7ff75154472B18EDb199033fF4D116F340Ff";
export const DIEM = "0xF4d97F2da56e8c3098f3a8D538DB630A2606a024";
export const SALES = "0xe3157fc487c8d17bc4e7dc09c8186df657f682e7";
export const MONTHLY = "0x35fb3b67c57849bf57eb24b061eef0b5e560dc57";

/** Base's own node: any block, 25 calls a second, no logs. The other: the newest state and the logs of the last weeks. */
export const BASE_ANY = "https://mainnet.base.org";
export const BASE_NEW = "https://base-rpc.publicnode.com";
/** A transaction on Base's block explorer. */
export const txUrl = (tx: string): string => `https://basescan.org/tx/${tx}`;
export const TOKEN_URL = `https://basescan.org/token/${VVV}?a=0x0000000000000000000000000000000000000000`;

/** Burned before the count: Mar 12, 2025. */
export const BEFORE = 33_539_739.927518;
/** The first monthly burn's day: the page's count starts there. */
export const VENICE_SINCE = "2025-12-08";
/** Base makes a block every 0.2 s (2 s until the summer of 2026). */
export const BLOCK_MS = 200;

// ---------- what Venice has said

/** Venice's revenue as a yearly pace, each time it has said it. `over`: said as "over". */
export const REVENUE: readonly { d: string; usd: number; over: boolean; href: string; by: string }[] = [
  { d: "2026-07-01", usd: 70e6, over: true, href: "https://techcrunch.com/2026/07/01/venice-ai-becomes-a-unicorn-with-65m-series-a-as-its-privacy-first-ai-platform-takes-off/", by: "TechCrunch" },
  { d: "2026-08-17", usd: 100e6, over: false, href: "https://x.com/ErikVoorhees/status/2089375845425287610", by: "Erik Voorhees on X" },
  { d: "2026-10-14", usd: 150e6, over: true, href: "https://x.com/ErikVoorhees/status/2110436081581879460", by: "Erik Voorhees on X" },
  { d: "2026-11-24", usd: 200e6, over: false, href: "https://x.com/ErikVoorhees/status/2125059544569274703", by: "Erik Voorhees on X" },
];

/**
 * AI tokens Venice served each UTC day, in hundredths of a trillion: Venice's own chart (Jesus sent it on Dec 28, 2026),
 * each day's total read off its picture against its gridlines, to about 0.01T.
 */
export const AI_TOKENS: { from: string; t: readonly number[] } = {
  from: "2026-08-26",
  // prettier-ignore
  t: [
    21, 19, 19, 18, 20, 21, 21, 23, 23, 23, 21, 21, 21, 23, 23, 24, 23, 25, 25, 28, 30, 28, 27, 29, 23, 24, 30, 29, 29, 30, 28,
    24, 25, 28, 27, 28, 27, 30, 26, 25, 28, 28, 29, 28, 38, 43, 44, 49, 57, 64, 64, 65, 66, 66, 72, 72, 75, 76, 78, 81, 85, 91,
    95, 100, 106, 112, 109, 112, 122, 121, 122, 130, 135, 140, 130, 138, 134, 140, 142, 145, 138, 148, 159, 161, 160, 157, 152, 156, 155, 163, 172, 178, 172,
    168, 171, 174, 182, 186, 187, 192, 187, 188, 186, 201, 191, 202, 202, 212, 204, 211, 223, 216, 219, 223, 219, 210, 212, 224, 228, 248, 248, 263, 276, 313,
  ],
};

/** New VVV a year from each day on: the past ones as the chain minted them, the last three as Venice announced them. */
export const MINT_STEPS: readonly { d: string; a: number }[] = [
  { d: "2025-01-28", a: 14e6 },
  { d: "2025-08-20", a: 10e6 },
  { d: "2025-10-23", a: 8e6 },
  { d: "2026-02-11", a: 6e6 },
  { d: "2026-05-01", a: 5e6 },
  { d: "2026-06-01", a: 4e6 },
  { d: "2026-07-01", a: 3e6 },
  { d: "2026-09-01", a: 2.5e6 },
  { d: "2026-10-01", a: 2e6 },
  { d: "2027-01-05", a: 1.8e6 },
  { d: "2027-02-05", a: 1.5e6 },
  { d: "2027-03-05", a: 1e6 },
];
/** VVV made and burned as months began before the count, read from Base's archive on Dec 28, 2026 (whole VVV). */
export const EARLY: readonly (readonly [d: string, made: number, burned: number])[] = [
  ["2025-02-01", 100_318_872, 0],
  ["2025-03-01", 101_392_847, 0],
  ["2025-04-01", 102_581_844, 33_539_740],
  ["2025-05-01", 103_732_491, 33_539_740],
  ["2025-06-01", 104_921_615, 33_539_740],
  ["2025-07-01", 106_072_252, 33_539_740],
  ["2025-08-01", 107_261_281, 33_539_740],
  ["2025-09-01", 108_325_170, 33_539_740],
  ["2025-10-01", 109_146_529, 33_539_740],
  ["2025-11-01", 109_950_620, 33_539_740],
  ["2025-12-01", 110_608_040, 33_539_740],
];

/**
 * A month in Venice, in its own numbers (Jesus, Dec 28, 2026: "This month in Venice"), the newest first. His list also
 * said 1 million burned: that is how many burns the sales wallet has made, so the page counts it itself.
 */
export const SAID: readonly { m: string; items: readonly { v: string; k: string }[] }[] = [
  {
    m: "2026-12",
    items: [
      { v: "$1M+", k: "Sales in one day" },
      { v: "+45%", k: "VVV burn growth" },
      { v: "+36%", k: "Burned from credits" },
      { v: "3T+", k: "AI tokens a day" },
      { v: "Lithos", k: "Company acquired" },
    ],
  },
];

export const MINT_POST = "https://x.com/VeniceAI/status/2130709373551038904";

// ---------- asking a node

export type Call = readonly [method: string, params: readonly unknown[]];
export const hex = (n: number): string => `0x${Math.round(n).toString(16)}`;
/** A token amount with 18 decimals, to a millionth. */
export const units = (v: unknown): number => {
  if (typeof v !== "string" || !/^0x[0-9a-f]+$/i.test(v)) throw new Error("venice: not an amount");
  return Number(BigInt(v) / BigInt(1e12)) / 1e6;
};
export const count = (v: unknown): number => {
  const n = typeof v === "string" && /^0x[0-9a-f]+$/i.test(v) ? parseInt(v, 16) : NaN;
  if (!Number.isSafeInteger(n)) throw new Error("venice: not a number");
  return n;
};

const NOBODY = "0".repeat(64);
const at = (b: number | "latest") => (b === "latest" ? b : hex(b));
/** VVV at the zero address: everything ever burned. */
export const zeroCall = (b: number | "latest"): Call => ["eth_call", [{ to: VVV, data: `0x70a08231${NOBODY}` }, at(b)]];
/** VVV ever made. */
export const supplyCall = (b: number | "latest"): Call => ["eth_call", [{ to: VVV, data: "0x18160ddd" }, at(b)]];
/** VVV in Venice's staking contract. */
export const stakedCall = (b: number | "latest"): Call => ["eth_call", [{ to: VVV, data: `0x70a08231${STAKING.slice(2).toLowerCase().padStart(64, "0")}` }, at(b)]];
export const diemCall = (b: number | "latest"): Call => ["eth_call", [{ to: DIEM, data: "0x18160ddd" }, at(b)]];
/** How many burns the sales wallet has made. */
export const salesCall = (b: number | "latest"): Call => ["eth_getTransactionCount", [SALES, at(b)]];
export const headerCall = (b: number | "latest"): Call => ["eth_getBlockByNumber", [at(b), false]];

const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
/** The burns from block `a` to `b`, everyone's or one wallet's. */
export const burnsCall = (a: number, b: number | "latest", from?: string): Call => [
  "eth_getLogs",
  [{ address: VVV, topics: [TRANSFER, from ? `0x${from.slice(2).padStart(64, "0")}` : null, `0x${NOBODY}`], fromBlock: hex(a), toBlock: at(b) }],
];
/** The most blocks one such question may cover. */
export const LOG_SPAN = 45_000;

/** One burn: its block, time (ms), VVV, transaction, and whether it is the month's. */
export type Burn = { block: number; ts: number; vvv: number; tx: string; month: boolean };

/** The burns in a node's answer, oldest first; what is not one is left out. */
export function burnsOf(raw: unknown): Burn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((l): Burn[] => {
      try {
        if (l.removed || !/^0x[0-9a-f]{64}$/i.test(l.transactionHash)) return [];
        return [{ block: count(l.blockNumber), ts: count(l.blockTimestamp) * 1000, vvv: units(l.data), tx: l.transactionHash, month: String(l.topics[1]).toLowerCase().endsWith(MONTHLY.slice(2)) }];
      } catch {
        return [];
      }
    })
    .sort((x, y) => x.block - y.block);
}

/** Several questions in one request; throws unless every one is answered. */
export async function ask(url: string, calls: readonly Call[], signal?: AbortSignal): Promise<unknown[]> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: "2.0", id, method, params }))),
    credentials: "omit",
    signal,
  });
  if (!res.ok) throw new Error(`base node: ${res.status}`);
  const body: unknown = await res.json();
  const by = new Map((Array.isArray(body) ? body : []).map((x) => [x?.id, x]));
  return calls.map((_, id) => {
    const x = by.get(id);
    if (!x || x.error || x.result === undefined || x.result === null) throw new Error(`base node: ${calls[id][0]} ${x?.error?.message ?? "not answered"}`);
    return x.result;
  });
}

/** The number and time of a block's header. */
export function headerOf(raw: unknown): { block: number; ts: number } {
  const h = raw as { number?: unknown; timestamp?: unknown };
  return { block: count(h?.number), ts: count(h?.timestamp) * 1000 };
}

/** The first moments of a UTC day: a block made within a second of midnight, found from one that is known. */
export async function firstBlock(date: string, known: { block: number; ts: number }, signal?: AbortSignal): Promise<{ block: number; ts: number }> {
  const midnight = midnightOf(date);
  let guess = known.block + Math.round((midnight - known.ts) / BLOCK_MS);
  let near = known;
  for (let i = 0; i < 8; i++) {
    const h = headerOf((await ask(BASE_ANY, [headerCall(guess)], signal))[0]);
    if (Math.abs(h.ts - midnight) <= 1000) return h;
    // blocks have not always been as far apart as now: go by the pace between the last two looks
    const pace = h.block === near.block ? BLOCK_MS : Math.max(BLOCK_MS / 2, (h.ts - near.ts) / (h.block - near.block));
    near = h;
    guess = h.block + Math.round((midnight - h.ts) / pace);
  }
  throw new Error(`venice: no first block for ${date}`);
}

/** Everything as a UTC day began. */
export type VeniceDay = { d: string; block: number; ts: number; zero: number; supply: number; sales: number };

export async function readDay(date: string, known: { block: number; ts: number }, signal?: AbortSignal): Promise<VeniceDay> {
  const h = await firstBlock(date, known, signal);
  const [zero, supply, sales] = await ask(BASE_ANY, [zeroCall(h.block), supplyCall(h.block), salesCall(h.block)], signal);
  return { d: date, block: h.block, ts: h.ts, zero: units(zero), supply: units(supply), sales: count(sales) };
}

/** Everything now. */
export type VeniceHead = { block: number; ts: number; zero: number; supply: number; staked: number; diem: number; sales: number };

export async function readHead(signal?: AbortSignal): Promise<VeniceHead> {
  const go = async (url: string): Promise<VeniceHead> => {
    const [h, zero, supply, staked, diem, sales] = await ask(url, [headerCall("latest"), zeroCall("latest"), supplyCall("latest"), stakedCall("latest"), diemCall("latest"), salesCall("latest")], signal);
    return { ...headerOf(h), zero: units(zero), supply: units(supply), staked: units(staked), diem: units(diem), sales: count(sales) };
  };
  return go(BASE_ANY).catch(() => go(BASE_NEW));
}

/** The monthly wallet's burns from block `a` to `b`. */
export async function readMonthly(a: number, b: number, signal?: AbortSignal): Promise<Burn[]> {
  const calls: Call[] = [];
  for (let x = a; x < b; x += LOG_SPAN) calls.push(burnsCall(x, Math.min(b, x + LOG_SPAN) - 1, MONTHLY));
  return calls.length ? (await ask(BASE_NEW, calls, signal)).flatMap(burnsOf) : [];
}

// ---------- the page's view

/** A UTC day's candle: start (ms), open, high, low, close. */
export type VeniceCandle = readonly [t: number, o: number, h: number, l: number, c: number];
/** One UTC day: VVV and dollars burned by sales, how many sales burns, and the month's burn when it was that day. */
export type VeniceBar = { d: string; vvv: number; usd: number; n: number; big: number; open?: true };
export type VeniceMonth = { m: string; sales: number; big: number; vvv: number; n: number; made: number; open?: true };
export type VeniceMonthly = { d: string; vvv: number; usd: number; tx: string | null };

export type VeniceView = {
  head: VeniceHead;
  price: number;
  /** Dollars burned since the count began, each day's VVV at that day's price. */
  usd: number;
  /** The newest UTC day's first block. */
  mid: VeniceDay;
  bars: VeniceBar[];
  months: VeniceMonth[];
  monthly: VeniceMonthly[];
  /** Burned a day over the last 30 days, the month's burn in it, and new VVV a day now. */
  aDay: number;
  madeADay: number;
};

/** Days of bars the page draws. */
export const BARS = 90;

/** The price a UTC day closed at (the newest known one for a day without a candle). */
function closes(candles: readonly VeniceCandle[]): (d: string) => number {
  const by = new Map(candles.map((c) => [utcDate(c[0]), c[4]]));
  const last = candles[candles.length - 1]?.[4] ?? 0;
  return (d) => by.get(d) ?? last;
}

/**
 * A day's burns, split: what the monthly wallet burned and the rest, which is sales. Without the monthly wallet's own
 * record of that day (`known`), a day 5,000 VVV over what its sales burns usually come to is the month's.
 */
export function splitDay(burned: number, n: number, known: number, perSale: number): { sales: number; big: number } {
  if (known > 0) return { sales: Math.max(0, burned - known), big: known };
  const over = burned - n * perSale;
  return over > 5000 ? { sales: burned - over, big: over } : { sales: burned, big: 0 };
}

export function veniceView(head: VeniceHead, days: readonly VeniceDay[], monthly: readonly Burn[], candles: readonly VeniceCandle[]): VeniceView {
  const price = candles[candles.length - 1]?.[4] ?? 0;
  const close = closes(candles);
  const rows = days.filter((x) => x.ts <= head.ts);
  const all: VeniceBar[] = [];
  const made: number[] = [];
  const bigs: VeniceMonthly[] = [];
  let perSale = 0;
  rows.forEach((a, i) => {
    const b = rows[i + 1] ?? head;
    const own = monthly.filter((x) => utcDate(x.ts) === a.d);
    const n = b.sales - a.sales;
    const { sales, big } = splitDay(b.zero - a.zero, n, own.reduce((s, x) => s + x.vvv, 0), perSale || 1);
    if (n > 100) perSale = sales / n;
    const p = close(a.d);
    if (own.length) bigs.push(...own.map((x) => ({ d: a.d, vvv: x.vvv, usd: x.vvv * p, tx: x.tx })));
    else if (big) bigs.push({ d: a.d, vvv: big, usd: big * p, tx: null });
    all.push({ d: a.d, vvv: sales, usd: sales * p, n, big, ...(rows[i + 1] ? {} : { open: true as const }) });
    made.push(b.supply - a.supply);
  });
  const months: VeniceMonth[] = [];
  all.forEach((b, i) => {
    const m = b.d.slice(0, 7);
    let x = months[months.length - 1];
    if (x?.m !== m) months.push((x = { m, sales: 0, big: 0, vvv: 0, n: 0, made: 0 }));
    x.sales += b.usd;
    x.big += b.big * close(b.d);
    x.vvv += b.vvv + b.big;
    x.n += b.n;
    x.made += made[i];
    if (b.open) x.open = true;
  });
  const back = (span: number) => [...rows].reverse().find((x) => head.ts - x.ts >= span) ?? rows[0];
  const m = back(30 * DAY_MS);
  const y = back(DAY_MS);
  const perDay = (a: VeniceDay, was: number, is: number) => ((is - was) / Math.max(1, head.ts - a.ts)) * DAY_MS;
  return {
    head,
    price,
    usd: months.reduce((s, x) => s + x.sales + x.big, 0),
    mid: rows[rows.length - 1],
    bars: all.slice(-BARS),
    months,
    monthly: bigs.reverse(),
    aDay: perDay(m, m.zero, head.zero),
    madeADay: perDay(y, y.supply, head.supply),
  };
}

/**
 * The bars with the days since the page was made: `mids` the first blocks of the days begun since, oldest first, `now` the
 * chain now, `monthly` the monthly wallet's burns since, `price` now.
 */
export function liveBars(view: VeniceView, mids: readonly VeniceDay[], now: { zero: number; sales: number }, monthly: readonly Burn[], price: number): VeniceBar[] {
  const rows = [view.mid, ...mids];
  const last = view.bars[view.bars.length - 1];
  const fresh = rows.map((a, i): VeniceBar => {
    const b = rows[i + 1] ?? now;
    const seen = i === 0 ? last.big : 0;
    const big = seen + monthly.filter((x) => utcDate(x.ts) === a.d && x.block > view.head.block).reduce((s, x) => s + x.vvv, 0);
    const vvv = Math.max(0, b.zero - a.zero - big);
    return { d: a.d, vvv, usd: vvv * price, n: Math.max(0, b.sales - a.sales), big, ...(rows[i + 1] ? {} : { open: true as const }) };
  });
  return [...view.bars.slice(0, -1), ...fresh].slice(-BARS);
}

// ---------- the price

/** New VVV a year on a day, from the steps. */
export const rateOn = (d: string): number => MINT_STEPS.reduce((a, s) => (s.d <= d ? s.a : a), 0);

/** One month of VVV's tokenomics: the rate most of it had, that rate as a share of the VVV left, and what there was. */
export type TokenMonth = { m: string; rate: number; inflation: number; made: number; burned: number; next: boolean; open?: true };
/** One rate and what it does to the supply: the share of what is left, and the same with burns at today's pace taken off. */
export type TokenStep = { d: string; rate: number; inflation: number; net: number };

const nextMonth = (m: string): string => (m.endsWith("-12") ? `${Number(m.slice(0, 4)) + 1}-01` : `${m.slice(0, 5)}${String(Number(m.slice(5)) + 1).padStart(2, "0")}`);

/**
 * VVV's tokenomics from its launch to the end of next year. A month's supply is the chain's as it ended (now, for the
 * month still open); the months ahead have only the announced rate, over the VVV left today: nobody knows their burns.
 */
export function tokenomics(view: VeniceView): { months: TokenMonth[]; steps: TokenStep[] } {
  const { head } = view;
  const left = head.supply - head.zero;
  // as each month began: the early ones as read, the count's own by taking its months back off what there is now
  const began = new Map<string, [number, number]>(EARLY.map(([d, made, burned]) => [d.slice(0, 7), [made, burned]]));
  let made = head.supply;
  let burned = head.zero;
  for (const m of [...view.months].reverse()) {
    made -= m.made;
    burned -= m.vvv;
    if (!began.has(m.m)) began.set(m.m, [made, burned]);
  }
  const today = utcDate(head.ts);
  const now = today.slice(0, 7);
  // as far as anything is announced, and this year at least
  const end = `${[now, MINT_STEPS[MINT_STEPS.length - 1].d].sort()[1].slice(0, 4)}-12`;
  const months: TokenMonth[] = [];
  for (let m = EARLY[0][0].slice(0, 7); m <= end; m = nextMonth(m)) {
    // the month still open has today's rate, as "Now" above it says (Jan 1, 2027: it had January 5's four days early)
    const rate = rateOn(m === now ? today : `${m}-15`);
    if (m > now) months.push({ m, rate, inflation: rate / left, made: 0, burned: 0, next: true });
    else {
      const [a, b] = m === now ? [head.supply, head.zero] : (began.get(nextMonth(m)) ?? [head.supply, head.zero]);
      months.push({ m, rate, inflation: rate / (a - b), made: a, burned: b, next: false, ...(m === now ? { open: true as const } : {}) });
    }
  }
  const steps = [{ d: today, a: rateOn(today) }, ...MINT_STEPS.filter((s) => s.d > today)].map((s): TokenStep => ({ d: s.d, rate: s.a, inflation: s.a / left, net: (s.a - view.aDay * 365) / left }));
  return { months, steps };
}

export type VvvRange = "30d" | "90d" | "1y" | "all";
/** The chart's ranges, all put together from daily candles. `span` 0: everything. */
export const VVV_RANGES: readonly { key: VvvRange; label: string; short?: string; span: number; step: number; each: string; words: string; every: number }[] = [
  { key: "30d", label: "30 days", short: "30D", span: 30 * DAY_MS, step: DAY_MS, each: "1 day", words: "the last 30 days", every: 7 },
  { key: "90d", label: "90 days", short: "90D", span: 90 * DAY_MS, step: DAY_MS, each: "1 day", words: "the last 90 days", every: 21 },
  { key: "1y", label: "1 year", short: "1Y", span: 365 * DAY_MS, step: 7 * DAY_MS, each: "1 week", words: "the last year", every: 13 },
  { key: "all", label: "All", span: 0, step: 14 * DAY_MS, each: "2 weeks", words: "since Jan 2025", every: 13 },
];
export type VeniceCharts = Record<VvvRange, SubCandle[]>;
export function veniceCharts(candles: readonly VeniceCandle[]): VeniceCharts {
  const end = candles[candles.length - 1]?.[0] ?? 0;
  return Object.fromEntries(VVV_RANGES.map((r) => [r.key, joinBars(candles, r.step, r.span ? end - r.span + DAY_MS : 0)])) as VeniceCharts;
}

// ---------- words

/** One formatter for each number of decimals, kept: making one is the slow part, and the page writes about 900 numbers (Dec 30,
 * 2026: a quarter of a second of the first 2.5 s on a slowed phone). */
const formats: Intl.NumberFormat[] = [];
const num = (x: number, d = 0): string => (formats[d] ??= new Intl.NumberFormat("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })).format(x);
/** VVV in full: 501,061.42. */
export const vvvText = (x: number, d = 0): string => num(x, d);
/** Short: 1.29K, 22.1K, 2.5M, 81.4M. */
export function short(x: number): string {
  const cut = (v: number, u: string) => `${num(v, v < 10 ? 2 : v < 100 ? 1 : 0).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "")}${u}`;
  if (x >= 1e9) return cut(x / 1e9, "B");
  if (x >= 999_500) return cut(x / 1e6, "M");
  if (x >= 1000) return cut(x / 1e3, "K");
  return num(x);
}
/** 0.02457 is "2.5%". */
export const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
export const usdShort = (x: number): string => `$${short(x)}`;
/** The total, in the two parts the headline sets, and its length. */
export function parts(x: number): { int: string; dec: string; len: number } {
  const s = num(x, 2);
  return { int: s.slice(0, -3), dec: s.slice(-3), len: s.length };
}
/** "Dec 2025". */
export const monthText = (m: string): string => `${dayLabel(midnightOf(`${m}-01`)).split(" ")[0]} ${m.slice(0, 4)}`;
/** "Dec 7, 2026". */
export const dateText = (d: string): string => `${dayLabel(midnightOf(d))}, ${d.slice(0, 4)}`;

/** The UTC days that began after `from` and up to `now` (ms), oldest first. */
export function daysSince(from: string, now: number): string[] {
  const out: string[] = [];
  for (let d = nextDate(from); midnightOf(d) <= now; d = nextDate(d)) out.push(d);
  return out;
}
