import "server-only";
import { after } from "next/server";
import { cache } from "react";
import { blockHashes, bytesToHex, readHead } from "./bittensorReader";
import { buildBlockPrices, type SubnetRecent } from "./bittensorRecent";
import { blockTime } from "./blockTime";
import { sumRows, type SumRow } from "./charts/sumPrices";
import { afterwards, cached, gaveOld, hurried } from "./cached";
import { putReady, sureReady, takeReady } from "./ready";
import { BT_RPC, BT_RPC_FALLBACK, archiveTurn, builderFor, createRpc, getBittensor, getMarks, hlInfo, histRpc, lastGood, latestBuilder, settle, sized } from "./sources";
import { getSubnetRecent } from "./sources-subnets";
import { getTrendReadings } from "./sources-trend";
import seedJson from "./subnetCandleSeed.json";
import { DAY, packPrice, packVol, seedPoints, sinceAfter, unpackPrice, unpackVol, withKnown, withReadings, type CandleSeed, type Point, type Since, type TaoRate } from "./subnetCandles";

// The subnet pages' readings (Dec 26, 2026, lib/hub/subnetCandles.ts): the committed seed, then every hour since it, then
// Trending's readings of the last day (about every 10 minutes, already in the Data Cache), then the snapshot's price now.
//
//   hub-sub-since-v1    everything since the seed in one entry (packed as the seed is), one for every ten minutes of the
//                       clock (half an hour until Dec 30, 2026): what a page reads, so 144 pages cost one lookup each, not one an hour of history. The
//                       first page after that finds none, and what it gathers can take 15 s; whoever waits for a
//                       page takes the one before it, from the store (Dec 30, 2026)
//   hub-sub-hour-v1     every subnet's price and traded counter at ONE block, a multiple of 300: kept for good (a
//                       finalized block never changes), about 5 KB
//   hub-sub-day-v1      24 of those hours together, once all are read: kept for good, about 60 KB
//   hub-hl-tao-1h-v2    TAO's hourly dollar candles over the last 92 days (Hyperliquid), ten minutes, about 75 KB (v2,
//                       Dec 28, 2026: with the high and the low, for the price page's chart)
//
// A new hour is read from the public node while it still has the block (about 50 minutes), else from the archive, in
// this instance's archive queue (sources.ts archiveTurn: at most 6 blocks a minute, none after a refusal). An hour nobody
// answered for is a gap, never filled in. The seed is refreshed before a deploy (scripts/build-candle-seed.mjs).
//
// The hours and Trending's readings are looked up at render, never inside that one entry's own function:
// unstable_cache skips the Data Cache for a cached function called inside another one (lib/hub/sources.ts), and every
// hour since the seed would be read from the nodes again. So that function only hands over what this instance gathered.

const seed = seedJson as unknown as CandleSeed;
const HOUR_BLOCKS = 300;
/** Blocks the public nodes still hold the state of, with room (256 measured, Dec 26, 2026). */
const PUBLIC_REACH = 235;
const DAY_BLOCKS = 24 * HOUR_BLOCKS;
/** How far back a page looks behind the newest hour: the seed is newer than that unless no deploy came for 45 days. */
const LOOK_DAYS = 45;
const WAIT_MS = 9_000;
const RECENT_WAIT_MS = 14_000;
const RATE_DAYS = 92;

export type HourReading = { t: number; p: [netuid: number, tao: number][]; v: [netuid: number, tao: number][] };

