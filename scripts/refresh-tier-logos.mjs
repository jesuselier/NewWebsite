// The Tier List's coin logos (Jesus, Dec 31, 2026: "All coins should have logos"): CoinGecko's own picture of every coin
// the page lists or finds in its search, drawn once into a file of ours, so no visitor's browser has to ask CoinGecko and
// none ever sees a lettered circle in its place. Run by hand, never at build time:
//
//   node --experimental-strip-types scripts/refresh-tier-logos.mjs <work folder> [--again]    --again: ask for every picture anew
//
// 1. The coins: public/swarm/tier-list/coins-index.json (what the search knows), the lists in engine.js, and today's 1,000
//    largest: one the index doesn't have joins it, unless its ticker is taken (a list on the page holds a coin by ticker).
// 2. CoinGecko's markets list for their ids, 250 at a time, says where each coin's picture is now; the pictures are kept in
//    the work folder, so a run that was cut off goes on where it was.
// 3. Each picture becomes a full square of 160 x 160 px that the page cuts round: a disc is drawn out to the edge, and a
//    mark on a see-through ground gets a plain ground it can be seen on, with air round it, so nothing is cut off and no
//    pale ring shows. Written as public/swarm/coins/<VERSION>/<CoinGecko id>.webp.
// 4. The index gets "s" beside each coin that has a file; one with no picture anywhere is left out of the search. The
//    largest coins the crypto Bubbles have no file for (lib/hub/coinLogos.ts) go into lib/hub/moreLogos.ts, which sends
//    them here. Browsers keep the files for a year (next.config.ts): changed pictures need the next VERSION, here and in
//    engine.js.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { CG_LOGOS } from "../lib/hub/coinLogos.ts";

const VERSION = "tl-v1";
const PX = 160;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const INDEX = join(ROOT, "public/swarm/tier-list/coins-index.json");
const ENGINE = join(ROOT, "public/swarm/tier-list/engine.js");
const OUT = join(ROOT, "public/swarm/coins", VERSION);
const IMAGES = "https://coin-images.coingecko.com/coins/images/";
const ID = /^[a-z0-9][a-z0-9._-]*$/;
const LIGHT = "#F5F5F7";
const DARK = "#16161A";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const work = process.argv[2];
if (!work || work.startsWith("--")) throw new Error("say which folder to work in");
const again = process.argv.includes("--again");
mkdirSync(join(work, "raw"), { recursive: true });
mkdirSync(OUT, { recursive: true });

const JSON_ONLY = { headers: { Accept: "application/json" }, redirect: "error" };
/** Today's largest coins, largest first: [{ id, symbol, name, image }]. */
async function largest() {
  const file = join(work, "largest.json");
  if (!again && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const rows = [];
  for (let page = 1; page <= 4; page++) {
    const res = await fetch(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=${page}`, { ...JSON_ONLY, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`the largest coins answered ${res.status}`);
    for (const { id, symbol, name, image } of await res.json()) rows.push({ id, symbol, name, image });
    await wait(7_000);
  }
  writeFileSync(file, JSON.stringify(rows));
  return rows;
}

const today = await largest();
const index = JSON.parse(readFileSync(INDEX, "utf8"));
const tickers = new Set(index.map((c) => c[0]));
const known = new Set(index.map((c) => c[2]));
for (const { id, symbol, name } of today) {
  const ticker = String(symbol).toUpperCase();
  if (known.has(id) || tickers.has(ticker) || !ID.test(id) || !/^[A-Z0-9][A-Z0-9._-]{0,14}$/.test(ticker) || /[<>"&]/.test(name)) continue;
  tickers.add(ticker);
  index.push([ticker, String(name), id, ""]);
}
// the largest first: the search offers them in this order
const place = new Map(today.map((c, i) => [c.id, i]));
index.sort((a, b) => (place.get(a[2]) ?? 1e6) - (place.get(b[2]) ?? 1e6));
const more = today.slice(0, 300).map((c) => c.id).filter((id) => ID.test(id) && !CG_LOGOS.has(id));
const listed = [...readFileSync(ENGINE, "utf8").matchAll(/\{ symbol: '[^']+', name: '[^']+', id: '([^']+)'/g)].map((m) => m[1]);
const ids = [...new Set([...listed, ...index.map((c) => c[2]), ...more])].filter((id) => ID.test(id));

/** id -> where CoinGecko has its picture now. */
async function pictures() {
  const file = join(work, "pictures.json");
  const got = !again && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  for (const c of today) got[c.id] ??= String(c.image ?? "");
  const left = ids.filter((id) => !(id in got));
  for (let i = 0; i < left.length; i += 250) {
    const part = left.slice(i, i + 250);
    for (let turn = 0; ; turn++) {
      const res = await fetch(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&per_page=250&page=1&ids=${encodeURIComponent(part.join(","))}`, { ...JSON_ONLY, signal: AbortSignal.timeout(20_000) });
      if (res.ok) {
        for (const row of await res.json()) got[row.id] = String(row.image ?? "");
        for (const id of part) got[id] ??= "";
        break;
      }
      if (turn > 5) throw new Error(`the coins' list answered ${res.status}`);
      await wait(20_000);
    }
    writeFileSync(file, JSON.stringify(got));
    await wait(6_000);
  }
  // a coin that has left the markets list: its own page there, else the place the index knew
  for (const id of ids.filter((id) => !got[id].startsWith(IMAGES) && got[id] !== "none")) {
    const ref = index.find((c) => c[2] === id)?.[3] ?? "";
    if (ref.startsWith("i")) {
      got[id] = IMAGES + ref.slice(1);
      continue;
    }
    const res = await fetch(`https://api.coingecko.com/api/v3/coins/${id}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`, { ...JSON_ONLY, signal: AbortSignal.timeout(20_000) });
    got[id] = (res.ok && (await res.json()).image?.large) || "none";
    await wait(6_000);
  }
  writeFileSync(file, JSON.stringify(got));
  return got;
}

