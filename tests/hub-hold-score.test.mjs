// Trade or hold (Dec 28, 2026): the score, the revenue table it reads, and the scoreboard. HUB-NOTES.md "Trade or hold".
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { levelOf, paidOf, HOLD_FROM, MIXED_FROM, SCORE_PARTS, VERDICTS, scoreOf } from "../lib/hub/holdScore.ts";
import { liquidityOf, poolTone, poolWords } from "../lib/hub/poolLiquidity.ts";
import { parseRevenue } from "../lib/hub/revenue.ts";
import { dollars, factsOf } from "../lib/hub/subnetFacts.ts";
import { gammaPace } from "../lib/hub/gamma.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const close = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);

// subnet 51 on Dec 28, 2026
const ROW = { netuid: 51, started: true, priceTao: 0.124511593, marketCapTao: 838_388, poolTao: 197_053, alphaInTao: 1_582_613, feeRate: 33, registeredAt: 3_966_206, protectedDaysLeft: null, deregRank: 116, thinPool: false };
const RAW = { n: 51, reg: 3_966_206, perDay: 7_200, team: [577_331, 522_349, 0], whale: 321_822, emitted: 551.37, tax: -Math.log(0.82) / 365, gamma: 3_017_000, used: 3_038_000 };
const MONEY = { n: 51, reg: 3_966_206, company: 41_947_200, year: 14_206_225, total: 6_807_552 };
const IN = { row: ROW, raw: RAW, money: MONEY, change: -0.18, flow7d: 22_145, quiet: 13, code: 0, line: 116, taoUsd: 180.9 };
const at = (key) => SCORE_PARTS.findIndex((p) => p.key === key);
const part = (s, key) => s.parts[at(key)];

test("the score: out of 100, each part from its own reading, the best held first", () => {
  const hundred = SCORE_PARTS.filter((p) => p.off === undefined);
  assert.equal(hundred.reduce((a, p) => a + p.max, 0), 100);
  const s = scoreOf(IN);
  close(s.inflation, (7_200 * 365 * ROW.priceTao) / ROW.marketCapTao, 1e-9);
  close(s.cover, 14_206_225 / (7_200 * 365 * ROW.priceTao * 180.9), 1e-9);
  assert.deepEqual(s.parts.map((p) => p.w.map((x) => (typeof x === "string" ? x : Math.round(x.tao))).join("")), ["$14.2M", "-18%", "39%", "90%", "-31%", "+10", "+5", "+22145", "+75%", "Lowest"]);
  assert.deepEqual(s.parts.map((p) => p.tone), ["good", "mid", "mid", "good", "risk", "good", "good", "good", "good", "good"]);
  assert.equal(s.verdict, "hold");
  close(s.score, hundred.reduce((a, p) => a + p.max * part(s, p.key).got, 0) + 15, 0.51);
  // the same subnet with nothing coming in, everything loose and money leaving is one to trade
  const low = scoreOf({ ...IN, money: null, raw: { ...RAW, team: [577_331, 0, 0], gamma: 0, used: 0 }, change: -0.6, flow7d: -22_000 });
  assert.ok(low.score < MIXED_FROM && low.verdict === "trade", String(low.score));
  assert.deepEqual([part(low, "revenue").w, part(low, "revenue").got, part(low, "revenue").tone], [["None"], 0, "risk"]);
});

test("each reading moves the score the right way, and only its own part", () => {
  const base = scoreOf(IN);
  const worse = {
    revenue: { money: { ...MONEY, year: 1_000_000 } },
    price: { change: -0.3 },
    inflation: { raw: { ...RAW, perDay: 7_200 }, row: { ...ROW, marketCapTao: 400_000 } },
    team: { raw: { ...RAW, team: [577_331, 100_000, 0] } },
    holders: { raw: { ...RAW, whale: 400_000 } },
    posts: { quiet: 25 },
    code: { code: 12 },
    flow: { flow7d: -5_000 },
    pool: { raw: { ...RAW, emitted: 40 } },
    removal: { row: { ...ROW, deregRank: 20 } },
  };
  for (const [key, change] of Object.entries(worse)) {
    const s = scoreOf({ ...IN, ...change });
    assert.ok(part(s, key).got < part(base, key).got && s.score <= base.score, key);
  }
});

