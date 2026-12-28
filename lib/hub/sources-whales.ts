import "server-only";
import { Blake2128Concat } from "@polkadot-api/substrate-bindings";
import { after } from "next/server";
import { cache } from "react";
import { readHead } from "./bittensorReader";
import { cached } from "./cached";
import { BT_ARCHIVE, BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc, getBittensor, histPost, latestBuilder, settle, sized, type Builder } from "./sources";
import { addressFrom, rawFrom } from "./ss58";
import type { TapeCodes } from "./tape";
import { EXCHANGE_WALLETS, KNOWN, LIKELY_TEAM } from "./whaleNames";
import SEED from "./whaleSeed.json";
import { MOVE_USD, SPANS, WHALES, bigRows, bySize, foldStakes, groupOf, movesOf, onceEach, taoMoves, teamMoves, topWhales, whaleRows, type Free, type Group, type Move, type Prices, type SpanKey, type Stakes, type TeamMove, type Whale, type WhaleNet, type WhaleView, type Who } from "./whales";

// Whale watch's readings (Dec 28, 2026), for the members' pages only:
//   hub-bt-stakes-day-v2   who held what at a past block: one call to the archive node a block (11 MB, about 15 s),
//                          about 250 KB kept. The day's is a new block every 2 hours, the week's and month's once a day
//   hub-bt-whales-v5       everybody's stakes now (one call to the public node, 8 s) against those three, the 100 biggest
//                          wallets' free TAO, public names and who may act for them: about 90 KB, every 30 minutes
// They are read one after the other, never one inside the other (a cached function called in another skips the Data
// Cache): the past days and the prices go in by the side, as they are not part of what an entry is.

const ALL = ["DelegateInfoRuntimeApi_get_delegates", "0x"] as const;
const DAY_BLOCKS = 7_200;
/** How often a span's first day moves on, in blocks. */
const STEP: Record<SpanKey, number> = { "1d": 600, "7d": DAY_BLOCKS, "30d": DAY_BLOCKS };
/** What is kept of a past day, in TAO: a holding from here up, and everything of a wallet this big. */
const KEEP_ROW = 100;
const KEEP_ALL = 2_000;

const bytesOf = (hex: unknown): Uint8Array => {
  if (typeof hex !== "string") throw new Error("whales: no answer");
  return Buffer.from(hex.slice(2), "hex");
};

let recent: { at: number; read: Promise<Stakes> } | null = null;
/** Everybody's stakes at the head, shared for five minutes by whoever asks on this instance (11 MB). */
export function readStakes(): Promise<Stakes> {
  if (recent && Date.now() - recent.at < 300_000) return recent.read;
  const read = (async () => {
    const rpc = createRpc({ urls: [BT_RPC_FALLBACK, BT_RPC], deadline: Date.now() + 40_000, callTimeoutMs: 30_000 });
    const [raw] = await rpc.batch([["state_call", [...ALL]]]);
    const by = foldStakes(bytesOf(raw));
    if (by.size < 10_000) throw new Error(`stakes: only ${by.size} wallets`);
    return by;
  })();
  recent = { at: Date.now(), read };
  read.catch(() => (recent = null));
  return read;
}

type Day = { by: Stakes; free: Free };
let side: { price: Prices; usd: number; then: (Day | null)[]; teams: Teams } | null = null;
let prices: Prices = new Map();

const short = (raw: string): string => Buffer.from(raw, "latin1").toString("base64url");
const long = (s: string): string => Buffer.from(s, "base64url").toString("latin1");
const EXCHANGES: ReadonlySet<string> = new Set(EXCHANGE_WALLETS);
/** The wallets known to keep a lot of TAO unstaked (scripts/build-whale-seed.mjs), and the exchanges'. */
const KEEPERS = [...new Set([...SEED.wallets, ...EXCHANGE_WALLETS])].map(rawFrom);
/** How many of a day's biggest by stake are asked for their unstaked TAO too. */
const ASK_THEN = 500;

