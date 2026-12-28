import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { DM, MEMBER_WIN, OFFERS, WINS } from "../lib/funnel.ts";
import { LINKS } from "../lib/site.ts";
import { honeycomb, pairCells, sparks } from "../lib/newYearShader.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const page = read("app/(funnel)/page.tsx"), layout = read("app/(funnel)/layout.tsx"), css = read("app/(funnel)/funnel.css"), art = read("app/(funnel)/_components/NewYearArt.tsx");
const words = [page, JSON.stringify([OFFERS, DM, MEMBER_WIN, WINS])].join("\n");

test("the two offers are the ones Jesus gave, a free month each", () => {
  const [btcc, kalshi] = OFFERS;
  assert.equal(OFFERS.length, 2);
  assert.equal(btcc.href, "https://www.btcc.com/en-US/market-events/kol/new-standard?name=JMCRYPTO");
  assert.deepEqual([btcc.todo, btcc.bonus], ["Deposit $200", "Get a 20% bonus"]);
  assert.deepEqual([kalshi.href, kalshi.todo, kalshi.bonus, kalshi.code], ["https://kalshi.com/p/jm", "Trade $25", "Get $55 in bonuses", "JM"]);
  assert.match(page, /rel="sponsored noopener noreferrer"/);
  assert.equal(page.match(/href=\{o\.href\}/g).length, 1, "one component holds the links");
  assert.match(page, /1 month free/);
  assert.match(page, /Do both:<\/span> <span>2 months free/);
  assert.doesNotMatch(page, /\$\d|\d%/, "amounts live in lib/funnel.ts");
});

test("no affiliate line (Jesus, Dec 24: it's obviously implied); the terms and risk line stays at the foot", () => {
  assert.doesNotMatch(words, /affiliate|commission/i);
  assert.match(page, /terms apply\. Crypto is risky and you can lose money\..*not financial advice/);
});

test("nothing about the US (Jesus, Dec 24)", () => {
  const said = words.replaceAll(OFFERS[0].href, "");
  assert.doesNotMatch(said, /\bU\.?S\.?A?\b/);
  assert.doesNotMatch(said, /united states|americans?\b|where I live|every country/i);
});

test("plain copy: no dashes, no banned words, no position", () => {
  assert.doesNotMatch(words, /[–—]/);
  assert.doesNotMatch(words, /\b(n\/a|locked in|forever|for life|lifetime|coming soon|guaranteed|risk.free|kraken)\b/i);
});

test("the free months are a DM to Jesus with the sign up email (Jesus, Dec 27), and nothing on the page is a placeholder", () => {
  assert.equal(DM.href, LINKS.x);
  assert.equal(`${DM.label} ${DM.rest}`, "DM me on X with the email you used to sign up");
  assert.match(page, /href=\{DM\.href\}/);
  assert.doesNotMatch(words, /telegram|t\.me|insert |placeholder/i);
});

