// Block by block's detail (joinswarm.ai/burns, Dec 18, 2026, Jesus: "for the block by block would there be a way people
// can click on the block number and it takes them to the burn transaction?"; he chose "Show it on our page"). The pool
// tax is no transaction: at the start of each block the chain taxes every non-root pool (subtensor
// coinbase/pool_liquidity_tax.rs apply_pool_liquidity_tax, after run_coinbase's emission and chain buys). Since runtime
// 509 the chain keeps each pool's per-block amounts in SubtensorModule.PendingPoolLiquidityTax and emits one
// PoolLiquidityTaxed summary per subnet when its epoch runs (start_block to end_block), so a block's own split by subnet
// is in no event: it is worked out here from the parent block's pools by the chain's own rule.
//
// The read, three single calls to the node the page already reads (lib/hub/burnsLive.ts BURNS_HTTP), all at the parent:
// its hash (chain_getBlockHash), its subnets (state_getKeysPaged of NetworksAdded, about 10 KB, so a subnet registered
// after the server's render is counted too), then one state_queryStorageAt of liveKeys(netuids, "exact") (SubnetTAO,
// SubnetAlphaIn, SubnetTaoInEmission, SubnetAlphaInEmission and SubnetExcessTao of every non-root subnet, and
// PoolLiquidityTaxBps), then nextBlockTax(snap, 2): the pool after this block's emission and chain buys, matched_burns
// at the floor. Against the chain's own per-block amounts (PendingPoolLiquidityTax at the block less at its parent, and
// the summary events of a flushed epoch): the fixture's two blocks within 1 rao on every subnet
// (tests/hub-burns-block.test.mjs, captured from the lite node), and over 60 live blocks on Dec 18, 2026 the block
// totals within 1 rao and a subnet within about 50 rao, far under the 1,000 rao of the 6th place shown. SubnetTAO alone
// was off by up to 5 rao a pool.
//
// The full block (its extrinsics and events) is a plain link to Polkadot.js Apps, the open source explorer, on the
// same public node the page subscribes to: a link, never loaded by the page.
//
// Pure: run-time imports only from the hub's pure modules, by .ts path.
import { BURNS_WSS, MAP, liveKeys, netuidOf, nextBlockTax, readLive, type LiveRead } from "./burnsLive.ts";

/** Polkadot.js Apps, the open source block explorer (a link only). */
export const POLKADOT_APPS = "https://polkadot.js.org/apps/";

/** A block in Polkadot.js Apps on the page's own public node: its extrinsics and events. */
export function polkadotBlockUrl(block: number): string {
  return `${POLKADOT_APPS}?rpc=${encodeURIComponent(BURNS_WSS)}#/explorer/query/${Math.floor(block)}`;
}

/**
 * Blocks behind the newest whose parent's state every public node still holds: an older row is not asked, and its
 * detail links to the explorer alone. Both hosts spread requests over several nodes, and one of them keeps about 256
 * blocks (Dec 18, 2026: 6 of 6 reads answered up to 256 blocks back, 1 of 6 at 300 with "State already discarded").
 */
export const KEEP_BLOCKS = 250;

/** One block's pool tax: the rate, the total and each taxed subnet's TAO (rao), largest first. */
export type BlockBurn = { block: number; bps: number; tax: bigint; by: readonly (readonly [netuid: number, rao: bigint])[] };

/**
 * A block's pool tax from its parent's exact read (readLive of liveKeys(netuids, "exact") at the parent's hash): null
 * when the read is not the parent's, holds no pool, or lacks a pool's alpha side (a pools-only read is not exact).
 * Root (netuid 0) is never taxed; a pool at or under the floor (1,000,000 rao) burns nothing and is left out.
 */
export function blockBurnOf(read: LiveRead | null, block: number): BlockBurn | null {
  if (!read || !Number.isSafeInteger(block) || read.number !== block - 1 || !read.pools.length) return null;
  if (read.pools.some((p) => p.alpha === null)) return null;
  const t = nextBlockTax({ bps: read.bps, pools: read.pools }, 2);
  const zero = BigInt(0);
  const by = t.by.filter(([n, r]) => n !== 0 && r > zero).sort((a, b) => (a[1] === b[1] ? a[0] - b[0] : a[1] > b[1] ? -1 : 1));
  return { block, bps: read.bps, tax: t.total, by };
}

