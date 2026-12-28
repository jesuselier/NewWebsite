import "server-only";
import { after } from "next/server";
import { cache } from "react";
import { cached } from "./cached";
import { BT_RPC, BT_RPC_FALLBACK, DAY_BUDGET_MS, DAY_RETRY_MS, DAY_WAIT_MS, archiveTurn, builderFor, createRpc, histRpc, hlInfo, sized } from "./sources";
import { readIdentitiesRaw } from "./bittensorReader";
import { buildIdentities } from "./bittensorIdentity";
import { logoVersion } from "./bittensorScreener";
import { chainText, cleanName } from "./bittensor";
import { parseCandles } from "./candles";
import { datesBetween, midnightGuess, midnightOf, midnightStep, utcDate } from "./burns";
import { GAMMA_SINCE, blockTime, gammaView, readGamma, type GammaDay, type GammaHead, type GammaNames, type GammaPrices, type GammaView } from "./gamma";
import { GAMMA_DAY_SEED, GAMMA_TAO_SEED } from "./gammaDaySeed";

// The gamma page's server data (joinswarm.ai/gamma, Dec 21, 2026; design-lab/landing/HUB-NOTES.md "Dec 21, 2026: Gamma
// page"). The page (app/(swarm)/swarm/gamma/page.tsx, revalidate 3600) reads only these entries:
//   hub-gamma-head-v1   every subnet's gamma at the finalized head (lib/hub/gamma.ts readGamma)    1 h      about 1 KB
//                       4 POSTs on the head node (the lite node as fallback)
//   hub-gamma-names-v1  the subnets' names and logo versions, SubnetIdentitiesV3 at the head       6 h      about 5 KB
//   hub-gamma-day-v1    one UTC day's first block and the gamma there, by date                     never    about 1 KB
//                       (a finalized block never changes)
//   hub-gamma-tao-v1    TAO's price as one UTC day began, by date: Hyperliquid's daily candle's open       never    a number
// The days up to the committed seed (lib/hub/gammaDaySeed.ts, scripts/build-gamma-seed.mjs) are never looked up. A new
// day's first block is found on the head node from the blocks' own times (blockTime: no historical work), and only its
// gamma maps are read on the archive, one turn in the queue the hub's day blocks and the burns days use (sources.ts
// archiveTurn). Held back (Deferred) or failed, it throws inside the cached function, so nothing is cached, and the
// chart shows that day joined to the day before until a later render reads it (gamma.ts gammaBars).
//
// An open page asks app/(swarm)/swarm/api/gamma for newer numbers (getGammaNow): the same head read, never cached here,
// behind the CDN's own copy. The page's hour is what its saves cost; the hub leaves no room for more (HUB-NOTES).

const HEAD_BUDGET_MS = 25_000;
const headRpc = () => createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + HEAD_BUDGET_MS });

async function readGammaHead(): Promise<GammaHead> {
  const rpc = headRpc();
  const [hash] = await rpc.batch([["chain_getFinalizedHead", []]]);
  if (typeof hash !== "string") throw new Error("gamma head: no finalized head");
  const [body] = await rpc.batch([["chain_getBlock", [hash]]]);
  const block = parseInt(String((body as { block?: { header?: { number?: unknown } } } | null)?.block?.header?.number), 16);
  const ts = blockTime(body);
  if (!Number.isInteger(block) || ts === null) throw new Error("gamma head: no block number or time");
  const totals = await readGamma(rpc, hash);
  if (!totals.rows.length) throw new Error("gamma head: no gamma at all");
  return sized("gammahead", { block, ts, ...totals });
}

const gammaHeadCached = cached(
  readGammaHead,
  ["hub-gamma-head-v1"],
  { revalidate: 3600, tags: ["hub-gamma"] },
);

const gammaNamesCached = cached(
  async (): Promise<GammaNames> => {
    const rpc = headRpc();
    const raw = await readIdentitiesRaw(rpc, (spec, hash) => builderFor(rpc, spec, hash));
    const ids = buildIdentities(raw);
    const out: GammaNames = {};
    for (const r of raw) {
      const id = ids[String(r.netuid)];
      const link = id ? id.logo || id.web : undefined;
      const name = cleanName(chainText(r.fields.subnet_name));
      if (name) out[r.netuid] = [name, link ? logoVersion(link) : ""];
    }
    return sized("gammanames", out);
  },
  ["hub-gamma-names-v1"],
  { revalidate: 21600, tags: ["hub-gamma-names"] },
);

/** This instance's days by date: the seed's, then each read or cache hit. */
const dayMemo = new Map<string, GammaDay>(GAMMA_DAY_SEED.map((d) => [d.date, d]));
const dayRetryAt = new Map<string, number>();

/** The UTC day's first block from the blocks' own times on the head node, stepping from the newest day known. */
async function firstBlock(date: string): Promise<{ block: number; ts: number; hash: string }> {
  const midnight = midnightOf(date);
  const known = [...dayMemo.values()].filter((d) => d.ts < midnight).sort((a, b) => b.ts - a.ts)[0];
  if (!known) throw new Error(`gamma day ${date}: before the first day`);
  const rpc = headRpc();
  let block = midnightGuess(midnight, known);
  for (let i = 0; i < 6; i++) {
    const [hashes] = await rpc.batch([["chain_getBlockHash", [[block - 1, block]]]]);
    if (!Array.isArray(hashes) || hashes.some((h) => typeof h !== "string")) throw new Error(`gamma day ${date}: block ${block} not made yet`);
    const [before, ts] = (await rpc.batch(hashes.map((h) => ["chain_getBlock", [h]] as [string, unknown[]]))).map(blockTime);
    if (before === null || ts === null) throw new Error(`gamma day ${date}: no time in block ${block}`);
    const step = midnightStep(midnight, block, before, ts);
    if (step.found) return { block, ts, hash: hashes[1] };
    block = step.next;
  }
  throw new Error(`gamma day ${date}: first block not found`);
}

