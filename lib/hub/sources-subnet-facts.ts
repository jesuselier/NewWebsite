import "server-only";
import { after } from "next/server";
import { cache } from "react";
import { bytesToHex, readHead, readSubnetMaps } from "./bittensorReader";
import { afterwards, cached, gaveOld, hurried, within } from "./cached";
import { gammaPace, readGamma } from "./gamma";
import { GAMMA_DAY_SEED } from "./gammaDaySeed";
import type { ScoreRaw } from "./holdScore";
import { putMany, putReady, sureReady, takeReady } from "./ready";
import { BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc, getBittensor, latestBuilder, settle, sized, type Builder } from "./sources";
import { foldHolders, minersOf, type FactsRaw, type HolderRow } from "./subnetFacts";
import { getSubnetIdentities } from "./sources-subnets";
import { VALUE_NETUID, poolTaxFractionQ64 } from "./subnetFlows";
import { bigWallets, couldSell, kindOf, type Profile, type WalletKind } from "./subnetWallets";
import { readStakes } from "./sources-whales";
import { addressFrom, rawFrom } from "./ss58";
import { EXCHANGE_WALLETS, KNOWN, LIKELY_TEAM } from "./whaleNames";
import { ofChain } from "./whales";

// The chain readings behind a subnet page's findings (Dec 27, 2026), from the public nodes, once an hour each.
// Holders: every validator's list of stakers in one call (11 MB, about 6 s on Dec 27, 2026, 285,000 stakes), folded to
// 10 wallets a subnet, about 90 KB for all of them. One subnet's facts: 2 POSTs. They are read one after the other and never
// one inside the other (a cached function called in another skips the Data Cache): the wallets to look up go in by the
// side, as they are not part of what an entry is.

export async function open(ms: number): Promise<{ rpc: ReturnType<typeof createRpc>; b: Builder }> {
  const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + ms, callTimeoutMs: ms });
  const b = latestBuilder() ?? (await readHead(rpc).then((tip) => builderFor(rpc, tip.specVersion, tip.hash)));
  if (!b) throw new Error("subnet facts: no runtime metadata");
  return { rpc, b };
}

function call(b: Builder, api: string, method: string, ...args: unknown[]) {
  const c = b.buildRuntimeCall(api, method);
  return { req: ["state_call", [`${api}_${method}`, bytesToHex(c.args.enc(args))]] as [string, unknown[]], dec: (r: unknown) => c.value.dec(r as string) };
}

function item(b: Builder, name: string, ...keys: unknown[]) {
  const s = b.buildStorage("SubtensorModule", name);
  return { req: ["state_getStorage", [s.keys.enc(...keys)]] as [string, unknown[]], dec: (r: unknown) => (typeof r === "string" ? s.value.dec(r) : s.fallback), set: (r: unknown) => typeof r === "string" };
}

const holdersCached = cached(
  async (): Promise<{ data: HolderRow[]; asOf: number }> => {
    // by raw wallet; only the ones that are kept need their address written out
    const data = foldHolders(await readStakes()).map((h): HolderRow => [h[0], h[1], h[2], h[3], h[4].map(([w, x]) => [addressFrom(w), x])]);
    if (data.length < 50) throw new Error(`holders: only ${data.length} subnets`);
    return sized("btholders", { data, asOf: Date.now() });
  },
  ["hub-bt-holders-v2"],
  { revalidate: 3600, tags: ["hub-bt-holders"] },
);

/** Who holds each subnet's token. */
export const getHolders = cache(() => settle("bittensor", "Bittensor chain", () => holdersCached(), "bt-holders"));

const biggest = new Map<number, string[]>();
const tokens = (x: unknown) => Number(x as bigint) / 1e9;

type Who = { n: number; owner: string; /** The owner, its main key's owner and whoever may move its money. */ team: string[]; marks: [wallet: string, kind: WalletKind, of: number | null, name?: string][] };
const sites = new Map<number, string>();
const names = new Map<number, string>();
const LOT = 50;

