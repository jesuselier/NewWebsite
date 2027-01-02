// The Venice page (joinswarm.ai/venice, Dec 28, 2026): what it asks a Base node and how it reads the answer, the numbers
// derived from it, the committed days, and what the page says and never says.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { datesBetween, midnightOf, utcDate } from "../lib/hub/burns.ts";
import * as A from "../lib/hub/charts/veniceShader.ts";
import { FIRE_LEVELS } from "../lib/hub/charts/fireGovernor.ts";
import * as V from "../lib/hub/venice.ts";
import { CREDITS_SINCE, CREDIT_USD, PAID_DAYS, PLANS_SINCE, joinPaid, pace, paidDays } from "../lib/hub/venicePaid.ts";
import { seedBurns, seedCandles, seedDays, seedPaid } from "../lib/hub/veniceSeed.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const PAGE = "app/(swarm)/swarm/venice/";
const COMP = `${PAGE}_components/`;
const DAY = 86_400_000;
const near = (a, b, e, what) => assert.ok(Math.abs(a - b) <= e, `${what ?? ""} ${a} against ${b}`);

test("a node's numbers: 18 decimals to a millionth, counts whole, anything else refused", () => {
  // the zero address's VVV and VVV ever made at block 76,466,289 (Dec 28, 2026), as Base's node gave them
  near(V.units(`0x${(34_041_779_970_000n * 10n ** 12n).toString(16)}`), 34_041_779.97, 1e-6);
  assert.equal(V.count("0x48ed8f1"), 76_470_513);
  for (const bad of [null, undefined, 5, "", "0x", "12", "0xzz"]) assert.throws(() => V.units(bad), String(bad));
  assert.throws(() => V.count("0x"));
});

test("the questions: the zero address's balance, the staking contract's, burns by anyone or by the monthly wallet", () => {
  assert.deepEqual(V.zeroCall(16), ["eth_call", [{ to: V.VVV, data: `0x70a08231${"0".repeat(64)}` }, "0x10"]]);
  assert.match(V.stakedCall("latest")[1][0].data, /^0x70a082310{24}321b7ff75154472b18edb199033ff4d116f340ff$/);
  const [, [f]] = V.burnsCall(100, 200, V.MONTHLY);
  assert.deepEqual([f.fromBlock, f.toBlock, f.topics.length], ["0x64", "0xc8", 3]);
  assert.match(f.topics[1], /^0x0{24}35fb3b67c57849bf57eb24b061eef0b5e560dc57$/);
  assert.equal(V.burnsCall(100, "latest")[1][0].topics[1], null);
});

const log = (n, vvv, from, over = {}) => ({ removed: false, transactionHash: `0x${String(n).padStart(64, "0")}`, blockNumber: V.hex(1000 + n), blockTimestamp: V.hex(1_800_000_000 + n), data: `0x${(BigInt(vvv * 1e6) * 10n ** 12n).toString(16)}`, topics: ["0x", `0x${from.slice(2).padStart(64, "0")}`, "0x"], ...over });

test("burns from a node's logs: oldest first, the month's told apart, what is not one left out", () => {
  const pool = "0x01784ef301d79e4b2df3a21ad9a536d4cf09a5ce";
  const got = V.burnsOf([log(3, 0.142, pool), log(1, 22127, V.MONTHLY), log(2, 1, pool, { removed: true }), log(4, 1, pool, { transactionHash: "0x12" }), null, 5]);
  assert.deepEqual(got.map((b) => [b.block, b.vvv, b.month]), [[1001, 22127, true], [1003, 0.142, false]]);
  assert.equal(got[0].ts, 1_800_000_001_000);
  assert.deepEqual(V.burnsOf(null), []);
});

test("a batch is whole or it throws; answers come back in the order asked", async (t) => {
  const real = globalThis.fetch;
  t.after(() => (globalThis.fetch = real));
  globalThis.fetch = async (_, o) => ({ ok: true, json: async () => JSON.parse(o.body).map((x) => ({ id: x.id, result: `r${x.id}` })).reverse() });
  assert.deepEqual(await V.ask("https://x.example", [["a", []], ["b", []]]), ["r0", "r1"]);
  globalThis.fetch = async () => ({ ok: true, json: async () => [{ id: 0, result: "0x1" }, { id: 1, error: { message: "slow down" } }] });
  await assert.rejects(V.ask("https://x.example", [["a", []], ["b", []]]), /slow down/);
  globalThis.fetch = async () => ({ ok: false, status: 429 });
  await assert.rejects(V.ask("https://x.example", [["a", []]]), /429/);
});

