// The crypto Bubbles view's coin logos (Jesus, Dec 16, 2026: "make sure you get actual logos of the regular
// cryptocurrencies too"): Hyperliquid's own app icons for the perps the hub lists, snapshotted into static files.
// Run by hand, never at build time, and never by the page (the browser loads only our files):
//
//   node scripts/refresh-coin-logos.mjs [--version v1]
//
// 1. One metaAndAssetCtxs POST to Hyperliquid's info API; the perps the crypto heatmap shows, by the hub's own rules
//    (lib/hub/hyperliquid.ts parseMarks, lib/hub/market.ts marketCoins).
// 2. Each perp's icon from Hyperliquid's web app, https://app.hyperliquid.xyz/coins/<BASE>.svg, where a k perp's BASE
//    drops the k (kPEPE uses PEPE.svg, as the app does), one request at a time, about 2.5 a second. Accepted only as a
//    200 with Content-Type image/svg+xml whose bytes are an SVG (an unknown name answers the app's HTML page with a
//    200), at most 4 MB, and only when svgClean keeps it (no entity, no DOCTYPE but the plain SVG 1.1 line, no
//    @import, every href and url() inside the file; <a> becomes <g>). Kept in memory, never run, never written.
// 3. Rasterised like the subnet logos (lib/hub/bittensorLogo.ts logoImage: the SVG's own density, the levels of a dim
//    dark-on-black icon lifted, a dark square behind a light logo) to a 96 x 96 WebP, written as public/swarm/coins/<version>/<NAME>.webp (the perp's own name:
//    kPEPE.webp), plus lib/hub/coinLogos.ts (the directory and the names that have a file).
//
// The files are served with a year's immutable cache (next.config.ts), so a file never changes under its version: when
// an existing file's bytes would change, the script stops and asks for the next version (--version v2), which it then
// writes in full, removing the old directory. New listings are added and delisted perps removed in place. Every
// listed perp without a file is printed; the canvas draws its monogram.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { logoType, svgClean } from "../lib/hub/bittensorIdentity.ts";
import { logoImage } from "../lib/hub/bittensorLogo.ts";
import { parseMarks } from "../lib/hub/hyperliquid.ts";
import { marketCoins } from "../lib/hub/market.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const INFO_URL = "https://api.hyperliquid.xyz/info";
const ICON_URL = (base) => `https://app.hyperliquid.xyz/coins/${encodeURIComponent(base)}.svg`;
const PX = 96;
const MAX_BYTES = 4 * 1024 * 1024;
const GAP_MS = 400;
const UA = "SwarmHub-logos/1.0";

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};
const VERSION = arg("version", "v1");
if (!/^v\d{1,3}$/.test(VERSION)) throw new Error(`--version must look like v1, not ${VERSION}`);
const OUT = join(ROOT, "public/swarm/coins", VERSION);
const MANIFEST = join(ROOT, "lib/hub/coinLogos.ts");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The base a k perp trades 1,000 of (kPEPE: PEPE); any other perp is its own base. */
export const baseOf = (name) => (/^k[A-Z0-9]/.test(name) ? name.slice(1) : name);

async function listed() {
  const res = await fetch(INFO_URL, { method: "POST", headers: { "content-type": "application/json", "user-agent": UA }, body: JSON.stringify({ type: "metaAndAssetCtxs" }) });
  if (res.status !== 200) throw new Error(`info API: HTTP ${res.status}`);
  return marketCoins(parseMarks(await res.json()).coins).map((c) => c.coin);
}