test("a team that posts gets points on top, one silent for a month loses some (Jesus, Dec 30, 2026)", () => {
  const of = (quiet, more = {}) => scoreOf({ ...IN, ...more, quiet });
  const plain = of(null).score;
  assert.deepEqual([0, 13, 14, 29, 30, 59, 60, 200].map((d) => of(d).score - plain), [10, 10, 0, 0, -10, -10, -20, -20]);
  assert.deepEqual([0, 14, 30, 60].map((d) => part(of(d), "posts").w), [["+10"], ["0"], ["-10"], ["-20"]]);
  // and people talking in its Discord channel, on top of either
  assert.deepEqual([[1, 30], [1, 2], [47, 30]].map(([d, people]) => of(d, { people }).score - plain), [15, 10, -5]);
  assert.deepEqual([SCORE_PARTS[at("posts")].max, part(of(1, { people: 30 }), "posts").w], [15, ["+15"]]);
  // never over 100 and never under 0
  const best = { money: { ...MONEY, year: 90_000_000, total: 90_000_000 }, raw: { ...RAW, perDay: 10, whale: 0, team: [577_331, 577_331, 0] }, change: 1, flow7d: 90_000 };
  assert.deepEqual([of(null, best).score, of(1, best).score], [100, 100]);
  const worst = { money: null, change: -0.9, flow7d: -90_000, raw: { ...RAW, perDay: 90_000, gamma: 0, used: 0, whale: 9e6, team: [9e6, 0, 0], emitted: 0 }, row: { ...ROW, deregRank: 1 } };
  assert.equal(of(99, worst).score, 0);
});

test("a team that ships code gets points on top; an old date takes nothing off (Jesus, Dec 30, 2026)", () => {
  const of = (code) => scoreOf({ ...IN, code });
  const plain = of(null).score;
  assert.deepEqual([0, 6, 7, 29, 30, 218].map((d) => of(d).score - plain), [5, 5, 2, 2, 0, 0]);
  assert.deepEqual([0, 12, 218, null].map((d) => part(of(d), "code")).map((p) => [p.w[0], p.tone, p.x]), [["+5", "good", 0], ["+2", "good", 12], ["0", undefined, 218], ["Not known", undefined, null]]);
});

test("a week's flows and the pool tax count for little, nothing for more than a third (Jesus, Dec 30, 2026)", () => {
  const max = Object.fromEntries(SCORE_PARTS.map((p) => [p.key, p.max]));
  assert.deepEqual([max.flow, max.pool], [2, 2]);
  assert.ok(Math.max(...Object.values(max)) === max.revenue && max.revenue <= 33);
});

test("a pool gains or loses: what emissions put in it against what the pool tax burns, a year from now", () => {
  const tax = -Math.log(0.82) / 365;
  const none = liquidityOf(10_000, 0, tax);
  close(none.year, -0.18, 1e-9);
  close(none.rate, 0.18, 1e-9);
  assert.equal(poolWords(none.year), "-18%", "no emissions: the tax alone");
  close(liquidityOf(10_000, 10_000 * tax, tax).year, 0, 1e-9);
  close(liquidityOf(10_000, 10, 0).year, 0.365, 1e-9);
  // the year is the chain's own arithmetic run a day at a time
  let pool = 197_053;
  for (let i = 0; i < 365; i++) pool = pool * Math.exp(-tax) + 551.37;
  close(liquidityOf(197_053, 551.37, tax).year, pool / 197_053 - 1, 0.001);
  const tones = [1, 0.99, 0.5, 0.49, 0].map((x) => poolTone(liquidityOf(10_000, 10_000 * tax * x, tax)));
  assert.deepEqual(tones, ["good", "mid", "mid", "risk", "risk"]);
  assert.deepEqual([12, 0.004, -0.004, 0.516, -0.0951].map(poolWords), ["1,000%+", "0%", "0%", "+52%", "-10%"]);
  for (const bad of [[0, 1, tax], [null, 1, tax], [5, 1, null], [5, NaN, tax], [5, -1, tax]]) assert.equal(liquidityOf(...bad), null);
  assert.deepEqual([part(scoreOf({ ...IN, raw: { ...RAW, emitted: 0 } }), "pool").got, part(scoreOf({ ...IN, raw: { ...RAW, tax: null } }), "pool").w], [0, ["Not known"]]);
});

test("locked tokens that are unlocking count half, and can't be better than okay", () => {
  const all = part(scoreOf(IN), "team");
  const fading = part(scoreOf({ ...IN, raw: { ...RAW, team: [577_331, 522_349, 522_349] } }), "team");
  assert.deepEqual([all.w, fading.w], [["90%"], ["90%"]], "the part that is locked now is the same");
  assert.deepEqual([all.tone, fading.tone], ["good", "mid"]);
  assert.ok(fading.got < all.got && fading.got >= 522_349 / 2 / 577_331, String(fading.got));
});