/** The first `n` subnets and the rest: how many and their sum (rao). */
export function topOf(by: BlockBurn["by"], n: number): { top: BlockBurn["by"]; more: number; moreRao: bigint } {
  const k = Math.max(0, Math.floor(n));
  const top = by.slice(0, k);
  let moreRao = BigInt(0);
  for (let i = k; i < by.length; i++) moreRao += by[i][1];
  return { top, more: Math.max(0, by.length - k), moreRao };
}

/** Rao in one unit of the detail's 6th place (0.000001 τ). */
export const MICRO_RAO = BigInt(1000);

/**
 * Parts (rao) in whole units that add up to a total: each part its floor, then one unit more to the parts with the
 * largest remainders (ties: the earlier part) until they reach `total`, by default the parts' sum rounded half up. With
 * that total, or the floor or the ceiling of the exact sum, each part stays its floor or one more: within a unit of
 * its exact value. A total out of reach (never, from those) leaves each part rounded half up on its own.
 */
export function apportion(parts: readonly bigint[], unit: bigint, total?: bigint): { total: bigint; parts: bigint[] } {
  const zero = BigInt(0);
  const half = unit / BigInt(2);
  let sum = zero;
  for (const p of parts) sum += p;
  const want = total ?? (sum + half) / unit;
  const out = parts.map((p) => p / unit);
  let floors = zero;
  for (const u of out) floors += u;
  const k = want - floors;
  if (k < zero || k > BigInt(parts.length)) {
    const own = parts.map((p) => (p + half) / unit);
    return { total: own.reduce((a, b) => a + b, zero), parts: own };
  }
  const order = parts.map((p, i) => [p % unit, i] as const).sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] > b[0] ? -1 : 1));
  for (let j = 0; j < Number(k); j++) out[order[j][1]] += BigInt(1);
  return { total: want, parts: out };
}

/** What the detail shows of a read block, in units of the 6th place: the pool tax, the top subnets, the rest and each of them. */
export type BlockShown = {
  tax: bigint;
  top: (readonly [netuid: number, units: bigint])[];
  more: number;
  moreUnits: bigint;
  rest: (readonly [netuid: number, units: bigint])[];
};

/**
 * A block's shown numbers, so what the reader sees adds up: the top `n` and the rest's line to the shown pool tax (the
 * block's total rounded half up), and the rest's table to the rest's line; each within one unit of its exact value.
 */
export function shownOf(burn: BlockBurn, n: number, unit: bigint = MICRO_RAO): BlockShown {
  const t = topOf(burn.by, n);
  const six = apportion([...t.top.map(([, r]) => r), t.moreRao], unit);
  const moreUnits = six.parts[t.top.length];
  const restBy = burn.by.slice(t.top.length);
  const rest = apportion(
    restBy.map(([, r]) => r),
    unit,
    moreUnits,
  );
  return {
    tax: six.total,
    top: t.top.map(([netuid], i) => [netuid, six.parts[i]] as const),
    more: t.more,
    moreUnits,
    rest: restBy.map(([netuid], i) => [netuid, rest.parts[i]] as const),
  };
}

/** A JSON-RPC call (one method, its params) to the page's node; resolves the result or throws. */
export type Rpc = (method: string, params: unknown[]) => Promise<unknown>;

/** The keys of a block's read: the exact pools of every non-root subnet, the rate, the block number and time. */
export function blockReadKeys(netuids: readonly number[]): string[] {
  return liveKeys(netuids, "exact");
}

/** state_getKeysPaged's page size for NetworksAdded (the most a node gives; netuids are u16, about 140 on Dec 18, 2026). */
export const KEYS_PAGE = 1000;

/** The netuids of one state_getKeysPaged page of NetworksAdded (each key its prefix and a u16), or null when malformed. */
export function netuidsOfKeys(page: unknown): number[] | null {
  if (!Array.isArray(page)) return null;
  const re = new RegExp(`^${MAP.networksAdded}[0-9a-f]{4}$`, "i");
  const out: number[] = [];
  for (const k of page) {
    if (typeof k !== "string" || !re.test(k)) return null;
    out.push(netuidOf(k));
  }
  return out;
}

