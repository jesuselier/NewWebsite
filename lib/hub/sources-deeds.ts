import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { DAY_PARTS, DEED_DAY, DEED_DAYS, DEED_PART, LIST_DAYS, TIME_EVERY, addDeed, deedKey, deedsIn, listOfDay, newPart, packDay, packList, packPart, partsOf, unpackPart, wireDay, wireList, type Part } from "./deeds";
import seed from "@/data/deeds/index.json";
import { cached } from "./cached";
import { whalesNow } from "./sources-tape";
import { holdersCached } from "./sources-whales";
import { storeOpen, storeRun } from "./store";
import { rawOfAddress, type TapeCodes } from "./tape";
import { cover, nextHole, type Range } from "./tradeBook";

// What every wallet did, of the past ninety days (Dec 31, 2026; deeds.ts says why). Noted while the subnets' trades are read
// (sources-trades.ts), from the same answers: a block is read once. Only the days before those trades begin are read for
// this alone, the newest first, some thousands of blocks each time the clock comes, until all of them are there; from then
// on it's the sixty blocks of the past twelve minutes.
//
// Kept in the site's store: one field for each four hours (deeds.ts packPart, some 34 KB, and never more than 150) and which
// blocks were read. The days up to the evening this was made came with the site (data/deeds, scripts/build-deeds-seed.mjs):
// the clock would have taken days for them.

const NOTES = "deeds-2";
/** As they were kept before, without what each deed was. */
const OLD = ["deeds-1", "deeds-acts-1"] as const;
const KEEP_S = 100 * 86_400;
const BACK = DEED_DAYS * DEED_DAY;
/** A day's notes stay in memory this long, a whole day's for good. */
const FRESH_MS = 60_000;
const SEED = seed as { from: number; to: number };
const seeded = (from: number, to: number): boolean => from >= SEED.from && to <= SEED.to;

const parse = <T>(text: unknown): T | null => (typeof text === "string" ? (JSON.parse(text) as T) : null);
const bytesOf = (text: unknown): Uint8Array | null => (typeof text === "string" ? new Uint8Array(Buffer.from(text, "base64")) : null);
/** Which blocks were read: those that came with the site, and those since. */
const readOf = (text: unknown): Range[] => cover(parse<Range[]>(text) ?? [], SEED.to ? [[SEED.from, SEED.to]] : []);

/** One reading's notes: `see` each block's events, and `save` them when all were seen. `ts`: when the block was, ms. */
export type Notes = { see: (events: Uint8Array, block: number, ts: number | null) => void; save: (from: number, to: number) => Promise<void> };
export type Clerk = { /** The newest blocks that nobody noted yet; null: all of them are. */ hole: (head: number, most: number) => Range | null; notes: () => Notes };

let holders: { at: number; keys: ReadonlySet<number> } | null = null;
async function holdersNow(): Promise<ReadonlySet<number>> {
  if (holders && Date.now() - holders.at < 3_600_000) return holders.keys;
  const raw = Buffer.from(await holdersCached(), "base64");
  holders = { at: Date.now(), keys: new Set(new Uint32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length))) };
  return holders.keys;
}