/** One icon's bytes, or why there is none. */
async function icon(base) {
  const res = await fetch(ICON_URL(base), { headers: { accept: "image/svg+xml", "user-agent": UA }, redirect: "manual" });
  const type = res.headers.get("content-type") || "";
  if (res.status !== 200) {
    await res.body?.cancel();
    return { why: `HTTP ${res.status}` };
  }
  if (!/^image\/svg\+xml\b/i.test(type)) {
    await res.body?.cancel();
    return { why: `not an icon (${type.split(";")[0] || "no type"})` };
  }
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BYTES) {
    await res.body?.cancel();
    return { why: "over 4 MB" };
  }
  const parts = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > MAX_BYTES) return { why: "over 4 MB" };
    parts.push(chunk);
  }
  const bytes = new Uint8Array(Buffer.concat(parts));
  if (logoType(type, bytes) !== "image/svg+xml") return { why: "not an SVG" };
  if (svgClean(new TextDecoder("utf-8", { fatal: false }).decode(bytes)) === null) return { why: "refers to something outside itself" };
  return { bytes };
}

const names = await listed();
console.log(`${names.length} perps listed with a mark and 24H volume`);
const made = new Map();
const none = [];
const dark = [];
const lifted = [];
for (const name of names) {
  await sleep(GAP_MS);
  let got;
  try {
    got = await icon(baseOf(name));
  } catch (e) {
    got = { why: String(e && e.message).slice(0, 60) };
  }
  if (!got.bytes) {
    none.push(`${name} (${got.why})`);
    continue;
  }
  try {
    const img = await logoImage(got.bytes, "image/svg+xml", PX);
    made.set(name, Buffer.from(img.body));
    if (img.backing === "dark") dark.push(name);
    if (img.lifted) lifted.push(name);
  } catch (e) {
    none.push(`${name} (${String(e && e.message).slice(0, 60)})`);
  }
}

// the version's files never change under it: a changed file needs the next version
const have = existsSync(OUT) ? readdirSync(OUT).filter((f) => f.endsWith(".webp")) : [];
const changed = [...made].filter(([n, b]) => have.includes(`${n}.webp`) && !readFileSync(join(OUT, `${n}.webp`)).equals(b)).map(([n]) => n);
if (changed.length) {
  const next = `v${Number(VERSION.slice(1)) + 1}`;
  console.error(`${changed.length} files would change under ${VERSION} (${changed.slice(0, 12).join(", ")}${changed.length > 12 ? ", ..." : ""}): run again with --version ${next}`);
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });
for (const f of have) if (!made.has(f.slice(0, -5))) rmSync(join(OUT, f));
let bytes = 0;
for (const [n, b] of made) {
  writeFileSync(join(OUT, `${n}.webp`), b);
  bytes += b.length;
}
// an older version's directory goes (the page names only the current one)
for (const d of readdirSync(join(ROOT, "public/swarm/coins"))) if (/^v\d+$/.test(d) && d !== VERSION) rmSync(join(ROOT, "public/swarm/coins", d), { recursive: true });
const list = [...made.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
const lines = [];
for (let i = 0; i < list.length; i += 12) lines.push(`  ${list.slice(i, i + 12).map((n) => JSON.stringify(n)).join(", ")},`);
writeFileSync(
  MANIFEST,
  `// Written by scripts/refresh-coin-logos.mjs on ${new Date().toISOString().slice(0, 10)}; do not edit by hand. The perps with a logo file under
// public/swarm/coins (Hyperliquid's own app icon, as a 96 x 96 WebP; a light icon on a dark square), by the perp's own
// name. Read only by the crypto heatmap's Bubbles view (its lazy chunk); a perp not listed here gets its monogram.
export const COIN_LOGO_DIR = "/swarm/coins/${VERSION}";

export const COIN_LOGOS: ReadonlySet<string> = new Set([
${lines.join("\n")}
]);
`,
);
console.log(`${made.size} of ${names.length} with a logo, ${bytes} bytes at ${PX} px, in public/swarm/coins/${VERSION}`);
console.log(`dark square: ${dark.join(", ") || "none"}`);
console.log(`levels lifted (dim): ${lifted.join(", ") || "none"}`);
console.log(`no file (monogram): ${none.join(", ") || "none"}`);