/** Many small readings, 50 to a POST and four POSTs at a time. */
async function readMany<T>(rpc: ReturnType<typeof createRpc>, asks: { req: [string, unknown[]]; dec: (r: unknown) => T }[]): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < asks.length; i += LOT * 4) {
    const lots = [0, 1, 2, 3].map((k) => asks.slice(i + k * LOT, i + (k + 1) * LOT)).filter((x) => x.length);
    const got = await Promise.all(lots.map((lot) => rpc.batch(lot.map((a) => a.req))));
    got.forEach((rs, k) => rs.forEach((r, j) => out.push(lots[k][j].dec(r))));
  }
  return out;
}

const words = (x: unknown): string => {
  try {
    const v = x as { asText?: () => string } | string | Uint8Array | null | undefined;
    if (!v) return "";
    return typeof v === "string" ? v : v instanceof Uint8Array ? new TextDecoder().decode(v) : (v.asText?.() ?? "");
  } catch {
    return "";
  }
};

/** Who may act for a wallet with its money or its stakes: not a delegate that can only register or set rewards. */
const actorsOf = (x: unknown): string[] =>
  ((x as [{ delegate: string; proxy_type?: { type?: string } }[]] | null)?.[0] ?? []).filter((p) => p.proxy_type?.type !== "Registration" && p.proxy_type?.type !== "ChildKeys").map((p) => p.delegate);

const EXCHANGES: ReadonlySet<string> = new Set(EXCHANGE_WALLETS);
/** A name put to a wallet in public (whaleNames.ts), as this subnet's holders see it. */
function knownKind(w: string, n: number): [WalletKind, number | null] | null {
  const k = KNOWN[w];
  if (!k) return LIKELY_TEAM[w] === n ? ["likely", null] : EXCHANGES.has(w) ? ["exchange", null] : ofChain(rawFrom(w)) ? ["chain", null] : null;
  if (k.kind === "team") return k.of === n ? ["team", null] : ["peer", k.of];
  return [k.kind === "contract" ? "whale" : k.kind === "bridge" ? "exchange" : k.kind, null];
}

// Whose the big wallets are (Dec 28, 2026; the rules are in subnetWallets.ts), for every subnet at once and once a day:
// each subnet's owner, its main key's owner, who may move the owner's money, and every big wallet's public profile and
// who may act for it. About 2,400 small readings in 50 POSTs.
const whoCached = cached(
  async (): Promise<{ data: Who[]; asOf: number }> => {
    if (!biggest.size) throw new Error("wallets: no holders read yet");
    const { rpc, b } = await open(40_000);
    const tip = await readHead(rpc);
    const netuids = [...biggest.keys()].sort((x, y) => x - y);
    const maps = await readSubnetMaps(rpc, b, tip.hash, ["SubnetOwner", "SubnetOwnerHotkey"], netuids);
    const owner = new Map(maps.SubnetOwner as [number, string][]);
    const main = new Map(maps.SubnetOwnerHotkey as [number, string][]);
    const nets = netuids.filter((n) => typeof owner.get(n) === "string" && typeof main.get(n) === "string");
    const wallets = [...new Set(nets.flatMap((n) => [owner.get(n)!, ...(biggest.get(n) ?? [])]))];
    const proxies = b.buildStorage("Proxy", "Proxies");
    const got = await readMany<unknown>(rpc, [
      ...nets.map((n) => item(b, "Owner", main.get(n)!)),
      ...nets.map((n) => ({ req: ["state_getStorage", [proxies.keys.enc(owner.get(n)!)]] as [string, unknown[]], dec: (r: unknown) => (typeof r === "string" ? proxies.value.dec(r) : null) })),
      ...wallets.map((w) => item(b, "IdentitiesV2", w)),
      ...wallets.map((w) => ({ req: ["state_getStorage", [proxies.keys.enc(w)]] as [string, unknown[]], dec: (r: unknown) => (typeof r === "string" ? proxies.value.dec(r) : null) })),
    ]);
    const acting = new Map(wallets.map((w, i) => [w, actorsOf(got[nets.length * 2 + wallets.length + i])]));
    const profile = new Map<string, Profile>();
    wallets.forEach((w, i) => {
      const x = got[nets.length * 2 + i] as { name?: unknown; url?: unknown } | null | undefined;
      if (x && words(x.name)) profile.set(w, { name: words(x.name), url: words(x.url) });
    });
    const owners = new Map(nets.map((n) => [owner.get(n)!, n]));
    const fundsOf = (i: number) => ((got[nets.length + i] as [{ delegate: string; proxy_type?: { type?: string } }[]] | null)?.[0] ?? []).filter((p) => p.proxy_type?.type === "Any" || p.proxy_type?.type === "Transfer").map((p) => p.delegate);
    // one who acts for several owners is a service they use, and says nothing about whose a wallet is
    const uses = new Map<string, Set<string>>();
    nets.forEach((n, i) => fundsOf(i).forEach((f) => (uses.get(f) ?? uses.set(f, new Set()).get(f)!).add(owner.get(n)!)));
    const ownOnly = (x: string) => owners.has(x) || (uses.get(x)?.size ?? 0) < 2;
    const data = nets.map((n, i): Who => {
      const funds = fundsOf(i).filter(ownOnly);
      const team = { owner: owner.get(n)!, key: typeof got[i] === "string" ? (got[i] as string) : null, funds, name: names.get(n) ?? "", site: sites.get(n) ?? null };
      const marks = (biggest.get(n) ?? []).flatMap((w): Who["marks"] => {
        const [kind, of] = knownKind(w, n) ?? kindOf(w, team, profile.get(w), owners, profile.get(team.owner), (acting.get(w) ?? []).filter(ownOnly));
        const name = kind === "validator" ? (profile.get(w)?.name.trim().slice(0, 40) ?? "") : "";
        return w === team.owner || kind === "whale" ? [] : [name ? [w, kind, of, name] : [w, kind, of]];
      });
      return { n, owner: team.owner, team: [...new Set([team.owner, ...(team.key ? [team.key] : []), ...funds])], marks };
    });
    if (data.length < 50) throw new Error(`wallets: only ${data.length} subnets`);
    return sized("btwho", { data, asOf: Date.now() });
  },
  ["hub-bt-who-v5"],
  { revalidate: 86400, tags: ["hub-bt-who"] },
);