/** Every subnet's price and traded counter at one block: from a public node while it still has it (`near`), else from the archive. */
export async function readPrices(block: number, near: boolean): Promise<HourReading> {
  const pub = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + 25_000 });
  const known = latestBuilder();
  const b = known ?? (await readHead(pub).then((tip) => builderFor(pub, tip.specVersion, tip.hash)));
  if (!b) throw new Error("candles: no runtime metadata");
  const [hash] = await blockHashes(pub, [block]);
  if (!hash) throw new Error(`candles: no hash for block ${block}`);
  const now = b.buildStorage("Timestamp", "Now");
  const vol = b.buildStorage("SubtensorModule", "SubnetVolume");
  const call = b.buildRuntimeCall("SwapRuntimeApi", "current_alpha_price_all");
  const keys = new Map(Array.from({ length: 256 }, (_, i) => [vol.keys.enc(i + 1), i + 1]));
  const [t, p, v] = await (near ? pub : histRpc(25_000)).batch([
    ["state_getStorage", [now.keys.enc(), hash]],
    ["state_call", ["SwapRuntimeApi_current_alpha_price_all", bytesToHex(call.args.enc([])), hash]],
    ["state_queryStorageAt", [[...keys.keys()], hash]],
  ]);
  const px = buildBlockPrices(block, now.value.dec(t as string), call.value.dec(p as string));
  const changes = (v as { changes?: [string, string | null][] }[] | null)?.[0]?.changes ?? [];
  return sized("subhour", {
    t: px.ts,
    p: px.prices.map(([n, x]) => [n, Number(x.toPrecision(7))]),
    v: changes.flatMap(([k, x]): [number, number][] => {
      const n = keys.get(k);
      return n !== undefined && x ? [[n, Math.round(Number(vol.value.dec(x)) / 1e6) / 1e3]] : [];
    }),
  });
}
const readHour = (block: number, head: number): Promise<HourReading> => (head - block < PUBLIC_REACH ? readPrices(block, true) : archiveTurn(`candles block ${block}`, () => readPrices(block, false)));

// `head` is not part of what an entry holds, so it must not be part of its key: it goes in by the side
let headNow = 0;
const hourCached = cached((block: number) => readHour(block, headNow), ["hub-sub-hour-v1"], { revalidate: false, tags: ["hub-sub-hour"] });
// what this instance has read already
const hours = new Map<number, HourReading>();

/** Hours not there yet: thrown inside the day's cached function, so a day is only kept whole. */
class NotYet extends Error {
  name = "NotYet";
}
const dayHours = (day: number) => Array.from({ length: 24 }, (_, i) => day * DAY_BLOCKS + i * HOUR_BLOCKS);
const dayCached = cached(
  async (day: number): Promise<HourReading[]> => {
    const got = dayHours(day).map((b) => hours.get(b));
    if (got.some((x) => !x)) throw new NotYet(`candles: day ${day} is not whole`);
    return sized("subday", got as HourReading[]);
  },
  ["hub-sub-day-v1"],
  { revalidate: false, tags: ["hub-sub-day"] },
);

const quiet = (e: Error): undefined => {
  if (e?.name !== "Deferred" && e?.name !== "NotYet") console.warn(`[hub] ${e?.message}`);
  return undefined;
};

/** Fills `hours` from the hour after the seed to `head`: whole days in one lookup, the rest an hour at a time. */
async function hoursSince(head: number): Promise<void> {
  headNow = head;
  const newest = Math.floor((head - 20) / HOUR_BLOCKS) * HOUR_BLOCKS;
  const oldest = Math.max(Math.floor(seed.head / HOUR_BLOCKS + 1) * HOUR_BLOCKS, newest - LOOK_DAYS * DAY_BLOCKS);
  const jobs: Promise<void>[] = [];
  for (let day = Math.floor(newest / DAY_BLOCKS); day >= Math.floor(oldest / DAY_BLOCKS); day--) {
    const want = dayHours(day).filter((b) => b >= oldest && b <= newest && !hours.has(b));
    if (!want.length) continue;
    const whole = dayHours(day).at(-1)! <= newest && dayHours(day)[0] >= oldest;
    const each = () => Promise.all(want.map((b) => hourCached(b).then((r) => void hours.set(b, r), quiet))).then(() => (whole ? dayCached(day).then(() => undefined, quiet) : undefined));
    jobs.push(whole ? dayCached(day).then((got) => got.forEach((r, i) => hours.set(day * DAY_BLOCKS + i * HOUR_BLOCKS, r)), each) : each());
  }
  if (!jobs.length) return;
  const all = Promise.all(jobs);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = await Promise.race([all.then(() => false), new Promise<boolean>((r) => (timer = setTimeout(() => r(true), WAIT_MS)))]);
  clearTimeout(timer);
  if (!late) return;
  try {
    after(() => all);
  } catch {
    // outside a request (the build): the reads finish on their own
  }
}

