import "server-only";
import { after } from "next/server";
import { cache } from "react";
import { readHead } from "./bittensorReader";
import { cached } from "./cached";
import { BT_ARCHIVE, BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc, getBittensor, histPost, latestBuilder, settle, sized, type Builder } from "./sources";
import { deedKey } from "./deeds";
import { addressFrom, rawFrom } from "./ss58";
import type { TapeCodes } from "./tape";
import { groupSizes, oneOf, type LinkBook } from "./walletLinks";
import links from "./walletLinksSeed.json";
import { EXCHANGE_WALLETS, KNOWN, LIKELY_TEAM } from "./whaleNames";
import { KEPT_WHOLE, MOVE_USD, SPANS, WHALES, bigRows, foldStakes, groupOf, movesOf, teamMoves, topWhales, whaleRows, type Group, type Move, type Prices, type SpanKey, type Stakes, type TeamMove, type Whale, type WhaleNet, type WhaleView, type Who } from "./whales";

// Whale watch's readings (Dec 28, 2026), for the members' pages only:
//   hub-bt-stakes-day-v3   who held what at a past block: one call to the archive node a block (11 MB, about 15 s),
//                          about 250 KB kept. The day's is a new block every 2 hours, the week's and month's once a day
//   hub-bt-whales-v6       everybody's stakes now (one call to the public node, 8 s) against those three, the 150 wallets
//                          with the most in subnets, their public names and who may act for them: about 90 KB, every 20 minutes
// They are read one after the other, never one inside the other (a cached function called in another skips the Data
// Cache): the past days and the prices go in by the side, as they are not part of what an entry is.

const ALL = ["DelegateInfoRuntimeApi_get_delegates", "0x"] as const;
const DAY_BLOCKS = 7_200;
/** How often a span's first day moves on, in blocks. */
const STEP: Record<SpanKey, number> = { "1d": 600, "7d": DAY_BLOCKS, "30d": DAY_BLOCKS };
/** What is kept of a past day, in TAO: a holding from here up, and everything of a wallet this big. */
const KEEP_ROW = 100;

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

/** Less than this of anything is no holding. */
const CRUMB = 0.05;
/** Who holds something in a subnet or on Root, by the first four bytes of each wallet (deeds.ts): some 48,000, once a day. */
export const holdersCached = cached(
  async (): Promise<string> => {
    const by = await readStakes();
    const keys = new Set([...by].flatMap(([raw, held]) => ([...held.values()].some((x) => x > CRUMB) ? [deedKey(Buffer.from(raw.slice(0, 4), "latin1").toString("hex"))] : [])));
    return Buffer.from(Uint32Array.from(keys).buffer).toString("base64");
  },
  ["hub-bt-holders-v1"],
  { revalidate: 86400, tags: ["hub-bt-whales"] },
);

let side: { price: Prices; usd: number; then: (Stakes | null)[]; teams: Teams } | null = null;
let prices: Prices = new Map();

const short = (raw: string): string => Buffer.from(raw, "latin1").toString("base64url");
const long = (s: string): string => Buffer.from(s, "base64url").toString("latin1");
const EXCHANGES: ReadonlySet<string> = new Set(EXCHANGE_WALLETS);
/** Wallets that hold other people's coins: an exchange's, a bridge's, the chain's. */
const HOUSE: ReadonlySet<string> = new Set([...EXCHANGE_WALLETS, ...Object.keys(KNOWN).filter((w) => KNOWN[w].kind === "bridge" || KNOWN[w].kind === "chain")].map(rawFrom));