type DayRow = [raw: string, held: [n: number, tokens: number][]];
const dayCached = cached(
  async (block: number): Promise<{ rows: [wallet: string, ...held: number[]][]; free: [wallet: string, tao: number][] }> => {
    if (!prices.size) throw new Error("whales: no prices");
    const rpc = createRpc({ urls: [BT_ARCHIVE], post: histPost, gapMs: 0, deadline: Date.now() + 45_000, callTimeoutMs: 40_000 });
    const [hash] = await rpc.batch([["chain_getBlockHash", [block]]]);
    if (typeof hash !== "string") throw new Error(`whales: no block ${block}`);
    const [raw] = await rpc.batch([["state_call", [...ALL, hash]]]);
    const by = foldStakes(bytesOf(raw));
    const rows = bigRows(by, prices, KEEP_ROW, KEEP_ALL);
    // the unstaked TAO of that day's biggest, and of the wallets known to keep a lot of it: one more call
    const ask = [...new Set([...topWhales(by, prices, new Map(), ASK_THEN), ...KEEPERS])];
    const [set] = (await rpc.batch([["state_queryStorageAt", [ask.map(accountKey), hash]]])) as [{ changes: [string, string | null][] }[]];
    const got = new Map(set[0].changes);
    const free = ask.map((w): [string, number] => [short(w), Math.round(taoIn(got.get(accountKey(w))))]);
    // 32 bytes as 43 characters; the subnet and its tokens side by side
    return sized("stakes day", { rows: rows.map(([w, held]: DayRow): [string, ...number[]] => [short(w), ...held.flat()]), free });
  },
  ["hub-bt-stakes-day-v2"],
  { revalidate: false, tags: ["hub-bt-whales"] },
);

async function dayOf(block: number): Promise<Day | null> {
  try {
    const { rows, free } = await dayCached(block);
    return { by: new Map(rows.map(([w, ...held]) => [long(w), new Map(Array.from({ length: held.length / 2 }, (_, i) => [held[i * 2], held[i * 2 + 1]]))])), free: new Map(free.map(([w, tao]) => [long(w), tao])) };
  } catch (error) {
    console.error(`[hub] whales: block ${block}: ${(error as Error)?.message}`);
    return null;
  }
}

/** System.Account's key for a wallet: the pallet and the map, then the wallet's 16 byte blake2 hash and the wallet. */
const accountKey = (raw: string): string => `0x26aa394eea5630e07c48ae0c9558cef7b99d880ec681799c0cf30e8886371da9${Buffer.from(Blake2128Concat(Buffer.from(raw, "latin1"))).toString("hex")}`;
/** AccountInfo: nonce, consumers, providers, sufficients (u32 each), then free and reserved (u64). No entry: nothing there. */
const taoIn = (hex: unknown): number => {
  if (typeof hex !== "string" || hex.length < 66) return 0;
  const b = Buffer.from(hex.slice(2, 66), "hex");
  return (Number(b.readBigUInt64LE(16)) + Number(b.readBigUInt64LE(24))) / 1e9;
};

/** How long a page waits for the past days: the archive node takes 15 s for one, and now and then gives up. */
const DAYS_WAIT_MS = 25_000;
/** The spans' first days. One that did not load gives way to the one before it, which an earlier reading kept; one still
 * on its way when the wait is over is kept for the next reading (after the answer, as the 30 day history does it). */
async function loadDays(head: number): Promise<(Day | null)[]> {
  const jobs = SPANS.map(async (s) => {
    const step = STEP[s.key];
    const block = Math.floor((head - s.days * DAY_BLOCKS) / step) * step;
    return (await dayOf(block)) ?? dayOf(block - step);
  });
  const all = Promise.allSettled(jobs);
  const got = await Promise.all(jobs.map((j) => Promise.race([j, new Promise<null>((r) => setTimeout(() => r(null), DAYS_WAIT_MS))])));
  if (got.includes(null)) {
    try {
      after(() => all);
    } catch {
      // outside a request (a script): the reads finish on their own
    }
  }
  return got;
}

