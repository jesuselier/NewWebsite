// The front page, joinswarm.ai/ (Dec 30, 2026; Jesus: "Ultimate Bittensor Trading Terminal / something like that for base
// site / with the features of the site in a easy to understand well designed manner"), and the one way every name is
// written ("make sure the capitalizations are correct").
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { hubLinks } from "../lib/hub/links.ts";
import { STORIES, spelled } from "../lib/hub/subnetPages.ts";

const root = new URL("../", import.meta.url);
const SW = "app/(swarm)/swarm/";
const read = (p) => readFileSync(new URL(p, root), "utf8");
const page = read(`${SW}front/page.tsx`);
const css = read(`${SW}front/_components/front.css`);

test("what it is, the two ways in, one gold button", () => {
  assert.equal((page.match(/<h1>/g) ?? []).length, 1);
  assert.match(page, /<h1>The Ultimate Bittensor Trading Terminal<\/h1>/);
  assert.match(page, /href=\{links\.join\} data-join=""/);
  assert.match(page, /href=\{signInHref\(links\.portfolio\)\} rel="nofollow">Sign in with Whop</);
  assert.equal((page.match(/btn-gold/g) ?? []).length, 1);
  assert.ok(!/gold|F5C542/i.test(css.replaceAll(".btn-gold", "")), "no other gold");
});