type DayRow = [raw: string, held: [n: number, tokens: number][]];
const dayCached = cached(
  async (block: number): Promise<{ rows: [wallet: string, ...held: number[]][] }> => {
    if (!prices.size) throw new Error("whales: no prices");
    const rpc = createRpc({ urls: [BT_ARCHIVE], post: histPost, gapMs: 0, deadline: Date.now() + 45_000, callTimeoutMs: 40_000 });
    const [hash] = await rpc.batch([["chain_getBlockHash", [block]]]);
    if (typeof hash !== "string") throw new Error(`whales: no block ${block}`);
    const [raw] = await rpc.batch([["state_call", [...ALL, hash]]]);
    const by = foldStakes(bytesOf(raw));
    const rows = bigRows(by, prices, KEEP_ROW, KEPT_WHOLE);
    // 32 bytes as 43 characters; the subnet and its tokens side by side
    return sized("stakes day", { rows: rows.map(([w, held]: DayRow): [string, ...number[]] => [short(w), ...held.flat()]) });
  },
  ["hub-bt-stakes-day-v3"],
  { revalidate: false, tags: ["hub-bt-whales"] },
);

async function dayOf(block: number): Promise<Stakes | null> {
  try {
    const { rows } = await dayCached(block);
    return new Map(rows.map(([w, ...held]) => [long(w), new Map(Array.from({ length: held.length / 2 }, (_, i) => [held[i * 2], held[i * 2 + 1]]))]));
  } catch (error) {
    console.error(`[hub] whales: block ${block}: ${(error as Error)?.message}`);
    return null;
  }
}

/** How long a page waits for the past days: the archive node takes 15 s for one, and now and then gives up. */
const DAYS_WAIT_MS = 25_000;
/** The spans' first days. One that did not load gives way to the one before it, which an earlier reading kept; one still
 * on its way when the wait is over is kept for the next reading (after the answer, as the 30 day history does it). */
async function loadDays(head: number): Promise<(Stakes | null)[]> {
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

type Store = { at: number; codes: TapeCodes; whales: Whale[]; movers: Whale[]; moves: (Move[] | null)[]; teams: Group[]; team: TeamMove[]; names: [w: string, name: string][]; acts: [w: string, by: string[]][] };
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
    const own = [...new Set([...teams.values()].flatMap((t) => [...t]))].map(rawFrom);
    const top = topWhales(by, price, WHALES, (w) => HOUSE.has(w));
    const address = new Map<string, string>();
    const of = (raw: string) => address.get(raw) ?? address.set(raw, addressFrom(raw)).get(raw)!;
    // all of them: the biggest holds a hundred, and without the last sixty its total was $800K short (Dec 30, 2026)
    const whales = whaleRows(top, by, then, price, 5).map(({ raw, holds }): Whale => ({ w: of(raw), holds }));
    // an exchange's own wallets move for its customers, all day long
    const min = MOVE_USD / usd;
    const moved = then.map((t) => (t ? movesOf(by, t, price, min).filter((m) => !HOUSE.has(m[0])).slice(0, 250) : null));
    const moves = moved.map((list) => list?.map(([w, n, d]): Move => [of(w), n, d]) ?? null);
    const big = new Set(top);
    const movers = whaleRows([...new Set(moved.flatMap((list) => list ?? []).map((m) => m[0]))].filter((w) => !big.has(w)), by, then, price, 5).map(({ raw, holds }): Whale => ({ w: of(raw), holds }));
    const held = then.map((t) => groupOf(own, by, t, price));
    const team = teamMoves(new Map([...teams].map(([n, t]) => [n, [...t].map(rawFrom)])), by, then);
    const all = [...new Set([...whales.map((x) => x.w), ...moves.flatMap((m) => m ?? []).map((m) => m[0])])];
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
    const code = (event: string, pallet = "SubtensorModule") => b.buildEvent(pallet, event).location;
    const codes: TapeCodes = { pallet: code("StakeAdded")[0], added: code("StakeAdded")[1], removed: code("StakeRemoved")[1], locked: code("StakeLocked")[1], paid: code("TransactionFeePaid", "TransactionPayment"), sent: code("Transfer", "Balances") };
    const at = Date.now();
    return sized("btwhales", { data: { at, codes, whales, movers, moves, teams: held, team, names, acts }, asOf: at });
  },
  ["hub-bt-whales-v9"],
  { revalidate: 1200, tags: ["hub-bt-whales"] },
);

