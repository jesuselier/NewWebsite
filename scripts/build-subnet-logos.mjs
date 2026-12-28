// Writes lib/hub/subnetLogos.json (the pictures, 192 x 192 WebP) and lib/hub/subnetLogos.ts (whose they are): the logos
// of subnets whose team left the chain's logo field empty or put a link there that does not open. Each file in DIR is
// N.svg, N.png, N.jpg or N.webp, N its subnet's number, looked at by a person first: the brand of the team that runs
// the subnet today, never the one before it. The subnet's registration block is kept with it, so a number handed to a
// new subnet never shows the old one's logo.
//
// Usage: NODE_USE_ENV_PROXY=1 node --no-warnings scripts/build-subnet-logos.mjs DIR
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildBittensor } from "../lib/hub/bittensor.ts";
import { logoImage } from "../lib/hub/bittensorLogo.ts";
import { BT_RPC, BT_RPC_FALLBACK, createRpc, readSnapshot } from "../lib/hub/chain.ts";

const DIR = process.argv[2];
if (!DIR) throw new Error("DIR");
const TYPES = { svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
const out = (f) => fileURLToPath(new URL(`../lib/hub/${f}`, import.meta.url));

const snap = buildBittensor(await readSnapshot(createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + 90_000 })));
const rows = new Map((snap.data ?? snap).subnets.map((r) => [r.netuid, r]));
const files = readdirSync(DIR).filter((f) => /^[1-9]\d{0,4}\.(svg|png|jpg|webp)$/.test(f)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
const pictures = {};
const lines = [];
for (const f of files) {
  const [n, ext] = f.split(".");
  const row = rows.get(Number(n));
  if (!row) throw new Error(`SN${n} is not on the chain`);
  const img = await logoImage(new Uint8Array(readFileSync(join(DIR, f))), TYPES[ext], 192);
  pictures[n] = Buffer.from(img.body).toString("base64");
  lines.push(`  [${n}, ${row.registeredAt}], // ${row.name}`);
}
writeFileSync(out("subnetLogos.json"), `${JSON.stringify(pictures)}\n`);
writeFileSync(
  out("subnetLogos.ts"),
  `// Written by scripts/build-subnet-logos.mjs; do not edit by hand. The subnets whose logo we keep a copy of, because the
// chain has none that opens, each with the block it registered at. The pictures are in subnetLogos.json (server only).
export const KEPT_LOGOS: ReadonlyMap<number, number> = new Map([
${lines.join("\n")}
]);
`,
);
console.log(`${files.length} logos, ${JSON.stringify(pictures).length} B`);
