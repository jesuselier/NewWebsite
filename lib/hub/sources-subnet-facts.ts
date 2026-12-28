import "server-only";
import { cache } from "react";
import { bytesToHex, readHead, readSubnetMaps } from "./bittensorReader";
import { cached } from "./cached";
import { gammaPace, readGamma } from "./gamma";
import { GAMMA_DAY_SEED } from "./gammaDaySeed";
import type { ScoreRaw } from "./holdScore";
import { BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc, latestBuilder, settle, sized, type Builder } from "./sources";
import { foldHolders, minersOf, type FactsRaw, type HolderRow } from "./subnetFacts";

// The chain readings behind a subnet page's findings (Dec 27, 2026), from the public nodes, once an hour each.
// Holders: every validator's list of stakers in one call (11 MB, about 6 s on Dec 27, 2026, 285,000 stakes), folded to
// 8 wallets a subnet, about 70 KB for all of them. One subnet's facts: 2 POSTs. They are read one after the other and never
// one inside the other (a cached function called in another skips the Data Cache): the wallets to look up go in by the
// side, as they are not part of what an entry is.

async function open(ms: number): Promise<{ rpc: ReturnType<typeof createRpc>; b: Builder }> {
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
    const { rpc, b } = await open(30_000);
    const c = call(b, "DelegateInfoRuntimeApi", "get_delegates");
    const [r] = await rpc.batch([c.req]);
    const list = c.dec(r) as { nominators: [string, [number, bigint][]][] }[];
    const data = foldHolders(list.map((d) => d.nominators));
    if (data.length < 50) throw new Error(`holders: only ${data.length} subnets`);
    return sized("btholders", { data, asOf: Date.now() });
  },
  ["hub-bt-holders-v1"],
  { revalidate: 3600, tags: ["hub-bt-holders"] },
);

/** Who holds each subnet's token. */
export const getHolders = cache(() => settle("bittensor", "Bittensor chain", () => holdersCached(), "bt-holders"));

const biggest = new Map<number, string[]>();
const tokens = (x: unknown) => Number(x as bigint) / 1e9;

const factsCached = cached(
  async (netuid: number): Promise<{ data: FactsRaw; asOf: number }> => {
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
    const others = (biggest.get(netuid) ?? []).filter((w) => w !== owner);
    const avail = call(b, "StakeInfoRuntimeApi", "get_stake_availability_for_coldkeys", [owner, ...others], [netuid]);
    const lock = item(b, "DecayingLock", owner, netuid);
    const [a, l] = await rpc.batch([avail.req, lock.req]);
    const by = new Map((avail.dec(a) as [string, [number, { total: bigint; locked: bigint; available: bigint }][]][]).map(([w, list]) => [w, list.find((x) => x[0] === netuid)?.[1]]));
    const own = by.get(owner);
    const w = Array.isArray(weights) && weights.length === 5 ? weights.map((x) => Number(x) / 2 ** 64) : null;
    const data: FactsRaw = {
      at: Date.now(),
      held: tokens(held),
      network: tokens(network),
      perBlock: tokens(perBlock),
      split: w ? { team: w[2], stakers: w[3], miners: w[4] } : null,
      team: own ? { total: tokens(own.total), locked: tokens(own.locked), endless: lock.set(l) && lock.dec(l) === false } : { total: 0, locked: 0, endless: false },
      whale: others.length ? Math.max(0, ...others.map((x) => tokens(by.get(x)?.available ?? BigInt(0)))) : null,
      miners: minersOf(g.incentives.map(Number), g.coldkeys, owner, Number(burned as bigint) / 2 ** 64),
    };
    return sized("btfacts", { data, asOf: data.at });
  },
  ["hub-bt-facts-v1"],
  { revalidate: 3600, tags: ["hub-bt-facts"] },
);

/** One subnet's readings; null when the chain did not answer (the page then goes without them). */
export async function getSubnetFacts(netuid: number, top: HolderRow | null): Promise<FactsRaw | null> {
  if (top) biggest.set(netuid, top[4].map((x) => x[0]));
  const r = await settle("bittensor", "Bittensor chain", () => factsCached(netuid), `bt-facts-${netuid}`);
  return r.ok ? r.data : null;
}

