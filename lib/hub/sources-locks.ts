import "server-only";
import { readHead } from "./bittensorReader";
import { cached } from "./cached";
import { locksView, majorOf, mergeLocks, type Lock, type LocksView, type NewLock } from "./locks";
import seed from "./lockSeed.json";
import { settle, sized } from "./sources";
import { open } from "./sources-subnet-facts";
import { storeOpen, storeRun } from "./store";
import { BOOK, LOCKS } from "./tradeBook";

// Who locked a subnet's tokens (Jan 1, 2027; locks.ts says what that is).
//
// Those that stand: the chain keeps every lock there is (530 on Jan 1, 2027) and whether it runs down; all of them are
// 3 POSTs and 300 KB, half an hour kept. When one was made the chain does not say: its "last update" also moves when its
// wallet sells something else. So the new ones come from the blocks' events, which are read for the trades anyway
// (sources-trades.ts), and the 90 days before that from a file (scripts/build-lock-seed.mjs).

const PAGE = 1_000;

const standCached = cached(
  async (): Promise<{ data: Lock[]; asOf: number }> => {
    const { rpc, b } = await open(20_000);
    const tip = await readHead(rpc);
    const [locks, flags] = [b.buildStorage("SubtensorModule", "Lock"), b.buildStorage("SubtensorModule", "DecayingLock")];
    const keysOf = async (prefix: string): Promise<string[]> => {
      const out: string[] = [];
      for (;;) {
        const [page] = (await rpc.batch([["state_getKeysPaged", [prefix, PAGE, out.at(-1) ?? null, tip.hash]]])) as [string[]];
        out.push(...page);
        if (page.length < PAGE) return out;
      }
    };
    const [ofLocks, ofFlags] = await Promise.all([keysOf(locks.keys.enc()), keysOf(flags.keys.enc())]);
    if (ofLocks.length < 100) throw new Error(`locks: only ${ofLocks.length}`);
    const [[set]] = (await rpc.batch([["state_queryStorageAt", [[...ofLocks, ...ofFlags], tip.hash]]])) as [[{ changes: [string, string | null][] }]];
    const got = new Map(set.changes);
    // a lock runs down unless its wallet said it should not: the entry is there, and false
    const stays = new Set(ofFlags.filter((k) => got.get(k) && flags.value.dec(got.get(k)!) === false).map((k) => (flags.keys.dec(k) as [string, number]).slice(0, 2).join(" ")));
    const sum = new Map<string, number>();
    for (const k of ofLocks) {
      const raw = got.get(k);
      if (!raw) continue;
      const id = (locks.keys.dec(k) as [string, number, string]).slice(0, 2).join(" ");
      sum.set(id, (sum.get(id) ?? 0) + Number((locks.value.dec(raw) as { locked_mass: bigint }).locked_mass) / 1e9);
    }
    const data = [...sum].filter(([, tokens]) => tokens >= 1).map(([id, tokens]): Lock => {
      const [w, n] = id.split(" ");
      return [Number(n), w, Math.round(tokens), stays.has(id) ? 0 : 1];
    });
    return sized("btlocks", { data, asOf: Date.now() });
  },
  ["hub-bt-locks-v1"],
  { revalidate: 1800, tags: ["hub-bt-locks"] },
);

/** The ones noted with the trades' blocks (sources-trades.ts); throws when the store does not answer. */
async function bookedLocks(): Promise<NewLock[]> {
  if (!storeOpen) return [];
  const [list] = (await storeRun([["HGET", BOOK, LOCKS]])) as [string | null];
  return list ? JSON.parse(list) : [];
}

/** The ones noted since the file was made, as this server read them last, and when that was. */
let noted: readonly NewLock[] = [];
let asked = 0;
const ASK_MS = 240_000;
async function made(): Promise<NewLock[]> {
  const now = Date.now();
  if (now - asked >= ASK_MS) {
    // one that did not answer is asked again by the next
    await bookedLocks().then((got) => ((noted = got), (asked = now)), (e: unknown) => console.warn(`[hub] locks: ${(e as Error)?.message}`));
  }
  return mergeLocks(seed as unknown as NewLock[], noted, now);
}
/** The major ones of the past 90 days, the newest first. */
export const majorLocks = async (usd: number): Promise<NewLock[]> => majorOf(await made(), usd);

/** Every lock worth showing; null when the chain did not say which ones stand. `price`: TAO a token; `supply`: how many tokens there are. */
export async function getLocks(price: (n: number) => number, usd: number, supply: ReadonlyMap<number, number>): Promise<LocksView | null> {
  const [stand, all] = await Promise.all([settle("bittensor", "Bittensor chain", () => standCached(), "bt-locks"), made()]);
  return stand.ok ? locksView(all, stand.data, supply, price, usd) : null;
}
