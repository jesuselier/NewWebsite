// One look for every free page (Dec 29, 2026; HUB-NOTES.md "One look, a real footer"): the foot of the page, the kit on
// the burns, gamma and Venice pages, and prices from a day ago right after a deploy.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { packPrice, packVol, unpackPrice, unpackVol, withReadings } from "../lib/hub/subnetCandles.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const A = "app/(swarm)/swarm/";
const PAGES = [
  "price/page.tsx", "burns/page.tsx", "gamma/page.tsx", "venice/page.tsx", "tierlist/page.tsx",
  "subnets/_views/SubnetList.tsx", "subnets/_views/SubnetOne.tsx", "subnets/_views/SubnetDesk.tsx", "subnets/_views/SubnetPair.tsx", "subnets/_views/SubnetsView.tsx",
  "whales/_views/Whales.tsx", "trending/_views/Trending.tsx", "portfolio/_views/PortfolioView.tsx", "crypto/_views/Crypto.tsx", "_member/MembersPage.tsx",
];

test("the foot: on every page once, with the disclaimer, the terms, the refunds and an address to write to", () => {
  for (const f of PAGES) assert.equal(read(A + f).split("<SiteFoot links={").length, 2, f);
  const foot = read(`${A}_member/SiteFoot.tsx`);
  for (const w of ["{DISCLAIMER} {children}", "links.terms", "links.privacy", "links.refunds", "mailto:${CONTACT_EMAIL}", "SOCIAL.youtube", "SOCIAL.x"]) assert.ok(foot.includes(w), w);
  // a signed-in member is not sold what they have
  assert.match(foot, /className="ftr-join"><a href=\{links\.join\} data-join=""/);
  assert.match(read(`${A}_member/site.css`), /html\[data-in\] \.ftr-join \{ display: none; \}/);
});

test("the kit: burns, gamma and Venice wear it, say what is inside Swarm, and the rulebook's sizes are kept", () => {
  for (const p of ["burns", "gamma", "venice"]) {
    const src = read(`${A}${p}/page.tsx`);
    assert.match(src, /<div className="(burns|gam|gam vn) kit"/, p);
    assert.match(src, /<MembersOnly show="short" links=\{links\} back=\{links\.portfolio\}/, p);
  }
  const css = read(`${A}_member/site.css`).replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, px] of css.matchAll(/font(?:-size)?:[^;]*?(\d+)px/g)) assert.ok([13, 15, 17, 20, 28].includes(Number(px)), `${px}px`);
  for (const [, px] of css.matchAll(/border-radius: (\d+)px/g)) assert.ok([4, 8, 12, 16, 24, 999].includes(Number(px)), `${px}px corner`);
  assert.doesNotMatch(css, /box-shadow|gradient/);
});

test("a day ago: right after a deploy the prices of a day back come from the screener's own reading", () => {
  const has = { t: [200, 400], p: { 1: packPrice(2) + packPrice(3) }, v: { 1: packVol(0) + packVol(5) } };
  const got = withReadings(has, [{ ts: 300, prices: [[1, 7], [2, 9]] }, { ts: 400, prices: [[1, 8]] }, { ts: 50, prices: [[1, 8]] }, { ts: 500, prices: null }], 100);
  assert.deepEqual(got.t, [200, 300, 400]);
  const px = (n) => got.t.map((_, i) => unpackPrice(got.p[n], i)).map((x) => x && Math.round(x * 100) / 100);
  assert.deepEqual(px(1), [2, 7, 3]);
  assert.deepEqual(px(2), [null, 9, null]);
  // the traded counter was not read then: a gap, and what followed keeps its place
  assert.deepEqual(got.t.map((_, i) => unpackVol(got.v[1], i)).map((x) => x && Math.round(x)), [0, null, 5]);
  assert.deepEqual(has.t, [200, 400]);
  // a day back, once the hours' own readings stand beside it, the moving one is not wanted: every page starts from theirs
  const H = 3_600_000;
  const day = { t: [0, H, 24 * H], p: { 1: packPrice(2) + packPrice(3) + packPrice(4) }, v: { 1: packVol(0) + packVol(1) + packVol(1) } };
  assert.deepEqual(withReadings(day, [{ ts: H / 2, prices: [[1, 7]] }, { ts: 23.5 * H, prices: [[1, 7]] }], -1).t, [0, H, 23.5 * H, 24 * H]);
  assert.match(read("lib/hub/sources-candles.ts"), /if \(recent\) since = withReadings\(since, recent\.anchors, seedEnd\);/);
  // and with no day at all, the picture opens on the first span it has, or is not there
  const field = read(`${A}subnets/_components/CandleField.tsx`);
  assert.match(field, /useState<SpanKey>\(picks\[0\]\?\.key \?\? "1d"\)/);
  assert.match(field, /if \(!picks\.length\) return null;/);
});