/** For one round of reading; one server at a time makes one (sources-trades.ts holds the lock). */
export async function clerk(codes: TapeCodes): Promise<Clerk> {
  const [keys, whales, [text]] = await Promise.all([holdersNow(), whalesNow(), storeRun([["HGET", NOTES, "read"]])]);
  let read = readOf(text);
  const big = new Set([...whales.whales.map((x) => x.w), ...whales.movers.map((x) => x.w), ...Object.keys(whales.who)].map((w) => deedKey(rawOfAddress(w))));
  return {
    hole: (head, most) => nextHole(read, head, BACK, most),
    notes: () => {
      const parts = new Map<number, Part>();
      return {
        see(events, block, ts) {
          const part = Math.floor(block / DEED_PART);
          const to = parts.get(part) ?? parts.set(part, newPart()).get(part)!;
          const place = block - part * DEED_PART;
          if (ts && place % TIME_EVERY === 0) to.times[place / TIME_EVERY] = Math.round(ts / 1_000);
          for (const [key, d] of deedsIn(events, codes, (k) => keys.has(k) || big.has(k))) addDeed(to, key, place, d);
        },
        async save(from, to) {
          const next = cover(read, [[from, to]]).slice(0, 40);
          const ps = [...parts.keys()];
          const [had] = (ps.length ? await storeRun([["HMGET", NOTES, ...ps]]) : [[]]) as [unknown[]];
          const fields = ps.flatMap((p, i) => {
            const was = bytesOf(had[i]);
            const all = was ? unpackPart(was) : newPart();
            const mine = parts.get(p)!;
            mine.times.forEach((t, j) => (all.times[j] ||= t));
            for (const [key, m] of mine.deeds) for (const [place, d] of m ?? []) addDeed(all, key, place, d);
            return [p, Buffer.from(packPart(all)).toString("base64")];
          });
          // the parts that are now older than ninety days go
          const old = Math.floor((next[0][1] - BACK) / DEED_PART) - 1;
          await storeRun([["HSET", NOTES, "read", JSON.stringify(next), ...fields], ["HDEL", NOTES, old, old - 1], ["EXPIRE", NOTES, KEEP_S], ["DEL", ...OLD]]);
          read = next;
        },
      };
    },
  };
}

/** How many of the ninety days are noted by now, for the clock's answer; null: no store. */
export async function daysNoted(): Promise<number | null> {
  if (!storeOpen) return null;
  const [text] = await storeRun([["HGET", NOTES, "read"]]);
  return Math.round((1_000 * readOf(text).reduce((sum, [from, to]) => sum + to - from + 1, 0)) / DEED_DAY) / 1_000;
}

/** A day that came with the site. */
const fromSeed = async (day: number): Promise<Uint8Array | null> => readFile(path.join(process.cwd(), "data", "deeds", `${day}.bin`)).then((b) => new Uint8Array(b), () => null);

/** A day as the store has it, `whole` once every block of it was read. */
async function fromStore(day: number, old: Uint8Array | null): Promise<{ body: Uint8Array; whole: boolean } | null> {
  const [first, last] = [day * DEED_DAY, (day + 1) * DEED_DAY - 1];
  const ids = Array.from({ length: DAY_PARTS }, (_, i) => day * DAY_PARTS + i);
  const [[text, ...got]] = (await storeRun([["HMGET", NOTES, "read", ...ids]])) as [unknown[]];
  const had = new Map(old ? partsOf(old).parts : []);
  const parts = ids.flatMap((id, i): [number, Uint8Array][] => {
    const b = bytesOf(got[i]) ?? had.get(id);
    return b ? [[id, b]] : [];
  });
  const read = readOf(text).flatMap(([from, to]): Range[] => (from <= last && to >= first ? [[Math.max(from, first), Math.min(to, last)]] : []));
  if (!parts.length || !read.length) return null;
  return { body: packDay(read, parts), whole: read.length === 1 && read[0][0] === first && read[0][1] === last };
}
/** A whole day, for good: every server that starts would else take it from the store again. */
const storedDay = cached(async (day: number): Promise<string> => {
  const got = await fromStore(day, null);
  if (!got?.whole) throw new Error(`deeds: day ${day} is not whole`);
  return Buffer.from(got.body).toString("base64");
}, ["hub-deeds-day", NOTES], { revalidate: false });