test("a page that asks no server for anything and shows no member's number", () => {
  assert.ok(!/sources|fetch\(|await |getPrice|cookies\(|headers\(|searchParams/.test(page.replace(/^\/\/.*$/gm, "")));
  assert.match(page, /export const revalidate = 86400;/);
  assert.match(page, /alternates: \{ canonical: "\/" \}/);
  assert.match(read(`${SW}price/page.tsx`), /alternates: \{ canonical: "\/bittensor" \}/);
});

test("its pictures: each there at the size the page says, for a computer and a phone, light enough", () => {
  const size = (file) => {
    const b = readFileSync(new URL(file, root));
    assert.equal(b.toString("latin1", 8, 12), "WEBP", file);
    const kind = b.toString("latin1", 12, 16);
    if (kind === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (kind === "VP8X") return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    const bits = b.readUInt32LE(21);
    return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
  };
  const DIR = "public/brand/swarm/front/";
  const want = { "terminal.webp": [2560, 800], "terminal-phone.webp": [1280, 520] };
  for (const f of ["portfolio", "whales", "trending", "scores"]) {
    assert.ok(page.includes(`file: "${f}"`), f);
    want[`${f}.webp`] = [1232, 680];
  }
  for (const [f, wh] of Object.entries(want)) {
    assert.deepEqual(size(DIR + f), wh, f);
    // the strip's two are backgrounds, at half their size: twice as sharp
    assert.ok(f.startsWith("terminal") ? css.includes(`${wh[0] / 2}px ${wh[1] / 2}px`) : page.includes(`width={${wh[0]}} height={${wh[1]}}`), f);
    assert.ok(statSync(new URL(DIR + f, root)).size < (f === "terminal.webp" ? 260_000 : 110_000), `${f} is too heavy`);
  }
  // no screenshot of a members' page (Jesus, Dec 30: "don't leak the exact screenshots"): only what the script draws
  const drawn = read("scripts/build-feature-art.mjs");
  assert.deepEqual(readdirSync(new URL(DIR, root)).sort(), Object.keys(want).sort());
  for (const f of readdirSync(new URL("public/brand/swarm/reel/", root))) assert.ok(drawn.includes(`"${f.replace(".webp", "")}"`), f);
});

test("the free pages are named and linked, the price at its own address", () => {
  for (const [name, key] of [["TAO Price", "price"], ["TAO Burns", "burns"], ["Gamma", "gamma"], ["Venice Burns", "venice"], ["Subnets", "subnets"]]) assert.ok(new RegExp(`name: "${name}", line: "[^"]{4,28}", href: links\\.${key}`).test(page), name);
  assert.match(page, /<OldAnchors hub=\{links\.hub\} \/>/);
  assert.ok(!/OldAnchors/.test(read(`${SW}price/page.tsx`)));
});

test("a subnet is written one way everywhere: as on its own page, whatever capitals the chain holds", () => {
  assert.equal(spelled(91, "cascade"), "Cascade");
  assert.equal(spelled(82, "Noah"), "NOAH");
  assert.equal(spelled(51, "lium.io"), "Lium");
  assert.equal(spelled(53, "engy"), "Engy");
  assert.equal(spelled(9, "iota"), "IOTA");
  // another project on the number, or none: the chain's own words
  assert.equal(spelled(51, "Something else"), "Something else");
  assert.equal(spelled(51, ""), "");
  assert.equal(spelled(9999, "new one"), "new one");
  for (const f of ["sources-burns.ts", "sources-gamma.ts"]) assert.match(read(`lib/hub/${f}`), /spelled\(r\.netuid, cleanName\(/, f);
  assert.match(read("lib/hub/sources.ts"), /r\.name = storyOf\(r\.netuid, r\.registeredAt\)\?\.name \?\? r\.name;/, "the hub and every member's page");
  // names that start small are web addresses and handles, nothing else
  for (const [n, s] of Object.entries(STORIES)) if (/^[a-z]/.test(s.name)) assert.match(s.name, /[._]/, `${n} ${s.name}`);
});

test("the subnets' stories (250 KB of words) stay on the server", (t) => {
  const dir = new URL(".next/static/chunks/", root);
  if (!existsSync(dir)) return t.skip("no build output: run npm run build first");
  const words = STORIES[9].earn.slice(0, 40);
  for (const f of readdirSync(dir, { recursive: true })) if (String(f).endsWith(".js")) assert.ok(!readFileSync(new URL(String(f), dir), "utf8").includes(words), String(f));
});

test("page names are written with capitals, the same in every menu", () => {
  const files = ["_member/SiteFoot.tsx", "_member/MemberTabs.tsx", "_member/TabBar.tsx", "_member/shows.ts", "_member/MemberNav.tsx", "terminal/_components/DeskSwitch.tsx", "hub/_components/PageTabs.tsx", "gamma/_components/GammaBarTop.tsx", "burns/_components/BurnsBar.tsx", "front/page.tsx"];
  for (const f of files) {
    const src = read(SW + f).replace(/\/\*[^]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const small of ["Whale watch", "Tier list", "Swarm hub", "Fun corner", "TAO burns", "Venice burns"]) assert.ok(!src.includes(small), `${f}: ${small}`);
  }
});

test("the built page (when present): the words and every link are in the server's HTML", (t) => {
  const file = new URL(".next/server/app/swarm/front.html", root);
  if (!existsSync(file)) return t.skip("no build output: run npm run build first");
  const html = readFileSync(file, "utf8").replace(/<script[^]*?<\/script>/g, "");
  assert.match(html, /<h1[^>]*>The Ultimate Bittensor Trading Terminal<\/h1>/);
  // a preview's build links its own paths, every other the clean ones
  const links = [hubLinks("production"), hubLinks("preview")].find((l) => html.includes(`href="${l.price}"`));
  for (const k of ["join", "price", "burns", "gamma", "venice", "subnets", "terminal", "portfolio", "whales", "trending"]) assert.ok(html.includes(`href="${links[k]}"`), k);
});

test("the ring round Join Swarm is whole: the box it stands in, which cuts at its edge, leaves room under it", () => {
  const css = read("app/(swarm)/swarm/front/_components/front.css");
  assert.match(css, /\.fp-door \{ [^}]*overflow: hidden; padding: calc\(212 \* var\(--u\)\) var\(--pad\) 16px;/);
});

test("the price stands under Join Swarm, and turns into the regular one by itself", () => {
  const door = page.slice(page.indexOf('className="fp-door"'));
  assert.match(door, /Join Swarm<\/span>\s*<\/a>\s*<JoinPrice ended=\{saleState\(now\(\)\) === "regular"\} \/>/);
  assert.match(page, /\{ended \? null : \(\s*<p className="fp-price" data-bf-show="sale">/);
  assert.match(page, /data-bf-show=\{ended \? undefined : "regular"\}/);
  for (const x of ["SALE_COPY.was", "SALE_COPY.now", "SALE_COPY.note", "REGULAR_COPY.price"]) assert.ok(page.includes(x), x);
  assert.ok(!/\$\d/.test(page.replace(/^\s*(\/\/|\*|\/\*).*$/gm, "")), "no price of its own");
});
