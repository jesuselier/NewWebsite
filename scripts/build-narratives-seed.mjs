// Writes lib/hub/narrativesSeed.json: AI crypto and the other narratives as CoinMarketCap has them now, what the price
// page shows until CMC_API_KEY is set in Vercel (lib/hub/sources-narratives.ts).
// Usage: CMC_API_KEY=... NODE_USE_ENV_PROXY=1 node --no-warnings scripts/build-narratives-seed.mjs
//        node --no-warnings scripts/build-narratives-seed.mjs DIR   (from saved answers, DIR/ai.json and so on)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { NARRATIVES, parseNarr } from "../lib/hub/narratives.ts";

const CMC = "https://pro-api.coinmarketcap.com/v1/cryptocurrency/category";
const dir = process.argv[2];
const key = process.env.CMC_API_KEY;
if (!dir && !key) throw new Error("CMC_API_KEY is not set");

async function read(n) {
  if (dir) return JSON.parse(readFileSync(`${dir}/${n.key}.json`, "utf8"));
  const res = await fetch(`${CMC}?id=${n.id}&limit=200`, { headers: { "X-CMC_PRO_API_KEY": key }, signal: AbortSignal.timeout(30_000), redirect: "error" });
  if (!res.ok) throw new Error(`${n.key}: HTTP ${res.status}`);
  return res.json();
}

const out = { at: Infinity, rows: [], coins: [] };
for (const n of NARRATIVES) {
  const raw = await read(n);
  const got = parseNarr(n.key, raw, n.key === "ai" ? 6 : 0);
  out.at = Math.min(out.at, Date.parse(raw.status.timestamp));
  out.rows.push(got.row);
  if (got.coins.length) out.coins = got.coins;
}
writeFileSync(fileURLToPath(new URL("../lib/hub/narrativesSeed.json", import.meta.url)), `${JSON.stringify(out)}\n`);
console.log(new Date(out.at).toISOString());
for (const r of out.rows) console.log(r.key, `$${(r.cap / 1e9).toFixed(1)}B`, JSON.stringify(r.ch));