/** Every wallet of a subnet's team, by subnet: what whale watch calls a team by. */
export const getTeams = cache(async (): Promise<ReadonlyMap<number, ReadonlySet<string>>> => {
  await loadWho();
  return teams;
});

const teams = new Map<number, ReadonlySet<string>>();
const marked = new Map<number, Map<string, [WalletKind, number | null, string?]>>();
/** Whose the big wallets are, by the side as `biggest` is. Without it only the owner's own wallet is the team's. */
const loadWho = cache(async (): Promise<void> => {
  const [held, ids, snap] = await Promise.all([getHolders(), getSubnetIdentities(), getBittensor()]);
  if (held.ok) for (const h of held.data) biggest.set(h[0], h[4].map((x) => x[0]));
  if (snap.ok) for (const x of snap.data.subnets) names.set(x.netuid, x.name ?? "");
  if (ids.ok) for (const [n, id] of Object.entries(ids.data)) if (id.web) sites.set(Number(n), id.web);
  const r = await settle("bittensor", "Bittensor chain", () => whoCached(), "bt-who");
  if (!r.ok) return;
  for (const x of r.data) {
    marked.set(x.n, new Map(x.marks.map(([w, ...mark]) => [w, mark])));
    teams.set(x.n, new Set([...x.team, ...x.marks.filter((m) => m[1] === "team").map((m) => m[0])]));
  }
});

type Free = { total: bigint; locked: bigint; available: bigint };
const freeOf = (list: unknown, netuid: number) => new Map((list as [string, [number, Free][]][]).map(([w, xs]) => [w, xs.find((x) => x[0] === netuid)?.[1]]));

