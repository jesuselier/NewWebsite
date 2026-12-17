// The crypto Bubbles view's coin logos (Jesus, Dec 16, 2026: "make sure you get actual logos of the regular
// cryptocurrencies too"; Dec 17, 2026: the Bubbles show the top 100 coins by market cap from CoinGecko): Hyperliquid's
// own app icons for the perps the hub lists, and CoinGecko's published image for the largest real coins that have no
// perp icon, snapshotted into static files. Run by hand, never at build time, and never by the page (the browser loads
// only our files):
//
//   node scripts/refresh-coin-logos.mjs [--version v1]              the perps, then CoinGecko's coins
//   node scripts/refresh-coin-logos.mjs --coingecko [--version v1]  CoinGecko's coins only (the perps' files stay)
//
// The perps:
// 1. One metaAndAssetCtxs POST to Hyperliquid's info API; the perps the crypto heatmap shows, by the hub's own rules
//    (lib/hub/hyperliquid.ts parseMarks, lib/hub/market.ts marketCoins).
// 2. Each perp's icon from Hyperliquid's web app, https://app.hyperliquid.xyz/coins/<BASE>.svg, where a k perp's BASE
//    drops the k (kPEPE uses PEPE.svg, as the app does), one request at a time, about 2.5 a second. Accepted only as a
//    200 with Content-Type image/svg+xml whose bytes are an SVG (an unknown name answers the app's HTML page with a
//    200), at most 4 MB, and only when svgClean keeps it (no entity, no DOCTYPE but the plain SVG 1.1 line, no
//    @import, every href and url() inside the file; <a> becomes <g>). Kept in memory, never run, never written.
// CoinGecko's coins:
// 3. One GET of CoinGecko's markets list (lib/hub/coingecko.ts CG_MARKETS_URL, the page's own request), the CG_LOGO_TOP
//    largest real coins by the page's own rules (parseMarkets, realCoins: no stablecoin, tokenized asset or wrapped copy).
// 4. A coin that is the same asset as a perp with a file takes the perp's file (SAME_AS_PERP, checked by eye side by
//    side on Dec 17, 2026: kPEPE's file is PEPE's icon); any other coin gets CoinGecko's own image for it (the answer's
//    `image`), only from https://coin-images.coingecko.com/coins/images/..., one at a time, about 2.5 a second, accepted
//    only as a 200 whose bytes are a PNG, JPEG, WebP or GIF (an SVG only through svgClean), at most 4 MB. Written as
//    cg-<id>.webp (a CoinGecko id: no perp name has a hyphen). A coin that has left the CG_LOGO_TOP keeps its file while
//    the answer still lists it as a real coin, so a coin near the edge never loses its logo; one left out or gone from
//    the answer loses it.
// Both: rasterised like the subnet logos (lib/hub/bittensorLogo.ts logoImage: the image's own density, the levels of a
// dim dark-on-black icon lifted, a dark square behind a light logo) to a 96 x 96 WebP, written as
// public/swarm/coins/<version>/<NAME>.webp, plus lib/hub/coinLogos.ts (the directory, the perps that have a file, and
// each CoinGecko id's file).
//
// The files are served with a year's immutable cache (next.config.ts), so a file never changes under its version: when
// an existing file's bytes would change, the script stops and asks for the next version (--version v2), which it then
// writes in full, removing the old directory. New listings are added and delisted perps removed in place. Every
// listed perp and every top coin without a file is printed; the field shows its name or symbol as text, no image.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { logoType, svgClean } from "../lib/hub/bittensorIdentity.ts";
import { logoImage } from "../lib/hub/bittensorLogo.ts";
import { COIN_LOGO_DIR, COIN_LOGOS } from "../lib/hub/coinLogos.ts";
import { CG_MARKETS_URL, parseMarkets, realCoins } from "../lib/hub/coingecko.ts";
import { parseMarks } from "../lib/hub/hyperliquid.ts";
import { marketCoins } from "../lib/hub/market.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const INFO_URL = "https://api.hyperliquid.xyz/info";
const ICON_URL = (base) => `https://app.hyperliquid.xyz/coins/${encodeURIComponent(base)}.svg`;
const CG_IMAGE_HOST = "coin-images.coingecko.com";
const CG_IMAGE_ORIGIN = `https://${CG_IMAGE_HOST}`;
const PX = 96;
const MAX_BYTES = 4 * 1024 * 1024;
const GAP_MS = 400;
const UA = "SwarmHub-logos/1.0";
/** The real coins by market cap that get a logo: the page's 100 and a margin for the days they move. */
const CG_LOGO_TOP = 150;

