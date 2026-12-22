// The gamma page (joinswarm.ai/gamma, Dec 21, 2026): the reader and decoder on real entries of Dec 21, 2026, the
// numbers derived from them, the committed days, and what the page says and never says.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Storage } from "@polkadot-api/substrate-bindings";
import * as G from "../lib/hub/gamma.ts";
import { FIRE_LEVELS } from "../lib/hub/charts/fireGovernor.ts";
import { axisSteps, dayTicks } from "../lib/hub/charts/gammaDays.ts";
import * as A from "../lib/hub/charts/gammaShader.ts";
import { GAMMA_DAY_SEED, GAMMA_TAO_SEED } from "../lib/hub/gammaDaySeed.ts";
import { datesBetween, midnightOf } from "../lib/hub/burns.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const PAGE = "app/(swarm)/swarm/gamma/";
const COMP = `${PAGE}_components/`;

// real keys and values (Dec 21, 2026), as the chain's own metadata codec decoded them
const D = G.GAMMA_MAPS.deposits;
const B = G.GAMMA_MAPS.balances;
const S = G.GAMMA_MAPS.spent;
const REAL = [
  { map: "deposits", key: `${D}0400087c72ad8208a8d617c352096b428aa5e2b41faccb9963c7e7c4610b7212fc68167c50e3ace551d03b1382c77399dc69`, value: "0x9e1927163b9b55b0efbd756782826826ed99136cf09a756532bae633ad6edc76000000000000000000", amount: 0n, netuid: 4 },
  { map: "deposits", key: `${D}040045fd948710accc0c47f3106f4561eab728f2ed1ff7054488c5d5920d55b8499d2a53dc636b45e629e27b5aa0571fdc2c`, value: "0x28f2ed1ff7054488c5d5920d55b8499d2a53dc636b45e629e27b5aa0571fdc2c00ca9a3b0000000000", amount: 1_000_000_000n, netuid: 4 },
  { map: "deposits", key: `${D}040072d85fea56569e57be65d2a225cfc7f80c15180381c3b76f69d14a5c3e33209567844aa36997a0de3d06cc4ee6ba5e4d`, value: "0x4ef970fb0d2da18af42acbd030e8c3a8ade1acac64fbaa5bc43d833bc2af11079fa938ea0000000000", amount: 3_929_581_983n, netuid: 4 },
  { map: "balances", key: `${B}16006089dc96c9691dff86189705091207e464beb44221d5fddc5faed86e412ee56a8165a6a672993e29cac394452404660a`, value: "0x4059730700000000", amount: 125_000_000n, netuid: 22 },
  { map: "spent", key: `${S}04008cd370346e2d5226ce51b313c9973f07682d726af3f89d1e77a15290e4b7821627d0507e0f123a52371179408365d75b087c72ad8208a8d617c352096b428aa5e2b41faccb9963c7e7c4610b7212fc68167c50e3ace551d03b1382c77399dc69`, value: "0x0094357700000000", amount: 2_000_000_000n, netuid: 4 },
  { map: "spent", key: `${S}04008cd370346e2d5226ce51b313c9973f07682d726af3f89d1e77a15290e4b7821627d0507e0f123a52371179408365d75b72d85fea56569e57be65d2a225cfc7f80c15180381c3b76f69d14a5c3e33209567844aa36997a0de3d06cc4ee6ba5e4d`, value: "0x00ca9a3b00000000", amount: 1_000_000_000n, netuid: 4 },
];

test("the three prefixes are the chain's own map prefixes", () => {
  const prefix = (item) => Storage("SubtensorModule")(item).enc();
  assert.equal(G.GAMMA_MAPS.deposits, prefix("GammaDeposits"));
  assert.equal(G.GAMMA_MAPS.balances, prefix("GammaBalances"));
  assert.equal(G.GAMMA_MAPS.spent, prefix("GammaSpent"));
});