async function readFacts(netuid: number): Promise<{ data: FactsRaw; asOf: number }> {
    const { rpc, b } = await open(20_000);
    const first = [
      call(b, "SubnetInfoRuntimeApi", "get_metagraph", netuid),
      item(b, "TotalAlphaStaked", netuid),
      item(b, "SubnetProtocolAlpha", netuid),
      item(b, "SubnetAlphaOutEmission", netuid),
      item(b, "SubnetEmissionWeights", netuid),
      item(b, "MinerBurned", netuid),
    ];
    const got = await rpc.batch(first.map((x) => x.req));
    const [mg, held, network, perBlock, weights, burned] = first.map((x, i) => x.dec(got[i]));
    const g = mg as { owner_coldkey: string; coldkeys: string[]; incentives: (number | bigint)[] } | undefined;
    if (!g || !g.owner_coldkey) throw new Error(`facts: no subnet ${netuid}`);
    const owner = g.owner_coldkey;
    const top = biggest.get(netuid) ?? [];
    const all = [...new Set([owner, ...top])];
    const avail = call(b, "StakeInfoRuntimeApi", "get_stake_availability_for_coldkeys", all, [netuid]);
    const rate = item(b, "UnlockRate");
    const auto = item(b, "OwnerCutAutoLockEnabled", netuid);
    const locks = all.map((x) => item(b, "DecayingLock", x, netuid));
    const [a, ur, al, ...ls] = await rpc.batch([avail.req, rate.req, auto.req, ...locks.map((x) => x.req)]);
    const by = freeOf(avail.dec(a), netuid);
    // a lock runs down unless its wallet said it should not: the entry is there, and false
    const stakes = all.map((wallet, i) => ({ wallet, total: tokens(by.get(wallet)?.total ?? 0), locked: tokens(by.get(wallet)?.locked ?? 0), endless: locks[i].set(ls[i]) && locks[i].dec(ls[i]) === false }));
    const marks = marked.get(netuid);
    const pay = new Map<string, number>();
    g.incentives.forEach((v, i) => pay.set(g.coldkeys[i], (pay.get(g.coldkeys[i]) ?? 0) + Number(v)));
    const best = [...pay].reduce<[string, number]>((m, x) => (x[1] > m[1] ? x : m), ["", 0])[0];
    const kinds = (x: string): [WalletKind, number | null, string?] => (x === owner ? ["team", null] : (marks?.get(x) ?? (x === best ? ["miner", null] : ["whale", null])));
    const big = bigWallets(stakes, kinds, top.length ? Math.min(...top.map((x) => tokens(by.get(x)?.total ?? 0))) : Infinity);
    const w = Array.isArray(weights) && weights.length === 5 ? weights.map((x) => Number(x) / 2 ** 64) : null;
    const data: FactsRaw = {
      at: Date.now(),
      held: tokens(held),
      network: tokens(network),
      perBlock: tokens(perBlock),
      split: w ? { team: w[2], stakers: w[3], miners: w[4] } : null,
      team: big.team,
      whale: big.whale,
      wallets: big.wallets,
      top: stakes.filter((x) => top.includes(x.wallet) && x.total >= 1).sort((x, y) => y.total - x.total).map((x) => {
        const [kind, of, name] = kinds(x.wallet);
        return { w: x.wallet, kind, of, name: name ?? null, total: Math.round(x.total), locked: Math.round(x.locked) };
      }),
      half: (Number(rate.dec(ur) as bigint) * Math.LN2) / 7_200,
      auto: auto.dec(al) === true,
      miners: minersOf(g.incentives.map(Number), g.coldkeys, owner, Number(burned as bigint) / 2 ** 64),
    };
    return sized("btfacts", { data, asOf: data.at });
}
const factsCached = cached(readFacts, ["hub-bt-facts-v7"], { revalidate: 3600, tags: ["hub-bt-facts"] });

/** A ready reading older than this is shown only to whoever is waiting, until the page is made again: it asks the chain itself. */
const FACTS_OLD_MS = 12 * 3_600_000;
/** Another name whenever a reading means something else than before: the old ones are not read any more. */
const READY = "facts4";
const readyFacts = (n: number) => `${READY}:${n}`;

/** Whoever waits for a page waits this long: enough for what is kept somewhere, never for the chain (1.6 to 6 s), and the
 * page says that the rest is on its way. */
const FACTS_WAIT_MS = 400;

/** One subnet's readings, the ready ones when there are any (ready.ts); null when the chain did not answer (the page then
 * goes without them), undefined when it has not yet and somebody is waiting. `whole`: they are all the answer there is, so
 * it is waited for. */