/**
 * Reads a block's pool tax at its parent: the parent's hash, its subnets (NetworksAdded, so one registered after the
 * page's render is counted), then their exact pools at that hash. One call at a time; throws when any fails.
 */
export async function readBlockBurn(rpc: Rpc, block: number): Promise<BlockBurn> {
  if (!Number.isSafeInteger(block) || block < 1) throw new Error("burns: no such block");
  const hash = await rpc("chain_getBlockHash", [block - 1]);
  if (typeof hash !== "string" || !/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error("burns: no parent hash");
  const netuids: number[] = [];
  let start: string | null = null;
  // a full page means more keys: at most 66 pages of u16 netuids (one in practice)
  for (let page = 0; page < 66; page++) {
    const keys = await rpc("state_getKeysPaged", [MAP.networksAdded, KEYS_PAGE, start, hash]);
    const got = netuidsOfKeys(keys);
    if (!got) throw new Error("burns: no subnets at the parent");
    netuids.push(...got);
    if (got.length < KEYS_PAGE) break;
    start = (keys as string[])[got.length - 1];
  }
  const subnets = netuids.filter((n) => n !== 0).sort((a, b) => a - b);
  if (!subnets.length) throw new Error("burns: no subnets at the parent");
  const answer = await rpc("state_queryStorageAt", [blockReadKeys(subnets), hash]);
  const burn = blockBurnOf(readLive(answer, subnets), block);
  if (!burn) throw new Error("burns: no pools at the parent");
  return burn;
}

/** What a block's detail shows: its subnets, a quiet wait, or the explorer link alone (`retry`: worth asking again). */
export type BlockView = { kind: "ok"; burn: BlockBurn } | { kind: "wait" } | { kind: "fail"; retry: boolean };

/**
 * The detail's reads: each block read once and kept (a block's numbers never change), at most one read in flight (a
 * block opened meanwhile waits for it, then is read if it is still the open one), a failure kept until Retry, and a
 * block older than KEEP_BLOCKS never asked. A small external store: `version` changes with every change.
 */
export class BlockReads {
  private done = new Map<number, BlockBurn>();
  private failed = new Set<number>();
  private old = new Set<number>();
  private busy: number | null = null;
  private want: number | null = null;
  private v = 0;
  private subs = new Set<() => void>();
  private read: (block: number) => Promise<BlockBurn>;
  /** Reads started (the tests count them). */
  asked = 0;
  constructor(read: (block: number) => Promise<BlockBurn>) {
    this.read = read;
  }

  subscribe = (f: () => void): (() => void) => {
    this.subs.add(f);
    return () => {
      this.subs.delete(f);
    };
  };
  version = (): number => this.v;

  /** A block's numbers, once read. */
  burnOf(block: number): BlockBurn | null {
    return this.done.get(block) ?? null;
  }

  view(block: number): BlockView {
    const b = this.done.get(block);
    if (b) return { kind: "ok", burn: b };
    if (this.old.has(block)) return { kind: "fail", retry: false };
    if (this.failed.has(block)) return { kind: "fail", retry: true };
    return { kind: "wait" };
  }

  /** The reader opened `block`; `newest` is the newest block known (the chain's, or the clock's guess). */
  open(block: number, newest: number): void {
    this.want = block;
    if (!this.done.has(block) && newest - block > KEEP_BLOCKS) {
      if (!this.old.has(block)) {
        this.old.add(block);
        this.changed();
      }
      return;
    }
    this.pump();
  }

  /** Asks a failed block again. */
  retry(block: number, newest: number): void {
    if (this.failed.delete(block)) this.changed();
    this.open(block, newest);
  }

  /** The reader closed the detail: a read in flight still finishes and is kept. */
  close(): void {
    this.want = null;
  }

  private changed(): void {
    this.v++;
    for (const f of this.subs) f();
  }

  private pump(): void {
    const b = this.want;
    if (this.busy !== null || b === null || this.done.has(b) || this.failed.has(b) || this.old.has(b)) return;
    this.busy = b;
    this.asked++;
    this.read(b)
      .then(
        (r) => {
          this.done.set(b, r);
        },
        () => {
          this.failed.add(b);
        },
      )
      .finally(() => {
        this.busy = null;
        this.changed();
        this.pump();
      });
  }
}
