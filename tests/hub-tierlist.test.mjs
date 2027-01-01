import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import vm from "node:vm";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const DIR = "app/(swarm)/swarm/tierlist/";
const engine = read("public/swarm/tier-list/engine.js");
const html = read(`${DIR}_components/TierList.tsx`);
const css = read(`${DIR}_components/tierlist.css`);
const code = engine.replace(/^\s*\/\/.*$/gm, "");

test("the engine is a valid browser script and finds every element it asks for in the page", () => {
  new vm.Script(engine);
  const asked = [...new Set([...code.matchAll(/getElementById\('([A-Za-z]+)'\)/g)].map((m) => m[1]))];
  assert.ok(asked.length > 20);
  for (const id of asked) assert.match(html, new RegExp(`id="${id}"`), id);
  for (const id of ["top-marketcap", "ai", "rwa", "gaming", "meme"]) {
    assert.ok(html.includes(`id: "${id}"`), id);
    assert.match(code, new RegExp(`['"]?${id}['"]?: \\[`), id);
  }
});

test("everything it links, saves and prints says joinswarm.ai/tierlist, and its files are beside it", () => {
  assert.match(code, /const CANONICAL_ORIGIN = 'https:\/\/www\.joinswarm\.ai\/tierlist';/);
  assert.match(code, /const SITE_LABEL = 'joinswarm\.ai\/tierlist';/);
  assert.match(code, /footerText\.textContent = SITE_LABEL;/);
  assert.ok(!/martinez ?access/i.test(code), "no old name outside the comments");
  for (const f of ["coins-index.json", "html2canvas.min.js"]) {
    assert.ok(code.includes(`/swarm/tier-list/${f}`), f);
    assert.ok(existsSync(new URL(`../public/swarm/tier-list/${f}`, import.meta.url)), f);
  }
  assert.match(read(`${DIR}_components/TierListLife.tsx`), /const ENGINE = "\/swarm\/tier-list\/engine\.js\?v=\d+";/);
  // a visitor's own list never turns into "a shared tier list" on a refresh: sharing leaves the address bar alone
  assert.ok(!/replaceState\([^)]*#share/.test(code));
});

test("the page and the picture use the same tier colours, none of them gold", () => {
  const page = [...css.matchAll(/--t-([sabcdf]): (#[0-9A-F]{6});/g)].map((m) => [m[1].toUpperCase(), m[2]]);
  assert.equal(page.length, 6);
  for (const [t, c] of page) assert.match(code, new RegExp(`\\b${t}: \\{[^}]*${c}`), `${t} ${c}`);
  assert.ok(!/swarm-gold|F5C542|D99A1E/i.test(css.replace(/\/\*[\s\S]*?\*\//g, "")));
});

test("nothing tiny: no words under 12 px, the fields 16 px or more", () => {
  const sizes = [...css.matchAll(/(?:font: [^;]*?|font-size: )(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length > 20 && Math.min(...sizes) >= 12, String(Math.min(...sizes)));
  assert.match(css, /#coinInput \{[^}]*font: 400 17px/);
});

/** Runs the old address's page with a stand-in browser and says where it goes. */
function moved({ hostname, hash = "", search = "", saved }) {
  const page = read("public/tier-list-moved.html");
  const script = page.match(/<script>([\s\S]*?)<\/script>/)[1];
  let to = "";
  const location = { hostname, hash, search, replace: (u) => (to = u) };
  vm.runInNewContext(script, { location, localStorage: { getItem: (k) => (k === "martinezAccessTierListState" ? (saved ?? null) : null) }, JSON, encodeURIComponent });
  return to;
}

test("the old address: shared links and saved lists go along, to joinswarm.ai or the preview's own page", () => {
  const host = "www.martinezaccess.com";
  assert.equal(moved({ hostname: host }), "https://www.joinswarm.ai/tierlist");
  assert.equal(moved({ hostname: host, hash: "#share=3~S%3ABTC", search: "?utm_source=x" }), "https://www.joinswarm.ai/tierlist?utm_source=x#share=3~S%3ABTC");
  const saved = JSON.stringify({ coins: ["BTC"], tiers: { S: ["BTC"] } });
  assert.equal(moved({ hostname: host, saved }), `https://www.joinswarm.ai/tierlist#moved=${encodeURIComponent(saved)}`);
  assert.equal(moved({ hostname: host, saved: JSON.stringify({ coins: [] }) }), "https://www.joinswarm.ai/tierlist");
  assert.equal(moved({ hostname: host, saved: "{broken" }), "https://www.joinswarm.ai/tierlist");
  assert.equal(moved({ hostname: "x-git-y.vercel.app", saved }), `/swarm/tierlist#moved=${encodeURIComponent(saved)}`);
  assert.equal(moved({ hostname: "martinezaccess.com.evil.example" }), "/swarm/tierlist");
  const page = read("public/tier-list-moved.html");
  assert.match(page, /<link rel="canonical" href="https:\/\/www\.joinswarm\.ai\/tierlist">/);
  assert.match(page, /<noscript><meta http-equiv="refresh" content="0;url=https:\/\/www\.joinswarm\.ai\/tierlist"><\/noscript>/);
});

test("the page: its own address, card and credit, and no data read", () => {
  const page = read(`${DIR}page.tsx`);
  assert.match(page, /export const revalidate = 86400;/);
  assert.match(page, /alternates: \{ canonical: "\/tierlist" \}/);
  assert.ok(existsSync(new URL("../public/brand/swarm/social/swarm-tierlist-og-1200x630.png", import.meta.url)));
  assert.match(page, /<SiteFoot links=\{links\}>\s+Coin logos and search from CoinGecko\./);
  assert.ok(!/fetch\(/.test(page + html));
});

test("posting on X: a tab the browser would not let open any more asks for one more click (Jan 1, 2027)", () => {
  const post = engine.slice(engine.indexOf("async function shareToX()"), engine.indexOf("// Get tier summary for sharing"));
  assert.match(post, /if \(navigator\.userActivation && !navigator\.userActivation\.isActive\) \{\s*resetButtonLoading\(shareBtn, SHARE_LABEL\);\s*showConfirmModal\('Your picture is ready\.', openX, \{ confirmLabel: 'Open X' \}\);\s*\} else openX\(\);/);
  assert.match(post, /'_blank', 'noopener,noreferrer'\)/);
});

test("a friend's list never takes the place of your own, and keeps what you do to it (Jan 1, 2027)", () => {
  const code = read("public/swarm/tier-list/engine.js");
  assert.match(code, /const SHARED_KEY = 'swarmTierListShared';/);
  const save = code.slice(code.indexOf("function actualSaveToLocalStorage"));
  const body = save.slice(0, save.indexOf("\n}\n"));
  assert.ok(body.includes("SHARED_KEY") && body.includes("STATE_KEY") && body.includes("viewMode === 'builder'"), "which of the two it is follows what is on the screen");
  // the shared one goes with its link: another link starts from its own list
  assert.ok(body.includes("from: window.location.hash"));
  assert.match(code, /addEventListener\('hashchange'/);
  assert.match(code, /addEventListener\('storage'/);
  // a browser with no room says so once
  assert.ok(code.includes("This browser can\\u2019t save your list. Copy the link to keep it."));
});

test("Bittensor's subnets are ranked beside the coins, by the site's own list (Jesus, Jan 1, 2027)", () => {
  assert.match(html, /\{ id: "subnets", label: "Subnets" \}/);
  assert.match(code, /const SUBNETS_URL = '\/swarm\/api\/hub\/subnets';/, "the public list, no member's data");
  // what the engine does with that list, without a browser
  const part = (from, to) => engine.slice(engine.indexOf(from), engine.indexOf(to));
  const box = { URL, customCoinData: {} };
  vm.runInNewContext(
    `${part("function sanitizeCoinName", "// Validate tier names")}
    const STATIC_CATEGORY_COINS = { subnets: [
      { symbol: 'SN64', name: 'Chutes' }, { symbol: 'SN4', name: 'Targon' }, { symbol: 'SN104', name: 'TAOStatus' }, { symbol: 'SN6', name: 'Numinous' }] };
    let coinIndex = [{ symbol: 'TA', name: 'Trusta AI' }, { symbol: 'TAG', name: 'TAGGER' }, { symbol: 'SN64', name: 'Old name' }, { symbol: 'SNX', name: 'Synthetix' }];
    const coinSet = new Set();
    ${part("function dropOldSubnets", "// The subnets already in the list")}
    ${part("function searchCoinIndex", "async function searchCoins(")}
    dropOldSubnets();
    Object.assign(this, { logo: sanitizeLogoUrl, readName, labelOf, find: (q) => searchCoinIndex(q, 5).map((c) => c.symbol), SUBNET });`,
    box,
  );
  assert.equal(box.logo("/swarm/api/hub/logo/64/big?v=d0ebb375"), "/swarm/api/hub/logo/64/big?v=d0ebb375");
  for (const bad of ["/swarm/api/hub/logo/64/big?v=x&y=1", "/swarm/api/hub/logo/../m?v=1", "/swarm/api/hub/desk/subnets"]) assert.equal(box.logo(bad), "", bad);
  // the name stands under it, the number is what a list and a link keep
  box.customCoinData.SN29 = { name: "hoτfloaτ" };
  box.customCoinData.BTC = { name: "Bitcoin" };
  assert.deepEqual([box.labelOf("SN29"), box.labelOf("SN99"), box.labelOf("BTC")], ["hoτfloaτ", "SN99", "BTC"]);
  // a name from our own list keeps its letters, one of a coin only what a ticker may have
  assert.deepEqual([box.readName("SN29", "hoτfloaτ"), box.readName("BTC", "<b>Bitcoin</b>")], ["hoτfloaτ", "bBitcoinb"]);
  // the number, the name, and a few letters: a subnet is not hidden behind larger coins; the index's old names are gone
  assert.deepEqual([...box.find("sn64")], ["SN64"]);
  assert.deepEqual([...box.find("chutes")], ["SN64"]);
  assert.deepEqual([...box.find("ta")].slice(0, 4), ["TA", "TAG", "SN4", "SN104"]);
  assert.deepEqual([...box.find("old name")], []);
  assert.ok(!box.SUBNET.test("SNX") && !box.SUBNET.test("SN0"), "Synthetix is a coin");
  // a link needs the number only, so every subnet fits in one
  assert.match(code, /if \(SUBNET\.test\(symbol\) \|\| findStaticCoin\(symbol\)\) return;/);
  // and one without a logo never asks CoinGecko, which has some under names they had long ago
  assert.match(code, /if \(SUBNET\.test\(symbol\)\) logoBackfillQueue\.delete\(symbol\);/);
});