test("real entries decode as the chain's codec read them; another shape throws", () => {
  for (const e of REAL) {
    const got = G.gammaEntry(e.map, e.key, e.value);
    assert.equal(got.netuid, e.netuid);
    assert.equal(got.amount, e.amount);
    assert.equal(got.hotkey === null, e.map !== "spent");
  }
  assert.throws(() => G.gammaEntry("spent", REAL[0].key, REAL[0].value), /another shape/);
  assert.throws(() => G.gammaEntry("deposits", REAL[0].key.slice(0, -2), REAL[0].value), /another shape/);
  assert.throws(() => G.gammaEntry("deposits", REAL[0].key, "0x00ca9a3b"), /another shape/);
  // a deposit with its spend cap, and one of before Nov 20 (spec 492: a second account first), which must not be misread
  const capped = "0xf8eb9b3b604f25a6faec7dc9676885c9337f33e67fc650ab4766debf702dda30824a5b25000000000100f2052a0100000000c39dd000000000a335920000000000";
  assert.equal(G.gammaEntry("deposits", REAL[0].key, capped).amount, 626_739_842n);
  const old = "0xa4fd293bba8ddda9354d902fd4ed9ff0371f2f39ffd175260db696f5619d5e1ca4fd293bba8ddda9354d902fd4ed9ff0371f2f39ffd175260db696f5619d5e1cc29b39090000000000";
  assert.throws(() => G.gammaEntry("deposits", REAL[0].key, old), /another shape/);
});

test("totals: held is deposits and balances, spent its own, a key counted once", () => {
  const t = G.gammaTotals(REAL);
  assert.deepEqual(t.rows, [[4, 4929, 3000, 2], [22, 125, 0, 0]]);
  assert.equal(t.users, 2);
  // a spend alone never moves what was bought, whatever it does to the two parts' own rounding (block 9,774,555)
  const u64 = (n) => `0x${[...Array(8)].map((_, i) => Number((n >> BigInt(8 * i)) & 255n).toString(16).padStart(2, "0")).join("")}`;
  const spentKey = REAL.find((e) => e.map === "spent").key;
  const balanceKey = `${G.GAMMA_MAPS.balances}${spentKey.slice(G.GAMMA_MAPS.spent.length, G.GAMMA_MAPS.spent.length + 4)}${"00".repeat(48)}`;
  const at = (held, spent) => G.gammaTotals([{ map: "balances", key: balanceKey, value: u64(held) }, { map: "spent", key: spentKey, value: u64(spent) }]).rows;
  for (const moved of [0n, 1n, 400_000n, 600_000n, 1_500_000n]) assert.equal(G.boughtOf(at(5_300_000n - moved, 2_500_000n + moved)), 7, `${moved}`);
});

test("readGamma: pages of keys, then the values at the same block; a key without its value throws", async () => {
  const store = new Map(REAL.map((e) => [e.key, e.value]));
  const calls = [];
  const rpc = (drop) => ({
    batch: async (list) =>
      list.map(([method, params]) => {
        calls.push(method);
        assert.equal(params.at(-1), "0xhash");
        if (method === "state_getKeysPaged") return [...store.keys()].filter((k) => k.startsWith(params[0]));
        return [{ block: "0xhash", changes: params[0].filter((k) => k !== drop).map((k) => [k, store.get(k)]) }];
      }),
  });
  assert.deepEqual(await G.readGamma(rpc(), "0xhash"), G.gammaTotals(REAL));
  assert.deepEqual(calls, ["state_getKeysPaged", "state_getKeysPaged", "state_getKeysPaged", "state_queryStorageAt"]);
  await assert.rejects(G.readGamma(rpc(REAL[1].key), "0xhash"), /no value/);
  // a full page asks for the next one, from its last key
  const many = Array.from({ length: G.GAMMA_PAGE + 1 }, (_, i) => `${B}1600${i.toString(16).padStart(96, "0")}`);
  const asked = [];
  const paged = {
    batch: async (list) =>
      list.map(([method, params]) => {
        if (method === "state_queryStorageAt") return [{ changes: params[0].map((k) => [k, "0x4059730700000000"]) }];
        if (params[0] !== B) return [];
        asked.push(params[2]);
        const from = params[2] === null ? 0 : many.indexOf(params[2]) + 1;
        return many.slice(from, from + params[1]);
      }),
  };
  assert.deepEqual((await G.readGamma(paged, "0xhash")).rows, [[22, 125 * many.length, 0, 0]]);
  assert.deepEqual(asked, [null, many[G.GAMMA_PAGE - 1]]);
  assert.deepEqual(await G.readGamma({ batch: async (l) => l.map(() => []) }, "0xhash"), { rows: [], users: 0 });
});

