import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const walk = (dir) =>
  readdirSync(new URL(dir, root), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(fileURLToPath(root), join(e.parentPath, e.name)));
const files = [...walk("app/(swarm)/"), ...walk("lib/hub/")].filter((f) => /\.(tsx?|css|mjs)$/.test(f));
const read = (f) => readFileSync(new URL(f, root), "utf8");

test("hub files exist to scan", () => {
  assert.ok(files.some((f) => f.endsWith("swarm/hub/HubPage.tsx")));
  assert.ok(files.some((f) => f.endsWith("lib/hub/sources.ts")));
});

test("no en or em dash and no mention of the main site in any Swarm page source", () => {
  for (const f of files) {
    const text = read(f);
    assert.ok(!/[–—]/.test(text), `${f} has an en or em dash`);
    assert.ok(!/martinezaccess/i.test(text), `${f} mentions martinezaccess`);
  }
});

// CoinGecko is approved for the crypto Bubbles only (Dec 17, 2026): these files alone may name it (the request and the
// rule, the store and its state, the How text, the legend's note, the field, the body, the panel's comment, the logo
// manifest)
const CG_NAMED = new Set([
  "lib/hub/coingecko.ts",
  "lib/hub/coinAsk.ts",
  "lib/hub/coinLogos.ts",
  "lib/hub/charts/bubbleView.ts",
  "lib/hub/charts/bubbles.ts",
  "lib/hub/charts/heatmap.ts",
  "app/(swarm)/swarm/hub/_components/coinStore.ts",
  "app/(swarm)/swarm/hub/_components/MarketHeatmap.tsx",
  "app/(swarm)/swarm/hub/_components/charts/Heatmap.tsx",
  "app/(swarm)/swarm/hub/_components/charts/BubbleField.tsx",
  // and the quiz's coin search (Jesus, Dec 21, 2026: "include all the crypto's on coingecko"), asked by the visitor's browser
  "lib/hub/smart.ts",
  "app/(swarm)/swarm/smart/page.tsx",
  "app/(swarm)/swarm/smart/_components/CoinPick.tsx",
  "app/(swarm)/swarm/smart/_components/HowSmart.tsx",
  // the other player's coin gets its name the same way, from its id (Jesus, Dec 21, 2026: the quiz takes two)
  "app/(swarm)/swarm/smart/_components/useCoin.ts",
  "lib/hub/smartBoard.ts",
  "lib/hub/smartMatch.ts",
  // the tier list's credit line, as on its old page (Dec 24, 2026): its engine shows CoinGecko's logos and search
  "app/(swarm)/swarm/tierlist/page.tsx",
]);

