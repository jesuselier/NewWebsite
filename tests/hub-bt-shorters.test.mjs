// Shorter wallets (Dec 16, 2026, Jesus: "for the shorting tab it would be nice if we could click on the wallet that's
// shorting (the big ones) & have a breakdown of their PNL the past 30 days, what they're currently holding"): the 10
// largest shorters (lib/hub/shorts.ts topShorters), the route's reads and numbers (lib/hub/shorters.ts), the breakdown's
// strings (lib/hub/charts/shorts.ts wallet*), the route (app/(swarm)/swarm/api/hub/shorters/route.ts) and the detail
// (charts/ShortWallet.tsx, charts/ShortWalletDetail.tsx).
// Fixtures: bt-shorters-9736490.json.gz, the design probe's reads (Dec 16, 2026): the panel's read at block 9,736,490
// with its hash, the answer for its 25 largest shorters at that block and at block 9,520,499 (the probe's 30D block),
// each wallet's totals and three way split as the probe computed them on its own, and the snapshot's registration
// blocks. bt-shorters-group-9525600.json.gz, the archive's own answers to the group read (thenCalls) for the 12
// largest shorters of block 9,736,836 at the hub's day block 9,525,600.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { builderFromMetadata } from "../lib/hub/chain.ts";
import { bytesToHex } from "../lib/hub/bittensorReader.ts";
import { SHORTERS_READ, SHORTERS_TOP, SHORTS_ROWS, VIEW_MAX, shortOwner, topShorters } from "../lib/hub/shorts.ts";
import {
  CodecMismatch,
  LENDING_LAUNCH_BLOCK,
  SHORTERS_MAX_CALLS,
  SHORTERS_WAIT_MS,
  NEW_UNDER_TAO,
  ShortersBadData,
  ShortersDeferred,
  THEN_SHORT_CALLS_PER_POST,
  batchLoader,
  buildAnswer,
  gatedRead,
  hostRow,
  dayBlockFor,
  decodeNow,
  decodeThen,
  nowCalls,
  readShorters,
  parseShortersAnswer,
  shortersResponse,
  thenCalls,
  thenShortCalls,
  thenShortKeys,
  unquoted,
  walletView,
} from "../lib/hub/shorters.ts";
import {
  WALLET_FOLD,
  WALLET_SHORTS_FOLD,
  shortsHow,
  shortsRows,
  wallet30Rows,
  walletBar,
  walletDay,
  walletHow,
  walletNowRows,
  walletShortRows,
  walletTao,
  walletTiles,
} from "../lib/hub/charts/shorts.ts";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));

const FX = gz("bt-shorters-9736490.json.gz");
const GROUP = gz("bt-shorters-group-9525600.json.gz");
const B507 = builderFromMetadata(gz("bt-shorts-9732052.json.gz").metadata);
const NAMES = new Map(Object.entries(FX.answer.names).map(([k, v]) => [Number(k), v]));
const SNAP = {
  names: new Map(Object.entries(FX.answer.names).map(([k, v]) => [Number(k), v])),
  registeredAt: new Map(Object.entries(FX.registered).map(([k, v]) => [Number(k), v])),
};
const W1 = "5GuRLEMgsMQsKSXQ9CjvQGpDxiMuSCcdkyQNz4nuoHURiuaC";
const W2 = "5Ff3mZwFmUj9BcuRCtFYt3EE2o7MfcAwn1ZtvedRJ8cJUBdg";
const FILES = {
  model: "lib/hub/shorters.ts",
  reads: "lib/hub/sources-shorters.ts",
  route: "app/(swarm)/swarm/api/hub/shorters/route.ts",
  layout: "lib/hub/charts/shorts.ts",
  wallet: "app/(swarm)/swarm/hub/_components/charts/ShortWallet.tsx",
  detail: "app/(swarm)/swarm/hub/_components/charts/ShortWalletDetail.tsx",
  table: "app/(swarm)/swarm/hub/_components/charts/ShortsTable.tsx",
  panel: "app/(swarm)/swarm/hub/_components/ShortsPanel.tsx",
};
const labelText = (l) => (typeof l === "string" ? l : l.name ? `${l.name} ${l.sn}` : l.sn);

// ---------- helpers: the head read and the 30D entries as the fixture's answer has them

const rao = (x) => BigInt(Math.round(x * 1e9));

/** A NowRead from an answer: what decodeNow would give for its wallets (and the fills of the shorts the panel did not quote). */
function nowFrom(a, data) {
  const holdings = new Map(
    a.wallets.map((w) => [w.k, { free: rao(w.free[1]), reserved: 0n, alpha: new Map(w.subnets.filter((s) => s[2] > 0).map((s) => [s[0], rao(s[2])])) }]),
  );
  const prices = new Map(Object.entries(a.prices).filter(([, p]) => p[1] !== null).map(([n, p]) => [Number(n), p[1]]));
  const fills = new Map();
  for (const w of a.wallets) {
    for (const s of w.shorts) {
      const b = data.shorts.find((x) => x.owner === w.k && x.netuid === s[0]);
      if (b && b.pnlTao === null && !b.quoteErr) fills.set(`${s[0]}:${w.k}`, { rateBps: s[5], endsFrom: s[7], pnlTao: s[3], quoteErr: s[3] === null });
    }
  }
  return { block: a.now.block, hash: data.hash, ts: a.now.ts, usd: a.now.usd, prices, holdings, fills };
}

/** The 30D entries of an answer's wallets (hub-bt-shorter-30d-v1's shape). */
function thenFrom(a) {
  return new Map(
    a.wallets.map((w) => [w.k, { free: w.free[0], reserved: 0, taoUsd: a.then.usd, rows: w.subnets.filter((s) => s[1] > 0).map((s) => [s[0], s[1]]) }]),
  );
}

const THEN_PRICES = Object.entries(FX.answer.prices)
  .filter(([, p]) => p[0] !== null)
  .map(([n, p]) => [Number(n), p[0]]);

// ---------- 1. Which wallets open

test("1 the 10 largest shorters by open short value; ties by address; the table's 23 rows of 25 that open", () => {
  const top = topShorters(FX.built, SHORTERS_TOP);
  assert.equal(SHORTERS_TOP, 10);
  assert.equal(SHORTERS_READ, 12);
  assert.deepEqual(
    top.map((t) => [shortOwner(t.owner), t.valueTao.toFixed(2), t.shorts]),
    [
      ["5GuRL…RiuaC", "589.47", 17],
      ["5Ff3m…JUBdg", "75.16", 3],
      ["5CByq…5V9eW", "64.82", 1],
      ["5CwM7…kUCYu", "64.26", 5],
      ["5GRDz…3wctb", "41.54", 4],
      ["5CrWP…fXjYg", "31.20", 1],
      ["5HQUL…7FksL", "25.89", 3],
      ["5CVBM…CzhSy", "24.92", 1],
      ["5HpSp…mAQ5i", "16.90", 2],
      ["5GrxL…45dp5", "14.98", 1],
    ],
  );
  const all = FX.built.shorts.reduce((a, s) => a + s.valueTao, 0);
  assert.equal(all.toFixed(2), "1101.63");
  assert.equal(((top.reduce((a, t) => a + t.valueTao, 0) / all) * 100).toFixed(1), "86.2");
  assert.equal(top.reduce((a, t) => a + t.shorts, 0), 38);
  // the route reads 12: ranks 11 and 12 are close to rank 10
  assert.deepEqual(
    topShorters(FX.built, SHORTERS_READ).slice(10).map((t) => [shortOwner(t.owner).slice(0, 5), t.valueTao.toFixed(2)]),
    [
      ["5FpSD", "13.14"],
      ["5FvcA", "12.35"],
    ],
  );
  // ties go by address; fewer holders than asked; none asked
  const tie = { shorts: [{ owner: "5Bb", valueTao: 1 }, { owner: "5Aa", valueTao: 1 }, { owner: "5Cc", valueTao: 2 }] };
  assert.deepEqual(topShorters(tie, 10).map((t) => t.owner), ["5Cc", "5Aa", "5Bb"]);
  assert.deepEqual(topShorters(tie, 0), []);
  // the table: 23 of its 25 rows belong to the 10; rows 24 and 25 keep plain text
  const rows = shortsRows(FX.built, NAMES);
  assert.equal(rows.length, SHORTS_ROWS);
  assert.equal(rows.filter((r) => r.w !== undefined).length, 23);
  assert.deepEqual(rows.filter((r) => r.w === undefined).map((r) => r.owner), ["5C8XG…47Hsd", "5FvWc…74dL9"]);
  for (const r of rows) if (r.w !== undefined) assert.equal(r.owner, shortOwner(top[r.w].owner));
  assert.equal(rows[0].w, 0);
});

