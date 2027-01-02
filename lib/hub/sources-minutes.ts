import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { joinHours, KEEP_H, putIn, readMinutes, rowName, type Mark, type Minutes } from "./minutes";
import { BT_RPC, BT_RPC_FALLBACK, createRpc } from "./sources";
import { storeOpen, storeRun } from "./store";
import { HOUR } from "./subnetCandles";

// Every subnet's minutes of the last two days (Jan 1, 2027; lib/hub/minutes.ts says why they are ours), in one hash:
//   <n>:<hour>   one hour of one subnet, packed
//   at           the last block read, and every pool's counter there
// The clock comes every twelve minutes and the public node has the blocks of the last 47, so three turns may fail before
// a minute is lost (a browser then reads that one itself). Three commands a turn and one an answer: the store counts each.
// data/minutes has the day before the release that brought this (scripts/build-minute-seed.mjs); nothing is asked of it
// once that is two days ago.

const BOOK = "minutes";
const AT = "at";
const KEEP_S = 3 * 86_400;
/** Blocks whose state the public nodes still hold, with room. */
const PUBLIC = 225;
/** The newest blocks may still be made anew. */
const SETTLED = 2;

/** By the clock (api/hub/whales/tick): the minutes since the last time. How many. */
export async function minuteTick(): Promise<number> {
  if (!storeOpen) return 0;
  const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + 90_000 });
  const [[[at]], [head]] = (await Promise.all([storeRun([["HMGET", BOOK, AT]]), rpc.batch([["chain_getHeader", []]])])) as [[[string | null]], [{ number?: string } | null]];
  const tip = Number(head?.number);
  if (!(tip > 0)) throw new Error("minutes: no newest block");
  const was = at ? (JSON.parse(at) as Mark) : null;
  const got = await readMinutes((calls) => rpc.batch(calls), was, tip - SETTLED, PUBLIC);
  if (!got?.reads.length) return 0;
  const { reads, before, mark } = got;
  const hours = [...new Set(reads.map((r) => Math.floor(r.m / 60)))];
  const nets = mark.c.map(([n]) => n);
  const names = hours.flatMap((h) => nets.map((n) => rowName(n, h)));
  const [had] = (await storeRun([["HMGET", BOOK, ...names]])) as [(string | null)[]];
  const has = new Map(names.map((name, i) => [name, had[i]]));
  const rows = putIn((name) => has.get(name), reads, before);
  // the first turn in an hour puts away the ones that are too old, and a few before them should a turn have been missed
  const fresh = !was || hours.length > 1 || reads[0].m % 60 === 0;
  const old = [0, 1, 2].flatMap((k) => nets.map((n) => rowName(n, hours.at(-1)! - KEEP_H - k)));
  await storeRun([["HSET", BOOK, AT, JSON.stringify(mark), ...[...rows].flat()], ...(fresh ? [["HDEL", BOOK, ...old], ["EXPIRE", BOOK, KEEP_S]] : [])]);
  return reads.length;
}

type Seed = { hour: number; rows: string[] };
const seedOf = (n: number): Promise<Seed | null> => readFile(path.join(process.cwd(), "data", "minutes", `${n}.json`), "utf8").then((x) => JSON.parse(x) as Seed, () => null);

/** One subnet's minutes of the last two days (null: none). Throws when the store does not answer. */
export async function getMinutes(n: number): Promise<Minutes | null> {
  const from = Math.floor(Date.now() / HOUR) - KEEP_H + 1;
  const hours = Array.from({ length: KEEP_H }, (_, i) => from + i);
  const [[rows], seed] = await Promise.all([storeOpen ? (storeRun([["HMGET", BOOK, ...hours.map((h) => rowName(n, h))]]) as Promise<[(string | null)[]]>) : ([[]] as [(string | null)[]]), seedOf(n)]);
  return joinHours(from, hours.map((_, i) => rows[i]), hours.map((h) => seed?.rows[h - seed.hour]));
}