const gammaDayCached = cached(
  async (date: string): Promise<GammaDay> => {
    const at = await firstBlock(date);
    const { rows } = await archiveTurn(`gamma day ${date} (block ${at.block})`, () => readGamma(histRpc(DAY_BUDGET_MS), at.hash));
    if (!rows.length) throw new Error(`gamma day ${date}: no gamma at all`);
    return sized("gammaday", { date, block: at.block, ts: at.ts, rows });
  },
  ["hub-gamma-day-v1"],
  { revalidate: false, tags: ["hub-gamma-day"] },
);

async function gammaDay(date: string): Promise<void> {
  if (dayMemo.has(date) || Date.now() < (dayRetryAt.get(date) ?? 0)) return;
  try {
    dayMemo.set(date, await gammaDayCached(date));
  } catch (error) {
    dayRetryAt.set(date, Date.now() + DAY_RETRY_MS);
    console.warn(`[hub] gamma day ${date} not read: ${(error as Error)?.message}`);
  }
}

/** Every UTC day up to `upTo` (ms) that is in or can be read within DAY_WAIT_MS, oldest first; the rest after the response. */
async function getGammaDays(upTo: number): Promise<GammaDay[]> {
  const first = GAMMA_DAY_SEED[0].date;
  const dates = datesBetween(first, utcDate(upTo)).filter((d) => midnightOf(d) <= upTo);
  const all = (async () => {
    for (const d of dates) await gammaDay(d);
  })();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<boolean>((r) => {
    timer = setTimeout(() => r(true), DAY_WAIT_MS);
  });
  const isLate = await Promise.race([all.then(() => false), late]);
  clearTimeout(timer);
  if (isLate) after(() => all);
  return dates.map((d) => dayMemo.get(d)).filter((d): d is GammaDay => !!d);
}

const taoOpenCached = cached(
  async (date: string): Promise<number> => {
    const t = midnightOf(date);
    const raw = await hlInfo({ type: "candleSnapshot", req: { coin: "TAO", interval: "1d", startTime: t, endTime: Date.now() } });
    const open = parseCandles(raw).find((c) => c[0] === t)?.[1];
    if (!open || !(open > 0)) throw new Error(`no TAO candle for ${date}`);
    return open;
  },
  ["hub-gamma-tao-v1"],
  { revalidate: false, tags: ["hub-gamma-tao"] },
);

/** This instance's TAO prices by date: the seed's, then each read or cache hit. */
const taoMemo: Record<string, number> = { ...GAMMA_TAO_SEED };
let taoRetryAt = 0;

/** TAO's price as each UTC day up to `upTo` (ms) began; a day whose price does not read takes the day before's (taoPriceAt). */
async function gammaPrices(upTo: number): Promise<GammaPrices> {
  const missing = datesBetween(GAMMA_SINCE, utcDate(upTo)).filter((d) => !(d in taoMemo));
  if (missing.length && Date.now() >= taoRetryAt) {
    await Promise.all(
      missing.map(async (d) => {
        try {
          taoMemo[d] = await taoOpenCached(d);
        } catch (error) {
          taoRetryAt = Date.now() + DAY_RETRY_MS;
          console.warn(`[hub] gamma TAO price ${d} not read: ${(error as Error)?.message}`);
        }
      }),
    );
  }
  return { ...taoMemo };
}

let headMemo: GammaHead | null = null;
let namesMemo: GammaNames = {};

async function gammaNames(): Promise<GammaNames> {
  try {
    namesMemo = await gammaNamesCached();
  } catch (error) {
    console.warn(`[hub] gamma names not read: ${(error as Error)?.message}`);
  }
  return namesMemo;
}

/** The page's numbers, from the head, the UTC days before it, TAO's prices and the subnets' names; the newest committed day if no head reads. */
export const getGamma = cache(async (): Promise<GammaView> => {
  const [head, names] = await Promise.all([
    gammaHeadCached().catch((error) => {
      console.error(`[hub] gamma head: ${(error as Error)?.message}; ${headMemo ? `serving block ${headMemo.block}` : "serving the newest day"}`);
      return headMemo ?? seedHead();
    }),
    gammaNames(),
  ]);
  if (!headMemo || head.block > headMemo.block) headMemo = head;
  return viewAt(headMemo, names);
});

async function viewAt(head: GammaHead, names: GammaNames): Promise<GammaView> {
  const [days, prices] = await Promise.all([getGammaDays(head.ts), gammaPrices(head.ts)]);
  return gammaView(head, days, names, prices);
}

/** The page's numbers at the head of this moment, past the hour's entry: the endpoint's (api/gamma). Throws if it fails. */
export async function getGammaNow(): Promise<GammaView> {
  const [head, names] = await Promise.all([readGammaHead(), gammaNames()]);
  if (!headMemo || head.block > headMemo.block) headMemo = head;
  return viewAt(head, names);
}

/** The newest committed day as a head, for an instance whose first read fails. */
function seedHead(): GammaHead {
  const d = GAMMA_DAY_SEED[GAMMA_DAY_SEED.length - 1];
  return { block: d.block, ts: d.ts, rows: d.rows, users: 0 };
}