test("an ugly chart is never a hold, whatever else is good about it", () => {
  const best = { ...IN, money: { ...MONEY, year: 40_000_000 }, raw: { ...RAW, whale: 1_000 } };
  assert.equal(scoreOf(best).verdict, "hold");
  const ugly = scoreOf({ ...best, change: -0.4 });
  assert.ok(ugly.score >= HOLD_FROM, String(ugly.score));
  assert.deepEqual([ugly.verdict, ugly.why], ["mixed", "Weak chart"]);
  assert.deepEqual([scoreOf({ ...best, change: null }).verdict, scoreOf({ ...best, change: null }).why], ["mixed", "Too new"]);
  assert.deepEqual([-0.05, -0.18, -0.4, -0.5].map((change) => part(scoreOf({ ...IN, change }), "price").tone), ["good", "mid", "risk", "risk"]);
  assert.equal(part(scoreOf({ ...IN, change: -0.5 }), "price").got, 0);
  assert.equal(part(scoreOf({ ...IN, change: 2 }), "price").got, 1);
});

test("revenue that only began last month counts half; a number that changed hands earns nothing of the old one's", () => {
  const month = (MONEY.year * 30) / 365;
  const fresh = scoreOf({ ...IN, money: { ...MONEY, total: month } });
  close(part(fresh, "revenue").got, part(scoreOf(IN), "revenue").got / 2, 1e-9);
  assert.equal(fresh.fresh, true);
  assert.equal(scoreOf({ ...IN, money: { ...MONEY, reg: 1 } }).revenue, 0);
  assert.equal(scoreOf({ ...IN, raw: { ...RAW, reg: 1 } }), null);
});

test("no score is made up: a missing reading leaves its points out, and without the chain or a price there is none", () => {
  const s = scoreOf({ ...IN, flow7d: null, raw: { ...RAW, whale: null } });
  assert.deepEqual([part(s, "flow").w, part(s, "holders").w, part(s, "flow").tone], [["Not known"], ["Not known"], undefined]);
  const known = SCORE_PARTS.filter((p) => p.off === undefined && p.key !== "flow" && p.key !== "holders");
  close(s.score, (known.reduce((a, p) => a + p.max * part(s, p.key).got, 0) / known.reduce((a, p) => a + p.max, 0)) * 100 + 15, 0.51);
  for (const none of [{ raw: null }, { taoUsd: null }, { row: { ...ROW, started: false } }, { row: { ...ROW, priceTao: null } }]) assert.equal(scoreOf({ ...IN, ...none }), null);
});

test("a market too small to leave, or one of the next five out, is high risk whatever it scores", () => {
  assert.deepEqual([scoreOf({ ...IN, row: { ...ROW, thinPool: true } }).verdict, scoreOf({ ...IN, row: { ...ROW, thinPool: true } }).why], ["high", "Thin market"]);
  assert.equal(scoreOf({ ...IN, row: { ...ROW, deregRank: 5 } }).why, "Could be removed");
  assert.equal(scoreOf({ ...IN, row: { ...ROW, deregRank: 6 } }).why, null);
  assert.equal(scoreOf({ ...IN, row: { ...ROW, deregRank: null, protectedDaysLeft: 40 } }).why, null);
  assert.ok(HOLD_FROM > MIXED_FROM);
});

test("a subnet's own page says the same revenue and inflation as its score", () => {
  const raw = { at: 0, held: 2_969_694, network: 682_200, perBlock: 1, split: { team: 0.09, stakers: 0.31, miners: 0.6 }, team: { total: 577_331, locked: 522_349, fades: 0 }, wallets: [], half: 90, auto: false, whale: 321_822, miners: { paid: 60, top: 0.9, burned: 0 } };
  const s = scoreOf(IN);
  const facts = factsOf({ raw, holders: null, pool: null, price: ROW.priceTao, cap: ROW.marketCapTao, flow1d: null, flow7d: null, ahead: 115, protectedDays: null, line: 116, shared: null, score: s });
  const [rev, inf] = facts;
  assert.deepEqual([rev.label, rev.value, rev.tone, inf.label, inf.value, inf.tone], ["Revenue a year", ["$14.2M"], "good", "Inflation a year", ["39%"], "mid"]);
  assert.deepEqual([rev.sub, inf.sub], [["Buybacks $11.2M, gamma $3.0M"], ["24% covered by revenue"]]);
  assert.match(rev.note.join(""), /The company says it earns \$41\.9M a year\./);
  const pool = facts.find((f) => f.key === "pool");
  assert.deepEqual([pool.label, pool.value, pool.tone, pool.sub.map((x) => (x.tao ? Math.round(x.tao) : x)).join("")], ["Pool liquidity a year", ["+75%"], "good", "+551 emissions, -107 tax a day"]);
  assert.match(pool.note.join(""), /burns 18% of every pool a year/);
  assert.ok(!facts.some((f) => f.key === "new"), "the inflation tile takes the place of the new tokens one");
  assert.deepEqual([310, 1_000, 640_000, 999_400, 14_206_225, 2.5e9].map(dollars), ["$310", "$1K", "$640K", "$999K", "$14.2M", "$2.5B"]);
});