export async function getSubnetFacts(netuid: number, top: HolderRow | null, whole = false): Promise<FactsRaw | null | undefined> {
  const [ready] = await takeReady([readyFacts(netuid)]);
  const old = !ready || Date.now() - ready.at >= FACTS_OLD_MS;
  if (ready && !old) return JSON.parse(ready.body) as FactsRaw;
  if (ready && hurried()) {
    gaveOld();
    afterwards(`facts ${netuid}`, () => chainFacts(netuid, top));
    return JSON.parse(ready.body) as FactsRaw;
  }
  const now = chainFacts(netuid, top);
  if (whole || !hurried()) return now;
  after(() => now);
  const got = await within(FACTS_WAIT_MS, now, undefined);
  if (got === undefined || (got && Date.now() - got.at >= FACTS_OLD_MS)) gaveOld();
  return got;
}

async function chainFacts(netuid: number, top: HolderRow | null): Promise<FactsRaw | null> {
  await loadWho();
  if (top) biggest.set(netuid, top[4].map((x) => x[0]));
  const r = await settle("bittensor", "Bittensor chain", () => factsCached(netuid), `bt-facts-${netuid}`);
  if (!r.ok) return null;
  await putReady([{ name: readyFacts(netuid), at: r.data.at, body: JSON.stringify(r.data) }]);
  return r.data;
}

/** From this age on a subnet's readings are made again, at most this many at a time. */
const FACTS_FRESH_MS = 2 * 3_600_000;
const FACTS_LOT = 6;

/** With the clock (api/hub/whales/tick): the oldest readings made again until `until`, so that a member who opens a subnet never
 * waits for the chain. Says how many it made. */
export async function factsTick(until: number): Promise<number> {
  const [[list], held] = await Promise.all([sureReady([READY]), getHolders()]);
  if (!held.ok) return 0;
  await loadWho();
  const made = new Map<string, number>(list ? Object.entries(JSON.parse(list.body) as Record<string, number>) : []);
  const due = held.data.map((h) => ({ n: h[0], at: made.get(String(h[0])) ?? 0 })).filter((x) => Date.now() - x.at >= FACTS_FRESH_MS).sort((x, y) => x.at - y.at);
  let count = 0;
  while (due.length && Date.now() < until) {
    const lot = due.splice(0, FACTS_LOT);
    const got = await Promise.all(lot.map(({ n }) => readFacts(n).then((r) => ({ n, data: r.data }), () => null)));
    const good = got.filter((x) => x !== null);
    // the chain is not answering: the next call tries again
    if (!good.length) break;
    for (const { n, data } of good) made.set(String(n), data.at);
    count += good.length;
    await putMany([...good.map(({ n, data }) => ({ name: readyFacts(n), at: data.at, body: JSON.stringify(data) })), { name: READY, at: Date.now(), body: JSON.stringify(Object.fromEntries(made)) }]);
  }
  return count;
}

// The same questions for every subnet at once, for the scores (lib/hub/holdScore.ts, Dec 28, 2026): 8 maps in one POST,
// each owner's and big wallets' tokens in three, the teams' locks in four, all gamma in two. About 9 KB for the lot, once an hour.
const SCORE_ITEMS = ["SubnetOwner", "NetworkRegisteredAt", "SubnetAlphaOutEmission", "SubnetEmissionWeights", "MinerBurned", "SubnetTaoInEmission", "SubnetExcessTao", "PoolLiquidityTaxBps"] as const;
const BATCH = 50;

