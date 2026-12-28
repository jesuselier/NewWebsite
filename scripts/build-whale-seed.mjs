// Writes lib/hub/whaleSeed.json: the wallets that keep a lot of TAO without staking it, which the chain's staking answer
// (lib/hub/sources-whales.ts) does not know of. Whale watch asks each of them for its balance at every reading; this
// list only says whom to ask, so an old one misses newcomers and never shows an old number. It walks every account on the
// chain (650,000 on Dec 28, 2026) in about a minute:
//   NODE_USE_ENV_PROXY=1 node --no-warnings scripts/build-whale-seed.mjs
import { writeFileSync } from "node:fs";
import { register } from "node:module";
register(new URL("../tests/hub-node-hooks.mjs", import.meta.url));
const { BT_RPC, BT_RPC_FALLBACK, fetchPost } = await import("../lib/hub/chain.ts");
const { addressFrom } = await import("../lib/hub/ss58.ts");

/** From this many TAO on. */
const MIN = 1_000;
/** System.Account's key prefix; the account's 32 bytes are the key's last ones. */
const PREFIX = "0x26aa394eea5630e07c48ae0c9558cef7b99d880ec681799c0cf30e8886371da9";
const URLS = [BT_RPC_FALLBACK, BT_RPC];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ask(method, params, walk) {
  for (let t = 0; ; t++) {
    try {
      const r = await fetchPost(URLS[(walk + t) % 2], JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), 60_000);
      const x = JSON.parse(r.text);
      if (x.result === undefined) throw new Error(JSON.stringify(x.error ?? x).slice(0, 160));
      return x.result;
    } catch (e) {
      if (t >= 8) throw e;
      await sleep(2_000 * (t + 1));
    }
  }
}
const u64 = (hex, at) => {
  let v = 0;
  for (let i = 7; i >= 0; i--) v = v * 256 + parseInt(hex.slice(2 + (at + i) * 2, 4 + (at + i) * 2), 16);
  return v;
};

const rows = [];
let accounts = 0;
// sixteen walks side by side, one for each first hex digit of the hashed key
await Promise.all(
  Array.from({ length: 16 }, async (_, w) => {
    const mineStart = PREFIX + w.toString(16);
    for (let last = `${mineStart}0`; ; ) {
      const keys = (await ask("state_getKeysPaged", [PREFIX, 1000, last], w)).filter((k) => k.startsWith(mineStart));
      if (!keys.length) return;
      const [set] = await ask("state_queryStorageAt", [keys], w);
      for (const [key, value] of set.changes) {
        if (!value) continue;
        accounts++;
        // AccountInfo: nonce, consumers, providers, sufficients (u32 each), then free and reserved (u64)
        const tao = (u64(value, 16) + u64(value, 24)) / 1e9;
        const raw = Buffer.from(key.slice(-64), "hex").toString("latin1");
        if (tao >= MIN && !raw.startsWith("modl")) rows.push([addressFrom(raw), tao]);
      }
      last = keys[keys.length - 1];
    }
  }),
);
if (accounts < 400_000 || rows.length < 50) throw new Error(`only ${accounts} accounts, ${rows.length} kept: nothing written`);
rows.sort((a, b) => b[1] - a[1]);
writeFileSync(new URL("../lib/hub/whaleSeed.json", import.meta.url), `${JSON.stringify({ at: new Date().toISOString().slice(0, 10), wallets: rows.map((r) => r[0]) })}\n`);
console.log(`${accounts} accounts, ${rows.length} with ${MIN} TAO or more`);