const page = (rows, through = "Dec 26") => {
  const s = JSON.stringify({ model: { rows } });
  const half = Math.floor(s.length / 2);
  return `<p>Data through<!-- --> <span>${through}</span></p>${[s.slice(0, half), s.slice(half)].map((x) => `<script>self.__next_f.push([1,${JSON.stringify(x)}])</script>`).join("")}`;
};
const rows = Array.from({ length: 24 }, (_, i) => ({ slug: `s${i}`, name: `S "${i}"]}`, netuid: i + 1, logo: i ? `/subnet-logos/sn${i + 1}-${1000 + i}.png?v=1` : null, company: i % 2 ? { v: 100 * i, text: "$" } : { v: null, text: "Not reported" }, last30: { v: 10 * i, text: "$" }, total: i % 3 ? { v: 5 * i, text: "$" } : { text: "-" } }));

test("the revenue table is read whole or not at all", () => {
  const book = parseRevenue(page(rows));
  assert.equal(book.through, "Dec 26");
  assert.deepEqual(book.rows[1], { n: 2, reg: 1001, company: 100, year: 10, total: 5 });
  assert.deepEqual([book.rows[0].reg, book.rows[0].company, book.rows[0].total], [null, null, null]);
  assert.throws(() => parseRevenue("<html></html>"), /no table/);
  assert.throws(() => parseRevenue(page(rows.slice(0, 5))), /5 rows/);
  assert.throws(() => parseRevenue(page([...rows, rows[0]])), /25 rows/);
  assert.throws(() => parseRevenue(page(rows, "soon")), /no date/);
  assert.throws(() => parseRevenue(page(rows.map((r) => ({ ...r, last30: { v: -1 } })))), /not an amount/);
  assert.throws(() => parseRevenue(page(rows.map((r) => ({ ...r, netuid: "1" })))), /not a subnet number/);
  assert.throws(() => parseRevenue(page(rows.map((r) => ({ ...r, last30: { v: 0 } })))), /nobody earns/);
  const seed = JSON.parse(read("lib/hub/revenueSeed.json"));
  assert.ok(seed.rows.length >= 20 && seed.rows.every((r) => Number.isInteger(r.n) && r.year >= 0));
});

test("gamma bought in 30 days and gamma used in them, as a yearly pace", () => {
  const DAY = 86_400_000;
  const days = [0, 1, 2].map((d) => ({ date: "", block: 0, ts: d * DAY, rows: [[51, 1000 * d, 0, 0], [7, 9000, 0, 0], [3, 0, 5000, 1]] }));
  const pace = gammaPace(days, { ts: 31 * DAY, rows: [[51, 30_000, 1000, 1], [7, 500, 0, 0], [9, 30_000, 0, 0], [3, 2000, 8000, 1]] });
  close(pace.get(51).bought, 30 * (365 / 30), 1e-9);
  close(pace.get(51).used, 1 * (365 / 30), 1e-9);
  close(pace.get(9).bought, 30 * (365 / 30), 1e-9);
  assert.equal(pace.get(9).used, 0);
  close(pace.get(7).bought, 0.5 * (365 / 30), 1e-9);
  close(pace.get(3).bought, 5 * (365 / 30), 1e-9);
  close(pace.get(3).used, 3 * (365 / 30), 1e-9);
  assert.equal(gammaPace(days, { ts: 3 * DAY, rows: [] }).size, 0);
});

