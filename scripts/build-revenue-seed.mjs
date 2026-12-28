// Writes lib/hub/revenueSeed.json: the subnet revenue table the pages fall back on (lib/hub/sources-revenue.ts).
// Usage: NODE_USE_ENV_PROXY=1 node --no-warnings scripts/build-revenue-seed.mjs
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { REVENUE_URL, parseRevenue } from "../lib/hub/revenue.ts";

const res = await fetch(REVENUE_URL, { signal: AbortSignal.timeout(30_000), redirect: "error" });
if (!res.ok) throw new Error(`HTTP ${res.status}`);
const book = parseRevenue(await res.text());
writeFileSync(fileURLToPath(new URL("../lib/hub/revenueSeed.json", import.meta.url)), `${JSON.stringify(book)}\n`);
console.log(`${book.rows.length} subnets through ${book.through}`);