type Ask = { req: [string, unknown[]]; dec: (r: unknown) => unknown };
const LOT = 50;
async function many(rpc: ReturnType<typeof createRpc>, asks: Ask[]): Promise<unknown[]> {
  const lots = Array.from({ length: Math.ceil(asks.length / LOT) }, (_, i) => asks.slice(i * LOT, (i + 1) * LOT));
  const got = await Promise.all(lots.map((lot) => rpc.batch(lot.map((a) => a.req))));
  return got.flatMap((rs, k) => rs.map((r, i) => lots[k][i].dec(r)));
}
const stored = (b: Builder, pallet: string, name: string) => {
  const s = b.buildStorage(pallet, name);
  return (key: string): Ask => ({ req: ["state_getStorage", [s.keys.enc(key)]], dec: (r) => (typeof r === "string" ? s.value.dec(r) : null) });
};
const words = (x: unknown): string => {
  try {
    if (!x) return "";
    return typeof x === "string" ? x : x instanceof Uint8Array ? new TextDecoder().decode(x) : ((x as { asText?: () => string }).asText?.() ?? "");
  } catch {
    return "";
  }
};

type Store = { at: number; codes: TapeCodes; whales: Whale[]; moves: (Move[] | null)[]; exchanges: Group[]; teams: Group[]; team: TeamMove[]; names: [w: string, name: string][]; acts: [w: string, by: string[]][] };
const walletsCached = cached(
  // `known`: which of the past days were read, so a reading without one is not kept in place of a whole one
  async (known: string): Promise<{ data: Store; asOf: number }> => {
    void known;
    if (!side) throw new Error("whales: nothing to compare with");
    const { price, usd, then, teams } = side;
    const by = await readStakes();
    const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + 25_000, callTimeoutMs: 15_000 });
    const b = latestBuilder() ?? (await readHead(rpc).then((tip) => builderFor(rpc, tip.specVersion, tip.hash)));
    if (!b) throw new Error("whales: no runtime metadata");
    // a wallet's free TAO can put it among the biggest: asked of three times as many as are kept, and of the wallets
    // known to keep a lot of it unstaked (scripts/build-whale-seed.mjs)
    const own = [...new Set([...teams.values()].flatMap((t) => [...t]))].map(rawFrom);
    const first = [...new Set([...topWhales(by, price, new Map(), WHALES * 3), ...KEEPERS, ...own])];
    const accounts = await many(rpc, first.map((w): Ask => ({ req: ["state_getStorage", [accountKey(w)]], dec: taoIn })));
    const free = new Map(first.map((w, i) => [w, accounts[i] as number]));
    const top = topWhales(new Map(first.map((w) => [w, by.get(w) ?? new Map<number, number>()])), price, free, WHALES);
    const address = new Map<string, string>();
    const of = (raw: string) => address.get(raw) ?? address.set(raw, addressFrom(raw)).get(raw)!;
    const whales = whaleRows(top, by, then.map((t) => t && t.by), price, free, then.map((t) => t && t.free), 5).map(({ raw, holds, ...x }): Whale => ({ w: of(raw), ...x, holds: holds.slice(0, 40) }));
    // an exchange's own wallets move for its customers, all day long: the total of them says more (`groups`)
    const min = MOVE_USD / usd;
    const moves = then.map((t) => (t ? bySize(onceEach([...movesOf(by, t.by, price, min), ...taoMoves(by, t.by, free, t.free, price, min)]), price).map(([w, n, d, o]): Move => [of(w), n, d, o === null ? null : of(o)]).filter((m) => !EXCHANGES.has(m[0])).slice(0, 250) : null));
    const group = (ws: readonly string[]) => then.map((t) => groupOf(ws, by, t && t.by, free, t && t.free, price));
    const exchanges = group(EXCHANGE_WALLETS.map(rawFrom));
    const held = group(own);
    const team = teamMoves(new Map([...teams].map(([n, t]) => [n, [...t].map(rawFrom)])), by, then.map((t) => t && t.by));
    const all = [...new Set([...whales.map((x) => x.w), ...moves.flatMap((m) => m ?? []).flatMap((m) => (m[3] ? [m[0], m[3]] : [m[0]]))])];
    const id = stored(b, "SubtensorModule", "IdentitiesV2");
    const proxy = stored(b, "Proxy", "Proxies");
    const got = await many(rpc, [...all.map(id), ...all.map(proxy)]);
    const names = all.flatMap((w, i): Store["names"] => {
      const name = words((got[i] as { name?: unknown } | null)?.name).trim().slice(0, 60);
      return name && !/^owner\d*$/i.test(name) ? [[w, name]] : [];
    });
    const acts = all.flatMap((w, i): Store["acts"] => {
      const list = ((got[all.length + i] as [{ delegate: string; proxy_type?: { type?: string } }[]] | null)?.[0] ?? []).filter((p) => p.proxy_type?.type !== "Registration" && p.proxy_type?.type !== "ChildKeys").map((p) => p.delegate);
      return list.length ? [[w, [...new Set(list)]]] : [];
    });
    const code = (event: string) => b.buildEvent("SubtensorModule", event).location;
    const codes: TapeCodes = { pallet: code("StakeAdded")[0], added: code("StakeAdded")[1], removed: code("StakeRemoved")[1], swapped: code("StakeSwapped")[1] };
    const at = Date.now();
    return sized("btwhales", { data: { at, codes, whales, moves, exchanges, teams: held, team, names, acts }, asOf: at });
  },
  ["hub-bt-whales-v5"],
  { revalidate: 1800, tags: ["hub-bt-whales"] },
);