const scoreCached = cached(
  async (): Promise<{ data: ScoreRaw[]; asOf: number }> => {
    if (!biggest.size) throw new Error("scores: no holders read yet");
    const { rpc, b } = await open(20_000);
    const tip = await readHead(rpc);
    const netuids = [...biggest.keys()].sort((x, y) => x - y);
    const [maps, gamma] = await Promise.all([readSubnetMaps(rpc, b, tip.hash, SCORE_ITEMS, netuids), readGamma(rpc, tip.hash)]);
    const of = (item: (typeof SCORE_ITEMS)[number]) => new Map(maps[item]);
    const [owners, regs, blocks, weights, burned, added, bought, rate] = SCORE_ITEMS.map(of);
    // the pool tax: a yearly rate root sets, one for every pool, burned block by block (lib/hub/subnetFlows.ts)
    const bps = rate.get(VALUE_NETUID);
    const tax = bps === undefined ? null : (Number(poolTaxFractionQ64(Number(bps))) / 2 ** 64) * 7_200;
    const asks = netuids.flatMap((n) => {
      const owner = owners.get(n);
      if (typeof owner !== "string") return [];
      const all = [...new Set([owner, ...(biggest.get(n) ?? [])])];
      const team = all.filter((w) => w === owner || marked.get(n)?.get(w)?.[0] === "team");
      return [{ n, team, others: all.filter((w) => !team.includes(w) && !ofChain(rawFrom(w))), ...call(b, "StakeInfoRuntimeApi", "get_stake_availability_for_coldkeys", all, [n]) }];
    });
    const lots = Array.from({ length: Math.ceil(asks.length / BATCH) }, (_, i) => asks.slice(i * BATCH, (i + 1) * BATCH));
    const got = (await Promise.all(lots.map((lot) => rpc.batch(lot.map((a) => a.req))))).flat();
    // which of the team's locks are running down (0 or 1): no entry means it is, as in factsCached above
    const teams = asks.flatMap((a) => a.team.map((w) => ({ n: a.n, w, ...item(b, "DecayingLock", w, a.n) })));
    const ends = await readMany(rpc, teams.map((t) => ({ req: t.req, dec: (r: unknown) => !(t.set(r) && t.dec(r) === false) })));
    const fading = new Set(teams.filter((_, i) => ends[i]).map((t) => `${t.n} ${t.w}`));
    const pace = gammaPace(GAMMA_DAY_SEED, { rows: gamma.rows, ts: Date.now() });
    const data = asks.map((a, i): ScoreRaw => {
      const by = freeOf(a.dec(got[i]), a.n);
      const sum = (k: "total" | "locked", of = a.team) => Math.round(of.reduce((s, x) => s + tokens(by.get(x)?.[k] ?? 0), 0));
      const w = weights.get(a.n);
      const miners = Array.isArray(w) && w.length === 5 ? Number(w[4]) / 2 ** 64 : 0;
      const kept = 1 - miners * (Number((burned.get(a.n) as bigint | undefined) ?? 0) / 2 ** 64);
      return {
        n: a.n,
        reg: Number(regs.get(a.n)),
        perDay: Math.round(tokens(blocks.get(a.n) ?? 0) * 7_200 * kept),
        team: [sum("total"), sum("locked"), sum("locked", a.team.filter((w) => fading.has(`${a.n} ${w}`)))],
        whale: a.others.length ? Math.round(Math.max(0, ...a.others.flatMap((w) => {
          const [total, locked] = [tokens(by.get(w)?.total ?? 0), tokens(by.get(w)?.locked ?? 0)];
          return couldSell(w, knownKind(w, a.n)?.[0] ?? marked.get(a.n)?.get(w)?.[0] ?? "whale", total, locked) ? [total] : [];
        }))) : null,
        // what the chain adds to the pool each block, and what it buys the token with: both end up in the pool
        emitted: Math.round((tokens(added.get(a.n) ?? 0) + tokens(bought.get(a.n) ?? 0)) * 7_200 * 100) / 100,
        tax,
        buys: Math.round(tokens(bought.get(a.n) ?? 0) * 7_200),
        gamma: Math.round(pace.get(a.n)?.bought ?? 0),
        used: Math.round(pace.get(a.n)?.used ?? 0),
      };
    });
    if (data.length < 50) throw new Error(`scores: only ${data.length} subnets`);
    return sized("btscore", { data, asOf: Date.now() });
  },
  ["hub-bt-score-v9"],
  { revalidate: 3600, tags: ["hub-bt-score"] },
);

/** What the chain says about every subnet's token, by number. Empty when it did not answer: the pages go without scores. */
export const getScoreRaw = cache(async (): Promise<ReadonlyMap<number, ScoreRaw>> => {
  await loadWho();
  const r = await settle("bittensor", "Bittensor chain", () => scoreCached(), "bt-score");
  return new Map(r.ok ? r.data.map((x) => [x.n, x]) : []);
});
