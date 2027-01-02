// The subnet pages (Dec 26, 2026, joinswarm.ai/subnets): their candles, their words and their addresses.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import {
  CANDLE_RANGES, DAY, HOUR, MIN_CANDLES, enough, foldCandles, inUsd, openAt, openPoint, packPrice, packShape, packVol, seedPoints, spanCandle, taoAt, unpackPrice, unpackShape, unpackVol,
} from "../lib/hub/subnetCandles.ts";
import { STORIES, clock, sameNameAsUs, slugNetuid, slugPair, storyLinks, storyOf, storyPaths, subnetSlug, videoHref } from "../lib/hub/subnetPages.ts";
import { chainLine } from "../lib/hub/bittensorIdentity.ts";
import { factsOf, foldHolders, minersOf, payout, pct, sale } from "../lib/hub/subnetFacts.ts";
import { bigWallets, couldSell, domainOf, kindOf, unlockPlan, walletRows } from "../lib/hub/subnetWallets.ts";
import { aheadOf, barsOf, compareRows } from "../lib/hub/subnetCompare.ts";
import { findNames } from "../lib/hub/subnetNames.ts";
import { axisTicks, changeNow, chartOf, ordinal, overviewUnit, priceText } from "../lib/hub/subnetView.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const T0 = Date.UTC(2026, 11, 20);
const close = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e * Math.max(1, Math.abs(b)), `${a} is not ${b}`);

test("a candle opens at the last reading before it, closes at its own last, and reaches its highest and lowest reading", () => {
  const pts = [[T0 - 600_000, 10, 0], [T0 + 600_000, 12, 5], [T0 + 1_200_000, 8, 9], [T0 + 1_800_000, 11, 12], [T0 + HOUR + 600_000, 13, 20]];
  assert.deepEqual(foldCandles(pts, HOUR, T0, T0 + HOUR + 700_000), [
    [T0, 10, 12, 8, 11, 12],
    [T0 + HOUR, 11, 13, 11, 13, 8],
  ]);
});

test("too few readings: no candle, never a made up one; the traded amount only when the counter was read", () => {
  const step = 4 * HOUR;
  const two = [[T0 + HOUR, 5, 1], [T0 + 2 * HOUR, 6, 2]];
  assert.deepEqual(foldCandles(two, step, T0, T0 + 2 * DAY), []);
  // a hole before the candle: it opens at its own first reading, not at an old one
  const late = [[T0 - 9 * HOUR, 99, null], ...[1, 2, 3].map((h) => [T0 + h * HOUR, h, null])];
  assert.deepEqual(foldCandles(late, step, T0, T0 + DAY), [[T0, 1, 3, 1, 3, null]]);
  // the running candle shows from its first reading on
  assert.equal(foldCandles(two, step, T0, T0 + 2 * HOUR).length, 1);
  const r = CANDLE_RANGES.find((x) => x.key === "30d");
  const some = Array.from({ length: MIN_CANDLES }, (_, i) => [T0 + i * r.step, 1, 1, 1, 1, null]);
  assert.equal(enough(some, r), false, "a new subnet's days are not a month");
  assert.equal(enough(Array.from({ length: 30 }, (_, i) => [T0 + i * r.step, 1, 1, 1, 1, null]), r), true);
});

test("dollars: each reading at TAO's own price then, none outside the hours known", () => {
  const rate = [[T0, 200, 210], [T0 + HOUR, 210, 190]];
  assert.equal(taoAt(rate, T0 - 1), null);
  close(taoAt(rate, T0 + HOUR / 2), 205);
  close(taoAt(rate, T0 + 1.5 * HOUR), 200);
  assert.equal(taoAt(rate, T0 + 4 * HOUR), null);
  assert.equal(taoAt([], T0), null);
  assert.deepEqual(inUsd([[T0 - DAY, 1, null], [T0, 2, 3]], rate), [[T0, 400, 3]]);
});

test("where a span starts, and the overview's candle: against the reading at the start of the span, or nothing", () => {
  const now = T0 + DAY;
  const pts = [[T0 - 60_000, 10, null], [T0 + 5 * HOUR, 15, null], [T0 + 9 * HOUR, 8, null], [now, 12, null]];
  assert.equal(openAt(pts, DAY, now), 10);
  spanCandle(pts, DAY, now).forEach((x, i) => close(x, [0.5, -0.2, 0.2][i]));
  // the span's start has no reading near it
  const young = pts.slice(1);
  assert.equal(openAt(young, DAY, now), null);
  assert.equal(spanCandle(young, DAY, now), null);
});