test("a day's first block is found by the clock, however fast blocks came", async (t) => {
  const real = globalThis.fetch;
  t.after(() => (globalThis.fetch = real));
  const start = midnightOf("2026-12-27") - 5_000;
  const BASE = 70_000_000;
  let asked = 0;
  // 0.2 s a block, then 0.25 s from half the day on
  const tsOf = (b) => { const n = b - BASE; return start + (n < 216_000 ? n * 200 : 216_000 * 200 + (n - 216_000) * 250); };
  globalThis.fetch = async (_, o) => ({ ok: true, json: async () => JSON.parse(o.body).map((x) => { asked++; const b = parseInt(x.params[0], 16); return { id: x.id, result: { number: x.params[0], timestamp: V.hex(Math.floor(tsOf(b) / 1000)) } }; }) });
  const h = await V.firstBlock("2026-12-28", { block: BASE, ts: start });
  near(h.ts, midnightOf("2026-12-28"), 1000);
  assert.ok(asked <= 6, `${asked} looks`);
});

test("the committed days: every UTC day from Dec 8, 2025, nothing going back, a block near each midnight", () => {
  const days = seedDays();
  assert.equal(days[0].d, V.VENICE_SINCE);
  assert.deepEqual(days.map((x) => x.d), datesBetween(days[0].d, days.at(-1).d));
  assert.ok(days.length >= 386);
  near(days[0].zero, V.BEFORE, 1e-3, "the count starts after the burn of Mar 12, 2025");
  days.forEach((x, i) => {
    assert.ok(Math.abs(x.ts - midnightOf(x.d)) <= 2000, x.d);
    if (!i) return;
    const a = days[i - 1];
    assert.ok(x.block > a.block && x.zero >= a.zero && x.supply > a.supply && x.sales >= a.sales, x.d);
  });
  const candles = seedCandles();
  candles.forEach((c, i) => {
    assert.equal(c[0], candles[0][0] + i * DAY);
    assert.ok(c[3] > 0 && c[3] <= Math.min(c[1], c[4]) && c[2] >= Math.max(c[1], c[4]), utcDate(c[0]));
  });
});