/** The teams' own wallets by subnet: sources-subnet-facts.ts getTeams. */
export type Teams = ReadonlyMap<number, ReadonlySet<string>>;

/** Whose a wallet is said to be; `team`: the subnet whose team it belongs to. */
const LINKED = groupSizes(links as unknown as LinkBook);
/** "1 of 8 linked wallets", for a wallet that trades as one with others and that nobody has named (walletLinks.ts). */
export const linkedNote = (w: string): string | undefined => (LINKED.has(w) ? oneOf(LINKED.get(w)!) : undefined);
const unnamed = (w: string): Who => ({ kind: "whale", name: null, of: null, ...(LINKED.has(w) ? { note: linkedNote(w) } : {}) });

function whoIs(w: string, team: number | undefined, nets: ReadonlyMap<number, WhaleNet>): Who | null {
  const called = (n: number) => nets.get(n)?.name ?? `Subnet ${n}`;
  const likely = LIKELY_TEAM[w];
  const known = KNOWN[w];
  if (known) return known.works === undefined ? known : { ...known, note: `Works with ${called(known.works)}` };
  if (EXCHANGES.has(w)) return { kind: "exchange", name: null, of: null };
  if (team !== undefined) return { kind: "team", name: `${called(team)} team`, of: team };
  return likely === undefined ? null : { kind: "likely", name: `Likely ${called(likely)} team`, of: likely };
}

/** Every wallet with a name or linked to others, for one that is pasted into the search (useLook.ts): it may be in none of whale watch's lists. */
export function namedWallets(teams: Teams, nets: ReadonlyMap<number, WhaleNet>): Record<string, Who> {
  const by = new Map([...teams].flatMap(([n, set]) => [...set].map((w): [string, number] => [w, n])));
  return Object.fromEntries([...new Set([...by.keys(), ...Object.keys(KNOWN), ...EXCHANGES, ...Object.keys(LIKELY_TEAM), ...LINKED.keys()])].map((w) => [w, whoIs(w, by.get(w), nets) ?? unnamed(w)]));
}

/** Whose these wallets are, for a list beside whale watch's own (sources-locks.ts). */
export function whoOf(wallets: Iterable<string>, teams: Teams, nets: ReadonlyMap<number, WhaleNet>): Record<string, Who> {
  const by = new Map([...teams].flatMap(([n, set]) => [...set].map((w): [string, number] => [w, n])));
  return Object.fromEntries([...new Set(wallets)].map((w) => [w, whoIs(w, by.get(w), nets) ?? unnamed(w)]));
}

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
  const { at, codes, whales, movers, moves, teams: held, team, names, acts } = r.data;
  const by = new Map([...teams].flatMap(([n, set]) => [...set].map((w): [string, number] => [w, n])));
  const name = new Map(names);
  const actors = new Map(acts);
  const who: Record<string, Who> = {};
  for (const w of new Set([...whales.map((x) => x.w), ...moves.flatMap((m) => m ?? []).map((m) => m[0])])) {
    const team = by.get(w) ?? (actors.get(w) ?? []).flatMap((a) => by.get(a) ?? [])[0];
    who[w] = whoIs(w, team, nets) ?? (name.has(w) ? { kind: "validator", name: name.get(w)!, of: null } : unnamed(w));
  }
  return {
    at,
    taoUsd,
    codes,
    price: Object.fromEntries([...price].map(([n, p]) => [n, Number(p.toPrecision(6))])),
    whales,
    movers,
    moves: Object.fromEntries(SPANS.map((s, i) => [s.key, moves[i] ?? null])) as WhaleView["moves"],
    teams: Object.fromEntries(SPANS.map((s, i) => [s.key, held[i]])) as WhaleView["teams"],
    team,
    who,
    nets: Object.fromEntries(nets),
  };
});