test("one start of a span for every page (Dec 30, 2026: the Hub said -12.4% for a day, the other pages -13.5%)", () => {
  const now = T0 + DAY;
  const pts = [[T0 - 60_000, 10, null], [T0 + 5 * HOUR, 15, null], [now, 12, null]];
  assert.deepEqual(openPoint(pts, DAY, now), pts[0], "the last price kept before it, with its own time");
  assert.equal(openPoint(pts, DAY, now)[1], openAt(pts, DAY, now));
  assert.equal(openPoint(pts.slice(1), DAY, now), null, "no price near it: nothing to measure from");
  assert.equal(openPoint([], DAY, now), null);
  // the Analytics side measures 1D, 1W and 1M from the same prices, by the same rule
  const data = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/screenerData.ts", import.meta.url), "utf8");
  assert.match(data, /openPoint\(/);
  assert.match(data, /book\.points/);
});

test("a day ago is one moment for every page read around the same hour (Dec 31, 2026: -12.7% and -12.3% at one price)", () => {
  const at = Math.ceil(T0 / HOUR) * HOUR + DAY;
  const pts = Array.from({ length: 150 }, (_, i) => [at - DAY - HOUR + i * 600_000 + 252_000, 10 + i, null]);
  const seen = [-29, -12, 0, 8, 29].map((m) => openPoint(pts, DAY, at + m * 60_000)[0]);
  assert.equal(new Set(seen).size, 1, "a quarter of an hour apart, the same start");
  assert.ok(Math.abs(seen[0] - (at - DAY)) <= 300_000);
  assert.notEqual(openPoint(pts, HOUR, at)[0], openPoint(pts, HOUR, at + 12 * 60_000)[0], "an hour keeps moving with the clock");
});

test("the packed readings come back as they were", () => {
  for (const p of [0.0012345, 0.05707, 1, 63.2]) close(unpackPrice(packPrice(p), 0), p, 5e-5);
  assert.equal(unpackPrice(packPrice(null), 0), null);
  for (const v of [0, 0.5, 1234.5, 9e5]) close(unpackVol(packVol(v), 0), v, 4e-3);
  assert.equal(unpackVol(packVol(null), 0), null);
  const c = Array.from({ length: 8 }, (_, i) => [T0 + i * DAY, 1 + i, 3 + i, i, 2 + i, null]);
  c.splice(3, 1);
  const s = unpackShape(packShape(c, DAY, 8, T0 + 7 * DAY));
  assert.equal(s.length, 8);
  assert.equal(s[3], null, "a day without a candle keeps its place, empty");
  assert.ok(s[0][1] >= s[0][0] && s[0][2] <= s[0][0]);
  assert.equal(packShape(c.slice(0, 5), DAY, 8, T0 + 7 * DAY), "");
});

test("the committed readings: in order, one string a subnet, none from before a subnet's registration", () => {
  const seed = JSON.parse(read("lib/hub/subnetCandleSeed.json"));
  const n = seed.t.length;
  assert.ok(n > 20 && seed.b.length === n);
  for (let i = 1; i < n; i++) assert.ok(seed.t[i] > seed.t[i - 1] && seed.b[i] > seed.b[i - 1]);
  assert.equal(seed.b[n - 1], seed.head);
  const ids = Object.keys(seed.p);
  assert.ok(ids.length > 120);
  for (const id of ids) {
    assert.equal(seed.p[id].length, 3 * n, `SN${id}`);
    const pts = seedPoints(seed, Number(id));
    for (const [t, p] of pts) assert.ok(p > 0 && p < 100 && t >= (seed.open[id] ?? seed.reg[id])[1] - 60_000, `SN${id}`);
  }
  // the chain gives every new subnet the same starting price, days before anybody can trade it: a change is not counted from it
  const late = Object.entries(seed.open).find(([id, [b]]) => b - seed.reg[id][0] > 3 * 7200 && b > seed.b[0]);
  assert.ok(seedPoints(seed, Number(late[0]), 0).length > seedPoints(seed, Number(late[0])).length, `SN${late[0]}: none from before its trading opened`);
});

test("the stories: whole, dated, sourced, plain words, tied to the project that holds the number", () => {
  const seed = JSON.parse(read("lib/hub/subnetCandleSeed.json"));
  for (const [id, s] of Object.entries(STORIES)) {
    assert.equal(s.reg, seed.reg[id][0], `SN${id}: the project registered at that block`);
    assert.equal(storyOf(Number(id), s.reg), s);
    assert.equal(storyOf(Number(id), s.reg + 1), null, "another project on the same number gets none of it");
    assert.ok(s.line.split(" ").length <= 12, `SN${id}: ${s.line}`);
    assert.match(s.checked, /^202[67]-\d\d-\d\d$/);
    if (s.quiet) {
      assert.deepEqual([s.from, storyLinks(s, [{ label: "Website", href: "https://a.example" }])], [[], []], `SN${id}: no links to a site for adults`);
      assert.ok(!storyPaths().some((p) => p.startsWith(`/subnets/${id}-`)));
    } else assert.ok(s.from.length > 0 && s.from.every((u) => u.startsWith("https://")), `SN${id}`);
    for (const v of [s.who, s.earn, s.money, s.team]) assert.notEqual(v, "", `SN${id}: left out, never empty`);
    const words = [s.name, s.line, s.what, s.who ?? "", s.earn ?? "", s.money ?? "", s.team ?? ""].join(" ");
    assert.ok(words.length <= 900, `SN${id}: ${words.length} characters`);
    assert.doesNotMatch(words, /[\u2013\u2014]|n\/a|coming soon|lifetime|forever|for life|locked in|guarantee|will (?:rise|grow|go up)|undervalued|\bbuy\b(?! and sell)/i, `SN${id}`);
  }
  assert.ok(storyPaths().includes("/subnets/64-chutes"));
  assert.ok(Object.keys(STORIES).length >= 120);
  // the website and code a team states on the chain fill in what the story does not name, never replace it
  const chain = [{ label: "Website", href: "https://a.example" }, { label: "Code", href: "https://github.com/a/b" }];
  assert.deepEqual(storyLinks({ ...STORIES[64], links: { docs: "https://d.example" } }, chain).map((l) => l.href.replace(/\/$/, "")), ["https://a.example", "https://d.example", "https://github.com/a/b"]);
  assert.equal(storyLinks(STORIES[64], chain)[0].href.replace(/\/$/, ""), "https://chutes.ai");
});

test("addresses: the number decides, the name follows, safe for any name on chain", () => {
  assert.equal(subnetSlug(64, "Chutes"), "64-chutes");
  assert.equal(subnetSlug(51, "lium.io"), "51-lium-io");
  assert.equal(subnetSlug(9, "ɑ ω <b>"), "9-b");
  assert.equal(subnetSlug(9, "???"), "9");
  assert.equal(slugNetuid("64-chutes"), 64);
  assert.equal(slugNetuid("64"), 64);
  for (const bad of ["0", "064", "chutes", "64chutes", "64-Chutes", "64-a/b", "-1", "", "123456"]) assert.equal(slugNetuid(bad), null, bad);
  for (const name of ["Chutes", "???", "x".repeat(80), "a - b", "τemplar"]) assert.equal(slugNetuid(subnetSlug(7, name)), 7);
});

test("a team's own line from the chain is cleaned, and left out when it is a link or markup", () => {
  assert.equal(chainLine("  GPU\u200b rental \n market \u2014 open to all "), "GPU rental market - open to all");
  assert.equal(chainLine("see https://x.example for more"), null);
  assert.equal(chainLine("<b>hello there</b> world"), null);
  assert.equal(chainLine("short"), null);
  assert.ok(chainLine("word ".repeat(80)).length <= 160);
  assert.equal(chainLine(undefined), null);
});

test("what the pages draw from the readings, and how numbers read", () => {
  const now = T0 + 40 * DAY;
  const pts = Array.from({ length: 40 * 24 + 1 }, (_, i) => [T0 + i * HOUR, 0.05 + 0.01 * Math.sin(i / 20), i]);
  const rate = Array.from({ length: 40 * 24 + 1 }, (_, i) => [T0 + i * HOUR, 200, 200]);
  const { usd, tao } = chartOf(pts, rate, now);
  assert.equal(tao["90d"], null, "40 days are not 90");
  assert.ok(tao["30d"].length >= 60 && usd["30d"].length === tao["30d"].length);
  close(usd["30d"][5][1], tao["30d"][5][1] * 200, 1e-3);
  assert.equal(chartOf(pts, [], now).usd["7d"], null, "no dollar price, no dollar chart");
  const o = overviewUnit(pts, now);
  assert.equal(o.sp.length, 3);
  assert.ok(o.sp.every((c) => c[0] >= 0 && c[1] <= 0 && c[2] <= c[0] && c[2] >= c[1]));
  assert.equal(o.shape.length, 124);
  // counted to the price shown beside it, then carried on by the live one: the same change a subnet's own page gives
  const px = pts.at(-1)[1] * 1.02;
  const shown = overviewUnit(pts, now, px).sp;
  close(shown[0][2], px / pts.at(-1 - 24)[1] - 1, 1e-3);
  assert.ok(shown.every((c) => c[2] <= c[0] && c[2] >= c[1]));
  close(changeNow(shown[0][2], px, px * 1.1), (px * 1.1) / pts.at(-1 - 24)[1] - 1, 2e-3);
  assert.deepEqual([changeNow(null, 1, 2), changeNow(0.05, 1, null), changeNow(0.05, null, 2)], [null, 0.05, 0.05]);
  assert.equal(priceText(10.614, "usd"), "$10.61");
  assert.equal(priceText(0.057073, "tao"), "0.05707 TAO");
  assert.equal(priceText(0.000123456, "tao", true), "0.0001235");
  assert.deepEqual(["1st", "2nd", "3rd", "4th", "11th", "21st", "112th"], [1, 2, 3, 4, 11, 21, 112].map(ordinal));
  const t = axisTicks(0.93, 1.42, 4);
  assert.ok(t.length >= 3 && t.length <= 6 && t[0] >= 0.93 && t.at(-1) <= 1.4200001);
  assert.deepEqual(axisTicks(1, 1, 4), []);
});

test("the pages: cached ten minutes, in the server's HTML, one address each, the unwritten ones kept out of search", () => {
  const DIR = "app/(swarm)/swarm/subnets/";
  const list = read(`${DIR}page.tsx`);
  const one = read(`${DIR}[slug]/page.tsx`);
  for (const src of [list, one]) assert.match(src, /export const revalidate = 600;/);
  // what is on them is a view each, the same one for a member with more in it (Dec 28, 2026, "gated")
  const views = [read(`${DIR}_views/SubnetList.tsx`), read(`${DIR}_views/SubnetOne.tsx`)];
  for (const src of views) {
    assert.match(src, /<GammaBarTop links=\{links\} (?:live )?here="subnets"(?: title=\{member \? "Subnets" : undefined\})? \/>/);
    assert.match(src, /<MembersOnly show="subnets?" (?:name=\{view\.name\} )?links=\{links\} back=/);
    assert.match(src, /<SiteFoot links=\{links\}/);
  }
  assert.match(list, /alternates: \{ canonical: "\/subnets" \}/);
  assert.match(one, /alternates: \{ canonical: url \}/);
  assert.match(one, /robots: \{ index: view\.story !== null && !view\.story\.quiet, follow: true/);
  assert.match(one, /if \(slug !== view\.slug\) permanentRedirect\(/);
  assert.match(views[1], /<LinkIcons links=\{linkRow\(view\.links\)\}/);
  assert.match(read(`${DIR}_components/LinkIcons.tsx`), /rel="noopener nofollow"/);
  const css = read(`${DIR}_components/subnets.css`);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ""), /gold|F5C542/i);
  for (const f of readdirSync(new URL(`../${DIR}_components`, import.meta.url))) assert.doesNotMatch(read(`${DIR}_components/${f}`), /[\u2013\u2014]/, f);
  assert.ok(existsSync(new URL("../public/brand/swarm/social/swarm-subnets-share-1200x630.png", import.meta.url)));
});

test("no cached function reads through another one: Next skips the Data Cache in there, and every hour would be read again", () => {
  const src = read("lib/hub/sources-candles.ts");
  const parts = src.split("= cached(").slice(1).map((x) => x.slice(0, x.indexOf('["hub-')));
  assert.equal(parts.length, 4);
  for (const body of parts) assert.doesNotMatch(body, /\b(?:\w+Cached|getTrendReadings|getBittensor|getMarks|hoursSince|gather|readSince)\(/, body.slice(0, 80));
});

test("a build never waits on the chain for a subnet's page: none is made at build, and a failed read there would stop the deploy", () => {
  const page = read("app/(swarm)/swarm/subnets/[slug]/page.tsx");
  assert.match(page, /export function generateStaticParams\(\): \{ slug: string \}\[\] \{\s*return \[\];\s*\}/);
  assert.match(page, /export const revalidate = 600;/);
});

// ---------- what to know (Dec 27, 2026)
const POOL = { alphaIn: 1586979.360023734, taoIn: 196459.169399393, price: 0.123794414, fee: 33 / 65535 };

test("who holds it: one wallet's stakes with several validators are one holder; root is left out", () => {
  const rows = foldHolders(new Map([
    ["A", new Map([[8, 9], [0, 9]])],
    ["B", new Map([[8, 2]])],
    ["C", new Map([[8, 0.5], [64, 1]])],
  ]));
  assert.deepEqual(rows, [[8, 2, 12, 12, [["A", 9], ["B", 2], ["C", 1]]], [64, 1, 1, 1, [["C", 1]]]]);
});

test("a sale is priced as the chain prices it (sim_swap_alpha_for_tao on subnet 51, Dec 27, 2026: 100,000 tokens return 11,640.1 TAO)", () => {
  const s = sale(POOL, 100_000);
  close(s.tao, 11640.1, 2e-4);
  close(1 - s.fall, (POOL.alphaIn / (POOL.alphaIn + 100_000)) ** 2, 1e-3);
  assert.equal(sale(POOL, 0).fall, 0);
});

test("miner rewards by wallet: a wallet's machines count as one, the owner's held back part is not pay", () => {
  assert.deepEqual(minersOf([30, 0, 50, 20], ["A", "B", "A", "C"], "O", 0), { paid: 2, top: 0.8, burned: 0 });
  assert.deepEqual(minersOf([90, 10], ["O", "C"], "O", 0.9), { paid: 1, top: 1, burned: 0.9 });
  assert.deepEqual(minersOf([], [], "O", 1), { paid: 0, top: 0, burned: 1 });
});

const LIUM = [
  { ws: ["a"], kind: "team", of: null, total: 577_117, locked: 522_349, fades: 0, place: 1 },
  { ws: ["b"], kind: "whale", of: null, total: 321_789, locked: 0, fades: 0, place: 2 },
  { ws: ["c"], kind: "whale", of: null, total: 210_000, locked: 52_500, fades: 52_500, place: 3 },
];

test("whose a big wallet is: the team's only when the chain says so, else what the chain says it is, else a whale", () => {
  const team = { owner: "O", key: "K", funds: ["F"], name: "Lium", site: "https://www.lium.io/app" };
  const owners = new Map([["O", 51], ["P", 64]]);
  const kind = (w, profile, t = team) => kindOf(w, t, profile, owners);
  for (const w of ["O", "K", "F"]) assert.deepEqual(kind(w), ["team", null], w);
  assert.deepEqual(kind("A", { name: "Treasury", url: "docs.lium.io" }), ["team", null], "the subnet's own website");
  assert.deepEqual(kind("A", { name: "\u00d8rpheus treasury", url: "" }, { ...team, name: "Orpheus" }), ["team", null], "the subnet's own name");
  assert.deepEqual(kind("A", { name: "Sn7 something", url: "" }, { ...team, name: "SN7" }), ["validator", null], "a short name proves nothing");
  assert.deepEqual(kind("P"), ["peer", 64]);
  assert.deepEqual(kind("A", { name: "Rizzo", url: "https://github.com/x" }, { ...team, site: "https://github.com/lium" }), ["validator", null], "a site everyone shares proves nothing");
  assert.deepEqual([kind("A"), kind("A", { name: "Owner24", url: "" })], [["whale", null], ["whale", null]]);
  assert.deepEqual(["https://www.a.co/x", "a.b.co", "", null, "https://github.com/x", "not a site"].map(domainOf), ["a.co", "b.co", null, null, null, null]);
});

test("the biggest wallets: the team's as one, the first three, the team's own and the biggest whale with nothing locked", () => {
  const w = (wallet, total, locked = 0, endless = false) => ({ wallet, total, locked, endless });
  const kinds = (x) => (x.startsWith("t") ? ["team", null] : ["whale", null]);
  const got = bigWallets([w("t1", 5, 5, true), w("t2", 4, 2), w("a", 90, 90), w("b", 80, 70), w("c", 70, 69), w("d", 60, 10)], kinds, 60);
  assert.deepEqual(got.team, { total: 9, locked: 7, fades: 2 });
  // Jesus, Dec 30, 2026: "just 0% locked wallets that are whales"
  assert.equal(got.whale, 0, "each of them has tokens locked");
  assert.deepEqual(got.wallets.map((x) => [x.kind, x.total, x.place]), [["whale", 90, 1], ["whale", 80, 2], ["whale", 70, 3], ["team", 9, null]]);
  const more = bigWallets([w("t1", 5), w("a", 90, 90), w("b", 80, 70), w("c", 70, 69), w("d", 60, 10), w("e", 50), w("f", 40)], kinds, 40);
  assert.deepEqual([more.whale, more.wallets.map((x) => x.ws[0])], [50, ["a", "b", "c", "e", "t1"]]);
  assert.deepEqual(bigWallets([w("t1", 0)], kinds, 0), { wallets: [], team: { total: 0, locked: 0, fades: 0 }, whale: null });
  const rows = walletRows([...LIUM, { ws: ["d"], kind: "peer", of: 64, total: 10, locked: 0, fades: 0, place: 4 }], 2_969_694, POOL, (n) => (n === 64 ? "Chutes" : null));
  assert.deepEqual(rows.map((r) => [r.who, r.words, r.tone]), [
    ["Team wallet", "Owns 19% of all tokens, 91% locked", "good"],
    ["Whale", "Owns 11% of all tokens, nothing locked", "risk"],
    ["Whale", "Owns 7% of all tokens, 25% locked but unlocking", "mid"],
    ["Chutes team", "Owns under 0.1% of all tokens, nothing locked", "good"],
  ]);
  close(rows[1].fall, sale(POOL, 321_789).fall);
});

test("the whale the score asks about: nobody we know, nothing locked", () => {
  assert.deepEqual(["whale", "miner", "team", "likely", "peer", "exchange", "foundation", "validator", "chain"].filter((k) => couldSell("x", k, 100, 0)), ["whale", "miner", "likely"], "a likely team is our guess: it still counts as one that could sell");
  assert.deepEqual([0, 0.4, 0.5, 90].map((locked) => couldSell("x", "whale", 100, locked)), [true, true, false, false]);
  assert.equal(couldSell("5GZJzCoZ6PcWjDtGp6gKSh7rHgpMxWgd6vHMq8rUq6eKSsBs", "whale", 100, 0), false, "Algod works with the subnet");
});

test("the team's unlock schedule: flat with no unlock date, half every 90 days once it runs", () => {
  const parts = (p) => p.steps.map((s) => Math.round(s.part * 100));
  const none = unlockPlan({ total: 100, locked: 90, fades: 0 }, T0, 90, 2);
  assert.deepEqual([none.endless, none.half, none.worth, parts(none)], [true, 90, 180, [100, 100, 100, 100, 100]]);
  const runs = unlockPlan({ total: 100, locked: 90, fades: 90 }, T0, 90, 2);
  assert.deepEqual([runs.endless, parts(runs)], [false, [100, 50, 25, 13, 6]]);
  assert.deepEqual(runs.steps.map((s) => s.when), ["Today", "Mar 2027", "Jun 2027", "Sep 2027", "Dec 2027"]);
  assert.deepEqual(parts(unlockPlan({ total: 100, locked: 80, fades: 40 }, T0, 90, 2)), [100, 75, 63, 56, 53]);
  for (const t of [{ total: 0, locked: 0, fades: 0 }, { total: 100, locked: 2, fades: 0 }]) assert.equal(unlockPlan(t, T0, 90, 2), null);
});

test("the findings: each from its own reading, none made up, plain words with no dashes", () => {
  const raw = {
    at: T0, held: 2_969_694, network: 682_200, perBlock: 1, split: { team: 0.09, stakers: 0.31, miners: 0.6 },
    team: { total: 577_117, locked: 522_349, fades: 0 }, whale: 321_789, wallets: LIUM, half: 90, auto: true, miners: { paid: 60, top: 0.923, burned: 0 },
  };
  const all = { raw, holders: [51, 5283, 2_968_013, 1_600_000, []], pool: POOL, price: POOL.price, cap: 838_000, flow1d: 2600, flow7d: -300, ahead: 115, protectedDays: null, line: 145, shared: null };
  const say = (w) => w.map((x) => (typeof x === "string" ? x : `<${x.tao.toFixed(2)}>`)).join("");
  const by = (input) => Object.fromEntries(factsOf(input).map((f) => [f.key, { ...f, value: say(f.value), note: say(f.note) }]));
  const f = by(all);
  assert.deepEqual(Object.values(f).map((x) => [x.label, x.value, x.tone]), [
    ["Team tokens locked", "91%", "good"],
    ["If biggest whale sells", "-31%", "risk"],
    ["Token inflows", "-<300.00>", "mid"],
    ["New tokens a day", "<891.32>", undefined],
    ["Top miner's share", "92%", "risk"],
    ["Removal risk", "Low", "good"],
  ]);
  // a glance: a short label, a value and a picture; the words only behind the tap
  for (const x of Object.values(f)) {
    assert.ok(x.label.split(" ").length <= 5 && x.value.length <= 12, x.label);
    assert.ok(!x.sub || say(x.sub).length <= 40, `${x.label}: a few words, not a sentence`);
  }
  assert.equal(say(f.holders.sub), `Price falls to <${(POOL.price * (1 - sale(POOL, 321_789).fall)).toFixed(2)}>`);
  // none of the ten biggest is a whale that could sell it all: said so, and nothing to warn of
  const none = by({ ...all, raw: { ...raw, whale: 0 } }).holders;
  assert.deepEqual([none.value, none.tone, none.sub], ["None", "good", undefined]);
  assert.match(none.note, /^None of the ten biggest wallets is a whale/);
  assert.equal(say(f.team.sub), "No unlock date");
  const fading = by({ ...all, raw: { ...raw, team: { ...raw.team, fades: raw.team.locked } } }).team;
  assert.deepEqual([say(fading.sub), fading.value, fading.tone], ["Half unlocks every 90 days", "91%", "mid"]);
  assert.equal(by({ ...all, raw: { ...raw, team: { total: 577_117, locked: 0, fades: 0 } } }).team.sub, undefined);
  assert.equal(say(f.flow.sub), "+<2600.00> in 24 hours");
  close(f.removal.rank, 115 / 144, 1e-9);
  // a trickle out is not a warning; half a percent of all of it in a week is
  assert.deepEqual([5, -4_100, -4_300].map((flow7d) => by({ ...all, flow7d }).flow.tone), ["good", "mid", "risk"]);
  // one wallet that collects for many people is a fact, not a warning
  assert.equal(by({ ...all, shared: "Many people share it." }).miners.tone, undefined);
  assert.match(by({ ...all, shared: "Many people share it." }).miners.note, /^Many people share it\./);
  // missing readings leave their finding out
  assert.deepEqual(Object.keys(by({ ...all, raw: { ...raw, team: null, split: null, miners: null, whale: null }, holders: null, flow1d: null, flow7d: null, ahead: null })), []);
  assert.equal(by({ ...all, raw: { ...raw, miners: { paid: 0, top: 0, burned: 1 } } }).miners.value, "Nobody paid");
  assert.match(by({ ...all, ahead: null, protectedDays: 12.4 }).removal.note, /safe for 12 more days/);
  assert.deepEqual([0, 3, 12, 40, 144].map((ahead) => [by({ ...all, ahead }).removal.value, by({ ...all, ahead }).removal.tone]), [["Next out", "risk"], ["High", "risk"], ["Medium", "mid"], ["Low", "good"], ["Lowest", "good"]]);
  close(payout(94_722.86, 2_845_791, 558_320), 0.02783, 1e-3);
  assert.deepEqual([0, 0.0004, 0.004, 0.254, 0.996, 1].map(pct), ["0%", "under 0.1%", "0.4%", "25%", "99.6%", "100%"]);
  assert.doesNotMatch(JSON.stringify(Object.values(f)), /[\u2013\u2014]|n\/a|guarantee|undervalued/i);
  // green, orange and red each come with a length and a word, so nothing rests on the colour alone
  const shown = read("app/(swarm)/swarm/subnets/_components/SubnetFacts.tsx");
  assert.match(read("app/(swarm)/swarm/subnets/_components/Mark.tsx"), /word: "Good"[\s\S]*word: "Okay"[\s\S]*word: "Watch"/);
  // what a label means is behind a tap on the label itself, not in a list under them all (Dec 29, 2026)
  assert.match(shown, /<Term label=\{r\.label\}>\{note\(r\.key\)\}<\/Term>/);
  assert.doesNotMatch(shown, /What these mean/);
});

test("two side by side: the address names both, each row is the two pages' own readings, and the answer that is ahead gets the check mark", () => {
  assert.deepEqual(slugPair("51-vs-64"), [51, 64]);
  for (const bad of ["51-lium", "51-vs-", "0-vs-1", "51-vs-64-x", "51-vs-064", "vs"]) assert.equal(slugPair(bad), null, bad);
  const raw = { at: T0, held: 1e6, network: 1e4, perBlock: 1, split: { team: 0.1, stakers: 0.4, miners: 0.5 }, team: { total: 1e5, locked: 9e4, fades: 0 }, whale: 5e4, wallets: [], half: 90, auto: false, miners: { paid: 12, top: 0.2, burned: 0 } };
  const facts = factsOf({ raw, holders: [51, 900, 1e6, 3e5, []], pool: null, price: 0.1, cap: 1e5, flow1d: -20, flow7d: null, ahead: 40, protectedDays: null, line: 145, shared: null });
  assert.equal(facts.length, 6);
  for (const f of facts) assert.ok(f.value.length > 0, f.key);
  const a = { tiles: [{ label: "Market cap", tao: 500 }, { label: "Holders", text: "900", size: 900 }], facts, score: { score: 49, verdict: "mixed", why: null, parts: [{ key: "price", label: "90-day price", w: ["-51%"], x: -0.51, tone: "risk", level: 1 }] } };
  const b = { tiles: [{ label: "Market cap", tao: 100 }], facts: [] };
  const full = compareRows(a, b);
  assert.ok([...full.size, ...full.know].every((r) => r.note && r.note.length <= 200), "every row says what it means");
  const bare = (list) => list.map(({ note, ...r }) => (note ? r : r));
  const rows = { ...full, size: bare(full.size), know: bare(full.know) };
  assert.deepEqual(rows.size, [
    { label: "Market cap", more: 1, a: { w: [{ tao: 500 }], x: 500 }, b: { w: [{ tao: 100 }], x: 100 } },
    { label: "Holders", more: 1, a: { w: ["900"], x: 900 }, b: null },
  ]);
  assert.deepEqual(rows.know.find((r) => r.label === "90-day price"), { label: "90-day price", more: 1, a: { w: ["-51%"], x: -0.51, tone: "risk", level: 1 }, b: null });
  assert.deepEqual(rows.know.map((r) => r.b), rows.know.map(() => null), "a side without a reading says so, never a made up number");
  // one day only: the row is called this week, so the answer says today
  assert.deepEqual(rows.know.find((r) => r.label === "Token inflows this week").a, { w: ["-", { tao: 20 }, " today"], x: -20, tone: "mid", level: 3 });
  // ahead: the better end of each question, never a guess
  const say = (w) => w.map((x) => (typeof x === "string" ? x : `$${x.tao}`)).join("");
  const row = (label, x, y) => ({ ...rows.know.concat(rows.size).find((r) => r.label === label), a: x === null ? null : { w: [`${x}`], x }, b: y === null ? null : { w: [`${y}`], x: y } });
  assert.deepEqual(rows.size.map((r) => aheadOf(r, say)), ["a", null], "a side that is not known is not behind");
  assert.deepEqual(["Team tokens locked", "Inflation a year", "Removal risk"].map((l) => aheadOf({ more: l === "Inflation a year" ? -1 : 1, a: { w: ["1"], x: 1 }, b: { w: ["2"], x: 2 } }, say)), ["b", "a", "b"]);
  assert.equal(aheadOf(row("If biggest whale sells", null, 0.1), say), null);
  assert.equal(aheadOf(row("Top miner's share", 0.2, 0.9), say), "a", "the more miners share the pay, the better");
  assert.equal(aheadOf(row("Market cap", 5, 5), say), null);
  assert.equal(aheadOf({ label: "x", more: 1, a: { w: ["40%"], x: 0.401 }, b: { w: ["40%"], x: 0.402 } }, say), null, "two answers that read the same are even");
  assert.equal(aheadOf({ label: "Shorts", a: { w: ["1"], x: 1 }, b: { w: ["2"], x: 2 } }, say), null, "no better end, no check mark");
  // one wallet that collects for many people can't be ahead or behind
  const many = { ...a, facts: facts.map((f) => (f.key === "miners" ? { ...f, tone: undefined } : f)) };
  assert.ok(compareRows(a, a).know.some((r) => r.label === "Top miner's share") && !compareRows(a, many).know.some((r) => r.label === "Top miner's share"));
  assert.deepEqual(barsOf(500, 100), [1, 0.2]);
  assert.deepEqual(barsOf(-3, 1), [1, 1 / 3]);
  assert.deepEqual(barsOf(0, 0), [null, null]);
  assert.deepEqual(barsOf(null, 4), [null, 1]);
  const text = JSON.stringify(rows);
  assert.ok(!/[\u2013\u2014]|better|winner|\bbuy\b/i.test(text), text);
});

test("the finder: a number's own subnet first, then names that start with the words; on every Swarm page's bar", () => {
  const rows = [[51, "Lium"], [64, "Chutes"], [6, "Numinous"], [16, "BitAds"], [124, "Swarm"], [90, "64bit"]].map(([n, name]) => ({ n, name, slug: subnetSlug(n, name), logo: null }));
  const at = (q) => findNames(rows, q).map((r) => r.n);
  assert.deepEqual(at("64"), [64, 90]);
  assert.deepEqual(at("sn 64"), [64, 90]);
  assert.deepEqual(at("  LI "), [51]);
  assert.deepEqual(at("m"), [51, 6, 124]);
  assert.deepEqual(at("zzz"), []);
  assert.equal(at("").length, rows.length);
  assert.match(read("app/(swarm)/swarm/gamma/_components/GammaBarTop.tsx"), /\{tools \?\? <Finder base=\{links\.subnets\} bar \/>\}/);
  assert.match(read("app/(swarm)/swarm/burns/_components/BurnsBar.tsx"), /<Finder base=\{links\.subnets\} bar \/>/);
  // and what a subnet says it does, last, from three letters on
  const said = [{ ...rows[0], line: "Rents out GPUs" }, { ...rows[1], line: "Inference for open models" }];
  assert.deepEqual([findNames(said, "inference"), findNames(said, "gpu"), findNames(said, "in")].map((l) => l.map((r) => r.n)), [[64], [51], []]);
  const names = read("lib/hub/sources-subnet-pages.ts").match(/export async function getSubnetNames[\s\S]*?\n\}/)[0];
  assert.ok(!/getCandleBook|read\(\)/.test(names), "the names need no candles");
  assert.match(read("app/(swarm)/swarm/api/hub/subnets/route.ts"), /s-maxage=600, stale-while-revalidate=86400/);
});

test("the share picture: the page's own numbers and the time, kept 10 minutes, and a namesake says it is not us", () => {
  const card = read("app/(swarm)/swarm/api/hub/subnet/[netuid]/card/route.ts") + read("app/(swarm)/swarm/api/hub/shareCard.tsx");
  assert.match(card, /getSubnetOverview\(\)/);
  assert.match(card, /timeZone: "America\/New_York"/);
  assert.match(card, /s-maxage=600/);
  assert.ok(!/request\.|searchParams|[\u2013\u2014]/.test(card), "nothing from the request but the number");
  for (const f of ["bricolage-grotesque-800", "host-grotesk-500", "host-grotesk-700"]) assert.ok(existsSync(new URL(`../lib/hub/fonts/${f}.ttf`, import.meta.url)), f);
  assert.match(read("app/(swarm)/swarm/subnets/[slug]/page.tsx"), /card\?t=\$\{Math\.floor\(view\.server\.at \/ 60_000\)\}/);
  assert.ok(sameNameAsUs("Swarm") && sameNameAsUs(" SWARM"));
  assert.ok(!sameNameAsUs("Swarm AI") && !sameNameAsUs("Lium"));
});

test("his videos: the long one opens at the subnet's own chapter, the Short as a Short, and only on a project that has one", () => {
  assert.equal(videoHref({ id: "SZp2Qd1T-Mc", title: "x", secs: 771, at: 176 }), "https://www.youtube.com/watch?v=SZp2Qd1T-Mc&t=176s");
  assert.equal(videoHref({ id: "vSsflZCKgSs", title: "x", secs: 40, short: true }), "https://www.youtube.com/shorts/vSsflZCKgSs");
  assert.deepEqual([clock(176), clock(771), clock(40)], ["2:56", "12:51", "0:40"]);
  for (const [n, s] of Object.entries(STORIES)) {
    for (const v of s.videos ?? []) {
      assert.match(v.id, /^[\w-]{11}$/, n);
      assert.ok(v.title && v.secs > 0 && (v.at ?? 0) < v.secs, `${n} ${v.id}`);
      assert.ok(!/\bmy\b|\bI('m| am|)\b|holding|bought|portfolio/i.test(v.title), `${v.title}: never a title about what he holds`);
    }
  }
  assert.equal(STORIES[8].videos, undefined);
});

const KIT = ["subnets/_components/subnets.css", "subnets/_components/nets.css", "whales/_components/whales.css", "terminal/_components/terminal.css", "trending/_components/trending.css", "portfolio/_components/portfolio.css", "portfolio/_components/worth.css", "crypto/_components/crypto.css", "affiliate/_components/affiliate.css", "welcome/_components/welcome.css", "subnets/_components/one.css", "subnets/_components/pair.css", "_member/desk.css", "_member/lost.css", "_member/peek.css", "_member/window.css"];
test("one design rulebook: every size, weight, gap and corner on the subnet and member pages is on its scale, and nothing to tap is under 44 px", () => {
  for (const file of KIT) {
    const css = read(`app/(swarm)/swarm/${file}`).replace(/\/\*[\s\S]*?\*\//g, "");
    const SIZES = [13, 15, 17, 20, 28, 34, 48, 72], GAPS = [0, 1, 2, 4, 8, 12, 16, 24, 32, 44, 48, 64, 96], CORNERS = [4, 8, 12, 16, 24, 999];
    // the two overview charts keep their own geometry: room for the tallest candles, a centred dot
    const ART = ["var(--lift) 0 78px", "-4.5px 0 0 -4.5px", "-6px"];
    const off = [];
    for (const [, prop, raw] of css.matchAll(/([\w-]+)\s*:\s*([^;{}]+)(?=[;}])/g)) {
      const value = raw.trim();
      if (ART.includes(value)) continue;
      const px = [...value.matchAll(/(?<![\w.#-])-?([\d.]+)px/g)].map((m) => Number(m[1]));
      const on = (scale) => px.every((x) => scale.includes(x));
      if (prop === "font" && value !== "inherit") {
        const m = value.match(/^(400|600|800) (?:(\d+)px|1em|var\(--(?:h1|h2|num|val)\))\//);
        if (!m || (m[2] && !SIZES.includes(Number(m[2])))) off.push(`font: ${value}`);
      }
      if ((prop === "font-size" || /^--(?:h1|h2|num|val)$/.test(prop)) && !on(SIZES)) off.push(`${prop}: ${value}`);
      if ((/^(?:padding|margin|gap|row-gap|column-gap)/.test(prop) || prop === "--sec") && !on(GAPS)) off.push(`${prop}: ${value}`);
      if (/radius$/.test(prop) && !on(CORNERS)) off.push(`${prop}: ${value}`);
    }
    assert.deepEqual(off, [], file);
    // "3 colors max" (Jesus, Dec 28): green, orange, red; the rest is gray. No light, no edges, no gradients
    const hues = [...new Set([...css.matchAll(/#([0-9A-Fa-f]{6})\b/g)].map((m) => m[1].toUpperCase()))].filter((h) => {
      const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
      return Math.max(...c) - Math.min(...c) > 12;
    });
    assert.deepEqual(hues.sort(), file === KIT[0] ? ["30D158", "FF4245", "FF9230"] : [], `${file}: the colors come from subnets.css`);
    assert.doesNotMatch(css, /gradient\(|inset 0 1px|var\(--viz-cat/);
    if (file !== KIT[0]) continue;
    assert.match(css, /\.sn-pick button \{\s*min-height: 44px; min-width: 44px;/);
  }
});

test("what a page's bar draws is styled for everybody, and a subnet without numbers has no empty box (Dec 31, 2026)", async () => {
  const { readFileSync } = await import("node:fs");
  const at = (p) => readFileSync(new URL(`../app/(swarm)/swarm/${p}`, import.meta.url), "utf8");
  // the currency button of a phone stood as a bare gray button on the free pages: its look was in the members' file alone
  const bar = at("_member/tabbar.css");
  assert.match(bar, /\.ga-unit[^{]*\{ display: none; \}/);
  assert.match(bar, /html\[data-in\] \.gam:not\(\.mp\) \.ga-unit \{/);
  // one that doesn't trade yet
  assert.match(at("subnets/_views/SubnetDesk.tsx"), /const rooms: Room\[\] = tiles\.length \? \["stats"\] : \[\];/);
  assert.match(at("subnets/_views/SubnetOne.tsx"), /view\.tiles\.length \?/);
  // minutes of live trades are not said to be its day
  assert.match(at("whales/_components/NetTrades.tsx"), /\{!read && trades\.length \? \(/);
  // no price of the scale under the one now, however low the chart is
  assert.match(at("subnets/_components/subnets.css"), /\.cc-y \{ position: relative; container-type: size;/);
});

test("a subnet that does not trade yet has no way to a chart or a comparison that isn't there, and no size", () => {
  const desk = read("app/(swarm)/swarm/subnets/_views/SubnetDesk.tsx");
  assert.match(desk, /\{view\.server\.tao !== null \? <Finder [^\n]*label="Compare" \/> : null\}/);
  assert.match(desk, /\{view\.server\.tao !== null \? <OpenOn /);
  assert.match(read("lib/hub/sources-subnet-pages.ts"), /place: !rows\[k\]\.started \? "Not trading yet" : /);
});