test("prepaid credit nobody has used is no revenue (Layer 1's $1M a year, Dec 30, 2026)", () => {
  // Layer 1: two wallets bought $82K of gamma, none was used, and there was no buyback
  const layer1 = paidOf(1_022_799.96, 975_849, 0);
  assert.deepEqual([layer1.revenue, layer1.gamma, layer1.idle], [0, 0, 1_022_799.96]);
  // Targon: more used than bought, so all of it stands; Engy: a crumb is left
  assert.equal(paidOf(14_148_537, 3_059_748, 3_080_919).revenue, 14_148_537);
  assert.ok(paidOf(1_562_975, 1_451_250, 1_443_436).revenue > 1_550_000);
  // buybacks count whatever the gamma does
  assert.equal(paidOf(531_663, 44_296, 0).revenue, 531_663 - 44_296);
  assert.deepEqual(paidOf(1000, 0, 0), { revenue: 1000, gamma: 0, idle: 0 });
  assert.deepEqual(paidOf(0, 0, 0), { revenue: 0, gamma: 0, idle: 0 });
  const s = scoreOf({ ...IN, money: { n: 51, reg: null, company: null, year: 1_000_000, total: 82_000 }, raw: { ...RAW, gamma: 1_000_000, used: 0 } });
  assert.deepEqual([s.revenue, s.idle, s.parts[0].w[0], s.parts[0].tone, s.parts[0].got], [0, 1_000_000, "None", "risk", 0]);
});

test("a reading's bar: longer is always better, and its length never disagrees with its colour", () => {
  const at = (tone) => [0, 0.2, 0.5, 0.75, 1, null].map((got) => levelOf(tone, got));
  assert.deepEqual(at("good"), [4, 4, 4, 5, 5, 5]);
  assert.deepEqual(at("mid"), [2, 2, 3, 3, 3, 3]);
  assert.deepEqual(at("risk"), [1, 1, 1, 1, 1, 1]);
  assert.equal(levelOf(undefined, 0.5), null, "no colour, no bar");
});

test("the scoreboard: every reading in its colour with its words, the method printed from the rules, no advice", () => {
  // a member's page since Dec 28, 2026, and the Score view of the one table since Dec 30: the view, and the page that shows it
  const src = read("app/(swarm)/swarm/subnets/_views/SubnetsView.tsx");
  const page = read("app/(swarm)/swarm/m/[pass]/subnets/scores/page.tsx");
  assert.match(page, /<SubnetsView links=\{[^}]*(?:\}|\)\}) first="score" \/>/);
  // the numbers come after the page (sources-desk.ts), so the page itself is made once a day
  assert.match(page, /export const revalidate = 86400;/);
  assert.match(src, /SCORE_PARTS\.map/);
  assert.match(src, /<SiteFoot links=\{links\}>\s+Revenue from <a href=\{REVENUE_URL\}/);
  const board = read("app/(swarm)/swarm/subnets/_components/NetTable.tsx");
  assert.match(board, /<Meter tone=\{cell\.tone\} level=\{cell\.level\} \/>/);
  assert.match(board, /aria-pressed=\{on\}/);
  // the best on top, none of them high risk (netTable.ts, tests/hub-nets.test.mjs), and among the compared each column's winner checked
  assert.match(board, /data-won=\{won \|\| undefined\}>\{won \? <Ahead \/> : null\}/);
  assert.match(board, /aria-pressed=\{mine\}/);
  const words = [...SCORE_PARTS.flatMap((p) => [p.label, p.rule]), ...Object.values(VERDICTS)].join(" ");
  assert.doesNotMatch(words, /[\u2013\u2014]|guarantee|undervalued|\bn\/a\b|will (rise|grow|go up)/i);
  for (const p of SCORE_PARTS) assert.ok(p.label.split(" ").length <= 5, p.label);
});

test("every score comes in without a wait: a first few rows, more as one scrolls, one row redrawn by a pick, far rows laid out later", () => {
  const board = read("app/(swarm)/swarm/subnets/_components/NetTable.tsx");
  assert.match(board, /const Row = memo\(function Row\(/);
  assert.match(board, /const STEP = 40;/);
  assert.match(board, /list\.slice\(0, rows\)\.map/);
  assert.match(board, /new IntersectionObserver\(.*setN\(\(was\) => was \+ STEP\)/);
  assert.match(board, /const pick = useCallback\(/);
  assert.match(board, /const toggle = useCallback\(/);
  const css = read("app/(swarm)/swarm/subnets/_components/nets.css");
  assert.match(css, /\.nb-r \{ [^}]*content-visibility: auto; contain-intrinsic-height: auto 52px; \}/);
  // Compare stands over the phone's tab bar, not behind it
  assert.match(read("app/(swarm)/swarm/subnets/_components/subnets.css"), /\.sb-bar \{ position: sticky; bottom: calc\(var\(--tabbar, 0px\) \+ 16px\);/);
});