test("a block's time comes from its own Timestamp extrinsic", () => {
  assert.equal(G.blockTime({ block: { extrinsics: ["0x280502000bc0ac9947a101"] } }), 0x01a14799acc0);
  assert.equal(G.blockTime({ block: { extrinsics: ["0x1234", "0x280502000b2037cc65a201"] } }), 0x01a265cc3720);
  assert.equal(G.blockTime(null), null);
  assert.equal(G.blockTime({ block: { extrinsics: [] } }), null);
});

const day = (date, rows) => ({ date, block: 1, ts: midnightOf(date) + 1, rows });

test("the bars: a day is its first block to the next day's, today so far, a missing day joined, a subnet that left never negative", () => {
  const days = [day("2026-12-01", [[1, 1000, 0, 0], [2, 5000, 5000, 1]]), day("2026-12-02", [[1, 3000, 1000, 1], [2, 5000, 5000, 1]]), day("2026-12-04", [[1, 3000, 2000, 1]])];
  const head = { ts: midnightOf("2026-12-04") + 3_600_000, rows: [[1, 3000, 2500, 1], [3, 400, 0, 0]] };
  const bars = G.gammaBars(days, head);
  assert.deepEqual(bars.map((b) => [b.from, b.to, b.bought, b.spent, b.days, b.open, b.top]), [
    ["2026-12-01", "2026-12-01", 3000, 1000, 1, false, [1, 3000]],
    ["2026-12-02", "2026-12-03", 1000, 1000, 2, false, [1, 1000]],
    ["2026-12-04", "2026-12-04", 900, 500, 1, true, [1, 500]],
  ]);
  assert.equal(bars[1].label, "Dec 2 to Dec 3");
  // everything bought: the first day's readings and each day's, so SN2's 10,000 stays after it left
  assert.deepEqual(G.gammaAll(days, head), { bought: 11_000 + 4900, spent: 5000 + 2500 });
  assert.deepEqual(G.gammaAll([], head), { bought: 5900, spent: 2500 });
});

test("the table: a dollar or more, the last 7 UTC days from the sixth day back, names or the netuid", () => {
  const head = { ts: midnightOf("2026-12-21") + 5, block: 9, users: 1, rows: [[5, 9000, 1000, 1], [6, 999, 0, 0]] };
  const rows = G.gammaTable(head, [day("2026-12-15", [[5, 4000, 0, 0]])], { 5: ["Five", "ab"] });
  assert.deepEqual(rows, [{ netuid: 5, name: "Five", logoV: "ab", bought: 10_000, spent: 1000, week: 6000, users: 1 }]);
  const none = G.gammaTable(head, [day("2026-12-14", [[5, 4000, 0, 0]])], {});
  assert.equal(none[0].week, null);
  assert.equal(none[0].name, "SN5");
});

test("the figures' words", () => {
  assert.deepEqual([0, 2500, 9994, 9995, 607_745_123].map(G.gammaUsd), ["$0", "$2.50", "$9.99", "$10", "$607,745"]);
  assert.deepEqual([0, 400_000, 1_000_000, 22_134_000, 131_400_000, 1_250_000_000].map(G.gammaShort), ["$0", "$400", "$1K", "$22.1K", "$131K", "$1.3M"]);
  assert.equal(G.spentPct({ bought: 0, spent: 0 }), 0);
  assert.equal(G.spentPct({ bought: 3000, spent: 1000 }), 33.3);
});

