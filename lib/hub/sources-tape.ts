import "server-only";
import { BT_RPC, BT_RPC_FALLBACK, createRpc } from "./sources";
import { deskText, type WhalesDesk } from "./sources-desk";
import { EVENTS_KEY, bytesOfHex, tradesOf, type TapeCodes, type Trade } from "./tape";

// The last blocks' trades, for the live tape's start (Dec 28, 2026; api/hub/tape). The member's browser used to read those
// 30 blocks' whole events itself, about 1 MB on a phone, to keep a hundred trades of them; now a server does, once for
// everybody it answers, and sends the trades. What comes after, the browser still hears from the chain itself.

export const TAPE_BACK = 30;
export type TapeStart = { /** The newest block read, and when it was, ms. */ block: number; at: number; trades: Omit<Trade, "ts">[] };

const FRESH_MS = 12_000;
const kept = new Map<number, Omit<Trade, "ts">[]>();
let last: { at: number; got: TapeStart } | null = null;
let asking: Promise<TapeStart> | null = null;

async function read(): Promise<TapeStart> {
  const desk = await deskText("whales");
  if (!desk) throw new Error("tape: no codes");
  const codes: TapeCodes = (JSON.parse(desk.body) as WhalesDesk).whales.codes;
  const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], gapMs: 0, deadline: Date.now() + 12_000 });
  const [head] = (await rpc.batch([["chain_getHeader", []]])) as [{ number: string }];
  const at = Date.now();
  const block = parseInt(head.number, 16);
  const want = Array.from({ length: TAPE_BACK }, (_, i) => block - i).filter((n) => !kept.has(n));
  if (want.length) {
    const hashes = await rpc.batch(want.map((n) => ["chain_getBlockHash", [n]]));
    const raws = await rpc.batchSettled(hashes.map((h) => ["state_getStorage", [EVENTS_KEY, h]]));
    raws.forEach((r, i) => {
      if (!r.ok || typeof r.result !== "string") return;
      kept.set(want[i], tradesOf(bytesOfHex(r.result), codes, want[i], 0).map((t) => ({ id: t.id, block: t.block, w: t.w, n: t.n, buy: t.buy, tao: t.tao })));
    });
  }
  // the head may still be replaced by another block: read again the next time
  const trades = Array.from({ length: TAPE_BACK }, (_, i) => kept.get(block - i) ?? []).flat();
  for (const n of [...kept.keys()]) if (n > block - 3 || n <= block - TAPE_BACK) kept.delete(n);
  last = { at, got: { block, at, trades } };
  return last.got;
}

export async function tapeStart(): Promise<TapeStart> {
  if (last && Date.now() - last.at < FRESH_MS) return last.got;
  asking ??= read().finally(() => (asking = null));
  return asking;
}