/** Every reading since the seed, packed: the hours, and Trending's of the last day between them. `v`: the counter's rise. */
async function gather(head: number): Promise<Since> {
  const [trend] = await Promise.all([getTrendReadings(head), hoursSince(head)]);
  const seedEnd = seed.t[seed.t.length - 1] ?? 0;
  const rows = [
    ...[...hours].flatMap(([b, r]) => (b > seed.head ? [{ t: r.t, p: new Map(r.p), v: new Map(r.v) as Map<number, number> | null }] : [])),
    ...trend.map((r) => ({ t: r.ts, p: new Map(r.prices), v: null as Map<number, number> | null })),
  ].sort((a, b) => a.t - b.t || (b.v ? 1 : 0) - (a.v ? 1 : 0));
  const keep = rows.filter((r, i) => r.t > seedEnd && (i === 0 || r.t !== rows[i - 1].t));
  const ids = new Set(keep.flatMap((r) => [...r.p.keys()]));
  const out: Since = { t: keep.map((r) => r.t), p: {}, v: {} };
  for (const n of ids) {
    let base: number | null = seed.c[n] ?? null;
    out.p[n] = keep.map((r) => packPrice(r.p.get(n) ?? null)).join("");
    out.v[n] = keep
      .map((r) => {
        const c = r.v?.get(n);
        if (c === undefined) return packVol(null);
        const rise = base === null || c < base ? null : c - base;
        base = c;
        return packVol(rise);
      })
      .join("");
  }
  return out;
}

const SLOT_MS = 600_000;
/** The last ones gathered are not old yet: the clock comes round every twelve minutes (vercel.json). */
const SLOTS = 2;
// what this instance has for the ten minutes now, gathered or looked up
let stash: { slot: number; since: Since; /** Gathered while the store did not say what was known before. */ short?: true } | null = null;
let gathering: Promise<Since> | null = null;
const sinceCached = cached(
  async (seedHead: number, slot: number): Promise<Since> => {
    if (stash?.slot !== slot || seedHead !== seed.head) throw new NotYet(`candles: nothing gathered for ${slot}`);
    return sized("subsince", stash.since);
  },
  ["hub-sub-since-v1"],
  { revalidate: 3600, tags: ["hub-sub-since"] },
);

/** The last ones gathered, for whoever cannot wait for these ten minutes' (Dec 30, 2026). */
const LAST = "since";
/** What was known the last time, by this server or, when it has just started, by any (null: nothing). */
async function known(): Promise<Since | null> {
  if (stash && !stash.short) return stash.since;
  const [kept] = await sureReady([LAST]);
  return kept ? sinceAfter(JSON.parse(kept.body) as Since, seed.t.at(-1) ?? 0) : null;
}
async function lastSince(slot: number): Promise<Since | null> {
  // this server's own, unless it slept since
  if (stash && slot - stash.slot <= SLOTS) return stash.since;
  const [kept] = await takeReady([LAST]);
  if (!kept && !stash) return null;
  if (!kept || kept.at < (slot - SLOTS) * SLOT_MS) gaveOld();
  return kept ? sinceAfter(JSON.parse(kept.body) as Since, seed.t.at(-1) ?? 0) : stash!.since;
}

/** These ten minutes' readings from the nodes, once at a time, and kept for the other pages and servers: never with less in them than the last ones had. */
const gatherNow = (head: number, slot: number): Promise<Since> =>
  (gathering ??= Promise.all([gather(head), known().catch(() => undefined)])
    .then(async ([read, was]) => {
      const since = was ? withKnown(read, was, Date.now()) : read;
      // whether there was more is not known: good enough for these ten minutes, and not put in place of what is there
      if (was === undefined) {
        stash = { slot, since, short: true };
        return since;
      }
      stash = { slot, since };
      await Promise.all([sinceCached(seed.head, slot).catch(quiet), since.t.length ? putReady([{ name: LAST, at: Date.now(), body: JSON.stringify(since) }]) : null]);
      return since;
    })
    .finally(() => {
      gathering = null;
    }));