// ---------- 2. The day block

test("2 dayBlockFor: the hub's day block 29 to 30 days back; the launch block guard's first head", () => {
  assert.equal(dayBlockFor(9_736_490), 9_525_600);
  assert.equal(dayBlockFor(9_736_836), 9_525_600);
  for (let b = 9_700_000; b < 9_700_000 + 7_200 * 3; b += 997) {
    const d = dayBlockFor(b);
    assert.equal(d % 7_200, 0);
    assert.ok(b - d >= 208_800 && b - d < 216_000, `${b}: ${b - d}`);
  }
  // shorting started at block 9,729,691: the day block passes it from head block 9,943,200 (about Jan 14, 2027)
  assert.equal(LENDING_LAUNCH_BLOCK, 9_729_691);
  assert.ok(dayBlockFor(9_943_199) < LENDING_LAUNCH_BLOCK);
  assert.equal(dayBlockFor(9_943_200), 9_734_400);
  assert.ok(dayBlockFor(9_943_200) >= LENDING_LAUNCH_BLOCK);
});

// ---------- 3. The split adds up, wallet by wallet, as the probe computed it

test("3 identity: Price move + Amount change + Shorts P&L = Change 30D for all 25 wallets, each part as the probe's own", () => {
  assert.equal(FX.answer.wallets.length, 25);
  for (const e of FX.expect) {
    const v = walletView(FX.answer, e.k);
    assert.ok(v && v.has30, e.k);
    const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${e.k} ${what}: ${a} vs ${b}`);
    near(v.totalThen, e.totalThen, "value then");
    near(v.totalNow, e.totalNow, "value now");
    near(v.change, e.change, "change");
    near(v.priceMove, e.priceEffect, "price move");
    near(v.shortsPnl, e.pnl, "shorts P&L");
    near(v.amountChange, e.amount, "amount change");
    assert.ok(Math.abs(v.priceMove + v.amountChange + v.shortsPnl - v.change) < 1e-9, `${e.k} identity`);
    assert.equal(v.isNew, e.newWallet, `${e.k} new`);
    assert.equal(v.shorts.length, e.shorts);
  }
  assert.equal(FX.expect.filter((e) => e.newWallet).length, 11);
});

// ---------- 4. The largest shorter, as the detail prints it

test("4 the largest shorter: tiles, bar, Now (14 rows), 30D (19 rows), open shorts, How", () => {
  const v = walletView(FX.answer, W1);
  assert.equal(walletDay(v), "Nov 16");
  const tiles = walletTiles(v);
  assert.ok(tiles.length <= 5);
  assert.deepEqual(tiles, [
    {
      label: "Value on Nov 16 and now",
      cols: [
        { key: "Nov 16", value: "24.4K", sub: "$4.66M" },
        { key: "Now", value: "21.4K", sub: "$3.15M" },
      ],
    },
    { label: "Change 30D", value: "-3.03K", tau: true, tone: "down", sub: "-12.4%" },
    { label: "Price move", value: "-3.37K", tau: true, tone: "down" },
    { label: "Amount change", value: "+331", tau: true, tone: "up" },
    { label: "Shorts P&L if closed", short: "Shorts P&L", value: "+3.72", tau: true, tone: "up", sub: "17 open" },
  ]);
  assert.deepEqual(
    walletBar(v).map((p) => [p.label, p.text, p.token]),
    [
      ["Alpha", "62.8%", "--viz-cat-1"],
      ["Free TAO", "28.7%", "--viz-cat-5"],
      ["In shorts", "8.5%", "--viz-cat-2"],
    ],
  );
  const now = walletNowRows(v, NAMES);
  assert.equal(now.rows.length, 14);
  assert.ok(now.rows.length > WALLET_FOLD, "folded after 8: Show all 14");
  assert.deepEqual(now.rows[0], { key: "free", label: "Free TAO", sub: undefined, note: undefined, alpha: "", price: "", value: "6,147", usd: "$905K" });
  assert.deepEqual(now.rows[1], { key: "sn74", label: { name: "Gittensor", sn: "SN74" }, sub: "612K α", alpha: "612K", price: "0.006508", value: "3,980", usd: "$586K" });
  assert.deepEqual(now.rows[3], { key: "shorts", label: "In shorts", sub: "17 open", note: "17 open", alpha: "", price: "", value: "1,821", usd: "$268K" });
  assert.equal(labelText(now.rows[13].label), "3 under 0.01 τ");
  assert.equal(now.shares[0], "28.7%");
  assert.equal(now.shares[13], "<0.1%");
  assert.deepEqual(now.total, { value: "21,416", usd: "$3.15M" });
  const d30 = wallet30Rows(v, NAMES);
  assert.equal(d30.rows.length, 19);
  assert.deepEqual(
    d30.rows.slice(0, 2).map((r) => [labelText(r.label), r.sub, r.aThen, r.aNow, r.change.text, r.pm && r.pm.text]),
    [
      ["SayGM SN28", "9,570 → 3,278", "332K", "168K", "-6,292", "-3,086"],
      ["Gittensor SN74", "1,521 → 3,980", "497K", "612K", "+2,459", "+1,715"],
    ],
  );
  const sn7 = d30.rows.find((r) => r.key === "sn7d");
  assert.ok(sn7 && sn7.dereg === true && labelText(sn7.label) === "SN7", "SN7 Deregistered");
  assert.equal(sn7.pm, null, "no price move for a deregistered subnet");
  assert.equal(sn7.change.text, "-1,432");
  for (const k of ["free", "shorts", "sn24", "sn42", "sn99"]) assert.equal(d30.rows.find((r) => r.key === k).pm, null, `${k}: no price move`);
  assert.deepEqual(d30.total, { then: "24,447", now: "21,416", change: { text: "-3,032", tone: "down" }, pm: { text: "-3,366", tone: "down" } });
  const sh = walletShortRows(v, NAMES);
  assert.equal(sh.rows.length, 17);
  assert.ok(sh.rows.length > WALLET_SHORTS_FOLD, "folded after 5: Show all 17");
  assert.deepEqual(sh.rows[0], {
    key: "4",
    subnet: { name: "Targon", sn: "SN4" },
    value: "98.57",
    pnl: { text: "-0.09", tone: "down" },
    collateral: "297.00",
    rate: "25.5%",
    opened: "Dec 16, 11:25 AM",
    ends: { text: "Dec 23, 2026" },
  });
  assert.deepEqual(sh.total, { value: "589.47", pnl: { text: "+3.72", tone: "up" }, collateral: "1,817.07" });
  const how = walletHow(v);
  assert.deepEqual(
    how.map((h) => h.term),
    ["Wallet", "Value", "Change 30D", "Price move", "Amount change", "Shorts P&L", "Deregistered", "New", "Under 0.01 τ"],
  );
  assert.equal(how[0].text, "The coldkey in full. Read at block 9,736,490 (Dec 16, 12:30 PM ET) and at block 9,520,499 (Nov 16, 12:22 PM ET), the day block 29 to 30 days back.");
  assert.equal(
    how[1].text,
    "Free TAO, the TAO value of its alpha at each pool's price, and what its open shorts would return if closed. Beta basket and long positions are not counted. Dollars at the chain's own TAO price at each block: $190.50 then, $147.26 now.",
  );
  assert.equal(how[5].text, "The P&L column of its open shorts added up: the chain's quote for closing them now. Interest charged earlier is not in it.");
});

// ---------- 5. A new wallet

test("5 a wallet empty at the day block: 3 tiles, New, no Price move or Amount change", () => {
  const v = walletView(FX.answer, W2);
  assert.ok(v.isNew && v.has30);
  const tiles = walletTiles(v);
  assert.equal(tiles.length, 3);
  assert.deepEqual(tiles, [
    {
      label: "Value on Nov 16 and now",
      cols: [
        { key: "Nov 16", value: "0" },
        { key: "Now", value: "283", sub: "$41.6K" },
      ],
    },
    { label: "Change 30D", value: "New", sub: "Empty on Nov 16" },
    { label: "Shorts P&L if closed", short: "Shorts P&L", value: "-0.18", tau: true, tone: "down", sub: "3 open" },
  ]);
  assert.ok(!tiles.some((t) => t.label === "Price move" || t.label === "Amount change"));
  // the detail disables its 30D option for a new wallet (ShortWalletDetail.tsx: has30 && !isNew)
  assert.match(read(FILES.detail), /const can30 = v\.has30 && !v\.isNew && d30 !== null;/);
});

// ---------- 6. Root, dust, deregistered then registered again, a wallet not in the answer, no 30D part

const SYN = {
  v: 1,
  complete: true,
  now: { block: 9_736_490, ts: FX.answer.now.ts, usd: 100 },
  then: { block: 9_525_600, ts: FX.answer.now.ts - 29.5 * 86_400_000, usd: 200 },
  names: { 5: "Five" },
  prices: { 5: [0.01, 0.02], 9: [0.5, 0.25], 11: [null, 0.002], 12: [null, 0.001], 13: [null, 0.001] },
  wallets: [
    {
      k: "5Syn",
      free: [10, 20],
      subnets: [
        [0, 100, 120],
        [5, 1000, 1500],
        [9, 4, 0, 1],
        [9, 0, 2],
        [11, 0, 3],
        [12, 0, 4],
        [13, 0, 5],
      ],
      shorts: [[5, 100, 2, 0.5, 3, 2500, 9_736_000, 9_786_400]],
    },
  ],
};

test("6 Root priced at 1 and never a price move; holdings under 0.01 τ are one row; a subnet registered again; missing wallet; no 30D part", () => {
  const v = walletView(SYN, "5Syn");
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
  near(v.totalThen, 10 + 100 + 1000 * 0.01 + 4 * 0.5);
  near(v.totalNow, 20 + 3.5 + 120 + 1500 * 0.02 + 2 * 0.25 + 0.006 + 0.004 + 0.005);
  near(v.priceMove, 1000 * (0.02 - 0.01));
  near(v.shortsPnl, 0.5);
  near(v.amountChange, v.change - 10 - 0.5);
  const root = v.rows.find((r) => r.netuid === 0);
  assert.equal(root.pThen, 1);
  assert.equal(root.pNow, 1);
  assert.equal(root.pm, null);
  const now = walletNowRows(v, new Map([[5, "Five"]]));
  const r0 = now.rows.find((r) => r.key === "sn0");
  assert.deepEqual(r0.label, { name: "Root", sn: "SN0" });
  assert.equal(r0.price, "1");
  assert.equal(labelText(now.rows.at(-1).label), "3 under 0.01 τ");
  assert.equal(now.rows.at(-1).value, walletTao(0.006 + 0.004 + 0.005));
  // the old SN9 is its own row (Deregistered, no price move); the new SN9's alpha is another
  const d30 = wallet30Rows(v, new Map([[5, "Five"]]));
  const old9 = d30.rows.find((r) => r.key === "sn9d");
  const new9 = d30.rows.find((r) => r.key === "sn9");
  assert.ok(old9.dereg && old9.pm === null && old9.then === "2.00" && old9.now === "0");
  assert.ok(!new9.dereg && new9.pm === null && new9.then === "0" && new9.now === "0.50");
  assert.equal(d30.rows.find((r) => r.key === "sn0").pm, null);
  assert.equal(d30.rows.find((r) => r.key === "sn5").pm.text, "+10.00");
  // the dust row is last at both blocks
  assert.equal(labelText(d30.rows.at(-1).label), "3 under 0.01 τ");
  // a wallet that dropped out of the answer
  assert.equal(walletView(SYN, "5Nope"), null);
  // no 30D part: Value now and Shorts P&L, no 30D table, no 30D lines in How
  const part = { ...SYN, complete: false, then: undefined, wallets: SYN.wallets.map((w) => ({ ...w, free: [null, w.free[1]] })) };
  const p = walletView(part, "5Syn");
  assert.ok(!p.has30 && p.change === null && p.priceMove === null && p.amountChange === null);
  near(p.totalNow, v.totalNow);
  assert.deepEqual(
    walletTiles(p).map((t) => [t.label, t.value]),
    [
      ["Value", "174"],
      ["Shorts P&L if closed", "+0.50"],
    ],
  );
  assert.equal(walletTiles(p)[0].sub, "$17.4K");
  assert.equal(wallet30Rows(p, new Map()), null);
  assert.deepEqual(walletHow(p).map((h) => h.term), ["Wallet", "Value", "Shorts P&L", "Under 0.01 τ"]);
  assert.equal(walletHow(p)[0].text, "The coldkey in full. Read at block 9,736,490 (Dec 16, 12:30 PM ET).");
});

// ---------- 7. Decoding the archive's answers

test("7 the archive's real answers at day block 9,525,600 decode exactly with the spec 507 codecs; foreign coldkeys and leftover bytes do not", () => {
  const { dayBlock, hash, coldkeys, first } = GROUP;
  assert.equal(dayBlock, 9_525_600);
  // the calls the build asks are the ones the archive answered
  assert.deepEqual(thenCalls(B507, hash, dayBlock, coldkeys), GROUP.calls);
  assert.deepEqual(thenShortKeys(B507, dayBlock, coldkeys, first), [], "no shorts before the launch block");
  const got = decodeThen(B507, dayBlock, coldkeys, first, [], []);
  assert.equal(got.size, 12);
  for (const e of GROUP.expect) {
    const x = got.get(e.k);
    assert.ok(Math.abs(x.free + x.reserved - e.free) < 1e-9, e.k);
    assert.deepEqual(x.rows, e.rows, e.k);
    assert.equal(x.taoUsd, e.usd);
    assert.equal(x.shorts, undefined, "no shorts part before the launch block");
  }
  // leftover bytes: another runtime's layout, so the caller reads that block's own runtime
  assert.throws(() => decodeThen(B507, dayBlock, coldkeys, [first[0], `${first[1]}00`], [], []), CodecMismatch);
  const sets = first[0].map((set) => ({ ...set, changes: set.changes.map(([k, v], i) => [k, i === 0 && v ? `${v}00` : v]) }));
  assert.throws(() => decodeThen(B507, dayBlock, coldkeys, [sets, first[1]], [], []), CodecMismatch);
  // a coldkey not asked for
  assert.throws(() => decodeThen(B507, dayBlock, coldkeys.slice(1), [first[0], first[1]], [], []), (e) => e instanceof CodecMismatch && /not asked/.test(e.message));
  // a row whose coldkey is not its account's
  const call = B507.buildRuntimeCall("StakeInfoRuntimeApi", "get_stake_info_for_coldkeys");
  const list = call.value.dec(first[1]);
  const withRows = list.findIndex(([, rows]) => rows.length > 0);
  const other = list.find((_entry, i) => i !== withRows)[0];
  list[withRows][1][0] = { ...list[withRows][1][0], coldkey: other };
  const foreign = bytesToHex(call.value.enc(list));
  assert.throws(() => decodeThen(B507, dayBlock, coldkeys, [first[0], foreign], [], []), (e) => e instanceof CodecMismatch && /another coldkey/.test(e.message));
  // the head's read: a mismatch there is bad data (its own runtime), never a reason to try another
  const prices = B507.buildRuntimeCall("SwapRuntimeApi", "current_alpha_price_all");
  const priceHex = bytesToHex(prices.value.enc([{ netuid: 0, price: 1_000_000_000n }, { netuid: 4, price: 5_000_000n }]));
  const data = { ...FX.built, shorts: [] };
  const now = decodeNow(B507, data, coldkeys, [first[0], first[1], priceHex]);
  assert.deepEqual([...now.prices], [[4, 0.005]], "Root left out of the prices");
  assert.equal(now.holdings.size, 12);
  assert.equal(now.usd, GROUP.expect[0].usd);
  assert.throws(() => decodeNow(B507, data, coldkeys, [first[0], `${first[1]}00`, priceHex]), ShortersBadData);
  assert.throws(() => decodeNow(B507, data, coldkeys, [first[0], first[1]]), /answered 2 calls/);
});

// ---------- 8. From the launch block on: the shorts open at the day block

const SN16_RAW =
  "0xd3fa35fe6f000000ebe0cf11000000003893573e00000000237f9400000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000ff889400000098a1e1110000000001ebe0cf1100000000";

test("8 a day block past the launch block reads the holders' shorts then; Shorts P&L becomes the change since", () => {
  const dayBlock = 9_734_400;
  assert.ok(dayBlock >= LENDING_LAUNCH_BLOCK);
  const { hash, coldkeys, first } = GROUP;
  const calls = thenCalls(B507, hash, dayBlock, coldkeys);
  const hp = B507.buildStorage("Lending", "HolderPositions");
  assert.equal(calls.length, 2, "still one POST");
  assert.equal(calls[0][1][0].length, coldkeys.length + 1 + coldkeys.length, "balances, TAO price and each holder's positions list");
  assert.deepEqual(calls[0][1][0].slice(-coldkeys.length), coldkeys.map((k) => hp.keys.enc(k)));
  // the first wallet holds two shorts and a long then
  const list = bytesToHex(hp.value.enc([[{ type: "Short", value: undefined }, 16], [{ type: "Long", value: undefined }, 4], [{ type: "Short", value: undefined }, 64]]));
  const answer0 = [{ ...first[0][0], changes: [...first[0][0].changes, [hp.keys.enc(coldkeys[0]), list], [hp.keys.enc(coldkeys[1]), null]] }];
  const keys = thenShortKeys(B507, dayBlock, coldkeys, [answer0, first[1]]);
  assert.deepEqual(keys, [
    { netuid: 16, owner: coldkeys[0] },
    { netuid: 64, owner: coldkeys[0] },
  ]);
  const second = thenShortCalls(B507, hash, keys);
  const pos = B507.buildStorage("Lending", "Positions");
  assert.deepEqual(second.map((c) => c[0]), ["state_queryStorageAt", "state_call", "state_call"]);
  assert.deepEqual(second[0][1], [[pos.keys.enc(16, coldkeys[0]), pos.keys.enc(64, coldkeys[0])], hash]);
  const q = B507.buildRuntimeCall("LendingRuntimeApi", "quote_close_short");
  const ok = bytesToHex(q.value.enc({ success: true, value: { interest: 1n, cost: 2n, refund: 1_100_000_000n } }));
  const refused = bytesToHex(q.value.enc({ success: false, value: { type: "Other", value: undefined } }));
  const answers2 = [[{ block: hash, changes: [[pos.keys.enc(16, coldkeys[0]), SN16_RAW], [pos.keys.enc(64, coldkeys[0]), SN16_RAW]] }], ok, refused];
  const got = decodeThen(B507, dayBlock, coldkeys, [answer0, first[1]], keys, answers2);
  // [netuid, alpha, collateral, refund]: a refused quote counts at its collateral
  assert.deepEqual(got.get(coldkeys[0]).shorts, [
    [16, 481.006320339, 1.045926712, 1.1],
    [64, 481.006320339, 1.045926712, 1.045926712],
  ]);
  assert.deepEqual(got.get(coldkeys[1]).shorts, []);
  // a listed short without its position is bad data
  const lost = [[{ block: hash, changes: [[pos.keys.enc(16, coldkeys[0]), SN16_RAW]] }], ok, refused];
  assert.throws(() => decodeThen(B507, dayBlock, coldkeys, [answer0, first[1]], keys, lost), ShortersBadData);
  // the view: Shorts P&L is the open shorts' P&L now less theirs at the day block; the split still adds up
  const a = { ...SYN, wallets: [{ ...SYN.wallets[0], shortsThen: [[16, 1000, 1.0, 1.1]] }] };
  const v = walletView(a, "5Syn");
  assert.ok(v.pnlSince);
  assert.ok(Math.abs(v.shortsPnl - (0.5 - 0.1)) < 1e-12);
  assert.ok(Math.abs(v.priceMove + v.amountChange + v.shortsPnl - v.change) < 1e-12);
  assert.ok(Math.abs(v.totalThen - (10 + 100 + 10 + 2 + 1.1)) < 1e-12, "the shorts' refund then counts in value then");
  assert.match(walletHow(v).find((h) => h.term === "Shorts P&L").text, /less the same quote at the day block for the shorts open then/);
});

// ---------- 9. The head POST

test("9 the head POST: 3 + 2Q calls pinned to the panel's hash, under the 50 call limit", () => {
  const keys = topShorters(FX.built, SHORTERS_READ).map((t) => t.owner);
  const extra = unquoted(FX.built, keys);
  assert.equal(extra.length, 7, "7 of the 12 wallets' shorts are beyond the panel's 50 quoted");
  assert.ok(FX.built.shorts.length > VIEW_MAX);
  const calls = nowCalls(B507, FX.built, keys);
  assert.equal(calls.length, 3 + 2 * extra.length);
  assert.ok(calls.length <= SHORTERS_MAX_CALLS);
  for (const [, p] of calls) assert.equal(p[p.length - 1], FX.built.hash, "pinned to the panel's read");
  assert.deepEqual(
    calls.slice(0, 3).map((c) => (c[0] === "state_call" ? c[1][0] : c[0])),
    ["state_queryStorageAt", "StakeInfoRuntimeApi_get_stake_info_for_coldkeys", "SwapRuntimeApi_current_alpha_price_all"],
  );
  assert.equal(calls[0][1][0].length, 13, "System.Account x 12 and TaoUsdPrice");
  assert.throws(() => nowCalls(B507, { ...FX.built, hash: "" }, keys), /no hash/);
});

// ---------- 10. The answer

test("10 buildAnswer: the fixture's answer again from its parts; deregistered by registration block; no snapshot, no 30D part", () => {
  const keys = FX.answer.wallets.map((w) => w.k);
  const then = { block: FX.answer.then.block, ts: FX.answer.then.ts, prices: new Map(THEN_PRICES) };
  const a = buildAnswer({ shorts: FX.built, coldkeys: keys, now: nowFrom(FX.answer, FX.built), then, entries: thenFrom(FX.answer), snapshot: SNAP });
  assert.equal(a.complete, true);
  assert.deepEqual(a.then, FX.answer.then);
  assert.deepEqual(a.now, FX.answer.now);
  for (const e of FX.expect) {
    const v = walletView(a, e.k);
    assert.ok(Math.abs(v.change - e.change) < 1e-6 && Math.abs(v.priceMove - e.priceEffect) < 1e-6 && Math.abs(v.shortsPnl - e.pnl) < 1e-6, e.k);
    assert.equal(v.isNew, e.newWallet);
  }
  const w1 = a.wallets.find((w) => w.k === W1);
  assert.deepEqual(w1.subnets.find((s) => s[0] === 7), [7, 565638.109994765, 0, 1], "SN7 was registered again at block 9,568,319");
  assert.equal(SNAP.registeredAt.get(7), 9_568_319);
  assert.ok(!("new" in w1));
  assert.equal(a.wallets.find((w) => w.k === W2).new, true);
  // the answer is numbers only, about 6 KB for 12 wallets
  const top12 = topShorters(FX.built, SHORTERS_READ).map((t) => t.owner);
  const a12 = buildAnswer({ shorts: FX.built, coldkeys: top12, now: nowFrom(FX.answer, FX.built), then, entries: thenFrom(FX.answer), snapshot: SNAP });
  const size = JSON.stringify(a12).length;
  assert.ok(size > 3_000 && size < 12_000, `${size} bytes`);
  // without the snapshot (registration blocks) no wallet gets its 30D part; some entries missing: not complete
  const none = buildAnswer({ shorts: FX.built, coldkeys: top12, now: nowFrom(FX.answer, FX.built), then, entries: thenFrom(FX.answer), snapshot: null });
  assert.ok(!none.complete && none.then === undefined && none.wallets.every((w) => w.free[0] === null));
  const some = new Map([...thenFrom(FX.answer)].slice(0, 3));
  const part = buildAnswer({ shorts: FX.built, coldkeys: top12, now: nowFrom(FX.answer, FX.built), then, entries: some, snapshot: SNAP });
  assert.ok(!part.complete && part.then);
  assert.ok(part.wallets.some((w) => w.free[0] === null) && part.wallets.some((w) => w.free[0] !== null));
});

// ---------- 11. The route's read: the deadline, the fallback, down

function deps(over = {}) {
  const seen = { now: 0, entries: [], hashes: 0, samples: [], waits: [] };
  const d = {
    shorts: async () => FX.built,
    now: async (data) => {
      seen.now++;
      return nowFrom(FX.answer, data);
    },
    snapshot: async () => SNAP,
    daySample: async (block) => {
      seen.samples.push(block);
      return { block, ts: FX.answer.then.ts, prices: THEN_PRICES };
    },
    blockHash: async () => {
      seen.hashes++;
      return GROUP.hash;
    },
    entry: async (dayBlock, k) => {
      seen.entries.push([dayBlock, k]);
      return thenFrom(FX.answer).get(k);
    },
    wait: (ms) => {
      seen.waits.push(ms);
      return new Promise((r) => setTimeout(r, Math.min(ms, 40)).unref());
    },
    clock: () => Date.now(),
    ...over,
  };
  return { d, seen };
}

test("11 readShorters: complete in time; a part at the deadline that finishes after; this instance's last answer; down", async () => {
  assert.equal(SHORTERS_WAIT_MS, 9_000);
  const { d, seen } = deps({ wait: (ms) => new Promise((r) => setTimeout(r, ms).unref()) });
  const r = await readShorters(d, { waitMs: 2_000, last: null });
  assert.equal(r.kind, "ok");
  assert.equal(r.fallback, false);
  assert.equal(r.answer.complete, true);
  assert.equal(r.answer.wallets.length, 12);
  assert.deepEqual(r.answer.wallets.map((w) => w.k), topShorters(FX.built, SHORTERS_READ).map((t) => t.owner));
  assert.equal(r.answer.then.block, 9_525_600, "the day block of the panel's read");
  assert.deepEqual(seen.samples, [9_525_600]);
  assert.equal(seen.hashes, 1);
  assert.equal(seen.entries.length, 12);
  assert.ok(seen.entries.every(([b]) => b === 9_525_600));
  assert.equal(seen.now, 1);
  const res = shortersResponse(r);
  assert.equal(res.headers["Cache-Control"], "private, no-store");

  // slow entries: the answer leaves them out at the deadline (complete: false, kept briefly), and the reads go on
  let done = 0;
  const slow = deps({
    entry: (dayBlock, k) =>
      new Promise((ok) =>
        setTimeout(() => {
          done++;
          ok(thenFrom(FX.answer).get(k));
        }, k === W1 ? 120 : 1),
      ),
  });
  const p = await readShorters(slow.d, { waitMs: 30, last: null });
  assert.equal(p.answer.complete, false);
  assert.equal(p.answer.wallets.find((w) => w.k === W1).free[0], null);
  assert.ok(p.answer.wallets.filter((w) => w.free[0] !== null).length >= 1);
  assert.ok(slow.seen.waits.length === 1 && slow.seen.waits[0] <= 30);
  assert.equal(shortersResponse(p).headers["Cache-Control"], "private, no-store");
  await p.rest;
  assert.equal(done, 12, "every entry's read ends after the answer (route.ts after())");

  // the day sample for another block, or no snapshot: no 30D part
  const odd = await readShorters(deps({ daySample: async () => ({ block: 9_518_400, ts: 0, prices: [] }) }).d, { waitMs: 50, last: null });
  assert.ok(!odd.answer.complete && odd.answer.then === undefined);
  const noSnap = deps({ snapshot: async () => null });
  const ns = await readShorters(noSnap.d, { waitMs: 50, last: null });
  assert.ok(!ns.answer.complete && noSnap.seen.entries.length === 0 && noSnap.seen.hashes === 0);

  // the panel's block gone from the node (the head read throws), no read, or a read without a hash: the last answer
  for (const over of [{ now: async () => Promise.reject(new Error("unknown block")) }, { shorts: async () => null }, { shorts: async () => ({ ...FX.built, hash: "" }) }]) {
    const f = await readShorters(deps(over).d, { waitMs: 50, last: r.answer });
    assert.equal(f.kind, "ok");
    assert.equal(f.fallback, true);
    assert.equal(f.answer, r.answer);
    assert.equal(shortersResponse(f).headers["Cache-Control"], "private, no-store");
    const down = await readShorters(deps(over).d, { waitMs: 50, last: null });
    assert.equal(down.kind, "down");
  }
});

// ---------- 12. The route

test("12 the route: GET only, no parameters, headers for complete, partial and 503; not indexed", () => {
  const base = { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };
  const down = shortersResponse({ kind: "down" });
  assert.equal(down.status, 503);
  assert.deepEqual(down.headers, { ...base, "Cache-Control": "private, no-store" });
  assert.deepEqual(JSON.parse(down.body), { error: "unavailable" });
  const ok = shortersResponse({ kind: "ok", answer: FX.answer, fallback: false, rest: Promise.resolve() });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.headers, { ...base, "Cache-Control": "private, no-store" });
  assert.deepEqual(JSON.parse(ok.body), FX.answer);
  const part = shortersResponse({ kind: "ok", answer: { ...FX.answer, complete: false }, fallback: false, rest: Promise.resolve() });
  assert.deepEqual(part.headers, { ...base, "Cache-Control": "private, no-store" });
  // what the browser accepts: the answer's shape, numbers where numbers go
  assert.deepEqual(parseShortersAnswer(JSON.parse(ok.body)), FX.answer);
  assert.deepEqual(parseShortersAnswer(JSON.parse(JSON.stringify(SYN))), SYN);
  const w0 = FX.answer.wallets[0];
  for (const bad of [
    null,
    { error: "unavailable" },
    { ...FX.answer, v: 2 },
    { ...FX.answer, now: { block: "9736490", ts: 1, usd: null } },
    { ...FX.answer, wallets: [{ ...w0, free: [1] }] },
    { ...FX.answer, wallets: [{ ...w0, subnets: [[7, "1", 0]] }] },
    { ...FX.answer, wallets: [{ ...w0, shorts: [[4, 1, 1, "x", 1, 1, 1, 1]] }] },
    { ...FX.answer, prices: { 4: [1] } },
  ]) {
    assert.equal(parseShortersAnswer(bad), null, JSON.stringify(bad).slice(0, 60));
  }

  const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  const route = read(FILES.route);
  const code = strip(route);
  assert.match(code, /^export const runtime = "nodejs";$/m);
  assert.match(code, /^export const dynamic = "force-dynamic";$/m);
  assert.match(code, /^export const maxDuration = 60;$/m);
  // for members only since Dec 28, 2026: the request is asked one thing, whether it is a member's, before any read, so
  // the query string cannot change the answer
  assert.match(code, /^export async function GET\(request: NextRequest\): Promise<Response> \{\n  if \(!isMember\(request\)\) return Response\.json\(\{ error: "members only" \}, \{ status: 403, headers: \{ "Cache-Control": "private, no-store"/m);
  assert.equal(code.match(/\brequest\b/g).length, 3, "the import's path, the argument, the one question");
  assert.deepEqual([...code.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map((m) => m[1]).sort(), ["GET", "dynamic", "maxDuration", "runtime"]);
  assert.ok(!/searchParams|nextUrl|headers\(\)|cookies\(\)/i.test(code));
  assert.match(code, /if \(r\.kind === "ok"\) after\(\(\) => r\.rest\);/);
  // served under /swarm/api/hub/ (next.config.ts sends other new paths to the 404 page), beside the logo and live routes
  assert.ok(readdirSync(new URL("app/(swarm)/swarm/api/hub/", root)).includes("shorters"));
});

// ---------- 13. Where it reads from

test("13 reads: the hub's own chain hosts, the archive limiter and back-off, no cached read inside another, nothing for the page", () => {
  const reads = read(FILES.reads);
  const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  const code = strip(reads);
  assert.match(code, /^import "server-only";$/m);
  for (const f of [FILES.model, FILES.reads, FILES.route, FILES.wallet, FILES.detail]) assert.ok(!/https?:\/\//.test(strip(read(f))), `${f}: no URL`);
  assert.match(code, /createRpc\(\{ urls: \[BT_ARCHIVE\], post: histPost,/);
  assert.match(code, /createRpc\(\{ urls: \[BT_RPC, BT_RPC_FALLBACK\],/);
  assert.match(code, /historicalBudgetAt\(\)/);
  assert.match(code, /Date\.now\(\) - at < NET_PAUSE_MS/);
  assert.match(code, /export const GROUP_GAP_MS = 2 \* 60_000;/);
  // the cached functions' bodies call no other cached function (the nested unstable_cache bypass)
  for (const m of code.matchAll(/= cached\(([\s\S]*?)\n\);/g)) assert.ok(!/Cached\(/.test(m[1]), m[1].slice(0, 60));
  // the page never reads any of it: nothing under the hub page imports the reads or the route
  const hub = "app/(swarm)/swarm/hub/";
  for (const f of readdirSync(new URL(hub, root), { recursive: true }).filter((f) => /\.tsx?$/.test(f))) {
    assert.ok(!/sources-shorters|api\/hub\/shorters\/route/.test(read(`${hub}${f}`)), f);
  }
  // the client fetches the route by its path only, and imports the model's pure functions, never the reads
  const wallet = read(FILES.wallet);
  assert.match(wallet, /fetch\("\/swarm\/api\/hub\/shorters", \{ headers: \{ accept: "application\/json" \} \}\)/);
  assert.ok(!/sources/.test(wallet) && !/sources/.test(read(FILES.detail)));
});

// ---------- 14. The detail

test("14 the detail: owner buttons after hydration only, one hidden description, the region, Escape, retries, a lazy chunk", () => {
  const wallet = read(FILES.wallet);
  const detail = read(FILES.detail);
  const table = read(FILES.table);
  const panel = read(FILES.panel);
  assert.match(wallet, /^"use client";$/m);
  assert.match(detail, /^"use client";$/m);
  // the server table and panel stay server components, with no link and no href
  for (const f of [table, panel]) {
    assert.ok(!/"use client"/.test(f));
    assert.ok(!/href|<a\b|Link\b/.test(f));
  }
  // the mounted flag: before hydration (and without JavaScript) the owner is today's plain text
  assert.match(wallet, /useSyncExternalStore\(\s*noop,\s*\(\) => true,\s*\(\) => false\s*\)/);
  // before hydration the owner is plain text in the button's own box (.sh-wo), so hydration moves no column (review)
  assert.match(wallet, /if \(!mounted \|\| !row\) return <span className="sh-wo">\{text\}<\/span>;/);
  assert.match(wallet, /aria-expanded=\{open\}/);
  assert.match(wallet, /aria-controls=\{open \? DETAIL_ID : undefined\}/);
  assert.match(wallet, /aria-describedby=\{DESC_ID\}/);
  assert.match(wallet, /<span id=\{DESC_ID\} className="sr-only" hidden>\s*Opens this wallet&apos;s holdings and 30 day change\s*<\/span>/);
  assert.match(wallet, /<span className="sr-only">, open wallet<\/span>/);
  assert.match(wallet, /const RETRY_MS = \[12_000, 30_000\];/);
  assert.match(wallet, /const AGAIN_MS = 30_000;/);
  assert.match(wallet, /const loadDetail = \(\) => import\("\.\/ShortWalletDetail"\);/);
  assert.match(wallet, /const Detail = \{ View: lazy\(loadDetail\) \};/);
  // the frame (in the page's code): the region named "Wallet 5GuRL…RiuaC", Copy, Close, Escape, the states
  assert.match(wallet, /role="region" aria-labelledby=\{`\$\{DETAIL_ID\}-t`\} aria-busy=\{busy \? "true" : undefined\}/);
  assert.match(wallet, /Wallet<span className="sr-only"> \{shortOwner\(k\)\}<\/span>/);
  assert.match(wallet, /aria-label="Close wallet"/);
  assert.match(wallet, /if \(e\.key === "Escape"\) \{/);
  assert.match(wallet, /aria-live="polite"/);
  assert.match(wallet, /\{copied \? "Copied" : "Copy"\}/);
  assert.match(wallet, /setTimeout\(\(\) => setSaid\(""\), 2_000\)/);
  // no clipboard API: the address is selected and copied the old way, else "Selected" is said (review)
  assert.match(wallet, /ok = document\.execCommand\("copy"\);/);
  assert.match(wallet, /say\(ok \? "Copied" : "Selected"\);/);
  // a failed lazy chunk says so (Turbopack keeps the failure until a reload) instead of an empty detail (review)
  assert.match(wallet, /this\.state\.failed \? <p className="p-msg sh-wmsg">Unavailable\. Reload the page\.<\/p> : this\.props\.children/);
  // the open wallet is kept by address and netuid (hostRow), never by a row's place (review)
  assert.match(wallet, /host: hostRow\(s\.open, t\.wallets, t\.rows\)/);
  assert.ok(!/\.r === r|r=\{i\}/.test(wallet + table));
  assert.match(wallet, /<p className="p-msg sh-wmsg">Unavailable\. The Bittensor chain did not answer\.<\/p>/);
  assert.match(wallet, /`Not among the \$\{num\(SHORTERS_TOP\)\} largest shorters at block \$\{num\(answer\.now\.block\)\}`/);
  // the breakdown (the lazy chunk)
  assert.match(detail, /label="Holdings view"/);
  assert.match(detail, /className="sh-wbar" aria-hidden="true"/);
  assert.match(detail, /<details className="sh-lim sh-whow">/);
  assert.match(detail, /How to read this wallet/);
  assert.match(table, /<OwnerButton w=\{r\.w\} text=\{r\.owner\} \/>/);
  assert.match(table, /<WalletRow key=\{r\.key\} w=\{r\.w\} n=\{r\.n\} more=\{more\}>/);
  assert.match(table, /<ShortWallets wallets=\{wallets\} rows=\{hosts\}>/);
  assert.match(panel, /wallets=\{topShorters\(data, SHORTERS_TOP\)\.map\(\(t\) => t\.owner\)\}/);
});

// ---------- 15. Copy

test("15 copy: the new strings have no dash, no n/a, none of the banned phrases and no cadence; the panel's Owner line", () => {
  const strings = [];
  const add = (x) => {
    if (typeof x === "string") strings.push(x);
    else if (Array.isArray(x)) x.forEach(add);
    else if (x && typeof x === "object") Object.values(x).forEach(add);
  };
  for (const a of [FX.answer, SYN]) {
    for (const w of a.wallets) {
      const v = walletView(a, w.k);
      add([walletTiles(v), walletBar(v), walletNowRows(v, NAMES), wallet30Rows(v, NAMES), walletShortRows(v, NAMES), walletHow(v)]);
    }
  }
  assert.ok(strings.length > 500);
  const jsx = (f) => [...read(f).matchAll(/>([^<>{}]+)</g), ...read(f).matchAll(/"([^"\n]*[A-Za-z][^"\n]*)"/g)].map((m) => m[1]);
  strings.push(...jsx(FILES.wallet), ...jsx(FILES.detail));
  const owner = shortsHow(FX.built).find((h) => h.term === "Owner").text;
  strings.push(owner);
  for (const s of strings) {
    assert.ok(!/[–—]/.test(s), s);
    assert.ok(!/\bn\/a\b/i.test(s), s);
    assert.ok(!/locked in|forever|for life|lifetime|coming soon/i.test(s), s);
    assert.ok(!/\b\d+\s*(?:min|mins|minutes|seconds|s)\b(?! a block)|every (?:minute|hour|\d)|refresh/i.test(s) || /^[\w-]+$/.test(s), s);
    assert.ok(!/taostats/i.test(s), s);
  }
  assert.equal(
    owner,
    "The coldkey that holds the short, its first and last 5 characters. The 10 holders with the most open short value open a breakdown of their wallet: what it holds now and how its value changed over 30 days.",
  );
  // fewer holders than 10: the line counts them; one holder
  const two = { ...FX.built, shorts: FX.built.shorts.filter((s) => s.owner === W1 || s.owner === W2) };
  assert.match(shortsHow(two).find((h) => h.term === "Owner").text, / The 2 holders with the most open short value open a breakdown/);
  const one = { ...FX.built, shorts: FX.built.shorts.filter((s) => s.owner === W1) };
  assert.match(shortsHow(one).find((h) => h.term === "Owner").text, / The holder opens a breakdown/);
});

// ---------- 16 to 20. Review fixes (Dec 16, 2026)

test("16 the open wallet follows its address and netuid across the hub's refresh, never a row's place", () => {
  const A = "5Aaaa", Bw = "5Bbbb", C = "5Cccc";
  // the page copy: A has rows on SN39 and SN4 (in that order), B on SN28
  const wallets = [A, Bw];
  const rows = [[39, 4], [28]];
  const open = { k: A, n: 4 };
  assert.deepEqual(hostRow(open, wallets, rows), { w: 0, n: 4 });
  // a refresh re-sorts the rows (SN4 now before SN39) and the wallets (B now ranks first): the same short hosts it
  assert.deepEqual(hostRow(open, [Bw, A], [[28], [4, 39]]), { w: 1, n: 4 });
  // the old code kept a row's place: at index 1 after the re-sort sat another short, so the detail moved under it
  // the short left the table, the wallet still has rows: its first row hosts the breakdown
  assert.deepEqual(hostRow(open, [Bw, A], [[28], [39]]), { w: 1, n: 39 });
  // the wallet is no longer among the 10, or shows no row: nothing hosts it (the store then closes it)
  assert.equal(hostRow(open, [Bw, C], [[28], [7]]), null);
  assert.equal(hostRow(open, [A], [[]]), null);
  assert.equal(hostRow(null, wallets, rows), null);
  // the table hands the client each wallet's rows by netuid, in table order (ShortRow.n with ShortRow.w)
  const names = new Map(Object.entries(FX.answer.names).map(([k, v]) => [Number(k), v]));
  const table = shortsRows(FX.built, names);
  for (const r of table) {
    if (r.w === undefined) assert.equal(r.n, undefined);
    else assert.equal(r.key, `${r.n}-${topShorters(FX.built, SHORTERS_TOP)[r.w].owner}`);
  }
  // the CSS: the server's owner span has the button's own box, the phone owner keeps its line height, phone detail rows 44 px
  const css = read("app/(swarm)/swarm/hub/charts-bittensor.css");
  assert.match(css, /^\.sh-wb, \.sh-wo \{ display: inline-flex; align-items: center; gap: 6px; margin: 0 -4px; padding: 0 4px; \}$/m);
  assert.match(css, /^\.sh-wb::after, \.sh-wo::after \{$/m);
  assert.match(css, /^\.sh-wo::after \{ visibility: hidden; \}$/m);
  assert.match(css, /\.sh-own \.sh-wb \{ position: static; min-height: 0; \}/);
  assert.match(css, /\.sh-x \.sh-wx :is\(th, td\), \.sh-x \.sh-wx tbody :is\(th, td\) \{ height: 44px; padding: 5px 8px; \}/);
});

test("17 the day block's prices and hash: no archive lookup within a retry gap, reads in flight shared, a failure gapped", async () => {
  let t = 1_000_000;
  const reads = [];
  let fail = null;
  const page = new Map();
  const retry = new Map();
  const g = gatedRead({
    read: async (block) => {
      reads.push(block);
      if (fail) throw fail;
      return { block, prices: [] };
    },
    clock: () => t,
    retryMs: 300_000,
    inFlight: (b) => page.get(b),
    retryAt: (b) => retry.get(b),
    failed: (b, until) => retry.set(b, until),
  });
  // a read the page already runs is shared: no read of its own; a page read that failed (null) holds the route back
  page.set(1, Promise.resolve({ block: 1, prices: ["page"] }));
  assert.deepEqual(await g(1), { block: 1, prices: ["page"] });
  page.set(2, Promise.resolve(null));
  await assert.rejects(g(2), (e) => e instanceof ShortersDeferred && e.name === "Deferred");
  page.clear();
  assert.deepEqual(reads, []);
  // a failed read starts the gap (shared with the page's own reads): no lookup again until it ends
  fail = Object.assign(new Error("timeout"), { name: "ChainError" });
  await assert.rejects(g(3), /timeout/);
  assert.equal(retry.get(3), t + 300_000);
  await assert.rejects(g(3), ShortersDeferred);
  t += 299_999;
  await assert.rejects(g(3), ShortersDeferred);
  assert.deepEqual(reads, [3], "one read, none within the gap");
  t += 1;
  fail = null;
  assert.deepEqual(await g(3), { block: 3, prices: [] });
  // the last value is kept in memory: asked again, no lookup at all
  assert.deepEqual(await g(3), { block: 3, prices: [] });
  assert.deepEqual(reads, [3, 3]);
  // two asks at once share one read
  await Promise.all([g(4), g(4)]);
  assert.deepEqual(reads, [3, 3, 4]);
  // a read held back inside its cached function (the archive backing off) starts no gap
  fail = Object.assign(new Error("held back"), { name: "Deferred" });
  await assert.rejects(g(5), /held back/);
  assert.equal(retry.get(5), undefined);
  // the wiring: the route's day entry shares hub-bt-day-v1 and makes no archive read while this instance backs off
  const sources = read("lib/hub/sources.ts");
  const m = sources.match(/const btDayRouteCached = cached\(([\s\S]*?)\n\);/);
  assert.ok(m, "the route's view of the day entries");
  assert.match(m[1], /if \(at > 0 && Date\.now\(\) - at < NET_PAUSE_MS\) \{\s*return Promise\.reject\(/);
  assert.match(m[1], /\["hub-bt-day-v1"\],\s*\{ revalidate: false, tags: \["hub-bt-day"\] \},?$/);
  assert.match(sources, /export function daySample\(block: number\): Promise<AlphaSample> \{\s*return btDayRouteCached\(block\);\s*\}/);
  const reads2 = read(FILES.reads);
  assert.match(reads2, /daySample: \(block\) => daySampleGated\(block\),/);
  assert.match(reads2, /blockHash: \(block\) => blockHashGated\(block\),/);
  assert.match(reads2, /const daySampleGated = gatedRead\(\{\s*read: \(block\) => daySample\(block\),[\s\S]*?inFlight: dayReadHooks\.inFlight,\s*retryAt: dayReadHooks\.retryAt,\s*failed: dayReadHooks\.failed,/);
});

test("18 the batch loader: misses that arrive during a group's read go right after it; a new group waits for the gap; none while backing off", async () => {
  let t = 0;
  let off = false;
  const timers = [];
  const groups = [];
  let release;
  const gate = new Promise((r) => (release = r));
  const load = batchLoader({
    read: async (dayBlock, hash, keys) => {
      groups.push(keys);
      if (groups.length === 1) await gate;
      return new Map(keys.map((k) => [k, { k }]));
    },
    backingOff: () => off,
    clock: () => t,
    collectMs: 100,
    gapMs: 120_000,
    later: (fn) => timers.push(fn),
  });
  const fire = () => timers.splice(0).forEach((f) => f());
  const tick = () => new Promise((r) => setImmediate(r));
  // one request: 10 lookups end within the window, 2 more after it, while the first group is being read
  const first = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"].map((k) => load(9_525_600, k, "0xh"));
  fire();
  await tick();
  const late = ["k", "l"].map((k) => load(9_525_600, k, "0xh"));
  t += 150;
  fire();
  await tick();
  assert.equal(groups.length, 1, "the second group waits for the first, it is not held back for 2 minutes");
  release();
  const got = await Promise.all([...first, ...late]);
  assert.deepEqual(got.map((e) => e.k), ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"]);
  assert.deepEqual(groups, [["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"], ["k", "l"]]);
  // a separate request after both groups ended, within the gap: held back (Deferred, never cached)
  t += 1_000;
  const held = load(9_525_600, "m", "0xh");
  fire();
  await assert.rejects(held, ShortersDeferred);
  // after the gap it runs; while backing off it does not
  t += 120_000;
  off = true;
  const paused = load(9_525_600, "n", "0xh");
  fire();
  await assert.rejects(paused, ShortersDeferred);
  off = false;
  const two = [load(9_525_600, "n", "0xh"), load(9_525_600, "n", "0xh")];
  assert.equal(two[0], two[1], "one wallet asked twice shares its read");
  fire();
  assert.deepEqual((await two[0]).k, "n");
  assert.equal(groups.length, 3);
  // the launch block's second part goes in POSTs of 20 calls at most (1 + S calls for S shorts open then)
  assert.equal(THEN_SHORT_CALLS_PER_POST, 20);
  assert.match(read(FILES.reads), /sendAll\(rpc, thenShortCalls\(b, hash, keys\), THEN_SHORT_CALLS_PER_POST\)/);
});

test("19 a wallet worth under 0.01 τ at the day block is New; wallet amounts round before they pick their format", () => {
  const dust = { ...SYN, wallets: [{ ...SYN.wallets[0], free: [0.000000501, 20], subnets: [[5, 0, 1500]], shorts: [] }] };
  const v = walletView(dust, "5Syn");
  assert.ok(v.has30 && v.isNew && v.totalThen > 0 && v.totalThen < NEW_UNDER_TAO);
  const tiles = walletTiles(v);
  assert.deepEqual(tiles.map((x) => x.label), ["Value on Nov 17 and now", "Change 30D", "Shorts P&L if closed"]);
  assert.deepEqual(tiles[0].cols[0], { key: "Nov 17", value: "<0.01" });
  assert.deepEqual([tiles[1].value, tiles[1].sub], ["New", "Under 0.01 τ on Nov 17"]);
  assert.ok(!tiles.some((x) => /%/.test(x.sub ?? "")), "no percent of a dust value");
  // exactly empty keeps its words; 0.01 τ and up is not New
  const empty = walletView({ ...dust, wallets: [{ ...dust.wallets[0], free: [0, 20] }] }, "5Syn");
  assert.equal(walletTiles(empty)[1].sub, "Empty on Nov 17");
  assert.ok(!walletView({ ...dust, wallets: [{ ...dust.wallets[0], free: [0.01, 20] }] }, "5Syn").isNew);
  assert.match(walletHow(v).find((h) => h.term === "New").text, /^A wallet that held nothing then, or under 0\.01 τ, shows New in place of a change\.$/);
  assert.equal(walletTao(999.995), "1,000");
  assert.equal(walletTao(999.994), "999.99");
  assert.equal(walletTao(-0.001), "0");
  assert.equal(walletTao(-1e-12), "0");
  assert.equal(walletTao(0.004), "<0.01");
  assert.equal(walletTao(1234.5), "1,235");
});

test("20 the route: the 30D wait starts after the head read; reads that do not fit fall back; a throw answers the 503 with headers", async () => {
  // a slow head read (60 ms on a 50 ms wait) still leaves the whole wait for the 30D part
  let t = 0;
  const { d } = deps({
    now: async (data) => {
      t += 60;
      return nowFrom(FX.answer, data);
    },
    clock: () => t,
    wait: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 200)).unref()),
  });
  const r = await readShorters(d, { waitMs: 50, last: null });
  assert.equal(r.answer.complete, true, "the entries were in time: the head read's 60 ms did not use up the wait");
  // a head read that misses a wallet asked (bad data in buildAnswer): the last answer, else down, never a throw
  const bad = deps({ now: async (data) => ({ ...nowFrom(FX.answer, data), holdings: new Map() }) }).d;
  assert.equal((await readShorters(bad, { waitMs: 50, last: null })).kind, "down");
  const f = await readShorters(bad, { waitMs: 50, last: r.answer });
  assert.ok(f.kind === "ok" && f.fallback && f.answer === r.answer);
  const code = read(FILES.route);
  assert.match(code, /try \{\s*r = await getShortersAnswer\(\);\s*\} catch \(error\) \{[\s\S]*?r = \{ kind: "down" \};\s*\}/);
});