test("the chart's scale and dates", () => {
  assert.deepEqual(axisSteps(130_849_000), { top: 150_000_000, ticks: [0, 50_000_000, 100_000_000, 150_000_000] });
  for (const m of [1, 5000, 99_000, 1_000_000, 23_456_789, 999_999_999]) {
    const { top, ticks } = axisSteps(m);
    assert.ok(top >= m * 0.999 && ticks.length >= 3 && ticks.length <= 6 && ticks.at(-1) === top, `${m}: ${ticks}`);
  }
  assert.deepEqual(dayTicks(7, 8), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(dayTicks(44, 4), [10, 21, 32, 43]);
  assert.deepEqual(dayTicks(0, 4), []);
});

test("the committed days: every UTC day once, from the first whole day of the count, each its day's first block", () => {
  const dates = GAMMA_DAY_SEED.map((d) => d.date);
  assert.deepEqual(dates, datesBetween(dates[0], dates.at(-1)), "no day missing");
  assert.ok(dates.at(-1) >= "2026-12-21");
  // the count starts the day the chain began to record spent gamma, and what is recorded never falls after it
  assert.deepEqual([G.GAMMA_SINCE, dates[0]], ["2026-11-20", "2026-11-21"]);
  assert.ok(G.boughtOf(GAMMA_DAY_SEED[0].rows) < 3_000_000, "under $3,000 on the first day");
  for (const [i, d] of GAMMA_DAY_SEED.entries()) {
    const late = d.ts - midnightOf(d.date);
    assert.ok(late >= 0 && late < 120_000, `${d.date}: ${late} ms after midnight`);
    if (i) assert.ok(d.block > GAMMA_DAY_SEED[i - 1].block);
    for (const r of d.rows) assert.ok(r.length === 4 && r.every((x) => Number.isSafeInteger(x) && x >= 0), `${d.date}: ${r}`);
  }
});

test("the total in TAO: each day at the price it began with, so a day that is over never changes and the total only grows", () => {
  const prices = { "2026-11-20": 200, "2026-12-01": 100, "2026-12-02": 50 };
  assert.deepEqual(["2026-11-01", "2026-11-20", "2026-11-30", "2026-12-01", "2026-12-09"].map((d) => G.taoPriceAt(prices, d)), [200, 200, 200, 100, 50]);
  assert.throws(() => G.taoPriceAt({}, "2026-12-01"), /no TAO price/);
  const days = [day("2026-12-01", [[1, 2_000_000, 0, 0]]), day("2026-12-02", [[1, 3_000_000, 0, 0]])];
  const at = (held, more) => G.gammaView({ ts: midnightOf("2026-12-02") + 9000, block: 7, users: 1, rows: [[1, held, 0, 0]] }, days, {}, { ...prices, ...more });
  // $2,000 before the first reading at 200, $1,000 on Dec 1 at 100, $500 on Dec 2 so far at 50
  const v = at(3_500_000);
  assert.deepEqual([v.block, v.tao, v.bars.map((b) => b.tao)], [7, 30, [10, 10]]);
  assert.ok(at(3_500_001).tao > v.tao);
  assert.equal(at(3_500_000, { "2026-12-03": 9999 }).tao, v.tao, "a later price changes nothing before it");
  // the committed prices: one for every day of the count up to the newest committed day
  assert.deepEqual(Object.keys(GAMMA_TAO_SEED), datesBetween(G.GAMMA_SINCE, GAMMA_DAY_SEED.at(-1).date));
  assert.ok(Object.values(GAMMA_TAO_SEED).every((p) => p > 20 && p < 5000));
  assert.match(read("lib/hub/sources-gamma.ts"), /\["hub-gamma-tao-v1"\],\s*\{ revalidate: false, tags: \["hub-gamma-tao"\] \}/);
});

test("the headline is set as the burns page's: block, h1, TAO, dollars and since, three numbers, the bar last", () => {
  const hero = read(`${COMP}GammaHero.tsx`);
  const jsx = hero.slice(hero.indexOf('className="gh-in"'));
  const order = ["gh-pill", "gh-h1", "gh-n", "gh-since", "gh-trio", "gh-mk", "gh-mt"].map((c) => jsx.indexOf(`className="${c}"`));
  assert.ok(order.every((x, i) => x > 0 && (!i || x > order[i - 1])), `${order}`);
  assert.doesNotMatch(jsx, /Counted from|as of/, "Jesus, Dec 22: the counted from is unnecessary, just put a since");
  assert.match(jsx, /<span>since \{dayLabel\(midnightOf\(GAMMA_SINCE\)\)\}<\/span>/);
  // its words are lit by the page's own blue: no warm white in the headline
  const css = read(`${COMP}gamma.css`);
  const part = css.slice(css.indexOf(".gh-pill {"), css.indexOf("/* ---------- the panels"));
  assert.ok(part.length > 2000);
  assert.doesNotMatch(part, /--swarm-text/);
  const live = read(`${COMP}useLiveBlock.ts`);
  assert.match(live, /visibilityState === "visible"/);
  assert.match(live, /Math\.max\(b, n\)/, "the block never counts back");
});

test("an open page's newer numbers: a whole, newer answer only; the endpoint and the browser keep one pace", () => {
  const days = [day("2026-12-20", [[1, 1000, 0, 0]]), day("2026-12-21", [[1, 2000, 0, 0]])];
  const at = (ts, held) => G.gammaView({ ts: midnightOf("2026-12-21") + ts, block: 1, users: 3, rows: [[1, held, 500, 3]] }, days, { 1: ["One", ""] }, { "2026-11-20": 200 });
  const shown = at(1000, 2000);
  assert.deepEqual([shown.bought, shown.spent, shown.users, shown.names, shown.rows.length, shown.bars.length], [2500, 500, 3, { 1: "One" }, 1, 2]);
  const sent = JSON.parse(JSON.stringify(at(2000, 9000)));
  assert.equal(G.newerView(sent, shown), sent);
  assert.equal(sent.bought, sent.rows[0].bought, "the parts add up");
  for (const bad of [null, "x", {}, [], at(1000, 2000), at(500, 9000), { ...sent, rows: [] }, { ...sent, bars: sent.bars.slice(1) }, { ...sent, bought: null }, { ...sent, tao: undefined }, { ...sent, block: null }, { ...sent, names: null }])
    assert.equal(G.newerView(bad, shown), null);
  const route = read("app/(swarm)/swarm/api/gamma/route.ts");
  assert.equal(G.GAMMA_PATH, "/swarm/api/gamma");
  assert.ok(G.GAMMA_EVERY_S >= 60);
  assert.match(route, /export const dynamic = "force-dynamic";/);
  assert.match(route, /`public, s-maxage=\$\{GAMMA_EVERY_S\}, stale-while-revalidate=\$\{GAMMA_EVERY_S\}`/);
  assert.ok(!/request|searchParams|headers\(\)/.test(route.slice(route.indexOf("export async function GET"))), "the handler reads no query");
  const board = read(`${COMP}GammaBoard.tsx`);
  assert.match(board, /visibilityState !== "visible"/);
  assert.ok(!/setInterval\(/.test(board), "no fixed interval");
});

const SHOWN = readdirSync(new URL(COMP, root)).filter((f) => f.endsWith(".tsx")).map((f) => COMP + f);
const BANNED = /locked in|forever|for life|lifetime|coming soon|#1|\bbest\b|most accurate|guarantee|\bn\/a\b/i;
const CADENCE = /\b(?:every|hourly|daily|live|real-time|updated|refresh(?:es|ed)?|minutes?|seconds?)\b/i;

test("the page's words: no dash, no banned word, no cadence; title and description fit a result page", async () => {
  const { default: ts } = await import("typescript");
  for (const f of [...SHOWN, `${PAGE}page.tsx`, `${COMP}gamma.css`]) {
    const text = read(f);
    assert.doesNotMatch(text, /[\u2013\u2014]/, `${f}: a dash`);
    assert.doesNotMatch(text, /taostats|tao\.app|no-store|martinezaccess/i, f);
    if (!f.endsWith(".tsx")) continue;
    const sf = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (n) => {
      if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n)) && !/^\s*[a-z@./"-]*\s*$/.test(n.text)) {
        assert.doesNotMatch(n.text, BANNED, `${f}: ${n.text}`);
        // the pill's one word over the chain's newest block, which the browser hears itself (Jesus, Dec 22: "with the live block on the top")
        if (!(f.endsWith("GammaHero.tsx") && n.text === "Live")) assert.doesNotMatch(n.text, CADENCE, `${f}: ${n.text}`);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  const page = read(`${PAGE}page.tsx`);
  const constant = (name) => new RegExp(`const ${name} =\\s*"([^"]*)";`).exec(page)[1];
  assert.ok(constant("TITLE").length <= 60 && constant("DESCRIPTION").length <= 155, `${constant("TITLE").length} ${constant("DESCRIPTION").length}`);
  assert.equal(SHOWN.reduce((n, f) => n + (read(f).match(/<h1\b/g) || []).length, 0), 1, "one h1");
});

test("how gamma works: short questions, plain answers", () => {
  const items = [...read(`${COMP}HowGamma.tsx`).matchAll(/term: "([^"]+)",\s*text: "([^"]+)"/g)];
  assert.equal(items.length, 9);
  for (const [, term, text] of items) {
    assert.ok(term.length <= 40, term);
    const sentences = text.split(/(?<=[.?!])\s+(?=[A-Z0-9])/);
    assert.ok(sentences.length <= 3, text);
    for (const s of sentences) assert.ok(s.split(/\s+/).length <= 27, s);
  }
});

test("the page: ISR at an hour, its own entries only, the share card in place, no gold of its own", () => {
  const page = read(`${PAGE}page.tsx`);
  assert.match(page, /^export const revalidate = 3600;$/m);
  assert.match(page, /^export const maxDuration = 60;$/m);
  assert.deepEqual([...page.matchAll(/from "(@\/lib\/hub\/sources[^"]*)"/g)].map((m) => m[1]), ["@/lib/hub/sources-gamma"]);
  assert.match(page, /alternates: \{ canonical: "\/gamma" \}/);
  const src = read("lib/hub/sources-gamma.ts");
  assert.ok(src.startsWith('import "server-only";'));
  assert.match(src, /\["hub-gamma-head-v1"\],\s*\{ revalidate: 3600, tags: \["hub-gamma"\] \}/);
  assert.match(src, /\["hub-gamma-names-v1"\],\s*\{ revalidate: 21600,/);
  assert.match(src, /\["hub-gamma-day-v1"\],\s*\{ revalidate: false, tags: \["hub-gamma-day"\] \}/);
  // the committed days are the server's alone: no client file reaches them
  for (const f of SHOWN) assert.doesNotMatch(read(f), /gammaDaySeed|sources-gamma/, f);
  const png = readFileSync(new URL("public/brand/swarm/social/swarm-gamma-og-1200x630.png", root));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert.match(page, /swarm-gamma-og-1200x630\.png/);
  assert.doesNotMatch(read(`${COMP}gamma.css`).replace(/\/\*[\s\S]*?\*\//g, ""), /--swarm-gold|#F5C542/i);
  assert.match(read("app/(swarm)/swarm/sitemap.xml/route.ts"), /\{ path: "\/gamma" \}/);
});

test("the art: blue only, its core on the centre line midway under the words, brighter when more is bought", () => {
  // every colour the shader can draw is a mix of two neighbours of the ramp: blue leads in all of them, never gold
  for (const hex of A.GAMMA_RAMP) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    assert.ok(b >= g && g >= r, hex);
  }
  assert.deepEqual([...A.GAMMA_RAMP_AT].sort((a, b) => a - b), [...A.GAMMA_RAMP_AT]);
  assert.equal(A.GAMMA_LEVELS.length, FIRE_LEVELS.length, "the governor's levels");
  for (let i = 1; i < A.GAMMA_LEVELS.length; i++) assert.ok(A.GAMMA_LEVELS[i].scale > A.GAMMA_LEVELS[i - 1].scale && A.GAMMA_LEVELS[i].steps > A.GAMMA_LEVELS[i - 1].steps);
  assert.ok(A.GAMMA_LEVELS.every((l) => l.steps <= Number(/for\(int i=0;i<(\d+);i\+\+\)\{\s*if\(float\(i\)>=uSteps\)/.exec(A.GAMMA_FS)[1])), "the loop holds the best level's steps");
  for (const u of A.GAMMA_UNIFORMS) assert.match(A.GAMMA_FS, new RegExp(`uniform [^;]*\\b${u}\\b`), u);
  // Jesus, Dec 21, 2026: "on phone the gamma website isn't centered". A rod's height and light come from its distance to
  // the core alone, and the climbing light from the distance to the centre line, so left mirrors right
  assert.match(A.GAMMA_FS, /vec2 px=vec2\(\(v\.x-\.5\)\*uCss\.x,/);
  const rod = /vec2 rod\(vec2 c\)\{([\s\S]*?)\n\}?return/.exec(A.GAMMA_FS)[1];
  assert.match(rod, /^float d=mix\(hexd\(c\),length\(c\),\.25\);/);
  assert.doesNotMatch(rod.replace(/hexd\(c\)|length\(c\)/g, ""), /\bc\b|h12/, "no rod knows its side or has a height of its own");
  assert.doesNotMatch(/float n=vn[^;]*;/.exec(A.GAMMA_FS)[0], /g\.x|px\.x/, "the climbing light reads the distance only");
  for (const [w, below] of [[320, 250], [375, 250], [440, 380], [820, 440], [1366, 250], [1440, 319], [2560, 400]]) {
    const cam = A.gammaCam(w, below);
    const [, core] = cam;
    assert.ok(core >= 105 && core <= below * 0.5, `${w}: the core stands ${core} px over the foot, ${below} px under the words`);
  }
  // Jesus, Dec 22, 2026: "the gamma animation should only happen once it identifies a new purchase and at the start". A
  // rod's height reads the wave's own clock and never the time, so between waves the floor stands still
  assert.ok(A.GAMMA_BEAT >= 1, "one ring a second at most, for three rings: far under any flashing");
  assert.doesNotMatch(rod, /uT\b/);
  assert.match(rod, /wave\(uPulse-/);
  assert.doesNotMatch(A.GAMMA_FS, /mod\(uT/);
  assert.equal(A.gammaScale(2, 440, 3), 0.8 * 1.5);
  assert.equal(A.gammaScale(2, 1440, 2), 0.8);
  assert.equal(A.gammaGlow(Array(10).fill(5)), 1, "too few days to say");
  assert.equal(A.gammaGlow(Array(20).fill(5)), 1);
  assert.equal(A.gammaGlow([...Array(20).fill(5), ...Array(7).fill(500)]), 1.2);
  assert.equal(A.gammaGlow([...Array(20).fill(5), ...Array(7).fill(0)]), 0.85);
  const field = read(`${COMP}GammaField.tsx`);
  assert.match(field, /aria-hidden="true"/);
  assert.match(field, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(field, /pointerdown|touch|block/i, "no touch and no block sends a wave");
  assert.equal((field.match(/waveAt = /g) || []).length, 2, "the start's and a purchase's");
  assert.match(field, /if \(more\) engine\.current\?\.wave\(\);/);
  const board = read(`${COMP}GammaBoard.tsx`);
  assert.match(board, /if \(!first && next\.bought > shown\.current\.bought\) setBuys\(\(n\) => n \+ 1\);/, "a rise of the total, but not the first answer's");
  assert.equal((board.match(/setBuys\(/g) || []).length, 1);
  assert.doesNotMatch(field, /fireShader/, "the fire's own shader stays off this page");
});