/**
 * CoinGecko id -> the perp whose file is the same asset's logo (Dec 17, 2026: all 83 of the top 150 real coins whose
 * symbol is a perp's name, or a k perp's base, put side by side with CoinGecko's image and checked by eye; AAVE, DOT,
 * FET, LTC, POL and STX show an older or recoloured mark of the same coin). A new coin is never matched by its symbol
 * alone (two coins can share one): it gets CoinGecko's image until it is checked and added here.
 */
const SAME_AS_PERP = {
  "aave": "AAVE", "aero": "AERO", "algorand": "ALGO", "aptos": "APT", "arbitrum": "ARB", "arweave": "AR",
  "aster-2": "ASTER", "avalanche-2": "AVAX", "binancecoin": "BNB", "bitcoin": "BTC", "bitcoin-cash": "BCH",
  "bitcoin-cash-sv": "BSV", "bittensor": "TAO", "blockstack": "STX", "bonk": "kBONK", "canton-network": "CC",
  "cardano": "ADA", "celestia": "TIA", "chainlink": "LINK", "conflux-token": "CFX", "cosmos": "ATOM",
  "curve-dao-token": "CRV", "dash": "DASH", "dogecoin": "DOGE", "dogwifcoin": "WIF", "ethena": "ENA",
  "ether-fi": "ETHFI", "ethereum": "ETH", "ethereum-classic": "ETC", "ethereum-name-service": "ENS",
  "fetch-ai": "FET", "filecoin": "FIL", "floki": "kFLOKI", "grass": "GRASS", "hedera-hashgraph": "HBAR",
  "hyperliquid": "HYPE", "injective-protocol": "INJ", "internet-computer": "ICP", "iota": "IOTA",
  "jupiter-exchange-solana": "JUP", "kaspa": "KAS", "layerzero": "ZRO", "lido-dao": "LDO", "lighter": "LIT",
  "litecoin": "LTC", "mantle": "MNT", "monad": "MON", "monero": "XMR", "morpho": "MORPHO", "near": "NEAR",
  "official-trump": "TRUMP", "ondo-finance": "ONDO", "optimism": "OP", "pancakeswap-token": "CAKE",
  "pendle": "PENDLE", "pepe": "kPEPE", "plasma": "XPL", "polkadot": "DOT", "polygon-ecosystem-token": "POL",
  "pudgy-penguins": "PENGU", "pump-fun": "PUMP", "pyth-network": "PYTH", "render-token": "RENDER", "ripple": "XRP",
  "sei-network": "SEI", "shiba-inu": "kSHIB", "sky": "SKY", "solana": "SOL", "spx6900": "SPX", "stable-2": "STABLE",
  "starknet": "STRK", "stellar": "XLM", "sui": "SUI", "terra-luna": "kLUNC", "the-open-network": "GRAM",
  "thorchain": "RUNE", "tron": "TRX", "uniswap": "UNI", "venice-token": "VVV", "virtual-protocol": "VIRTUAL",
  "world-liberty-financial": "WLFI", "worldcoin-wld": "WLD", "zcash": "ZEC",
};

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};
const VERSION = arg("version", "v1");
if (!/^v\d{1,3}$/.test(VERSION)) throw new Error(`--version must look like v1, not ${VERSION}`);
const CG_ONLY = process.argv.includes("--coingecko");
const OUT = join(ROOT, "public/swarm/coins", VERSION);
const CUR = join(ROOT, "public", COIN_LOGO_DIR);
const MANIFEST = join(ROOT, "lib/hub/coinLogos.ts");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The base a k perp trades 1,000 of (kPEPE: PEPE); any other perp is its own base. */
export const baseOf = (name) => (/^k[A-Z0-9]/.test(name) ? name.slice(1) : name);

