import "server-only";
import { afterwards } from "./cached";
import { dayHalves, HALF, packHalves, soldRow, type Halves } from "./halfHours";
import halfIndex from "./halfIndex.json";
import { putReady, sureReady, takeReady } from "./ready";
import { archiveTurn, getBittensor } from "./sources";
import { getCandleBook, readPrices, type HourReading } from "./sources-candles";
import { DAY, packPrice, packVol, startOf, unpackPrice, unpackVol, type Point } from "./subnetCandles";

// The half hours since the files were made (Jan 1, 2027; lib/hub/halfHours.ts says why they are ours). In the store:
//   edge:<k>   every subnet's price and its counter of all TAO traded, at the last block before one half hour ends: read
//              from the public node within 45 minutes of it, by the clock that comes every twelve, and kept three days
//   half:<d>   one whole day (UTC) of every subnet, put together from those and the candles' readings ten minutes apart,
//              once it is over, and kept until the files have it
// What was traded in the last 28 hours before the files' end comes along with their index (`sold`), so nothing older than
// that end is read again: the archive lends a server little, and for hours at a time nothing (Jan 1, 2027).
// One lookup for all of a kind, when a server starts and when a new one is due: the store counts each command.

const INDEX = halfIndex as unknown as { v: string; end: number; nets: Record<string, [reg: number, first: number]>; sold: Record<string, string> };
/** The chart's own answer covers this much, and the day before today must still be in it when the day is put together. */
const REACH = 28 * 2 + 1;
const EDGE_S = 3 * 86_400;
const DAY_S = 200 * 86_400;
/** Blocks whose state the public nodes still hold, with room. */
const PUBLIC = 225;
/** The store is not asked again for what it did not have until then. */
const ASK_MS = 5 * 60_000;
/** Older ends of half hours the clock reads from the archive in one turn, when it missed them. */
const LATE = 4;

type Edge = HourReading;
const edges = new Map<number, Edge>();
let asked = 0;
const edgeName = (end: number): string => `edge:${end / HALF}`;
type Head = { b: number; t: number };

async function headOf(): Promise<Head | null> {
  const snap = await getBittensor();
  return snap.ok ? { b: snap.data.network.block, t: snap.asOf } : null;
}
/** The ends of the half hours the chart's own answer shows, the newest first. */
const endsOf = (head: Head): number[] => Array.from({ length: REACH }, (_, i) => startOf(head.t, HALF) - i * HALF);
/** The last block before `end`, at twelve seconds a block. */
const blockOf = (end: number, head: Head): number => head.b - Math.floor((head.t - end) / 12_000) - 1;

/** What the store has of them; never throws. */
async function known(head: Head): Promise<void> {
  const want = endsOf(head);
  for (const end of edges.keys()) if (end < head.t - REACH * HALF) edges.delete(end);
  const none = want.filter((end) => !edges.has(end));
  if (!none.length || Date.now() - asked < ASK_MS) return;
  asked = Date.now();
  (await takeReady(none.map(edgeName))).forEach((got, i) => got && edges.set(none[i], JSON.parse(got.body) as Edge));
}

let reading: Promise<void> | null = null;
/** Reads the ends nobody has: new ones from the public node, and `late` older ones from the archive, which has little room. */
const readEdges = (head: Head, late: number): Promise<void> =>
  (reading ??= (async () => {
    await known(head);
    let left = late;
    for (const end of endsOf(head)) {
      if (edges.has(end) || end < INDEX.end) continue;
      const near = head.b - blockOf(end, head) < PUBLIC;
      if (!near && left-- <= 0) break;
      const b = blockOf(end, head);
      const one = (x: number) => (near ? readPrices(x, true) : archiveTurn(`half hour ${end / HALF}`, () => readPrices(x, false)));
      let got = await one(b);
      // the chain missed a block or two since, or the newest one's time was the clock's: the one before the half hour's end is beside it
      const off = Math.floor((end - 1 - got.t) / 12_000);
      if (off && Math.abs(off) < 20) got = await one(b + off);
      if (got.t >= end) continue;
      edges.set(end, got);
      await putReady([{ name: edgeName(end), at: Date.now(), body: JSON.stringify(got) }], EDGE_S);
    }
  })().finally(() => {
    reading = null;
  }));

const of = (rows: readonly [number, number][], n: number): number | null => rows.find((x) => x[0] === n)?.[1] ?? null;
/**
 * One subnet at the ends of the last 28 hours' half hours, for the chart's own answer: the prices, and what was traded in
 * each half hour between two of them (packed, from the half hour `s0` on). What is not there yet is read once the answer
 * is on its way.
 */