test("every win screenshot is in the repo, and a member is shown only with a name and picture together", () => {
  assert.match(page, /WINS\.length > 0 &&/);
  for (const w of [...MEMBER_WIN.shots, ...WINS]) {
    const b = readFileSync(new URL(`../public/media/wins/${w.id}.webp`, import.meta.url));
    assert.deepEqual([b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff], [w.width, w.height], w.id);
    assert.ok(b.length < 90_000 && w.alt.length > 10 && w.title && w.result && w.line, w.id);
  }
  // the member's win comes first, with his picture and name (Jesus, Dec 24: "his pfp & username so people know it's real")
  // once that member has agreed: until then `by` is empty and no file of theirs is served
  assert.ok(page.indexOf("MEMBER_WIN.by.said") > 0 && page.indexOf("MEMBER_WIN.by.said") < page.indexOf("{WINS.map((w)"));
  if (MEMBER_WIN.by) assert.ok(existsSync(new URL(`../public${MEMBER_WIN.by.avatar}`, import.meta.url)) && MEMBER_WIN.by.name);
  else assert.ok(!existsSync(new URL("../public/media/wins/member.webp", import.meta.url)));
  assert.ok(existsSync(new URL("../public/media/wins/jesus.webp", import.meta.url)));
  // each result is the move between its two prices, times the leverage in its title
  for (const w of WINS) {
    const [open, close] = w.line.match(/[\d.]+\d/g).map(Number);
    const lev = Number(w.title.match(/(\d+)x$/)[1]) * (/short/.test(w.title) ? -1 : 1);
    assert.ok(Math.abs((close / open - 1) * 100 * lev - parseFloat(w.result)) < 0.05, w.id);
  }
  // a screenshot opens bigger without a script
  assert.match(page, /popoverTarget=\{id\}[\s\S]*popover="auto"[\s\S]*popoverTargetAction="hide"/);
  // the button's ring is crisp and fits the space under it, so nothing is cut off (Jesus, Dec 24)
  for (const [, spread] of css.matchAll(/\.ny-btn[^}]*box-shadow: 0 0 0 (\d+)px/g)) assert.ok(Number(spread) < 18);
  assert.doesNotMatch(css, /\.ny-btn[^}]*box-shadow: [^;]*0 \d+px \d+px/);
  // Swarm has no wins page to link (Jesus, Dec 24: "nah no wins tab for joinswarm")
  assert.doesNotMatch(page, /joinswarm\.ai\/wins/);
  assert.match(page, /These are the wins, not every trade\. Past wins don&apos;t promise future ones\./);
});

test("the personal homepage moved to /home and nothing links the old tier list address", () => {
  assert.ok(!existsSync(new URL("../app/(site)/page.tsx", import.meta.url)));
  assert.match(read("app/(site)/home/page.tsx"), /"\/home"/);
  for (const f of ["components/Navbar.tsx", "components/Footer.tsx", "components/home/TierListFeature.tsx", "app/sitemap.ts"]) assert.doesNotMatch(read(f), /"\/tier-list"|"\/"|"\/#/, f);
  for (const href of ["/home", "/latest", "/connect"]) assert.ok(page.includes(`href="${href}"`), href);
});

test("the page loads the analytics the site has and no pixel", () => {
  assert.match(layout, /@vercel\/analytics\/next/);
  assert.doesNotMatch(layout + page, /whop/i);
});

test("small print stays readable and the art respects the reader", () => {
  for (const [, px] of css.matchAll(/font-size: (\d+(?:\.\d+)?)px/g)) assert.ok(Number(px) >= 14, px);
  for (const need of ["prefers-reduced-motion", "IntersectionObserver", "document.hidden", "webglcontextlost"]) assert.ok(art.includes(need), need);
  assert.match(page, /data-year="" aria-hidden="true">\s*2027/);
});

test("cells both years share stay put; every cell of the new year is filled", () => {
  const bar = (x0, x1) => honeycomb((x, y) => (x >= x0 && x < x1 && y >= 0 && y < 60 ? 1 : 0), 200, 60, 6);
  const from = bar(0, 120), to = bar(60, 200), data = pairCells(from, to);
  assert.ok(from.length > 100 && to.length > 100);
  const key = (x, y) => `${x.toFixed(1)},${y.toFixed(1)}`;
  const landed = new Set(), left = new Set(), shared = new Set(from.map((p) => key(...p)));
  for (let i = 0; i < data.length; i += 8) {
    const a = key(data[i], data[i + 1]), b = key(data[i + 2], data[i + 3]);
    left.add(a);
    landed.add(b);
    if (shared.has(b)) assert.equal(a, b, "a shared cell does not move");
  }
  assert.deepEqual([...landed].sort(), to.map((p) => key(...p)).sort());
  assert.deepEqual([...left].sort(), from.map((p) => key(...p)).sort());
});

test("the sky is the same for everybody", () => {
  const a = sparks(3, 2, 4);
  assert.equal(a.length, 11 * 5);
  assert.deepEqual(a, sparks(3, 2, 4));
  assert.deepEqual([...Array(11)].map((_, i) => a[i * 5 + 4]), [-1, -1, -1, 0, 0, 0, 0, 1, 1, 1, 1]);
});