/** A CoinGecko coin's file name (no perp name has a hyphen, so the two never meet). */
export const cgFile = (id) => `cg-${id}`;

async function listed() {
  const res = await fetch(INFO_URL, { method: "POST", headers: { "content-type": "application/json", "user-agent": UA }, body: JSON.stringify({ type: "metaAndAssetCtxs" }) });
  if (res.status !== 200) throw new Error(`info API: HTTP ${res.status}`);
  return marketCoins(parseMarks(await res.json()).coins).map((c) => c.coin);
}

/** A body of at most MAX_BYTES, or why not. */
async function body(res) {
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
  return { bytes: new Uint8Array(Buffer.concat(parts)) };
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
  const got = await body(res);
  if (!got.bytes) return got;
  const bytes = got.bytes;
  if (logoType(type, bytes) !== "image/svg+xml") return { why: "not an SVG" };
  if (svgClean(new TextDecoder("utf-8", { fatal: false }).decode(bytes)) === null) return { why: "refers to something outside itself" };
  return { bytes, type: "image/svg+xml" };
}

/** CoinGecko's image URL for a coin, only on its image host's coins path over https, or null. */
export function cgImageUrl(v) {
  if (typeof v !== "string") return null;
  let u;
  try {
    u = new URL(v);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.hostname !== CG_IMAGE_HOST || u.port || u.username || u.password) return null;
  if (!/^\/coins\/images\/\d+\/(?:large|small|thumb)\/[^/]+$/.test(u.pathname)) return null;
  return `${CG_IMAGE_ORIGIN}${u.pathname}${u.search}`;
}

/** One CoinGecko image's bytes and type, or why there is none. */
async function cgImage(url) {
  const res = await fetch(url, { headers: { accept: "image/png,image/jpeg,image/webp,image/gif,image/svg+xml", "user-agent": UA }, redirect: "manual" });
  const header = res.headers.get("content-type") || "";
  if (res.status !== 200) {
    await res.body?.cancel();
    return { why: `HTTP ${res.status}` };
  }
  const got = await body(res);
  if (!got.bytes) return got;
  const type = logoType(header, got.bytes);
  if (!type) return { why: `not an image (${header.split(";")[0] || "no type"})` };
  return { bytes: got.bytes, type };
}

/** The file a version folder holds for a name, or null. */
const fileIn = (dir, name) => (existsSync(join(dir, `${name}.webp`)) ? readFileSync(join(dir, `${name}.webp`)) : null);

// ---------- the perps

const made = new Map();
const none = [];
const dark = [];
const lifted = [];
let names;
if (CG_ONLY) {
  // the perps' files as they are (the current version's), names and bytes unchanged
  names = [...COIN_LOGOS];
  for (const n of names) {
    const b = fileIn(CUR, n);
    if (!b) throw new Error(`${COIN_LOGO_DIR}/${n}.webp is missing: run the full refresh`);
    made.set(n, b);
  }
  console.log(`${names.length} perps' files kept as they are`);
} else {
  names = await listed();
  console.log(`${names.length} perps listed with a mark and 24H volume`);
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
}
const perps = new Set(made.keys());

// ---------- CoinGecko's coins