/** One picture, as CoinGecko has it, or null. */
async function raw(id, url) {
  const file = join(work, "raw", id);
  if (!again && existsSync(file)) return readFileSync(file);
  if (!url.startsWith(IMAGES)) return null;
  for (let turn = 0; turn < 3; turn++) {
    try {
      const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15_000) });
      if (res.status === 404) return null;
      if (res.ok) {
        const body = Buffer.from(await res.arrayBuffer());
        if (body.length > 4 * 1024 * 1024) return null;
        writeFileSync(file, body);
        return body;
      }
    } catch {
      /* once more */
    }
    await wait(1_500 * (turn + 1));
  }
  return null;
}

/** The picture as a full square that can be cut round. */
export async function draw(bytes) {
  const N = 200;
  const { data } = await sharp(bytes, { pages: 1 }).resize(N, N, { fit: "contain", background: "#00000000" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const C = (N - 1) / 2;
  // how far out from the middle the picture goes, in each of 72 directions
  const reach = Array.from({ length: 72 }, (_, k) => {
    const a = (k / 72) * 2 * Math.PI;
    for (let r = C; r > 0; r -= 0.5) if (data[(Math.round(C + r * Math.sin(a)) * N + Math.round(C + r * Math.cos(a))) * 4 + 3] > 200) return r / C;
    return 0;
  });
  const near = Math.min(...reach);
  // how much of it would be lost on a light ground, how much on a dark one, and how much of the round is see-through
  let pale = 0, dim = 0, all = 0, far = 0, open = 0, round = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    const a = data[i + 3] / 255;
    const r = Math.hypot(x - C, y - C) / C;
    if (r < 0.96 * near) {
      round++;
      open += 1 - a;
    }
    if (a < 0.1) continue;
    const l = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
    all += a;
    if (l > 0.82) pale += a;
    if (l < 0.2) dim += a;
    if (a > 0.5) far = Math.max(far, r);
  }
  if (!all) return null;
  const ground = dim >= pale ? LIGHT : pale / all > 0.2 ? DARK : LIGHT;
  // a photo, a square or a whole disc: a disc's own edge goes just past where the page cuts
  if (near > 0.82) {
    const side = Math.round((PX * 1.015) / Math.min(1, near));
    const cut = Math.round((side - PX) / 2);
    const big = await sharp(bytes, { pages: 1 }).resize(side, side, { fit: "contain", background: "#00000000" }).ensureAlpha().png().toBuffer();
    const part = await sharp(big).extract({ left: cut, top: cut, width: PX, height: PX }).png().toBuffer();
    return sharp(part).flatten({ background: open / round > 0.03 ? ground : DARK }).webp({ quality: 86 }).toBuffer();
  }
  // a mark on nothing
  const side = Math.min(PX, Math.round((PX * 0.78) / far));
  const mark = await sharp(bytes, { pages: 1 }).resize(side, side, { fit: "contain", background: "#00000000" }).ensureAlpha().png().toBuffer();
  return sharp({ create: { width: PX, height: PX, channels: 3, background: ground } }).composite([{ input: mark }]).webp({ quality: 88 }).toBuffer();
}

const where = await pictures();
const has = new Set();
const none = [];
let next = 0;
async function worker() {
  while (next < ids.length) {
    const id = ids[next++];
    const bytes = await raw(id, where[id] ?? "");
    const file = bytes && (await draw(bytes).catch((e) => (console.warn(id, e.message), null)));
    if (!file) {
      none.push(id);
      continue;
    }
    writeFileSync(join(OUT, `${id}.webp`), file);
    has.add(id);
    if (has.size % 200 === 0) console.log(`${has.size} of ${ids.length}`);
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
// a coin without a picture anywhere is one CoinGecko has dropped: the search doesn't offer it
writeFileSync(INDEX, JSON.stringify(index.map(([symbol, name, id, ref]) => [symbol, name, id, has.has(id) ? "s" : (ref ?? "")]).filter((c) => c[3])));
writeFileSync(
  join(ROOT, "lib/hub/moreLogos.ts"),
  `/**
 * The large coins that have no file among the crypto Bubbles' own, by the id the Bubbles know them by: they
 * take the Tier List's file, \`<MORE_LOGO_DIR>/<id>.webp\`. Written by scripts/refresh-tier-logos.mjs, never by hand.
 */
export const MORE_LOGO_DIR = "/swarm/coins/${VERSION}";
export const MORE_LOGOS: ReadonlySet<string> = new Set(\`
${more.filter((id) => has.has(id)).join(" ").replace(/(.{1,110})(?: |$)/g, "$1\n")}\`.trim().split(/\\s+/));
`,
);
// the six on martinezaccess.com's old home page, which has no way to the folder above (next.config.ts)
mkdirSync(join(ROOT, "public/brand/coins"), { recursive: true });
for (const id of listed.slice(0, 6)) copyFileSync(join(OUT, `${id}.webp`), join(ROOT, "public/brand/coins", `${id}.webp`));
console.log(`${has.size} logos, ${index.length} coins in the search, ${more.length} more for the Bubbles, ${none.length} without: ${none.join(" ")}`);
