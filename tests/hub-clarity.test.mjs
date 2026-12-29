// The clarity round (Dec 29, 2026, from an audit of what other trading sites show): every number in the same money, next to
// something that says whether it is much or little, and every label with its meaning behind a tap.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TAGS_AT, tagOf } from "../lib/hub/subnetTags.ts";
import { NOTES } from "../lib/hub/labelNotes.ts";
import { LOW_VOLUME_USD, lowVolume, rangeOf, sidesOf, timesText, timesUsual, usualDay, usualWords } from "../lib/hub/marketDay.ts";
import { dollarCols, inDollars, liveHour } from "../lib/hub/live.ts";
import { upDown } from "../lib/hub/subnetView.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const A = "app/(swarm)/swarm/";
const DAY = 86_400_000;

test("what a subnet does: two or three plain words, and none once the number changes hands", () => {
  const all = Array.from({ length: 200 }, (_, n) => [n, tagOf(n, 1)]).filter(([, t]) => t);
  assert.ok(all.length >= 130, String(all.length));
  for (const [n, tag] of all) {
    assert.ok(tag.length <= 18 && tag.split(" ").length <= 3, `SN${n}: ${tag}`);
    assert.doesNotMatch(tag, /[\u2013\u2014]|\bbuy\b|best|leading/i, tag);
  }
  assert.equal(tagOf(51, 1), "GPU rental");
  assert.equal(tagOf(51, TAGS_AT + 1), undefined);
});

test("every note behind a label is a sentence or two, with no dash and no promise", () => {
  for (const [k, t] of Object.entries(NOTES)) assert.ok(t.length <= 200 && /[.]$/.test(t) && !/[\u2013\u2014]|n\/a|guarantee|undervalued/i.test(t), `${k}: ${t}`);
  // the label is a button a finger can hit, its meaning opens with the browser's own popover, and nothing is loaded for it
  const term = read(`${A}subnets/_components/Term.tsx`);
  assert.match(term, /popover/);
  assert.doesNotMatch(term, /fetch\(/);
  assert.doesNotMatch(read(`${A}subnets/_components/SubnetFacts.tsx`) + read(`${A}subnets/_components/Compare.tsx`), /What these mean/);
});

test("a day's volume next to a normal day's: the middle of the last full days, nothing from under a week of them", () => {
  const now = 1_798_500_000_000;
  const start = Math.floor(now / DAY) * DAY;
  // [time, price, everything traded so far]
  const days = (vols) => {
    let sum = 0;
    return vols.flatMap((v, i) => [6, 12, 18, 23].map((h) => [start - (vols.length - i) * DAY + h * 3_600_000, 1, (sum += v / 4)]));
  };
  assert.equal(usualDay(days([100, 100, 100]), now), null);
  const usual = usualDay(days([100, 110, 90, 100, 105, 95, 100, 9000]), now);
  assert.ok(usual >= 90 && usual <= 110, `one wild day does not move it: ${usual}`);
  assert.deepEqual([timesUsual(530, 100), timesUsual(null, 100), timesUsual(5, null), timesUsual(5, 0)], [5.3, null, null, null]);
  assert.deepEqual([0.3, 0.9, 1.2, 5.3, 12.4].map(usualWords), ["0.3x a normal day", "A normal day", "A normal day", "5.3x a normal day", "12x a normal day"]);
  assert.equal(timesText(2), "2x");
  assert.deepEqual([lowVolume(100, 200), lowVolume(LOW_VOLUME_USD / 200, 200), lowVolume(null, 200), lowVolume(100, null)], [true, false, null, null]);
});

test("bought and sold: people's trades only, and nothing where they do not add up", () => {
  assert.deepEqual(sidesOf(1000, 100, 200), { bought: 450, sold: 350 });
  for (const bad of [[null, 1, 1], [1000, null, 1], [1000, 1, null], [1000, 0, 600], [1000, 900, 200]]) assert.equal(sidesOf(...bad), null, String(bad));
});

test("the 90-day range: today's price is inside it, and how far under the high it is", () => {
  const c = (h, l) => [0, l, h, l, h, null];
  const r = rangeOf([c(30, 12), c(24, 14)], 21);
  assert.deepEqual([r.low, r.high, r.at], [12, 30, 0.5]);
  assert.ok(Math.abs(r.under - 0.3) < 1e-9);
  assert.equal(rangeOf([c(30, 12)], 33).high, 33);
  assert.equal(rangeOf([c(30, 12)], 9).at, 0);
  for (const bad of [[null, 1], [[], 1], [[c(2, 1)], null], [[c(1, 1)], 1]]) assert.equal(rangeOf(...bad), null);
});

test("in dollars a change is the subnet's own times TAO's, and one that cannot be measured stays in TAO", () => {
  const then = { h1: 200, h4: 200, d1: 220, w1: 180, m1: null, hour: [] };
  assert.deepEqual(dollarCols(then), ["h1", "h4", "d1", "w1"]);
  assert.deepEqual(dollarCols({ ...then, hour: [199, null] }), ["h4", "d1", "w1"]);
  assert.deepEqual(dollarCols(null), []);
  const item = { netuid: 5, priceTao: 1, h1: 0, h4: "new", d1: 0.1, w1: null, m1: 0.5 };
  const [x] = inDollars([item], 200, then);
  // up 10% in TAO while TAO fell from 220 to 200: flat in dollars
  assert.ok(Math.abs(x.d1) < 1e-12 && x.h1 === 0);
  assert.deepEqual([x.h4, x.w1, x.m1, x.priceTao], ["new", null, 0.5, 1]);
  // as the hour moves on its change is measured from a later price
  assert.ok(Math.abs(inDollars([{ ...item, h1: 0 }], 200, { ...then, hour: [100, 160] }, 1)[0].h1 - 0.25) < 1e-12);
  assert.equal(inDollars([item], 200, null)[0], item);
  assert.equal(liveHour(10, null, {}), -1);
  assert.equal(liveHour(10, { block: 10, t: 0, prices: new Map(), list: [] }, {}), -1);
});

test("subnets up and down: counted once, in the money on screen, and at the top of the list", () => {
  const x = (usd, tao) => ({ usd: { sp: [[0, 0, usd]] }, tao: { sp: [[0, 0, tao]] } });
  const list = [x(-0.02, 0.01), x(-0.01, 0.02), x(0.03, 0.06), x(0, -0.1), { usd: { sp: [] }, tao: { sp: [] } }];
  assert.deepEqual([upDown(list, "usd"), upDown(list, "tao")], [{ up: 1, down: 2 }, { up: 3, down: 1 }]);
});

test("the names on the hub are the subnet pages' own", () => {
  assert.match(read("lib/hub/sources.ts"), /r\.name = storyOf\(r\.netuid, r\.registeredAt\)\?\.name \?\? r\.name;/);
});
