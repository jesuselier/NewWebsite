import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import vm from "node:vm";
import sharp from "sharp";
import { PREVIEW_COINS } from "../lib/coin-logos.ts";
import { CG_LOGOS } from "../lib/hub/coinLogos.ts";
import { MORE_LOGO_DIR, MORE_LOGOS } from "../lib/hub/moreLogos.ts";
import { coinMark } from "../lib/hub/charts/bubbles.ts";

// Jesus, Dec 31, 2026: "All coins should have logos". Every coin the Tier List shows or finds has one in our own files.
const pub = (f) => new URL(`../public${f}`, import.meta.url);
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const engine = read("public/swarm/tier-list/engine.js");
const index = JSON.parse(read("public/swarm/tier-list/coins-index.json"));
const FOLDER = "/swarm/coins/tl-v1/";
const block = /const STATIC_CATEGORY_COINS = \{([\s\S]*?)\n\};/.exec(engine)?.[1] ?? "";
const listed = [...block.matchAll(/\{ symbol: '([^']+)', name: '([^']+)', id: '([^']+)', image: '([^']+)' \}/g)].map(([, symbol, name, id, image]) => ({ id, symbol, name, image }));

test("every coin on the page's lists has a logo of ours", () => {
  assert.ok(listed.length > 50);
  assert.equal(listed.length, block.split("\n").filter((line) => line.includes("symbol:")).length, "every entry has the expected shape");
  for (const c of listed) {
    assert.match(c.symbol, /^[A-Z0-9]{1,10}$/);
    assert.equal(c.image, `${FOLDER}${c.id}.webp`);
    assert.ok(existsSync(pub(c.image)), c.image);
  }
  assert.ok(engine.includes(`const OWN_LOGOS = '${FOLDER}';`));
});

test("every coin the search knows has one too, and no file is there for nothing", () => {
  assert.ok(index.length > 1_400);
  for (const [symbol, , id, mark] of index) {
    assert.equal(mark, "s", symbol);
    assert.match(id, /^[a-z0-9][a-z0-9._-]*$/);
    assert.ok(existsSync(pub(`${FOLDER}${id}.webp`)), `${symbol} ${id}`);
  }
  assert.equal(new Set(index.map((c) => c[0])).size, index.length, "one coin a ticker: a list holds a coin by its ticker");
  const known = new Set([...index.map((c) => c[2]), ...listed.map((c) => c.id), ...MORE_LOGOS]);
  assert.deepEqual(readdirSync(pub(FOLDER)).filter((f) => !known.has(f.replace(/\.webp$/, ""))), []);
});

test("a large coin the crypto Bubbles have no file for takes the Tier List's", () => {
  assert.equal(`${MORE_LOGO_DIR}/`, FOLDER);
  assert.ok(MORE_LOGOS.size > 50);
  for (const id of MORE_LOGOS) {
    assert.ok(!CG_LOGOS.has(id), id);
    assert.ok(existsSync(pub(`${FOLDER}${id}.webp`)), id);
    assert.equal(coinMark(`cg:${id}`, "X").src, `${FOLDER}${id}.webp`);
  }
  assert.equal(coinMark("cg:no-such-coin", "NSC").src, null);
});

test("a logo fills its square to the corners: no see-through edge that shows as a ring", async () => {
  for (const { image } of listed) {
    const { width, height, format, hasAlpha } = await sharp(readFileSync(pub(image))).metadata();
    assert.deepEqual([width, height, format, hasAlpha], [160, 160, "webp", false], image);
  }
});

test("the engine takes our files and CoinGecko's pictures, and nothing else", () => {
  const part = (from, to) => engine.slice(engine.indexOf(from), engine.indexOf(to));
  const box = {};
  vm.runInNewContext(`${part("const OWN_LOGOS", "// Validate tier names")}\n${part("const LOGO_HOSTS", "// Find a coin in the static")}\nthis.ok = sanitizeLogoUrl; this.small = compressLogoUrl; this.big = expandLogoRef;`, Object.assign(box, { URL }));
  const own = `${FOLDER}bitcoin.webp`;
  assert.equal(box.ok(own), own);
  assert.equal(box.big(box.small(own)), own, "a shared link keeps it");
  const theirs = "https://coin-images.coingecko.com/coins/images/1/large/bitcoin.png";
  assert.equal(box.ok(theirs), theirs);
  assert.equal(box.big("i1/large/bitcoin.png"), theirs, "links shared before still open");
  for (const bad of [`${FOLDER}../../x.webp`, `${FOLDER}a/b.webp`, `${FOLDER}x.svg`, "/swarm/coins/v1/BTC.webp", "//evil.example/swarm/coins/tl-v1/a.webp", "http://coin-images.coingecko.com/a.png", "https://evilcoingecko.com/a.png", "https://coin-images.coingecko.com.evil.example/a.png", "javascript:alert(1)", "", null, 42]) assert.equal(box.ok(bad), "", String(bad));
});

test("the home page's preview: the tool's first six, from our files", () => {
  assert.deepEqual(PREVIEW_COINS.map(({ id, symbol, name }) => ({ id, symbol, name })), listed.slice(0, 6).map(({ id, symbol, name }) => ({ id, symbol, name })));
  for (const c of PREVIEW_COINS) {
    assert.equal(c.image, `/brand/coins/${c.id}.webp`);
    assert.deepEqual(readFileSync(pub(c.image)), readFileSync(pub(`${FOLDER}${c.id}.webp`)));
  }
});
