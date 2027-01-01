import "server-only";
import { cache } from "react";
import { cached } from "./cached";
import { BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc, sized } from "./sources";
import { netDaysBetween } from "./sources-net";
import { getBurnsDaysForPage } from "./sources-burns-days";
import { readIdentitiesRaw } from "./bittensorReader";
import { buildIdentities } from "./bittensorIdentity";
import { logoOf } from "./bittensorScreener";
import { chainText, cleanName } from "./bittensor";
import { burnSinceBySubnet, pointOfRows, type PoolPoint } from "./poolBurn";
import { POOL_TAX_START_META, POOL_TAX_START_POOLS } from "./poolTaxStart";
import { BURNS_SEED } from "./burnsSeed";
import { headKeys, headOf, issuanceCheck, type BurnsHead, type HeadFrom, type PoolTaxBySubnet } from "./burns";
import { MAP, emissionKeys, netuidOf, readEmissions, type StorageSet } from "./burnsLive";
import { spelled } from "./subnetPages";

// The burns page's server data (joinswarm.ai/burns, Dec 17, 2026; design-lab/landing/HUB-NOTES.md "Dec 17, 2026: Burns
// page"). The page (app/(swarm)/swarm/burns/page.tsx, revalidate 86400) reads only these, and Next lowers a page's
// revalidate to the shortest entry its render reads, so every entry here is a day or kept for good:
//   hub-burns-head-v3   the finalized head: Number, Timestamp.Now, TotalTaoBurned, TaoBurnedThisBlock,           a day
//                       TotalTaoRecycled, RemovalMode, PoolLiquidityTaxBps, IssuanceAccountingGap, both
//                       TotalIssuances, and SubnetTAO, SubnetAlphaIn, AlphaBurned and NetworkRegisteredAt of
//                       every netuid (NetworksAdded), with SubnetIdentitiesV3's names and logo versions, and what emissions
//                       put in each pool (Dec 28, 2026): 3 POSTs on the
//                       head node (the lite node as fallback), about 12 KB stored
//   hub-burns-day-v1    one UTC day's first block (sources-burns-days.ts)                                      never
//   hub-bt-net-day-v1/2 the hub's own day blocks (sources-net.ts netDaysBetween), for the Pool tax by subnet      never
// Never getBittensor (hub-bittensor-v3, 10 min), getBtNet's head path, hub-bt-identity-v1 (1 h) or any live, subnet,
// sentiment, Discord or shorter entry: any of them would drop the page to that window.
// The browser makes every number live from the chain itself (lib/hub/burnsLive.ts): these only seed the HTML, for
// readers without JavaScript, crawlers and share previews, with their block and UTC time shown.

const HEAD_BUDGET_MS = 30_000;

/** The head read (a cache miss only): throws when a counter is missing, so nothing partial is ever cached. */
async function readBurnsHead(): Promise<BurnsHead> {
  const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + HEAD_BUDGET_MS });
  const [hash] = (await rpc.batch([["chain_getFinalizedHead", []]])) as [unknown];
  if (typeof hash !== "string") throw new Error("burns head: no finalized head");
  const [keys] = (await rpc.batch([["state_getKeysPaged", [MAP.networksAdded, 1000, null, hash]]])) as [unknown];
  if (!Array.isArray(keys) || !keys.length || keys.some((k) => typeof k !== "string")) throw new Error("burns head: NetworksAdded gave no netuids");
  const netuids = (keys as string[]).map(netuidOf).sort((a, b) => a - b);
  const [sets] = (await rpc.batch([["state_queryStorageAt", [[...headKeys(netuids), ...emissionKeys(netuids)], hash]]])) as [StorageSet[]];
  if (!Array.isArray(sets) || !sets[0] || !Array.isArray(sets[0].changes)) throw new Error("burns head: state_queryStorageAt gave no changes");
  // names and logo versions: the hub's identity reader and decoder; without them, the seed's, else "SN n" and no logo
  let names = new Map<number, { name: string; logoV: string }>();
  try {
    const raw = await readIdentitiesRaw(rpc, (spec, h) => builderFor(rpc, spec, h));
    const ids = buildIdentities(raw);
    names = new Map(
      raw.map((r) => {
        return [r.netuid, { name: spelled(r.netuid, cleanName(chainText(r.fields.subnet_name))), logoV: logoOf(r.netuid, ids[String(r.netuid)]) ?? "" }];
      }),
    );
  } catch (error) {
    console.warn(`[hub] burns head: identities not read (${(error as Error)?.message}); names from the seed`);
  }
  const seedNames = new Map(BURNS_SEED.subnets.map((s) => [s[0], { name: s[5], logoV: s[6] }]));
  const head = headOf(sets[0], netuids, (n) => {
    const own = names.get(n);
    if (own && own.name) return own;
    const seed = seedNames.get(n);
    return seed ? { ...seed, name: spelled(n, seed.name) } : { name: `SN${n}`, logoV: "" };
  });
  head.emitted = (readEmissions(sets, netuids) ?? []).filter(([n]) => n !== 0).map(([n, rao]) => [n, String(rao)]);
  const off = issuanceCheck(head);
  if (off !== BigInt(0)) console.warn(`[hub] burns head ${head.block}: TotalIssuance less Balances less the gap is ${off} rao off TotalTaoBurned`);
  return sized("burnshead", head);
}