async function readSince(head: number): Promise<Since> {
  const slot = Math.floor(Date.now() / SLOT_MS);
  if (stash?.slot === slot) return stash.since;
  const made = await sinceCached(seed.head, slot).catch(quiet);
  if (made) {
    stash = { slot, since: made };
    return made;
  }
  const last = hurried() ? await lastSince(slot) : null;
  if (!last) return gatherNow(head, slot);
  afterwards(`candles ${slot}`, () => gatherNow(head, slot));
  return last;
}

/** An hour of TAO in dollars: TaoRate's three, then its high and low. */
export type HourCandle = readonly [t: number, o: number, c: number, h: number, l: number];

const rateCached = cached(
  async (): Promise<{ data: HourCandle[]; asOf: number }> => {
    const now = Date.now();
    const raw = await hlInfo({ type: "candleSnapshot", req: { coin: "TAO", interval: "1h", startTime: now - RATE_DAYS * DAY, endTime: now } });
    if (!Array.isArray(raw) || raw.length < 24) throw Object.assign(new Error("candles: no hourly TAO price"), { name: "BadData" });
    const rows = raw.flatMap((c: { t?: unknown; o?: unknown; c?: unknown; h?: unknown; l?: unknown }): HourCandle[] => {
      const row: HourCandle = [Number(c.t), Number(c.o), Number(c.c), Number(c.h), Number(c.l)];
      return row.every((x) => Number.isFinite(x) && x > 0) && row[3] >= Math.max(row[1], row[2]) && row[4] <= Math.min(row[1], row[2]) ? [row] : [];
    });
    return sized("taohour", { data: rows, asOf: now });
  },
  ["hub-hl-tao-1h-v2"],
  { revalidate: 600, tags: ["hub-hl-tao-1h"] },
);

/** TAO's hourly dollar candles of the last 92 days, oldest first (empty: not read), once per page render. */
export const getTaoHours = cache(async (): Promise<readonly HourCandle[]> => {
  const got = await settle("tao", "Hyperliquid", () => rateCached(), "tao-1h");
  return got.ok ? got.data : [];
});

export type CandleBook = {
  /** When the newest reading was taken (ms). */
  at: number;
  /** One subnet's readings, oldest first, from its registration on. */
  points: (netuid: number) => Point[];
  /** Every subnet's price at each reading after `from` (ms), oldest first: one an hour at least, since the archive has what the public nodes forgot. */
  readings: (from: number) => { ts: number; prices: [netuid: number, tao: number][] }[];
  /** Every subnet's price added up at each reading after `from` (ms), the seed's too (charts/sumPrices.ts). */
  sums: (from: number) => SumRow[];
  /** TAO's dollar price by the hour (empty: not known, the pages then show TAO only). */
  rate: TaoRate;
  /** TAO's dollar price now, or null. */
  taoUsd: number | null;
  /** When a subnet was registered (ms), or null. */
  since: (netuid: number, registeredAt: number) => number;
  /** When its trading opened (ms); null: nobody can trade it yet. 0: not known. */
  opened: (netuid: number) => number | null;
};