export async function getEdges(n: number): Promise<{ points: Point[]; s0: number; s: string } | null> {
  const head = await headOf();
  if (!head) return null;
  await known(head);
  const ends = endsOf(head).reverse();
  if (!edges.has(ends.at(-1)!)) afterwards("half hours", () => readEdges(head, 0));
  const own = ends.map((end) => edges.get(end) ?? null);
  const points = own.flatMap((e): Point[] => {
    const p = e && of(e.p, n);
    // (its counter is left out: the candles' own counts from another day on)
    return p ? [[e!.t, p, null]] : [];
  });
  const sold = own.slice(1).map((e, i) => {
    const [was, now] = [own[i] && of(own[i]!.v, n), e && of(e.v, n)];
    return was != null && now != null && now >= was ? now - was : null;
  });
  return points.length ? { points, s0: ends[0] / HALF, s: soldRow(ends[0] / HALF, sold, INDEX.sold[n] ?? "", INDEX.end) } : null;
}

// ---------- whole days

type Days = { /** Ends of half hours in it that were read. */ n: number; of: Record<string, Pick<Halves, "p" | "v">> };
const days = new Map<number, Days>();
const sought = new Map<number, number>();
const dayName = (day: number): string => `half:${day / DAY}`;

/** Puts yesterday together, and again when more of it was read. How many ends of its half hours it has, of 48. */
async function keepDay(head: Head): Promise<number> {
  // (half an hour after midnight: its last readings ten minutes apart are in by then)
  const day = startOf(head.t - HALF, DAY) - DAY;
  const need = Array.from({ length: 49 }, (_, i) => day + i * HALF).filter((end) => end >= INDEX.end);
  if (!need.length) return 48;
  if (!days.has(day)) {
    const [got] = await sureReady([dayName(day)]);
    if (got) days.set(day, JSON.parse(got.body) as Days);
  }
  const n = need.filter((end) => edges.has(end)).length;
  if (n <= (days.get(day)?.n ?? 0)) return days.get(day)?.n ?? 0;
  const book = await getCandleBook();
  const rows = book.readings(day - 1).filter((r) => r.ts < day + DAY);
  const all = new Set(rows.flatMap((r) => r.prices.map((x) => x[0])));
  const made: Days = { n, of: {} };
  for (const id of all) {
    const row = dayHalves(day, rows.map((r) => ({ t: r.ts, p: of(r.prices, id) })), (end) => {
      const e = edges.get(end);
      return e ? { p: of(e.p, id), v: of(e.v, id) } : null;
    });
    made.of[id] = { p: row.flatMap((x) => x.p.map(packPrice)).join(""), v: row.map((x) => packVol(x.v)).join("") };
  }
  days.set(day, made);
  await putReady([{ name: dayName(day), at: Date.now(), body: JSON.stringify(made) }], DAY_S);
  return n;
}

/** By the clock (api/hub/whales/tick): the half hours that ended since, and yesterday once it is over. */
export async function halfTick(): Promise<void> {
  const head = await headOf();
  if (!head) return;
  await readEdges(head, LATE).catch((e: Error) => e?.name !== "Deferred" && console.warn(`[hub] half hours: ${e?.message}`));
  await keepDay(head);
}

/** One subnet's whole days since the files were made, in one row (null: none yet). */
export async function getHalfDays(n: number): Promise<Halves | null> {
  const today = startOf(Date.now(), DAY);
  const want: number[] = [];
  for (let day = startOf(INDEX.end, DAY); day < today; day += DAY) want.push(day);
  const none = want.filter((day) => !days.has(day) && Date.now() - (sought.get(day) ?? 0) > ASK_MS);
  for (const day of none) sought.set(day, Date.now());
  if (none.length) (await sureReady(none.map(dayName))).forEach((got, i) => got && days.set(none[i], JSON.parse(got.body) as Days));
  const rows = want.flatMap((day) => {
    const own = days.get(day)?.of[n];
    return Array.from({ length: 48 }, (_, i) => ({ p: [0, 1, 2].map((j) => (own ? unpackPrice(own.p, 3 * i + j) : null)), v: own ? unpackVol(own.v, i) : null }));
  });
  return want.length ? packHalves(want[0] / HALF, rows) : null;
}

/** Whose files there are: none for a subnet that came after them, or whose place another one had then. */
export const halfFiles = (n: number, registered: number): string | null => (INDEX.nets[n]?.[0] === registered ? INDEX.v : null);