test("the monthly burns: one a month since December 2025, and each is in its day's total", () => {
  const burns = seedBurns();
  assert.ok(burns.length >= 13);
  assert.deepEqual(burns.slice(0, 13).map((b) => utcDate(b.ts).slice(0, 7)), ["2025-12", ...Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`)]);
  assert.equal(new Set(burns.map((b) => b.tx)).size, burns.length);
  const days = seedDays();
  for (const b of burns) {
    const i = days.findIndex((x) => x.d === utcDate(b.ts));
    if (i < 0 || !days[i + 1]) continue;
    assert.ok(days[i + 1].zero - days[i].zero >= b.vvv - 1e-3, days[i].d);
  }
});

const view = () => {
  const days = seedDays().filter((x) => x.d <= "2026-12-28");
  const last = days.at(-1);
  const head = { ...last, block: last.block + 200_000, ts: last.ts + DAY / 2, zero: last.zero + 600, supply: last.supply + 2740, staked: 33e6, diem: 37_766, sales: last.sales + 5000 };
  return V.veniceView(head, days, seedBurns(), seedCandles().filter((c) => c[0] <= midnightOf("2026-12-28")));
};

test("the view: its parts add up to the chain's own total, and the month's burn never sits in a day's bar", () => {
  const v = view();
  const total = v.months.reduce((s, m) => s + m.vvv, 0);
  near(total, v.head.zero - V.BEFORE, 0.01, "months");
  near(v.usd, v.months.reduce((s, m) => s + m.sales + m.big, 0), 1e-6);
  assert.equal(v.bars.length, V.BARS);
  assert.ok(v.bars.at(-1).open && !v.bars.at(-2).open);
  const dec7 = v.bars.find((b) => b.d === "2026-12-07");
  near(dec7.big, 22_127, 1);
  assert.ok(dec7.vvv < 3000, `${dec7.vvv}`);
  assert.equal(v.monthly[0].d, "2026-12-07");
  near(v.aDay, 2100, 250, "a day, the month's burn in it");
  near(v.madeADay, 5479, 40, "2 million a year");
  assert.equal(v.months.at(-1).open, true);
  // the money: about 6.8 million dollars by Dec 28, 2026
  near(v.usd, 6.78e6, 0.1e6);
});

test("a day whose monthly burn has no record of its own is still told apart by its size", () => {
  assert.deepEqual(V.splitDay(23_300, 9000, 0, 0.13), { sales: 1170, big: 22_130 });
  assert.deepEqual(V.splitDay(1200, 9000, 0, 0.13), { sales: 1200, big: 0 });
  assert.deepEqual(V.splitDay(23_300, 9000, 22_127, 0.13), { sales: 1173, big: 22_127 });
});

test("the open page's bars: today's grows, a new day is added, and a monthly burn that comes in gets its flag", () => {
  const v = view();
  const now = { zero: v.head.zero + 100, sales: v.head.sales + 700 };
  const one = V.liveBars(v, [], now, [], 40);
  assert.equal(one.length, V.BARS);
  near(one.at(-1).vvv, 700, 1e-6);
  assert.equal(one.at(-1).n, 5700);
  const mid = { ...v.mid, d: "2026-12-29", block: v.head.block + 1000, ts: midnightOf("2026-12-29"), zero: v.head.zero + 40, sales: v.head.sales + 300 };
  const burn = { block: mid.block + 5, ts: mid.ts + 60_000, vvv: 50, tx: "0x", month: true };
  const two = V.liveBars(v, [mid], now, [burn], 40);
  assert.deepEqual(two.slice(-2).map((b) => [b.d, Boolean(b.open)]), [["2026-12-28", false], ["2026-12-29", true]]);
  near(two.at(-1).vvv, 10, 1e-6);
  assert.equal(two.at(-1).big, 50);
});

test("new VVV a year: the past steps are what the chain made, to 6%, and the next three are as announced", () => {
  const days = seedDays();
  const steps = V.MINT_STEPS;
  assert.ok(steps.every((s, i) => !i || (s.d > steps[i - 1].d && s.a < steps[i - 1].a)));
  for (const [i, s] of steps.entries()) {
    const from = days.findIndex((x) => x.d >= s.d);
    const to = days.findIndex((x) => x.d >= (steps[i + 1]?.d ?? "9999"));
    if (s.d < "2025-12-08" || from < 0 || to - from < 10) continue;
    const a = days[from + 1];
    const b = days[to - 1];
    near(((b.supply - a.supply) / (b.ts - a.ts)) * 365 * DAY, s.a, s.a * 0.06, s.d);
  }
  assert.deepEqual(steps.slice(-3).map((s) => [s.d, s.a]), [["2027-01-05", 1.8e6], ["2027-02-05", 1.5e6], ["2027-03-05", 1e6]]);
});

test("tokenomics: the chain's own months since the launch, then only what Venice announced", () => {
  const v = view();
  const { months, steps } = V.tokenomics(v);
  assert.deepEqual([months[0].m, months.at(-1).m], ["2025-02", "2027-12"]);
  assert.equal(new Set(months.map((m) => m.m)).size, 35);
  // a new year adds no months nobody announced anything for (Jan 1, 2027): 2028 came up by itself
  for (const [d, end] of [["2026-12-31T23:00:00Z", "2027-12"], ["2027-01-01T01:00:00Z", "2027-12"], ["2027-12-31T23:00:00Z", "2027-12"], ["2028-01-01T01:00:00Z", "2028-12"]]) {
    assert.equal(V.tokenomics({ ...v, head: { ...v.head, ts: Date.parse(d) / (v.head.ts > 1e11 ? 1 : 1000) } }).months.at(-1).m, end, d);
  }
  // the open month has the rate of its day, not the one that starts in it (Jan 1, 2027)
  const on = (d) => V.tokenomics({ ...v, head: { ...v.head, ts: Date.parse(d) / (v.head.ts > 1e11 ? 1 : 1000) } });
  for (const [d, rate] of [["2027-01-02T12:00:00Z", 2e6], ["2027-01-05T12:00:00Z", 1.8e6]]) assert.deepEqual([on(d).months.find((m) => m.open).rate, on(d).steps[0].rate], [rate, rate], d);
  // what there was as December 2025 ended is the committed day that began January 2026
  const jan = seedDays().find((x) => x.d === "2026-01-01");
  const dec = months.find((m) => m.m === "2025-12");
  near(dec.made, jan.supply, 1, "made");
  near(dec.burned, jan.zero, 1, "burned");
  near(months.find((m) => m.m === "2025-11").made, 110_608_040, 1);
  months.reduce((x, m) => (assert.ok(m.next || (m.made > x.made && m.burned >= x.burned), m.m), m.next ? x : m));
  // the rates against the chain: new VVV in each early month is the rate's twelfth, to 4%
  for (let i = 1; i < V.EARLY.length; i++) {
    const [d, made] = V.EARLY[i];
    const [d0, made0] = V.EARLY[i - 1];
    if (["2025-09-01", "2025-11-01"].includes(d)) continue; // the rate changed in the month before
    const days = (midnightOf(d) - midnightOf(d0)) / DAY;
    near(((made - made0) / days) * 365, V.rateOn(d0), V.rateOn(d0) * 0.04, d);
  }
  // nothing about the supply ahead: burns to come are nobody's to know
  assert.ok(months.filter((m) => m.next).every((m) => m.made === 0 && m.burned === 0));
  assert.deepEqual(months.filter((m) => m.next).slice(0, 4).map((m) => m.rate), [1.8e6, 1.5e6, 1e6, 1e6]);
  assert.deepEqual(steps.map((x) => [x.d, V.pct(x.inflation)]), [["2026-12-28", "2.5%"], ["2027-01-05", "2.2%"], ["2027-02-05", "1.8%"], ["2027-03-05", "1.2%"]]);
  assert.ok(steps.every((x) => x.net < x.inflation && x.net > -0.05));
  near(steps.at(-1).net, (1e6 - v.aDay * 365) / (v.head.supply - v.head.zero), 1e-9);
});

test("AI tokens a day: Venice's own chart, day by day to Dec 27, and never called VVV", () => {
  const { from, t } = V.AI_TOKENS;
  assert.deepEqual([from, t.length, t[0], t.at(-1)], ["2026-08-26", 124, 21, 313]);
  assert.equal(new Date(midnightOf(from) + (t.length - 1) * DAY).toISOString().slice(0, 10), "2026-12-27");
  // against the picture's own marks: 1T passed at the end of October, 2T in December
  const on = (d) => t[(midnightOf(d) - midnightOf(from)) / DAY];
  assert.ok(on("2026-10-31") > 100 && on("2026-10-25") < 90 && on("2026-12-07") > 195 && on("2026-11-30") < 195);
  t.reduce((x, y) => (assert.ok(Number.isInteger(y) && Math.abs(y - x) < 40), y));
  assert.match(read(`${COMP}Panels.tsx`), /They are not VVV\./);
});

test("a month in Venice: its own numbers, short names, and the burns made counted on the chain", () => {
  for (const { m, items } of V.SAID) {
    assert.match(m, /^20\d\d-\d\d$/);
    assert.equal(items.length, 5);
    assert.ok(items.every((i) => i.k.split(" ").length <= 4 && i.v.length <= 8), m);
  }
  const src = read(`${COMP}Panels.tsx`);
  assert.match(src, /\{ v: short\(sales\), k: "Burns so far" \}/);
  assert.ok(!/1M|1 million/.test(JSON.stringify(V.SAID.map((x) => x.items.map((i) => i.k)))));
});

test("the revenue is said to be Venice's own, each number with where it was said", () => {
  assert.ok(V.REVENUE.every((r, i) => /^https:\/\//.test(r.href) && r.by && (!i || (r.d > V.REVENUE[i - 1].d && r.usd > V.REVENUE[i - 1].usd))));
  const src = read(`${COMP}Panels.tsx`);
  assert.match(src, /<span>As Venice says<\/span>/);
  assert.match(src, /REVENUE\.map\(\(r\) => \[dateText\(r\.d\), [^\]]*\{ text: r\.by, href: r\.href \}\]\)/);
});

test("plans and credits: the committed days are whole, and add up to what the chain itself counts", () => {
  const paid = seedPaid();
  assert.deepEqual(paid.map((x) => x.d), datesBetween(PLANS_SINCE, paid.at(-1).d));
  assert.ok(paid.length >= 264);
  assert.ok(paid.every((x) => x.plans > 300 && (x.d < CREDITS_SINCE ? x.credits === 0 : x.credits > 100)));
  // our own count of the same burns: how many each day's first block had against the next day's
  const days = seedDays();
  const chain = new Map(days.slice(1).map((x, i) => [days[i].d, x.sales - days[i].sales]));
  let [theirs, ours] = [0, 0];
  for (const x of paid.filter((y) => y.d >= CREDITS_SINCE && chain.has(y.d))) {
    near((x.plans + x.credits) / chain.get(x.d), 1, 0.08, x.d);
    theirs += x.plans + x.credits;
    ours += chain.get(x.d);
  }
  near(theirs / ours, 1, 0.01, "all of them");
  const last = paid.find((x) => x.d === "2026-12-31");
  assert.deepEqual([last.plans, last.credits * CREDIT_USD], [3543, 665_500]);
});

test("plans and credits: only whole UTC days are taken, and an answer that means something else never is", () => {
  const t0 = midnightOf("2026-12-28");
  const row = (i, p, c) => ({ t: t0 + i * DAY, proSubCount: p, creditsCount: c });
  // the first row is the day their 90 days start in the middle of (Jan 1, 2027: Oct 3 came in as 612 plans, not 2,348)
  const json = { buckets: [row(-1, 612, 700), row(0, 4152, 6838), row(1, 3896, 6658), row(2, 10, 20)] };
  const two = [{ d: "2026-12-28", plans: 4152, credits: 6838 }, { d: "2026-12-29", plans: 3896, credits: 6658 }];
  assert.deepEqual(paidDays(json, t0 + 2.5 * DAY), two);
  assert.equal(paidDays(json, t0 + 3 * DAY + 60_000).length, 2, "a day just over waits for their reading");
  assert.equal(paidDays(json, t0 + 3 * DAY + 900_000).length, 3);
  for (const bad of [null, {}, { buckets: [] }, { buckets: [row(0, 1, 1)] }, ...[[row(0, "9", 1)], [row(0, 1.5, 1)], [row(0, -1, 1)], [{ ...row(0, 1, 1), t: t0 + 5 }], [row(0, 1, 1), row(2, 1, 1)]].map((x) => ({ buckets: [row(-1, 1, 1), ...x] }))]) {
    assert.throws(() => paidDays(bad, t0 + 9 * DAY), JSON.stringify(bad));
  }
  const known = [{ d: "2026-12-27", plans: 3725, credits: 6175 }, { d: "2026-12-28", plans: 4150, credits: 6838 }];
  assert.deepEqual(joinPaid(known, two), [known[0], ...two]);
  assert.throws(() => joinPaid(known, [{ ...two[0], credits: 68 }]), /2026-12-28, credits: 68 where 6838 was known/);
  // one day cut in half is caught however many others are right
  const many = datesBetween("2026-10-01", "2026-12-29").map((d) => ({ d, plans: 3000, credits: 3000 }));
  assert.throws(() => joinPaid(many, many.map((x, i) => (i ? x : { ...x, plans: 612 }))), /2026-10-01, plans/);
  assert.throws(() => joinPaid(many, many.map((x) => ({ ...x, plans: 3400 }))), /plans: \d+ where/);
  assert.deepEqual(joinPaid([{ d: "2026-09-01", plans: 1, credits: 1 }], two), two, "a hole: the newer ones alone");
  assert.deepEqual([pace(Array(14).fill(0).map((_, i) => (i < 7 ? 10 : 25))), pace([...Array(7).fill(100), ...Array(7).fill(136)]), pace([...Array(7).fill(100), ...Array(7).fill(80)])].map((x) => x.change), ["up 2.5x", "up 36%", "down 20%"]);
});

test("plans and credits on the page: asked by the server alone, VeniceStats named with a link", () => {
  const src = read(`${COMP}Panels.tsx`);
  assert.match(src, /<a href=\{STATS_PAGE\} target="_blank" rel="noopener">\s*From VeniceStats/);
  assert.match(read(`${PAGE}page.tsx`), /paid plans and credits from VeniceStats\./);
  const server = read("lib/hub/sources-venice.ts");
  assert.match(server, /\["hub-venice-paid-v1"\],\s*\{ revalidate: 21600,/);
  assert.match(server, /fetch\(STATS_90, \{[^}]*\}, redirect: "error", signal:/);
  for (const f of readdirSync(new URL(COMP, root))) assert.doesNotMatch(read(`${COMP}${f}`), /STATS_90|STATS_ALL|venicestats\.com/, f);
  assert.equal(PAID_DAYS, V.BARS, "as many days as the burns by day");
});

test("the price: four ranges from the same days, the longest whole", () => {
  const c = V.veniceCharts(seedCandles());
  assert.deepEqual(Object.keys(c), ["30d", "90d", "1y", "all"]);
  assert.deepEqual([c["30d"].length, c["90d"].length], [30, 90]);
  assert.ok(c["1y"].length >= 52 && c["1y"].length <= 54 && c.all.length >= 50);
  assert.equal(c.all[0][1], seedCandles()[0][1]);
});

test("words: short amounts, the total's two parts, dates", () => {
  assert.deepEqual([1290, 22_127, 2.5e6, 81.4e6, 999_900, 0, 850].map(V.short), ["1.29K", "22.1K", "2.5M", "81.4M", "1M", "0", "850"]);
  assert.deepEqual(V.parts(501_061.424), { int: "501,061", dec: ".42", len: 10 });
  assert.deepEqual([V.monthText("2025-12"), V.dateText("2026-12-07")], ["Dec 2025", "Dec 7, 2026"]);
  assert.deepEqual(V.daysSince("2026-12-28", midnightOf("2026-12-30") + 5), ["2026-12-29", "2026-12-30"]);
});

test("the art: the burns page's governor, one level each, a red ramp with no gold, rings that end", () => {
  assert.equal(A.VENICE_LEVELS.length, FIRE_LEVELS.length);
  assert.equal(A.VENICE_RAMP.length, A.VENICE_RAMP_AT.length);
  for (const hex of A.VENICE_RAMP) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    assert.ok(r > g && g - b < 24, hex);
  }
  for (const u of A.VENICE_UNIFORMS) assert.match(A.VENICE_FS, new RegExp(`\\b${u}\\b`), u);
  assert.ok(A.veniceHeat(836, 296, 1440) >= 1.1, "tall on both sides of the words on a wide screen");
  assert.ok(A.veniceHeat(844, 480, 440) > 0.6 && A.veniceHeat(0, 0) > 0);
  // the small numbers end about 300 px over the foot of a laptop's screen: the fire starts well under them
  assert.ok(A.veniceWater(836, 1440) <= 130 && A.veniceWater(836, 440) === 176, "a lower water line on a wide screen only");
  const field = read(`${COMP}VeniceField.tsx`);
  assert.match(field, /prefers-reduced-motion/);
  assert.match(field, /webglcontextlost/);
  assert.match(read(`${COMP}../../gamma/_components/gamma.css`), /\.gh-art \{[^}]*pointer-events: none/);
});

test("the page: free, on its own address, its numbers in the server's HTML and nothing asked of our server but the price", () => {
  const page = read(`${PAGE}page.tsx`);
  assert.match(page, /export const revalidate = 21600;/);
  assert.match(page, /alternates: \{ canonical: "\/venice" \}/);
  assert.match(page, /<GammaBarTop links=\{links\} here="venice" \/>/);
  assert.match(page, /Not affiliated with Venice AI/);
  const hook = read(`${COMP}useVenice.ts`);
  assert.match(hook, /useState<Chain>\(\(\) => \(\{ on: false, block: view\.head\.block, zero: view\.head\.zero/);
  assert.equal(hook.split("fetch(").length, 2);
  assert.match(hook, /fetch\(LIVE_PATH/);
  assert.match(hook, /visibilityState === "visible"/);
  for (const f of readdirSync(new URL(COMP, root))) assert.doesNotMatch(read(`${COMP}${f}`), /sources-|veniceSeed/, `${f}: no server module in the browser`);
});

test("the page's words: short questions and answers, no dashes, no promises, nobody's holdings", async () => {
  const how = read(`${COMP}HowVenice.tsx`);
  const items = [...how.matchAll(/term: "([^"]+)",\s*text: "([^"]+)"/g)].map((m) => ({ term: m[1], text: m[2] }));
  assert.ok(items.length >= 6);
  for (const h of items) {
    assert.ok(h.term.length <= 40 && h.term.endsWith("?"), h.term);
    assert.ok(h.text.split(/(?<=\.)\s/).length <= 3, h.term);
  }
  for (const f of ["HowVenice.tsx", "Panels.tsx", "VeniceHero.tsx", "VeniceBoard.tsx", "Bars.tsx"]) {
    const text = read(`${COMP}${f}`);
    assert.doesNotMatch(text, /[\u2013\u2014]/, f);
    assert.doesNotMatch(text.replace(/\/\*[\s\S]*?\*\//g, ""), /guarantee|undervalued|will (?:rise|go up|grow)|n\/a|coming soon/i, f);
  }
  const png = readFileSync(new URL("public/brand/swarm/social/swarm-venice-og-1200x630.png", root));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
});