const days = new Map<number, { at: number; whole: boolean; body: Uint8Array }>();
let known: { at: number; read: readonly Range[] } = { at: 0, read: [] };
/** The first day anything is noted of, as far as this server has looked; null: it hasn't. */
export const notedSince = (): number | null => (known.read.length ? Math.floor(Math.min(...known.read.map(([from]) => from)) / DEED_DAY) : null);
const learn = async (): Promise<void> => {
  if (storeOpen && Date.now() - known.at > FRESH_MS) known = { at: Date.now(), read: readOf((await storeRun([["HGET", NOTES, "read"]]))[0]) };
};
/** A day's notes, for everybody the same; null: nothing of it was read. */
export async function dayDeeds(day: number): Promise<{ body: Uint8Array; whole: boolean } | null> {
  const held = days.get(day);
  if (held && (held.whole || Date.now() - held.at < FRESH_MS)) return held;
  const keep = ({ body, whole }: { body: Uint8Array; whole: boolean }) => {
    const got = { at: Date.now(), whole, body };
    days.set(day, got);
    for (const d of days.keys()) if (days.size > 40 && d !== day) days.delete(d);
    return got;
  };
  const [first, last] = [day * DEED_DAY, (day + 1) * DEED_DAY - 1];
  const old = last >= SEED.from && first <= SEED.to ? await fromSeed(day) : null;
  if (old && seeded(first, last)) return keep({ body: old, whole: true });
  if (!storeOpen) return null;
  await learn();
  if (!old && known.read.some(([from, to]) => from <= first && to >= last)) {
    const text = await storedDay(day).catch(() => null);
    if (text) return keep({ body: bytesOf(text)!, whole: true });
  }
  const got = await fromStore(day, old);
  return got && keep(got);
}

const squeeze = promisify(gzip);
/** What was packed of it, as long as a server holds the thing itself: some 40 ms for a day. */
const packed = new WeakMap<Uint8Array, Promise<Uint8Array>>();
/** A day, or a list, packed for the way to the browser (deeds.ts wireDay, wireList): two thirds of a day's bytes, under half of a list's. */
export function packedFor(body: Uint8Array, list: boolean): Promise<Uint8Array> {
  const had = packed.get(body);
  if (had) return had;
  const got = squeeze(list ? wireList(body) : wireDay(body), { level: 9 });
  packed.set(body, got);
  return got;
}

/** Who did something on a whole day (three bytes a wallet, some 10 KB): worked out once. */
const dayList = cached(async (day: number): Promise<string> => {
  const body = seeded(day * DEED_DAY, (day + 1) * DEED_DAY - 1) ? await fromSeed(day) : await fromStore(day, null).then((got) => (got?.whole ? got.body : null));
  if (!body) throw new Error(`deeds: day ${day} is not whole`);
  return Buffer.from(new Uint32Array(listOfDay(body)).buffer).toString("base64");
}, ["hub-deeds-list", NOTES], { revalidate: false });

const lists = new Map<number, { whole: string; body: Uint8Array }>();
/** Who did something on which of the 32 days from `n` * 32 on (deeds.ts), for everybody the same. `whole`: every one of them was read, so it never changes. Null: none was. */
export async function daysList(n: number): Promise<{ body: Uint8Array; whole: boolean } | null> {
  await learn();
  const ids = Array.from({ length: LIST_DAYS }, (_, i) => n * LIST_DAYS + i);
  const has = ids.map((d) => cover(known.read, [[SEED.from, SEED.to]]).some(([from, to]) => from <= d * DEED_DAY && to >= (d + 1) * DEED_DAY - 1));
  if (!has.includes(true)) return null;
  const held = lists.get(n);
  const whole = !has.includes(false);
  if (held?.whole === has.join()) return { body: held.body, whole };
  const days = await Promise.all(ids.map((d, i) => (has[i] ? dayList(d).then((text) => {
    const raw = Buffer.from(text, "base64");
    return new Uint32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  }, () => null) : null)));
  const body = packList(days);
  // one that could not be had this time is asked for again
  if (days.every((d, i) => !has[i] || d)) lists.set(n, { whole: has.join(), body });
  return { body, whole: whole && !days.includes(null) };
}
