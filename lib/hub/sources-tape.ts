import "server-only";
import { BT_RPC, BT_RPC_FALLBACK, createRpc, type Rpc } from "./sources";
import { deskText, type WhalesDesk } from "./sources-desk";
import { KEY, uintLE } from "./burnsLive";
import { EVENTS_KEY, bytesOfHex, tradesOf, type TapeCodes, type TapeStart, type Trade } from "./tape";

// The last blocks' trades, for the live tape's start (Dec 28, 2026; api/hub/tape). The member's browser used to read those
// 30 blocks' whole events itself, about 1 MB on a phone, to keep a hundred trades of them; now a server does, once for
// everybody it answers, and sends the trades. What comes after, the browser still hears from the chain itself.
//
// Each block's own time comes with its events (Dec 29, 2026): counted from the moment we asked, 12 s a block, the older
// trades read up to 12 s too young and stood as "Now" under newer ones that said "12s".

export const TAPE_BACK = 30;
/** Half a block: an answer any older could end two blocks before the first one the browser hears, and the one between would be in neither. */
const FRESH_MS = 6_000;
const kept = new Map<number, { ts: number | null; trades: TapeStart["trades"] }>();
let last: { at: number; got: TapeStart } | null = null;
let asking: Promise<TapeStart> | null = null;

/** The numbers a trade is told by, of the runtime that runs now. */
export async function codesNow(): Promise<TapeCodes> {
  return (await whalesNow()).codes;
}
/** Whale watch as it was made last. */
export async function whalesNow(): Promise<WhalesDesk["whales"]> {
  const desk = await deskText("whales");
  if (!desk) throw new Error("tape: no codes");
  return (JSON.parse(desk.body) as WhalesDesk).whales;
}

export type BlockRead = { block: number; ts: number | null; trades: Trade[] };
/** The names of all of them are one question: the node counts questions. */
async function namesOf(rpc: Rpc, blocks: readonly number[]): Promise<string[]> {
  const [hashes] = (await rpc.batch([["chain_getBlockHash", [[...blocks]]]])) as [string[]];
  if (!Array.isArray(hashes) || hashes.length !== blocks.length) throw new Error("tape: no blocks");
  return hashes;
}
/** Somebody else who wants a block's events; `ts`: when it was, ms, where that was asked. */
export type Also = (events: Uint8Array, block: number, ts: number | null) => void;
function readOf(block: number, events: string | null | undefined, now: string | null | undefined, codes: TapeCodes, also?: Also): BlockRead[] {
  if (!events) return [];
  const ts = Number(uintLE(now) ?? 0) || null;
  const bytes = bytesOfHex(events);
  also?.(bytes, block, ts);
  return [{ block, ts, trades: tradesOf(bytes, codes, block, ts ?? 0) }];
}
/** The trades of up to 50 blocks, each with its own time; a block that was not read is left out. `also`: what else somebody wants of each one's events. */
export async function readBlocks(rpc: Rpc, blocks: readonly number[], codes: TapeCodes, also?: Also): Promise<BlockRead[]> {
  const hashes = await namesOf(rpc, blocks);
  const raws = await rpc.batchSettled(hashes.map((h) => ["state_queryStorageAt", [[EVENTS_KEY, KEY.now], h]]));
  return raws.flatMap((r, i) => {
    const changes = r.ok ? (r.result as { changes?: [string, string | null][] }[] | null)?.[0]?.changes : null;
    const of = (key: string) => changes?.find((c) => c[0] === key)?.[1];
    return readOf(blocks[i], of(EVENTS_KEY), of(KEY.now), codes, also);
  });
}
/**
 * The same of older blocks, from the archive: it has a budget for what people ask of the past, and there a
 * state_queryStorageAt costs several times what the same value does by state_getStorage (Dec 31, 2026: no more than some 190
 * blocks at once and 8 a second, against a thousand and 18). `timed`: the blocks of which it matters when they were.
 */
export async function readOld(rpc: Rpc, blocks: readonly number[], codes: TapeCodes, also: Also, timed: (block: number) => boolean): Promise<BlockRead[]> {
  const hashes = await namesOf(rpc, blocks);
  const values = async (key: string, of: readonly number[]) => new Map((await rpc.batchSettled(of.map((b) => ["state_getStorage", [key, hashes[blocks.indexOf(b)]]]))).map((r, i) => [of[i], r.ok ? (r.result as string | null) : null]));
  const some = blocks.filter(timed);
  const [events, whens] = await Promise.all([values(EVENTS_KEY, blocks), some.length ? values(KEY.now, some) : new Map<number, string | null>()]);
  // without its time a trade would stand at the wrong place: then the block counts as not read
  return blocks.flatMap((b) => (timed(b) && !whens.get(b) ? [] : readOf(b, events.get(b), whens.get(b), codes, also)));
}

async function read(): Promise<TapeStart> {
  const codes = await codesNow();
  const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], gapMs: 0, deadline: Date.now() + 12_000 });
  const [head] = (await rpc.batch([["chain_getHeader", []]])) as [{ number: string }];
  const asked = Date.now();
  const block = parseInt(head.number, 16);
  const want = Array.from({ length: TAPE_BACK }, (_, i) => block - i).filter((n) => !kept.has(n));
  if (want.length) for (const b of await readBlocks(rpc, want, codes)) kept.set(b.block, { ts: b.ts, trades: b.trades.map((t) => ({ id: t.id, block: t.block, w: t.w, n: t.n, buy: t.buy, tao: t.tao })) });
  // the head may still be replaced by another block: read again the next time
  const blocks = Array.from({ length: TAPE_BACK }, (_, i) => kept.get(block - i));
  const times = blocks.map((b) => b?.ts ?? null);
  for (const n of [...kept.keys()]) if (n > block - 3 || n <= block - TAPE_BACK) kept.delete(n);
  last = { at: asked, got: { block, at: times[0] ?? asked, times, trades: blocks.flatMap((b) => b?.trades ?? []) } };
  return last.got;
}

export async function tapeStart(): Promise<TapeStart> {
  if (last && Date.now() - last.at < FRESH_MS) return last.got;
  asking ??= read().finally(() => (asking = null));
  return asking;
}