const cgRes = await fetch(CG_MARKETS_URL, { headers: { accept: "application/json", "user-agent": UA } });
if (cgRes.status !== 200) throw new Error(`CoinGecko markets: HTTP ${cgRes.status}`);
const cgRaw = await cgRes.json();
const real = realCoins(parseMarkets(cgRaw));
const top = real.slice(0, CG_LOGO_TOP);
const imageOf = new Map(cgRaw.filter((r) => r && typeof r.id === "string").map((r) => [r.id, r.image]));
console.log(`${real.length} real coins in CoinGecko's ${cgRaw.length}, the top ${top.length} get a logo`);
const cg = new Map();
const cgNone = [];
const reused = [];
for (const c of top) {
  const perp = SAME_AS_PERP[c.id];
  if (perp && perps.has(perp)) {
    cg.set(c.id, perp);
    reused.push(c.id);
    continue;
  }
  const url = cgImageUrl(imageOf.get(c.id));
  if (!url) {
    cgNone.push(`${c.sym} ${c.id} (no image on the image host)`);
    continue;
  }
  await sleep(GAP_MS);
  let got;
  try {
    got = await cgImage(url);
  } catch (e) {
    got = { why: String(e && e.message).slice(0, 60) };
  }
  if (!got.bytes) {
    cgNone.push(`${c.sym} ${c.id} (${got.why})`);
    continue;
  }
  try {
    const img = await logoImage(got.bytes, got.type, PX);
    made.set(cgFile(c.id), Buffer.from(img.body));
    cg.set(c.id, cgFile(c.id));
    if (img.backing === "dark") dark.push(cgFile(c.id));
    if (img.lifted) lifted.push(cgFile(c.id));
  } catch (e) {
    cgNone.push(`${c.sym} ${c.id} (${String(e && e.message).slice(0, 60)})`);
  }
}
// a coin outside the top keeps the file it has while the answer still lists it as a real coin
const stillReal = new Set(real.map((c) => c.id));
const kept = [];
for (const dir of [...new Set([OUT, CUR])]) {
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir)) {
    const m = /^cg-([a-z0-9][a-z0-9_-]*)\.webp$/.exec(f);
    if (!m || cg.has(m[1]) || !stillReal.has(m[1])) continue;
    made.set(cgFile(m[1]), readFileSync(join(dir, f)));
    cg.set(m[1], cgFile(m[1]));
    kept.push(m[1]);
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
const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const list = [...perps].sort(byName);
const lines = [];
for (let i = 0; i < list.length; i += 12) lines.push(`  ${list.slice(i, i + 12).map((n) => JSON.stringify(n)).join(", ")},`);
const ids = [...cg].sort((a, b) => byName(a[0], b[0]));
const cgLines = [];
for (let i = 0; i < ids.length; i += 3) cgLines.push(`  ${ids.slice(i, i + 3).map(([id, f]) => `[${JSON.stringify(id)}, ${JSON.stringify(f)}]`).join(", ")},`);
writeFileSync(
  MANIFEST,
  `// Written by scripts/refresh-coin-logos.mjs on ${new Date().toISOString().slice(0, 10)}; do not edit by hand. The coins with a logo file under
// public/swarm/coins, each a 96 x 96 WebP (a light icon on a dark square): the perps by their own name (Hyperliquid's
// own app icon), and CoinGecko's largest real coins by CoinGecko id (a perp's file when the coin is the same asset,
// else cg-<id>, CoinGecko's own image). Read only by the crypto heatmap's Bubbles view (its lazy chunk); a perp or coin
// not listed here shows its name or symbol as text, no image.
export const COIN_LOGO_DIR = "/swarm/coins/${VERSION}";

export const COIN_LOGOS: ReadonlySet<string> = new Set([
${lines.join("\n")}
]);

/** CoinGecko id -> the file's name under COIN_LOGO_DIR (without .webp). */
export const CG_LOGOS: ReadonlyMap<string, string> = new Map([
${cgLines.join("\n")}
]);
`,
);
console.log(`${made.size} files (${perps.size} perps, ${cg.size - reused.length} CoinGecko coins of their own, ${reused.length} sharing a perp's), ${bytes} bytes at ${PX} px, in public/swarm/coins/${VERSION}`);
console.log(`dark square: ${dark.join(", ") || "none"}`);
console.log(`levels lifted (dim): ${lifted.join(", ") || "none"}`);
if (!CG_ONLY) console.log(`perps with no file (name only): ${none.join(", ") || "none"}`);
console.log(`kept outside the top ${CG_LOGO_TOP}: ${kept.join(", ") || "none"}`);
console.log(`top coins with no file (symbol only): ${cgNone.join(", ") || "none"}`);
