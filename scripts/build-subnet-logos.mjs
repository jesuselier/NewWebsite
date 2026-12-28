// Writes lib/hub/subnetLogos.json (our own copy of every subnet's logo) and lib/hub/subnetLogos.ts (whose they are), so a
// logo never goes missing when a team's server is slow, down or gone (Jesus, Dec 28, 2026: "Targon logo isn't there / Ur
// missing logos"). Each file in DIR is N.svg, N.png, N.jpg or N.webp, N its subnet's number: what our own logo route
// shows for it, or, where the chain has none that opens, a file looked at by a person first: the brand of the team that
// runs the subnet today, never the one before it. Two things are kept with it: the block the subnet registered at, so a
// number handed to a new subnet never shows the old one's logo, and the version of the links its team has on the chain
// (logoOf), so a team that changes its logo gets the new one.
//
// Usage: NODE_USE_ENV_PROXY=1 node --no-warnings scripts/build-subnet-logos.mjs DIR
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { buildBittensor } from "../lib/hub/bittensor.ts";
import { buildIdentities } from "../lib/hub/bittensorIdentity.ts";
import { logoImage } from "../lib/hub/bittensorLogo.ts";
import { readIdentitiesRaw } from "../lib/hub/bittensorReader.ts";
import { logoVersion } from "../lib/hub/bittensorScreener.ts";
import { BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc, readSnapshot } from "../lib/hub/chain.ts";

const DIR = process.argv[2];
if (!DIR) throw new Error("DIR");
const TYPES = { svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
const out = (f) => fileURLToPath(new URL(`../lib/hub/${f}`, import.meta.url));

const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + 90_000 });
const snap = buildBittensor(await readSnapshot(rpc));
const rows = new Map((snap.data ?? snap).subnets.map((r) => [r.netuid, r]));
const ids = buildIdentities(await readIdentitiesRaw(rpc, (spec, hash) => builderFor(rpc, spec, hash)));
const files = readdirSync(DIR).filter((f) => /^[1-9]\d{0,4}\.(svg|png|jpg|webp)$/.test(f)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
const kept = {};
for (const f of files) {
  const [n, ext] = f.split(".");
  const row = rows.get(Number(n));
  if (!row) throw new Error(`SN${n} is not on the chain`);
  let bytes = readFileSync(join(DIR, f));
  const { width, height } = await sharp(bytes).metadata();
  // one our own route made is kept as it is
  const made = ext === "webp" && width === height && (width === 96 || width === 192);
  if (!made) bytes = Buffer.from((await logoImage(new Uint8Array(bytes), TYPES[ext], 192)).body);
  const link = ids[n]?.logo || ids[n]?.web || `kept:${n}`;
  kept[n] = [row.registeredAt, logoVersion(link), made ? width : 192, bytes.toString("base64")];
}
writeFileSync(out("subnetLogos.json"), `{\n${Object.entries(kept).map(([n, x]) => `"${n}":${JSON.stringify(x)}`).join(",\n")}\n}\n`);
writeFileSync(
  out("subnetLogos.ts"),
  `// Written by scripts/build-subnet-logos.mjs; do not edit by hand. The subnets whose logo we keep our own copy of. The
// copies are in subnetLogos.json (server only): the block the subnet registered at, the version of its links on the chain
// (logoOf in bittensorScreener.ts) when the copy was made, its size in px, and the WebP.
export const KEPT_LOGOS: ReadonlySet<number> = new Set([
${files.map((f) => parseInt(f, 10)).reduce((s, n, i) => s + (i % 24 ? ", " : i ? ",\n  " : "  ") + n, "")},
]);
`,
);
console.log(`${files.length} logos, ${JSON.stringify(kept).length} B, ${Object.values(kept).filter((x) => x[2] === 192).length} at 192 px`);