// The same questions for every subnet at once, for the scores (lib/hub/holdScore.ts, Dec 28, 2026): 7 maps in one POST,
// each owner's and big wallets' tokens in three, all gamma in two. About 9 KB for the lot, once an hour.
const SCORE_ITEMS = ["SubnetOwner", "NetworkRegisteredAt", "SubnetAlphaOutEmission", "SubnetEmissionWeights", "MinerBurned"] as const;
const BATCH = 50;

const scoreCached = cached(
  async (): Promise<{ data: ScoreRaw[]; asOf: number }> => {
    if (!biggest.size) throw new Error("scores: no holders read yet");
    const { rpc, b } = await open(20_000);
    const tip = await readHead(rpc);
    const netuids = [...biggest.keys()].sort((x, y) => x - y);
    const [maps, gamma] = await Promise.all([readSubnetMaps(rpc, b, tip.hash, SCORE_ITEMS, netuids), readGamma(rpc, tip.hash)]);
    const of = (item: (typeof SCORE_ITEMS)[number]) => new Map(maps[item]);
    const [owners, regs, blocks, weights, burned] = SCORE_ITEMS.map(of);
    const asks = netuids.flatMap((n) => {
      const owner = owners.get(n);
      if (typeof owner !== "string") return [];
      const others = (biggest.get(n) ?? []).filter((w) => w !== owner);
      return [{ n, owner, others, ...call(b, "StakeInfoRuntimeApi", "get_stake_availability_for_coldkeys", [owner, ...others], [n]) }];
    });
    const lots = Array.from({ length: Math.ceil(asks.length / BATCH) }, (_, i) => asks.slice(i * BATCH, (i + 1) * BATCH));
    const got = (await Promise.all(lots.map((lot) => rpc.batch(lot.map((a) => a.req))))).flat();
    const pace = gammaPace(GAMMA_DAY_SEED, { rows: gamma.rows, ts: Date.now() });
    const data = asks.map((a, i): ScoreRaw => {
      const by = new Map((a.dec(got[i]) as [string, [number, { total: bigint; locked: bigint; available: bigint }][]][]).map(([w, list]) => [w, list.find((x) => x[0] === a.n)?.[1]]));
      const own = by.get(a.owner);
      const w = weights.get(a.n);
      const miners = Array.isArray(w) && w.length === 5 ? Number(w[4]) / 2 ** 64 : 0;
      const kept = 1 - miners * (Number((burned.get(a.n) as bigint | undefined) ?? 0) / 2 ** 64);
      return {
        n: a.n,
        reg: Number(regs.get(a.n)),
        perDay: Math.round(tokens(blocks.get(a.n) ?? 0) * 7_200 * kept),
        team: own ? [Math.round(tokens(own.total)), Math.round(tokens(own.locked))] : [0, 0],
        whale: a.others.length ? Math.round(Math.max(0, ...a.others.map((x) => tokens(by.get(x)?.available ?? BigInt(0))))) : null,
        gamma: Math.round(pace.get(a.n) ?? 0),
      };
    });
    if (data.length < 50) throw new Error(`scores: only ${data.length} subnets`);
    return sized("btscore", { data, asOf: Date.now() });
  },
  ["hub-bt-score-v1"],
  { revalidate: 3600, tags: ["hub-bt-score"] },
);

/** What the chain says about every subnet's token, by number. Empty when it did not answer: the pages go without scores. */
export const getScoreRaw = cache(async (): Promise<ReadonlyMap<number, ScoreRaw>> => {
  const held = await getHolders();
  if (held.ok) for (const h of held.data) biggest.set(h[0], h[4].map((x) => x[0]));
  const r = await settle("bittensor", "Bittensor chain", () => scoreCached(), "bt-score");
  return new Map(r.ok ? r.data.map((x) => [x.n, x]) : []);
});
