// The Dec 2, 2026 Bittensor and TAO reads (tests/fixtures/hub, BUILD-SPEC section 9) in the shapes the hub's loaders
// cache: BittensorData (hub-bittensor-v2's shape; staking was added in v3), BtHistory (hub-bt-history-v1) and TAO
// candles (hub-hl-tao-1d-v1). Since Dec 14, 2026 also the extended snapshot of block 9,722,076 (hub-bittensor-v3,
// replayed through the real reader: snapshotDec14). Shared by the hub-bt-*.test.mjs files; not a test itself.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { historyBlocks } from "../lib/hub/btHistory.ts";
import { parseCandles } from "../lib/hub/candles.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const gz = (name) => JSON.parse(gunzipSync(readFileSync(fx(name))).toString("utf8"));
const json = (name) => JSON.parse(readFileSync(fx(name), "utf8"));

/** The snapshot at block 9,636,512 as buildBittensor returns it, and its block time. */
export function snapshotDec2() {
  const raw = gz("bt-snapshot-derived-2026-12-02.json.gz");
  const anchors = json("bt-anchors-2026-12-02.json");
  const N = raw.network;
  const subnets = raw.subnets.map((s) => ({
    netuid: s.netuid,
    name: s.name,
    priceTao: s.priceTao,
    emaTao: s.emaPriceTao,
    priceVsEma: s.priceVsEma,
    marketCapTao: s.mcapTao,
    poolTao: s.poolTao,
    emissionShare: s.emissionShare,
    registeredAt: s.registeredAt,
    protectedDaysLeft: s.immune ? s.immuneDaysLeft : null,
    started: s.started,
    emissionOn: s.emissionEnabled,
    deregRank: s.deregRank ?? null,
    thinPool: s.poolTao < 1000,
  }));
  const network = {
    block: N.block,
    specVersion: N.specVersion,
    blockEmissionTao: N.blockEmissionTao,
    paidToSubnetsPerBlockTao: N.sumEmittedPerBlock,
    subnetsUsed: N.subnetsUsed,
    subnetLimit: N.subnetLimit,
    cleanupQueue: N.cleanupQueue,
    pruneRequiredNow: N.pruneRequiredNow,
    immunityBlocks: N.immunityBlocks,
    chainToPrune: N.chainToPrune,
    deregCheck: N.chainToPrune === N.ourToPrune ? "match" : "mismatch",
    oracleTaoUsd: N.taoUsdOracle ? { usd: N.taoUsdOracle.feed, fedAtBlock: N.taoUsdOracle.fedAtBlock } : null,
  };
  const ts = anchors.anchors.find((a) => a.block === N.block).ts;
  return { data: { network, subnets }, ts };
}

/** The archive history for head 9,636,512 (the snapshot block): the 33 blocks historyBlocks asks for. */
export function historyDec2() {
  const H = 9_636_512;
  const want = new Set(historyBlocks(H));
  const byBlock = new Map();
  for (const s of gz("bt-history-decoded-2026-12-02.json.gz").samples) if (want.has(s.block)) byBlock.set(s.block, s);
  for (const a of json("bt-anchors-2026-12-02.json").anchors) if (want.has(a.block)) byBlock.set(a.block, a);
  const samples = [...byBlock.values()]
    .sort((a, b) => a.block - b.block)
    .map((s) => ({ block: s.block, ts: s.ts, prices: s.prices.filter(([n]) => n !== 0).sort((a, b) => a[0] - b[0]) }));
  const head = samples[samples.length - 1];
  return { head: H, headTs: head.ts, specVersion: 497, samples };
}

/** TAO daily candles since listing (1,018, the last one in progress at 20:08:27 UTC) and the TAO mark of 20:08:28. */
export function taoDec2() {
  const candles = parseCandles(gz("hl-tao-1d-2026-12-02.json.gz").candles);
  const ctx = json("hl-tao-ctx-2026-12-02.json");
  return { candles, asOf: Date.parse("2026-12-02T20:08:27Z"), markPx: Number(ctx.ctx.markPx), prevDayPx: Number(ctx.ctx.prevDayPx) };
}

// ---------- chain track, B1 (Dec 14, 2026): the extended snapshot

/**
 * The raw answers of one hub-bittensor-v3 read (probe P1, block 9,722,076, spec 502; tests/fixtures/hub
 * bt-snapshot-v3-2026-12-14.json.gz): every call the reader sent with the node's answer, the metadata included, plus a
 * verification POST (get_subnet_emission_weights_v2 for five subnets) that is not part of the snapshot.
 */
export const SNAP_V3 = gz("bt-snapshot-v3-2026-12-14.json.gz");

/**
 * A fake POST answering from SNAP_V3 by method and params (the reader's POST 3 sends the nine maps in the recorded
 * order). `patch(method, params, result)` may replace an answer (undefined keeps it; null answers absent storage);
 * `log` gets each POST's method list.
 */
export function replayV3({ log = [], patch } = {}) {
  const answers = new Map(SNAP_V3.entries.filter((e) => e.length === 3).map(([m, p, r]) => [`${m} ${JSON.stringify(p)}`, r]));
  // a state_queryStorageAt with another key list (a map left out) is answered key by key from the recorded values
  const stored = new Map(SNAP_V3.entries.filter(([m]) => m === "state_queryStorageAt").flatMap(([, , r]) => r[0].changes.map(([k, v]) => [k.toLowerCase(), v])));
  return async (url, body) => {
    const calls = JSON.parse(body);
    log.push(calls.map((c) => c.method));
    const out = calls.map((c) => {
      const key = `${c.method} ${JSON.stringify(c.params)}`;
      if (!answers.has(key) && c.method === "state_queryStorageAt" && c.params[0].every((k) => stored.has(k.toLowerCase()))) {
        answers.set(key, [{ block: c.params[1], changes: c.params[0].map((k) => [k, stored.get(k.toLowerCase())]) }]);
      }
      if (!answers.has(key)) return { jsonrpc: "2.0", id: c.id, error: { code: -32000, message: `not recorded: ${key.slice(0, 80)}` } };
      let result = answers.get(key);
      if (patch) {
        const p = patch(c.method, c.params, result);
        if (p !== undefined) result = p;
      }
      return { jsonrpc: "2.0", id: c.id, result };
    });
    return { status: 200, text: JSON.stringify(out) };
  };
}