/** The teams' own wallets by subnet: sources-subnet-facts.ts getTeams. */
export type Teams = ReadonlyMap<number, ReadonlySet<string>>;

/** Everything whale watch shows, or null when the chain did not answer. */
export const getBigWallets = cache(async (teams: Teams, nets: ReadonlyMap<number, WhaleNet>, taoUsd: number | null): Promise<WhaleView | null> => {
  const snap = await getBittensor();
  if (!snap.ok) return null;
  const price = new Map([[0, 1], ...snap.data.subnets.flatMap((x): [number, number][] => (x.priceTao ? [[x.netuid, x.priceTao]] : []))]);
  prices = price;
  const then = await loadDays(snap.data.network.block);
  side = { price, usd: taoUsd ?? 200, then, teams };
  const r = await settle("bittensor", "Bittensor chain", () => walletsCached(then.map((t) => (t ? 1 : 0)).join("")), "bt-whales");
  if (!r.ok) return null;
  const { at, codes, whales, moves, exchanges, teams: held, team, names, acts } = r.data;
  const by = new Map([...teams].flatMap(([n, set]) => [...set].map((w): [string, number] => [w, n])));
  const name = new Map(names);
  const actors = new Map(acts);
  const who: Record<string, Who> = {};
  for (const w of new Set([...whales.map((x) => x.w), ...moves.flatMap((m) => m ?? []).flatMap((m) => (m[3] ? [m[0], m[3]] : [m[0]]))])) {
    const called = (n: number) => nets.get(n)?.name ?? `Subnet ${n}`;
    const likely = LIKELY_TEAM[w];
    const team = by.get(w) ?? (actors.get(w) ?? []).flatMap((a) => by.get(a) ?? [])[0];
    if (KNOWN[w]) who[w] = KNOWN[w];
    else if (EXCHANGES.has(w)) who[w] = { kind: "exchange", name: null, of: null };
    else if (team !== undefined) who[w] = { kind: "team", name: `${called(team)} team`, of: team };
    else if (likely !== undefined) who[w] = { kind: "likely", name: `Likely ${called(likely)} team`, of: likely };
    else if (name.has(w)) who[w] = { kind: "validator", name: name.get(w)!, of: null };
    else who[w] = { kind: "whale", name: null, of: null };
  }
  return {
    at,
    taoUsd,
    codes,
    price: Object.fromEntries([...price].map(([n, p]) => [n, Number(p.toPrecision(6))])),
    whales,
    moves: Object.fromEntries(SPANS.map((s, i) => [s.key, moves[i] ?? null])) as WhaleView["moves"],
    groups: Object.fromEntries(SPANS.map((s, i) => [s.key, { exchanges: exchanges[i], teams: held[i] }])) as WhaleView["groups"],
    team,
    who,
    nets: Object.fromEntries(nets),
  };
});