const burnsHeadCached = cached(
  readBurnsHead,
  ["hub-burns-head-v3"],
  { revalidate: 86400, tags: ["hub-burns"] },
);

let headMemo: BurnsHead | null = null;

/**
 * The page's head: the entry (read once a day), else this instance's last good one, else the committed seed (block
 * 9,744,748), with where it came from. Never throws.
 */
export const getBurnsHead = cache(async (): Promise<{ head: BurnsHead; from: HeadFrom }> => {
  try {
    const head = await burnsHeadCached();
    // an older entry than one this instance already served (another cache tier answered): keep the newer one
    if (headMemo && headMemo.block > head.block) return { head: headMemo, from: "last" };
    headMemo = head;
    return { head, from: "entry" };
  } catch (error) {
    if (headMemo) {
      console.error(`[hub] burns head: ${(error as Error)?.message}; serving block ${headMemo.block}`);
      return { head: headMemo, from: "last" };
    }
    console.error(`[hub] burns head: ${(error as Error)?.message}; serving the seed (block ${BURNS_SEED.block})`);
    return { head: BURNS_SEED, from: "seed" };
  }
});

/** The head entry's pools as a path point: every non-root subnet's SubnetTAO and registration. */
export function headPoint(head: BurnsHead): PoolPoint {
  const pools: PoolPoint["pools"] = new Map();
  for (const [n, reg, tao] of head.subnets) if (n !== 0) pools.set(n, { reg, tao: BigInt(tao) });
  return { block: head.block, ts: head.ts, pools };
}

/**
 * The pool tax by subnet since it started (lib/hub/poolBurn.ts burnSinceBySubnet): the committed pools at block
 * 9,737,500 (lib/hub/poolTaxStart.ts), the hub's day blocks between (sources-net.ts netDaysBetween: the seed and the
 * revalidate-false entries, never a read the hub would not make), and the head entry's pools. No new read and no new
 * entry. Null when the head is not after the start.
 */
export async function getPoolTaxBySubnet(head: BurnsHead): Promise<PoolTaxBySubnet | null> {
  const start = pointOfRows(POOL_TAX_START_META.block, POOL_TAX_START_META.ts, POOL_TAX_START_POOLS);
  if (head.block <= start.block) return null;
  const days = await netDaysBetween(start.block, head.block);
  const by = burnSinceBySubnet(start, days, headPoint(head));
  let total = BigInt(0);
  for (const v of by.values()) total += v;
  const dayBlocks = days.filter((d) => d.block > start.block && d.block < head.block && d.subnets).length;
  return {
    from: { block: start.block, ts: start.ts },
    to: { block: head.block, ts: head.ts },
    dayBlocks,
    total: String(total),
    by: [...by].sort((a, b) => (b[1] > a[1] ? 1 : b[1] < a[1] ? -1 : a[0] - b[0])).map(([n, v]) => [n, String(v)] as [number, string]),
  };
}

export { getBurnsDaysForPage };