test("no data source the hub may not show, no public env vars, no request-time APIs in the hub", () => {
  for (const f of files) {
    const text = read(f);
    const path = f.replace(/\\/g, "/");
    // (BNB's CoinGecko id, "binancecoin", in the coin logos' manifest and the quiz's coin tiles is data, not the exchange;
    // anywhere else it counts)
    const scan = path === "lib/hub/coinLogos.ts" || path === "lib/hub/smart.ts" ? text.replace(/"binancecoin"/g, "") : text;
    assert.ok(
      !/taostats|coinpaprika|defillama|coinglass|binance|bybit|tao\.app|taomarketcap/i.test(scan),
      `${f} names an excluded source`,
    );
    if (!CG_NAMED.has(path)) assert.ok(!/coingecko/i.test(text), `${f} names CoinGecko outside the crypto Bubbles' files`);
    assert.ok(!/NEXT_PUBLIC_/.test(text), `${f} uses a NEXT_PUBLIC_ variable`);
    // and the burns page (Dec 17, 2026): ISR at a day, never dynamic
    if (/swarm\/(?:hub|burns|gamma|venice|smart|tierlist|subnets)|lib\/hub/.test(f)) {
      assert.ok(!/\b(?:headers|cookies|connection|draftMode)\(\)|searchParams|cache:\s*["']no-store/.test(text), `${f} would make the hub dynamic`);
    }
  }
});

// The hosts a hub source may name. Data hosts: what the server reads (lib/hub only, never a page or a client file).
// Link hosts: where a link, a namespace or the pixel points. Anything else is a new source and needs a decision.
const DATA_HOSTS = new Set([
  "taopill.ai", // subnet revenue, from their own page (lib/hub/revenue.ts); Jesus, Dec 28, 2026: "You can take gamma information and taopill"
  "api.hyperliquid.xyz", // info API (lib/hub/hyperliquid.ts INFO_URL)
  // stats-data.hyperliquid.xyz (the leaderboard file, the whale list) went with the whale read (Dec 15, 2026)
  "entrypoint-finney.opentensor.ai", // Bittensor nodes (lib/hub/chain.ts)
  "lite.chain.opentensor.ai",
  "archive.chain.opentensor.ai",
  // Base's nodes for the Venice page (lib/hub/venice.ts, Dec 28, 2026), read by the server and by the open page
  "mainnet.base.org",
  "base-rpc.publicnode.com",
  // api.alternative.me (the Fear & Greed readings) went with that tab (Dec 21, 2026)
  // Bittensor announcements (Dec 15, 2026, approved by Jesus for this feature): the bot reads #bittensor-feed
  // (lib/hub/discord.ts DISCORD_API) and the panel links each post there (postUrl, built in the same module)
  "discord.com",
  // the crypto heatmap's Bubbles by market cap (Dec 17, 2026, approved by Jesus for this purpose only): CoinGecko's
  // markets list, read by the browser while the Bubbles view is shown (lib/hub/coingecko.ts CG_MARKETS_URL; the test
  // below keeps it to that one module and that one reader)
  "api.coingecko.com",
  // crypto's narratives on the price page (Dec 28, 2026: "Track AI Crypto market cap as a whole / Against other
  // narratives maybe"; approved by Jesus): CoinMarketCap's categories, read by the server with a key of ours
  // (lib/hub/sources-narratives.ts)
  "pro-api.coinmarketcap.com",
  // when each subnet's team last changed its public code (Dec 28, 2026: "go to the underlying resources for each subnet"):
  // the projects' public feeds, asked by the half-hourly tick only (lib/hub/sources-code.ts)
  "github.com",
  // when each subnet's team last posted on X (Dec 28, 2026: "if a project hasn't posted on their x in a while thats a red
  // flag"): X's own API with a key of ours, asked by the same tick only (lib/hub/sources-posts.ts)
  // and what they posted (Dec 29, 2026: "a consistent news feed of x news onto the terminal"; lib/hub/sources-news.ts)
  "api.x.com",
  // whether X still has a post that is shown (the same file): its own page for sites that show one, no key, server only
  "publish.x.com",
  // each account's picture, loaded through our own image route (lib/hub/news.ts faceUrl), never by a member's browser
  "pbs.twimg.com",
  // what the teams write on Bittensor's Discord (Dec 30, 2026: "ditto just sent me this to add bittensor discord webhook to
  // your site"): Ditto, asked with a key of ours and from the server only (lib/hub/sources-talk.ts)
  "router.heyditto.ai",
]);
const LINK_HOSTS = new Set([
  "www.w3.org", "schema.org", "www.sitemaps.org", // namespaces
  "www.youtube.com", "x.com", "whop.com", "t.whop.tw", // links and the Whop pixel
  "www.federalreserve.gov", "www.bls.gov", // the macro calendar's official schedules (lib/hub/macro.ts), linked; never read
  // Bittensor's official site as its identity in the page's JSON-LD (page.tsx, about: sameAs, Dec 16, 2026): named
  // there only, never read and never shown as a link
  "www.bittensor.com",
  // Polkadot.js Apps, the open source block explorer (Dec 18, 2026, Jesus chose "Show it on our page" for Block by
  // block): the burns page links a block there (lib/hub/burnsBlock.ts polkadotBlockUrl); a link, never read or loaded
  "polkadot.js.org",
  // the narratives' source, credited with a link where they are shown (Dec 28, 2026)
  "coinmarketcap.com",
  // the Venice page (Dec 28, 2026): each burn's transaction, where each revenue number was said, and Venice in the JSON-LD
  "basescan.org",
  "techcrunch.com",
  "venice.ai",
]);
// Whop, asked who is a Swarm member (Dec 28, 2026): the server only, and named in this one file only.
const MEMBER_FILE = "lib/member/whop.ts";
const MEMBER_HOSTS = ["api.whop.com", "docs.whop.com"];
// Referral links (Exchanges I use, Jesus, Dec 15, 2026): links only, never read, and named in lib/hub/exchanges.ts only.
const REFERRAL_HOSTS = new Set(["keychain.club", "kalshi.com", "invite.kraken.com"]);

test("every host a Swarm source names is an allowed data host or link host; data hosts only in lib/hub", () => {
  const seen = new Set();
  // the subnets' own sites and code (Dec 26, 2026), links a visitor may open: named in two pure files that read nothing
  const TEAMS = ["lib/hub/subnetPages.ts", "lib/hub/subnetStories.ts"];
  for (const f of TEAMS) assert.doesNotMatch(read(f), /fetch\(|import\(|http:\/\/|wss?:/);
  for (const f of files) {
    if (TEAMS.includes(f.replace(/\\/g, "/"))) continue;
    // the pictures of his own YouTube videos (approved Dec 26, 2026: each subnet's page shows his video about it), through
    // our image route as on his other site: that one component, and nothing else there
    if (f.endsWith("/subnets/_components/SubnetVideos.tsx")) {
      assert.deepEqual([...read(f).matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1]), ["i.ytimg.com"]);
      assert.match(read(f), /import Image from "next\/image"/);
      continue;
    }
    if (f.replace(/\\/g, "/") === MEMBER_FILE) {
      assert.deepEqual([...new Set([...read(f).matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1]))].sort(), MEMBER_HOSTS);
      continue;
    }
    // wss:// too (the burns page's browser socket, lib/hub/burnsLive.ts BURNS_WSS, Dec 17, 2026): a socket is a read
    for (const [, host] of read(f).matchAll(/(?:https?|wss?):\/\/([a-z0-9.-]+)/gi)) {
      const h = host.toLowerCase();
      seen.add(h);
      assert.ok(DATA_HOSTS.has(h) || LINK_HOSTS.has(h) || REFERRAL_HOSTS.has(h), `${f} names ${h}, which is not an allowed host`);
      if (DATA_HOSTS.has(h)) assert.ok(/^lib\/hub\/[^/]+\.ts$/.test(f.replace(/\\/g, "/")), `${f} names the data host ${h} outside lib/hub`);
      if (REFERRAL_HOSTS.has(h)) assert.equal(f.replace(/\\/g, "/"), "lib/hub/exchanges.ts", `${f} names the referral host ${h}`);
    }
  }
  for (const h of DATA_HOSTS) assert.ok(seen.has(h), `${h} is allowed but no longer read: drop it from DATA_HOSTS`);
  for (const h of REFERRAL_HOSTS) assert.ok(seen.has(h), `${h} is allowed but no longer linked: drop it from REFERRAL_HOSTS`);
  // the Trending panel's loaders are server-only
  for (const f of ["lib/hub/sources-sentiment.ts", "lib/hub/sources-trend.ts"]) assert.ok(read(f).startsWith('import "server-only";'), f);
});

test("CoinGecko (approved Dec 17, 2026 for the crypto Bubbles only): its API named in one module, read only by the coin store, by a dynamic import; its image host never in the hub", () => {
  const api = files.filter((f) => /api\.coingecko\.com/.test(read(f)));
  assert.deepEqual(api.map((f) => f.replace(/\\/g, "/")), ["lib/hub/coingecko.ts", "lib/hub/smart.ts"]);
  // the images are baked into our own files by scripts/refresh-coin-logos.mjs: the browser never loads one from CoinGecko
  for (const f of files) assert.ok(!/coin-images\.coingecko\.com|assets\.coingecko\.com/.test(read(f)), `${f} names CoinGecko's image host`);
  // the module's run-time users: the coin store alone, with import() (its own chunk, loaded with the first request)
  const users = files.filter((f) => f !== "lib/hub/coingecko.ts" && /(?:from |import\()"(?:@\/lib\/hub|\.)\/coingecko(?:\.ts)?"/.test(read(f)));
  assert.deepEqual(users.map((f) => f.replace(/\\/g, "/")), ["app/(swarm)/swarm/hub/_components/coinStore.ts"]);
  const store = read("app/(swarm)/swarm/hub/_components/coinStore.ts");
  assert.ok(/^import type \{ CgField \} from "@\/lib\/hub\/coingecko";$/m.test(store), "a type import only at the top");
  assert.equal(store.match(/await import\("@\/lib\/hub\/coingecko"\)/g)?.length, 1);
  assert.ok(!/^import \{[^}]*\} from "@\/lib\/hub\/coingecko"/m.test(store));
  // no cookie, no referrer, a time limit (by hand: AbortSignal.timeout is missing in older browsers)
  assert.match(store, /credentials: "omit",\s*referrerPolicy: "no-referrer",/);
  assert.match(store, /timer = window\.setTimeout\(\(\) => ctl\.abort\(\), COIN_TIMEOUT_MS\);/);
  assert.match(store, /signal: ctl\.signal,/);
  assert.ok(!/AbortSignal\.timeout\(/.test(store), "no AbortSignal.timeout call");
});

test("Whop links open in the same tab", () => {
  const cta = read("app/(swarm)/swarm/hub/_components/SaleCta.tsx");
  for (const [tag] of cta.matchAll(/<a\b[^>]*>/g)) assert.ok(!/target=/.test(tag), tag);
});

test("every stylesheet url() exists and every @font-face is the pitch's own", () => {
  const pitchFaces = new Set(read("public/swarm-site/fonts.css").split("\n").filter((l) => l.startsWith("@font-face")));
  for (const f of files.filter((x) => x.endsWith(".css"))) {
    const css = read(f);
    for (const [, url] of css.matchAll(/url\(([^)]+)\)/g)) {
      const u = url.replace(/^["']|["']$/g, "");
      if (u.startsWith("data:") || u.startsWith("#")) continue; // data URIs, and SVG paint servers on the page (#viz-hatch-short)
      assert.ok(u.startsWith("/") && existsSync(new URL(`public${u}`, root)), `${f}: ${u} is missing`);
    }
    for (const line of css.split("\n").filter((l) => l.startsWith("@font-face") && l.includes("/swarm-site/fonts/"))) {
      assert.ok(pitchFaces.has(line), `${f}: @font-face differs from public/swarm-site/fonts.css: ${line.slice(0, 80)}`);
    }
  }
});

test("the fetching module is server-only and is never imported by a client component", () => {
  assert.ok(read("lib/hub/sources.ts").startsWith('import "server-only";'));
  for (const f of files.filter((x) => x.endsWith(".tsx"))) {
    const text = read(f);
    if (/^["']use client["']/.test(text)) assert.ok(!/lib\/hub\/sources/.test(text), `${f} is a client component importing sources`);
  }
});

// Pure modules: loaded by the tests with Node's type stripping, and safe in the client bundle. They may import other
// pure modules at run time, by a relative .ts path only (tsconfig allowImportingTsExtensions); anything else is a
// type-only import.
const PURE = [
  "format", "freshness", "hyperliquid", "sale", "joinWhop", "claim", "pixel", "links", "hubParts", "types", "bittensor", "screener",
  "candles", "btHistory", "btcDaily", "bittensorRecent", "bittensorIdentity", "bittensorScreener",
  "bittensorReader", "subnetLogos", "subnetFacts", "subnetWallets", "poolLiquidity", "holdScore", "revenue", "subnetStories", "subnetFlows", "viz/scale", "viz/marks", "viz/model", "viz/treemap", "market", "live", "liveReads",
  "monthOpen", "macro", "dca",
  // the quick look card's place (Dec 30, 2026)
  "peek",
  // the Trending panel (Dec 21, 2026): the rule for a move, the blocks to read, the cache entry's shape
  "trending",
  // the Portfolio's arithmetic (Dec 28, 2026), and its trades (Dec 29, 2026)
  "bags",
  "walletBook",
  // the subnets at a glance (Dec 28, 2026): links, lists and warnings; the code feeds' dates; each subnet's X account
  "glance", "codeFeed", "subnetX", "xPosts", "news", "teamTalk",
  // the clarity round (Dec 29, 2026): what each subnet does in two words, its day next to its usual one, what a label means
  "subnetTags", "marketDay", "labelNotes",
  // the Terminal's charts back to the first day (Dec 29, 2026): the packed readings and the window over them
  "pastChart",
  // the same seven lengths of candle on all of them (Dec 30, 2026), and the minutes and half hours made of blocks
  "frames", "fineCandles",
  // the main coins of joinswarm.ai/crypto (Dec 29, 2026)
  "coins", "coinRules",
  // the Terminal's indicators and drawn lines (Dec 28, 2026)
  "chartTools",
  // chain track, B1 (Dec 14, 2026)
  "staking",
  // chain track, B3 and B6 (Dec 14, 2026): Supply and halving, Stake flow's day blocks
  "supply",
  // Supply and halving's seed (Dec 15, 2026): generated data, no import
  "supplySeed",
  // Stake flow's and Supply's day-block seed (Dec 16, 2026): generated data, no import; loaded by the tests, but server
  // only on the page (the test below: only lib/hub/sources-net.ts imports it)
  "netDaySeed",
  // subnets track, B4 (Dec 15, 2026): the screener detail's trade cost
  "tradeCost",
  // shorts track (Dec 16, 2026): the Lending pallet read (its layout, charts/shorts, is listed below with every chart's)
  "shorts",
  // shorter wallets (Dec 16, 2026): the route's reads and numbers, the breakdown a large shorter's owner opens
  "shorters",
  // Bittensor announcements (Dec 15, 2026): the selection and reads (fetch injected), and the markdown subset
  "discord", "discordText",
  // the signals posted in the Swarm Discord (Dec 30, 2026): which posts, their words and pictures
  "signals",
  // Exchanges I use (Dec 15, 2026): the three referral links, their labels and their Sources and method lines
  "exchanges",
  // the perps' logo files (Dec 16, 2026): the manifest scripts/refresh-coin-logos.mjs writes, data only
  "coinLogos",
  // the pool tax burn (Dec 17, 2026): its model, and the pools at its start (read once, data only; server only on the
  // page, the test below: only Supply and halving's panel imports it)
  "poolBurn", "poolTaxStart",
  // the crypto Bubbles by market cap (Dec 17, 2026): CoinGecko's URL, the parse, the rule for what is left out; when the
  // browser asks and what each answer does
  "coingecko", "coinAsk",
  // the burns page (Dec 17, 2026): the browser's chain reads and the tax model, the page's numbers, and the two committed
  // seeds (generated data, server only: the tests below); the fire's modules are lib/hub/charts/fire*.ts, listed with
  // every chart's below
  "burnsLive", "burns", "burnsSeed", "burnsDaySeed",
  // the burns page's TAO price from the hub's own endpoint (Build C)
  "burnsPrice",
  // Block by block's detail (Dec 18, 2026): a block's pool tax by subnet from its parent's pools, the reads' cache and
  // the Polkadot.js link
  "burnsBlock",
  // the gamma page (Dec 21, 2026): the reader, decoder and numbers, and the committed days (generated data)
  "gamma", "gammaDaySeed",
  // the Venice page (Dec 28, 2026): the reader and numbers, and the committed days (generated data)
  "venice", "veniceSeed",
  // the quiz (Dec 21, 2026): what both sides know, its questions, and the match (server only on the page: hub-smart.test)
  "smart", "smartQuestions", "smartBoard", "smartMatch",
  // the price page and the members' pages (Dec 28, 2026): TAO's candles, the narratives, whale watch, the live tape, the
  // terminal. The browser runs tape and terminal, so they stay free of everything else (myWallet.ts also takes one hash
  // function from @noble/hashes: hub-terminal.test)
  "subnetCandles", "taoPrice", "narratives", "whales", "tape", "tradeBook", "whaleNames", "terminal", "trendPage", "activity",
  ...readdirSync(new URL("lib/hub/charts/", root)).filter((f) => f.endsWith(".ts")).map((f) => `charts/${f.slice(0, -3)}`),
];

test("pure hub modules import nothing at run time but other pure hub modules, by .ts path", () => {
  assert.ok(PURE.includes("charts/taoPrice") && PURE.includes("charts/dereg"), "every chart layout is listed");
  // the burns fire's modules (Dec 17, 2026) are chart modules: pure, by the listing above, once they are in
  for (const f of ["charts/fireShader", "charts/fireFallback", "charts/fireGovernor"]) {
    if (existsSync(new URL(`lib/hub/${f}.ts`, root))) assert.ok(PURE.includes(f), `${f} is pure`);
  }
  assert.ok(!existsSync(new URL("lib/hub/liquidation.ts", root)) && !PURE.includes("charts/liqLevels"), "the liquidation ladders are gone");
  for (const gone of ["lib/hub/topTraders.ts", "lib/hub/positions.ts", "lib/hub/sources-traders.ts", "lib/hub/charts/topTraders.ts", "lib/hub/charts/positions.ts"]) {
    assert.ok(!existsSync(new URL(gone, root)), `${gone}: Top traders and Largest open positions are gone`);
  }
  for (const f of PURE) {
    const text = read(`lib/hub/${f}.ts`);
    for (const [line] of text.matchAll(/^import\b.*$/gm)) {
      if (/^import type\b/.test(line)) continue;
      const spec = /from "(\.{1,2}\/[^"]+)\.ts";$/.exec(line);
      assert.ok(spec, `lib/hub/${f}.ts: ${line}`);
      const target = join(dirname(f), spec[1]).replace(/\\/g, "/");
      assert.ok(PURE.includes(target), `lib/hub/${f}.ts imports ${target}, which is not a pure hub module`);
    }
  }
});

test("the day-block seed is server only: lib/hub/sources-net.ts alone imports it, so it never reaches a client chunk or the RSC payload", () => {
  const seed = read("lib/hub/netDaySeed.ts");
  assert.ok(!/^import\b/m.test(seed), "pure data");
  assert.match(seed, /^export const NET_DAY_SEED: readonly string\[\] = \[$/m);
  const importers = files.filter((f) => /(from |import\()"[^"]*netDaySeed(\.ts)?"/.test(read(f)));
  assert.deepEqual(importers.map((f) => f.replace(/\\/g, "/")), ["lib/hub/sources-net.ts"]);
  // and only with a dynamic import, on getBtNet's first call: a server chunk of its own, in a module only the hub page
  // and the burns page's server reads (lib/hub/sources-burns.ts, the pool tax by subnet, Dec 17, 2026) import, so the
  // API routes that use lib/hub/sources.ts neither load nor ship it (fix round, Dec 16, 2026: it had been bundled into
  // /swarm/api/hub/live and two more)
  const users = files.filter((f) => /from "(?:@\/lib\/hub|\.)\/sources-net(?:\.ts)?"/.test(read(f)));
  assert.deepEqual(users.map((f) => f.replace(/\\/g, "/")).sort(), ["app/(swarm)/swarm/hub/HubPage.tsx", "lib/hub/sources-burns.ts"]);
  // and lib/hub/sources-burns.ts is read by the burns page and the price page (its head only, Dec 28, 2026): the days
  // route reads sources-burns-days.ts only
  const burnsUsers = files.filter((f) => /from "(?:@\/lib\/hub|\.)\/sources-burns(?:\.ts)?"/.test(read(f)));
  assert.deepEqual(burnsUsers.map((f) => f.replace(/\\/g, "/")).sort(), ["app/(swarm)/swarm/burns/page.tsx", "app/(swarm)/swarm/price/page.tsx", "lib/hub/sources-price.ts"]);
  assert.ok(!/netDaySeed|getBtNet|hub-bt-net-day/.test(read("lib/hub/sources.ts").replace(/\/\/.*$/gm, "")), "lib/hub/sources.ts holds none of the loader");
  const src = read("lib/hub/sources-net.ts");
  assert.ok(!/^import .*netDaySeed/m.test(src), "no static import of the seed");
  assert.equal(src.match(/import\("\.\/netDaySeed"\)/g)?.length, 1);
  // the panel gets views (lib/hub/charts/stakeFlow.ts), never the day entries: no client file names the seed or the days
  for (const f of files.filter((x) => x.endsWith(".tsx"))) {
    const text = read(f);
    assert.ok(!/netDaySeed|NET_DAY_SEED/.test(text), `${f} names the seed`);
    if (/^["']use client["']/.test(text)) assert.ok(!/\bnet\.days\b|\bdays: NetDay/.test(text), `${f} takes the day entries`);
  }
});

test("the pool tax's start is server only: Supply and halving's server panel and the burns page's server reads alone import it, and no client file names it", () => {
  const start = read("lib/hub/poolTaxStart.ts");
  assert.ok(!/^import\b/m.test(start), "pure data");
  assert.match(start, /^export const POOL_TAX_START_POOLS: readonly/m);
  const importers = files.filter((f) => /(from |import\()"[^"]*poolTaxStart(\.ts)?"/.test(read(f)));
  assert.deepEqual(importers.map((f) => f.replace(/\\/g, "/")).sort(), ["app/(swarm)/swarm/hub/_components/SupplyPanel.tsx", "lib/hub/sources-burns.ts"]);
  assert.ok(!/^["']use client["']/.test(read("app/(swarm)/swarm/hub/_components/SupplyPanel.tsx")));
  assert.ok(read("lib/hub/sources-burns.ts").startsWith('import "server-only";'));
  for (const f of files.filter((x) => x.endsWith(".tsx") && /^["']use client["']/.test(read(x)))) {
    assert.ok(!/poolTaxStart|POOL_TAX_START/.test(read(f)), `${f} names the pool tax's start`);
  }
});

const CHART_FILES = files.filter((f) => /lib\/hub\/(charts|viz)\/|swarm\/hub\/_components\/charts\/|swarm\/hub\/(viz-tokens|charts-[a-z]+)\.css$/.test(f));

test("charts: no dashed lines, no #55555B, no gold, no HTML injection", () => {
  assert.ok(CHART_FILES.length >= 10, "chart files are scanned");
  for (const f of files) {
    const text = read(f);
    // The CTA's revolving ring (hub.css .ring / .r-*) is the only dash pattern on the page, and it is not a chart.
    const lines = text.split("\n").filter((l) => /stroke-dasharray|strokeDasharray/.test(l));
    for (const l of lines) assert.ok(f.endsWith("swarm/hub/hub.css") && /^\.(r-|ring)/.test(l.trim()), `${f}: ${l.trim().slice(0, 80)}`);
    if (!f.endsWith("swarm/hub/viz-tokens.css")) assert.ok(!/#55555B/i.test(text), `${f} uses #55555B outside the token file`);
  }
  for (const f of CHART_FILES) {
    const text = read(f);
    // Comments may say that gold is not a chart colour (viz-tokens.css does); code may not use it.
    const code = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.ok(!/--swarm-gold|#F5C542|#D99A1E/i.test(code), `${f}: gold is never a chart colour`);
    if (/\.tsx$/.test(f)) assert.ok(!/dangerouslySetInnerHTML/.test(text), `${f} sets HTML`);
  }
  // No gold stat or tile: the key numbers (the TAO price "Now" among them) are in text colour (gold is the logo's, the
  // sale price's and the gold button's only), never muted for the age of their data (Jesus, Dec 7, 2026).
  const hub = read("app/(swarm)/swarm/hub/hub.css");
  const gold = hub.split("\n").filter((l) => /--swarm-gold\b/.test(l) && !l.trim().startsWith("/*"));
  assert.ok(!gold.some((l) => /^\.(stat|tile)/.test(l)), "no gold stat or tile class");
  assert.ok(!/className=\{?[`"][^`"]*\bgold\b/.test(read("app/(swarm)/swarm/hub/_components/charts/TaoPrice.tsx")), "the TAO Now is never gold");
  const tiles = read("app/(swarm)/swarm/hub/stat-tiles.css");
  assert.ok(!/data-state="stale"|--viz-stale/.test(tiles), "a tile value or chip never turns muted for its age");
});

test("the chart tokens are the validated palette, verbatim, and load after the hub's styles", () => {
  const tokens = read("app/(swarm)/swarm/hub/viz-tokens.css");
  for (const pair of ["--viz-long: #35B4A7", "--viz-short: #C25E53", "--viz-surface: #111114", "--viz-cat-1: #5FA2EA", "--viz-other: #47474B", "--viz-ref: #8E8A80"]) {
    assert.ok(tokens.includes(pair), pair);
  }
  const page = read("app/(swarm)/swarm/hub/HubPage.tsx");
  assert.ok(page.indexOf('import "./hub.css"') < page.indexOf('import "./viz-tokens.css"'));
  assert.ok(/id="viz-hatch-short"/.test(page), "the short-side hatch is drawn once");
});

test("the chain reader is reached only through the server-only sources module, and no client code imports it", () => {
  const chain = read("lib/hub/chain.ts");
  for (const [line] of chain.matchAll(/^import\b.*$/gm)) {
    assert.ok(/^import type\b/.test(line) || /from "@polkadot-api\/(substrate-bindings|metadata-builders)"/.test(line), `lib/hub/chain.ts: ${line}`);
  }
  for (const f of files.filter((x) => /\.(tsx?|mjs)$/.test(x) && !x.endsWith("lib/hub/sources.ts") && !x.endsWith("lib/hub/chain.ts"))) {
    assert.ok(!/from ["'](?:@\/lib\/hub|\.)\/chain(?:\.ts)?["']/.test(read(f)), `${f} imports the chain reader`);
  }
  for (const f of files.filter((x) => x.endsWith(".tsx"))) {
    const text = read(f);
    if (/^["']use client["']/.test(text)) assert.ok(!/lib\/hub\/(bittensor|chain|hyperliquid)(?:\.ts)?["']/.test(text), `${f}: a client component imports a data module`);
  }
});

test("every Data Cache entry goes through cached() (lib/hub/cached.ts), so its key survives deploys", () => {
  const helper = read("lib/hub/cached.ts");
  assert.ok(helper.startsWith('import "server-only";'));
  // the function's text is pinned to its key parts before unstable_cache reads it
  assert.ok(helper.includes('const key = `hub-cache:${keyParts.join(",")}`;'));
  for (const fn of ["read", "none"]) assert.ok(helper.includes(`Object.defineProperty(${fn}, "toString", { value: () => key, configurable: true });`), fn);
  assert.match(helper, /const fresh = unstable_cache\(read as/);
  const users = files.filter((f) => f !== "lib/hub/cached.ts" && /\bunstable_cache\s*\(/.test(read(f).replace(/\/\/.*$/gm, "")));
  assert.deepEqual(users, []);
  const callers = files.filter((f) => /= cached\(/.test(read(f)));
  assert.ok(callers.length >= 4, callers.join(", "));
  for (const f of callers) {
    // each entry names its versioned key ("hub-...-v1")
    for (const m of read(f).matchAll(/= cached\([\s\S]*?\n  \[("[^"]+")/g)) assert.match(m[1], /^"hub-[a-z0-9-]+-v\d+"$/, `${f}: ${m[1]}`);
  }
});

test("the burns page's server modules: server only, the seeds read by them alone, the days route on the day reads only", () => {
  for (const f of ["lib/hub/sources-burns.ts", "lib/hub/sources-burns-days.ts"]) assert.ok(read(f).startsWith('import "server-only";'), f);
  // the head seed and the day seed: data with one type import, read by their server module only
  for (const [seed, user] of [["burnsSeed", "lib/hub/sources-burns.ts"], ["burnsDaySeed", "lib/hub/sources-burns-days.ts"]]) {
    const text = read(`lib/hub/${seed}.ts`);
    for (const [line] of text.matchAll(/^import\b.*$/gm)) assert.match(line, /^import type \{ [A-Za-z]+ \} from "\.\/burns\.ts";$/, `${seed}: ${line}`);
    const importers = files.filter((f) => new RegExp(`(from |import\\()"[^"]*/${seed}(\\.ts)?"`).test(read(f)));
    assert.deepEqual(importers.map((f) => f.replace(/\\/g, "/")), [user], seed);
  }
  // GET /swarm/api/burns/days loads neither the hub's day-block seed nor the head read
  const route = read("app/(swarm)/swarm/api/burns/days/route.ts");
  const libs = [...route.matchAll(/from "(@\/lib\/[^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(libs, ["@/lib/hub/sources-burns-days"]);
  // no client file reaches a burns server module
  for (const f of files.filter((x) => x.endsWith(".tsx") && /^["']use client["']/.test(read(x)))) {
    assert.ok(!/sources-burns|burnsSeed|burnsDaySeed/.test(read(f)), `${f} imports a burns server module`);
  }
});
