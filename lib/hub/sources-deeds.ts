import "server-only";
import { DEED_DAY, DEED_DAYS, DEED_PART, LOTS, addDeeds, deedKey, deedsIn, lotOf, mergeActs, packDeeds, unpackDeeds, type Deeds, type WhaleActs } from "./deeds";
import { whalesNow } from "./sources-tape";
import { holdersCached } from "./sources-whales";
import { storeOpen, storeRun } from "./store";
import { actOf, rawOfAddress, type TapeCodes } from "./tape";
import { cover, nextHole, type Range } from "./tradeBook";

// Who did something in which block, of the past thirty days (Dec 31, 2026; deeds.ts says why). Noted while the subnets'
// trades are read (sources-trades.ts), from the same answers: a block is read once. Only the days before those trades begin
// are read for this alone, the newest first, some thousands of blocks each time the clock comes, until the month is whole; from then on it's
// the sixty blocks of the past twelve minutes.
//
// Kept in the site's store: one field for each four hours (deeds.ts packDeeds, some 11 KB), one for each wallet on whale
// watch with what its deeds were, and which blocks were read.

const NOTES = "deeds-1";
const ACTS = "deeds-acts-1";
const KEEP_S = 40 * 86_400;
const BACK = DEED_DAYS * DEED_DAY;
/** A day's notes stay in memory this long, a whole day's for good. */
const FRESH_MS = 60_000;

const parse = <T>(text: unknown): T | null => (typeof text === "string" ? (JSON.parse(text) as T) : null);
const bytesOf = (text: unknown): Uint8Array => new Uint8Array(typeof text === "string" ? Buffer.from(text, "base64") : []);

/** One reading's notes: `see` each block's events, and `save` them when all were seen. */
export type Notes = { see: (events: Uint8Array, block: number) => void; save: (from: number, to: number) => Promise<void> };
export type Clerk = { /** The newest blocks that nobody noted yet; null: the month is whole. */ hole: (head: number, most: number) => Range | null; notes: () => Notes };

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
  let read = parse<Range[]>(text) ?? [];
  const big = new Map([...new Set([...whales.whales.map((x) => x.w), ...whales.movers.map((x) => x.w), ...Object.keys(whales.who)])].map((w) => rawOfAddress(w)).map((raw): [number, string] => [deedKey(raw), raw]));
  return {
    hole: (head, most) => nextHole(read, head, BACK, most),
    notes: () => {
      const parts = new Map<number, Deeds>();
      const acts = new Map<string, WhaleActs>();
      return {
        see(events, block) {
          const part = Math.floor(block / DEED_PART);
          const to = parts.get(part) ?? parts.set(part, new Map()).get(part)!;
          for (const [key, traded] of deedsIn(events, codes, (k) => keys.has(k) || big.has(k))) {
            addDeeds(to, key, block - part * DEED_PART, traded);
            const w = big.get(key);
            if (w) acts.set(w, [...(acts.get(w) ?? []), [block, traded ? actOf(events, codes, w, 0) : []]]);
          }
        },
        async save(from, to) {
          const next = cover(read, [[from, to]]).slice(0, 40);
          const [ps, ws] = [[...parts.keys()], [...acts.keys()]];
          const asks: (string | number)[][] = [...(ps.length ? [["HMGET", NOTES, ...ps]] : []), ...(ws.length ? [["HMGET", ACTS, ...ws]] : [])];
          const had = (asks.length ? await storeRun(asks) : []) as unknown[][];
          const [wasParts, wasActs] = [ps.length ? had[0] : [], ws.length ? had[had.length - 1] : []];
          const least = next[0][1] - BACK;
          const fields = ps.flatMap((p, i) => {
            const all = unpackDeeds(bytesOf(wasParts[i]));
            for (const [key, m] of parts.get(p)!) for (const [place, traded] of m) addDeeds(all, key, place, traded);
            return [p, Buffer.from(packDeeds(all)).toString("base64")];
          });
          const mine = ws.flatMap((w, i) => [w, JSON.stringify(mergeActs(parse<WhaleActs>(wasActs[i]) ?? [], acts.get(w)!, least))]);
          // the part that is now older than a month goes
          const old = Math.floor(least / DEED_PART) - 1;
          await storeRun([
            ["HSET", NOTES, "read", JSON.stringify(next), ...fields], ["HDEL", NOTES, old, old - 1], ["EXPIRE", NOTES, KEEP_S],
            ...(mine.length ? [["HSET", ACTS, ...mine], ["EXPIRE", ACTS, KEEP_S]] : []),
          ]);
          read = next;
        },
      };
    },
  };
}

/** How many days of the month are noted by now, for the clock's answer; null: no store. */
export async function daysNoted(): Promise<number | null> {
  if (!storeOpen) return null;
  const [text] = await storeRun([["HGET", NOTES, "read"]]);
  return Math.round((1_000 * (parse<Range[]>(text) ?? []).reduce((sum, [from, to]) => sum + to - from + 1, 0)) / DEED_DAY) / 1_000;
}

const days = new Map<number, { at: number; whole: boolean; body: Uint8Array }>();
/** A day's notes, for everybody the same; null: nothing of it was read. */
export async function dayDeeds(day: number): Promise<{ body: Uint8Array; whole: boolean } | null> {
  if (!storeOpen) return null;
  const known = days.get(day);
  if (known && (known.whole || Date.now() - known.at < FRESH_MS)) return known;
  const per = DEED_DAY / DEED_PART;
  const first = day * per;
  const [[text, ...parts]] = (await storeRun([["HMGET", NOTES, "read", ...Array.from({ length: per }, (_, i) => first + i)]])) as [unknown[]];
  if (parts.every((p) => typeof p !== "string")) return null;
  const all: Deeds = new Map();
  parts.forEach((p, i) => unpackDeeds(bytesOf(p), i * DEED_PART, undefined, all));
  const whole = (parse<Range[]>(text) ?? []).some(([from, to]) => from <= day * DEED_DAY && to >= (day + 1) * DEED_DAY - 1);
  const got = { at: Date.now(), whole, body: packDeeds(all, Infinity) };
  days.set(day, got);
  for (const d of days.keys()) if (days.size > DEED_DAYS + 5 && d < day - DEED_DAYS) days.delete(d);
  return got;
}

/** What the wallets of one lot of whale watch did, by their 32 bytes in hex. */
export async function whaleLot(lot: string): Promise<Record<string, WhaleActs>> {
  if (!storeOpen || !LOTS.includes(lot)) return {};
  const whales = await whalesNow();
  const ws = [...new Set([...whales.whales, ...whales.movers].map((x) => rawOfAddress(x.w)).concat(Object.keys(whales.who).map(rawOfAddress)))].filter((w) => lotOf(w) === lot);
  if (!ws.length) return {};
  const [got] = (await storeRun([["HMGET", ACTS, ...ws]])) as [unknown[]];
  return Object.fromEntries(ws.flatMap((w, i) => (typeof got[i] === "string" ? [[w, parse<WhaleActs>(got[i])!]] : [])));
}