/** Every subnet's readings, once per page render. Never throws: what could not be read is a gap. */
export const getCandleBook = cache(async (): Promise<CandleBook> => {
  // the screener's own three readings (1H, 4H and 1D back, one archive read for all): what a new deploy has at once. The
  // archive hands over the hours a few at a time, and until the one from a day ago was in, every "24 hours" stood empty
  // and the subnet list said "0 up 0 down" (Dec 29, 2026). Added here, not in the ten minutes' entry, which may be older.
  // It is asked for beside the rest and waited for only so long: the screener gives the whole book 20 seconds.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const recentSoon = Promise.race([
    getSubnetRecent().then((r) => (r.ok ? r.data : null)),
    new Promise<SubnetRecent | null>((done) => (timer = setTimeout(() => done(lastGood<SubnetRecent>("bt-recent")?.data ?? null), RECENT_WAIT_MS))),
  ]).finally(() => clearTimeout(timer));
  const [snap, rate, marks] = await Promise.all([getBittensor(), getTaoHours(), getMarks()]);
  const head = snap.ok ? snap.data.network.block : null;
  let since: Since = { t: [], p: {}, v: {} };
  if (head !== null) {
    since = await readSince(head).catch((e: Error) => {
      console.warn(`[hub] candles: ${e?.message}`);
      return since;
    });
  }
  const seedEnd = seed.t[seed.t.length - 1] ?? 0;
  const recent = await recentSoon;
  if (recent) since = withReadings(since, recent.anchors, seedEnd);
  const mark = marks.ok ? (marks.data.coins.find((c) => c.coin === "TAO")?.markPx ?? null) : null;
  const rows = rate.map(([t, o, c]) => [t, o, c] as const);
  const nowRow = snap.ok ? new Map(snap.data.subnets.map((s) => [s.netuid, s])) : null;
  const nowAt = snap.ok ? snap.asOf : 0;
  const memo = new Map<number, Point[]>();
  return {
    at: Math.max(seedEnd, since.t.at(-1) ?? 0, nowAt),
    points: (netuid) => {
      const hit = memo.get(netuid);
      if (hit) return hit;
      const row = nowRow?.get(netuid);
      const start = row?.startBlock ?? seed.open[netuid]?.[0] ?? null;
      const out = seedPoints(seed, netuid, start);
      const reg = row?.registeredAt ?? seed.reg[netuid]?.[0] ?? 0;
      // the slot changed hands since the seed: its old readings are another project's
      if (reg !== (seed.reg[netuid]?.[0] ?? reg)) out.length = 0;
      // nobody can trade it yet: its price is only the one the chain starts it at
      if (row && !row.started) {
        memo.set(netuid, []);
        return [];
      }
      const from = Math.max(reg, start ?? 0) > seed.head ? regTime(Math.max(reg, start ?? 0), head, nowAt) : 0;
      let sum = out.at(-1)?.[2] ?? 0;
      const px = since.p[netuid] ?? "";
      const vol = since.v[netuid] ?? "";
      since.t.forEach((t, k) => {
        const p = unpackPrice(px, k);
        const rise = unpackVol(vol, k);
        sum += rise ?? 0;
        if (p !== null && t >= from && t > (out.at(-1)?.[0] ?? 0)) out.push([t, p, rise === null ? null : sum]);
      });
      const p = row?.priceTao;
      if (p && p > 0 && nowAt > (out.at(-1)?.[0] ?? 0)) out.push([nowAt, p, null]);
      memo.set(netuid, out);
      return out;
    },
    readings: (from) =>
      since.t.flatMap((ts, k) => {
        if (ts <= from) return [];
        const prices = Object.entries(since.p).flatMap(([n, px]): [number, number][] => {
          const p = unpackPrice(px, k);
          return p === null ? [] : [[Number(n), p]];
        });
        return [{ ts, prices }];
      }),
    sums: (from) => [...sumRows(seed, from), ...sumRows(since, Math.max(from, seedEnd))],
    rate: rows,
    taoUsd: mark ?? rows.at(-1)?.[2] ?? null,
    opened: (netuid) => {
      const row = nowRow?.get(netuid);
      if (row && !row.started) return null;
      const at = seed.open[netuid];
      if (at && (row?.startBlock ?? at[0]) === at[0]) return at[1];
      return row?.startBlock ? regTime(row.startBlock, head, nowAt) : 0;
    },
    since: (netuid, registeredAt) => (seed.reg[netuid]?.[0] === registeredAt ? seed.reg[netuid][1] : regTime(registeredAt, head, nowAt)),
  };
});

/** A block's time counted back from the snapshot: for a subnet newer than the seed only (days at most). */
const regTime = (block: number, head: number | null, at: number): number => (head === null ? 0 : blockTime(block, head, at));
