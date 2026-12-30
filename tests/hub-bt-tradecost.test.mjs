// The trade cost of the subnet screener's detail (TAO hub B4, Dec 15, 2026; lib/hub/tradeCost.ts): a buy's one-way
// loss against spot, fee in, checked against the chain's own simulator on 6 subnets x 3 sizes at block 9,721,897
// (bt-slip-2026-12-14.json: the slip probe's chain answers and each pool read at that block), the fee 0 and weights 0.5
// edges, and which pools get no cost (root, no alpha in, no fee rate) so the detail leaves the column out.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COST_SIZE, COST_SIZES, FEE_UNIT, alphaOut, buyCost, poolOf, quote, sizeWords, taoOut, tradeCosts } from "../lib/hub/tradeCost.ts";
import { screenerItems } from "../lib/hub/bittensorScreener.ts";

const SLIP = JSON.parse(readFileSync(new URL("./fixtures/hub/bt-slip-2026-12-14.json", import.meta.url), "utf8"));
const RAO = 1e9;
const tao = (rao) => Number(BigInt(rao)) / RAO;

/** A fixture pool as a screener row reads it: TAO amounts and the fee rate as stored. */
const rowOf = (p) => ({ netuid: p.netuid, priceTao: tao(p.priceRao), poolTao: tao(p.taoInRao), alphaInTao: tao(p.alphaInRao), feeRate: p.feeRate });
const POOLS = new Map(SLIP.pools.map((p) => [p.netuid, poolOf(rowOf(p))]));

test("the fixture: 6 subnets, 3 buys each at 10, 100 and 1,000 TAO, one block", () => {
  assert.equal(SLIP.block, 9_721_897);
  assert.deepEqual(SLIP.pools.map((p) => p.netuid), [64, 51, 4, 90, 138, 16]);
  assert.equal(SLIP.buys.length, 18);
  assert.deepEqual([...COST_SIZES], [10, 100, 1_000]);
  assert.equal(COST_SIZE, COST_SIZES[1]);
  for (const p of SLIP.pools) {
    assert.equal(p.feeRate, 33);
    assert.ok(POOLS.get(p.netuid), `SN${p.netuid} can be priced`);
    assert.deepEqual(SLIP.buys.filter((b) => b.netuid === p.netuid).map((b) => b.sizeTao), [10, 100, 1_000]);
  }
});

test("alpha out matches the chain's simulator within 1e-6 relative on all 18 buys", () => {
  let worst = 0;
  for (const b of SLIP.buys) {
    const pool = POOLS.get(b.netuid);
    const chain = tao(b.alphaOutRao);
    const ours = alphaOut(pool, b.sizeTao);
    const rel = Math.abs(ours - chain) / chain;
    worst = Math.max(worst, rel);
    assert.ok(rel < 1e-6, `SN${b.netuid} ${b.sizeTao} TAO: ${ours} vs chain ${chain} (${rel})`);
    // the chain rounds its answer down to the rao: ours is never below it by more than the tolerance
    assert.ok(ours >= chain * (1 - 1e-6));
    // and the cost from the chain's alpha matches ours within 1e-6 (the detail shows it to 0.01%, 1e-4)
    const chainCost = 1 - (pool.price * chain) / b.sizeTao;
    const ourCost = buyCost(pool, b.sizeTao);
    assert.ok(Math.abs(ourCost - chainCost) <= 1e-6, `SN${b.netuid} ${b.sizeTao} TAO cost ${ourCost} vs ${chainCost}`);
  }
  assert.ok(worst > 0 && worst < 1e-6);
});

test("the fee the chain took is S x 33 / 65,535, the fee the formula takes", () => {
  for (const b of SLIP.buys) {
    const fee = tao(b.taoFeeRao);
    assert.ok(Math.abs(fee - (b.sizeTao * 33) / FEE_UNIT) < 2e-9, `SN${b.netuid} ${b.sizeTao}: ${fee}`);
  }
});

test("the archive's own simulator at the block answered as the rows (SN64 and SN16 at 100 TAO)", () => {
  for (const s of SLIP.archiveSims) {
    const row = SLIP.buys.find((b) => b.netuid === s.netuid && b.sizeTao === s.sizeTao);
    assert.equal(s.alphaOutRao, row.alphaOutRao);
  }
});

test("costs rise with size, sit in [0, 1), and the 100 TAO costs read as the detail shows them", () => {
  const shown = {};
  for (const p of SLIP.pools) {
    const tc = tradeCosts(rowOf(p));
    assert.ok(tc);
    assert.ok(tc[0] > 0 && tc[0] < tc[1] && tc[1] < tc[2] && tc[2] < 1, `SN${p.netuid}: ${tc}`);
    // never below the fee alone
    assert.ok(tc[0] > 33 / FEE_UNIT);
    shown[p.netuid] = (tc[1] * 100).toFixed(2);
  }
  // the deepest pool costs least, the thinnest most (SN64 186,430 TAO in the pool, SN16 121.6 TAO)
  assert.deepEqual(shown, { 64: "0.10", 51: "0.11", 4: "0.12", 90: "1.89", 138: "35.42", 16: "45.14" });
});

test("a sell of alpha worth 100 TAO at spot costs what the buy does while the weights are 0.5 (to 4 decimals)", () => {
  for (const s of SLIP.sells) {
    const pool = POOLS.get(s.netuid);
    const sold = tao(s.alphaInRao);
    // alpha worth 100 TAO at spot, to the rao
    assert.ok(Math.abs(sold * pool.price - 100) < 1e-6, `SN${s.netuid}`);
    const sellCost = 1 - tao(s.taoOutRao) / 100;
    assert.ok(Math.abs(sellCost - buyCost(pool, 100)) < 1e-4, `SN${s.netuid}: sell ${sellCost} vs buy ${buyCost(pool, 100)}`);
  }
});

test("fee 0 and weights 0.5: the constant product x S / (y + S), and the fee alone on a near infinite pool", () => {
  // weights 0.5: spot p = y / x, so the exponent y / (p x) is 1
  const x = 2_000_000;
  const y = 50_000;
  const pool = poolOf({ netuid: 7, priceTao: y / x, poolTao: y, alphaInTao: x, feeRate: 0 });
  assert.deepEqual(pool, { alphaIn: x, taoIn: y, price: y / x, fee: 0 });
  for (const S of [10, 100, 1_000, 25_000]) {
    const cp = (x * S) / (y + S);
    assert.ok(Math.abs(alphaOut(pool, S) - cp) / cp < 1e-12, `S ${S}`);
    // fee 0: the cost is the price impact alone, S / (y + S)
    assert.ok(Math.abs(buyCost(pool, S) - S / (y + S)) < 1e-12, `S ${S}`);
  }
  // with the chain's fee, the same pool costs the fee more on top (1 - (1 - f) y / (y + S(1 - f)))
  const f = 33 / FEE_UNIT;
  const fee = poolOf({ netuid: 7, priceTao: y / x, poolTao: y, alphaInTao: x, feeRate: 33 });
  for (const S of [10, 100, 1_000]) {
    const want = 1 - ((1 - f) * y) / (y + S * (1 - f));
    assert.ok(Math.abs(buyCost(fee, S) - want) < 1e-12, `S ${S}`);
  }
  // a pool of 1e12 TAO: the cost is the fee, to the precision expm1 and log1p keep
  const deep = poolOf({ netuid: 7, priceTao: 0.5, poolTao: 1e12, alphaInTao: 2e12, feeRate: 33 });
  assert.ok(Math.abs(buyCost(deep, 10) - f) < 1e-10);
  const free = poolOf({ netuid: 7, priceTao: 0.5, poolTao: 1e12, alphaInTao: 2e12, feeRate: 0 });
  assert.ok(buyCost(free, 10) >= 0 && buyCost(free, 10) < 1e-10);
});

test("weights other than 0.5 follow the balancer exponent (a 0.8 / 0.2 pool)", () => {
  // w_alpha / w_tao = p x / y: weights 0.8 alpha / 0.2 TAO give p = 4 y / x and an exponent of 1 / 4
  const x = 1_000_000;
  const y = 10_000;
  const p = (4 * y) / x;
  const pool = poolOf({ netuid: 9, priceTao: p, poolTao: y, alphaInTao: x, feeRate: 0 });
  for (const S of [10, 100, 1_000]) {
    const want = x * (1 - (y / (y + S)) ** 0.25);
    assert.ok(Math.abs(alphaOut(pool, S) - want) / want < 1e-12, `S ${S}`);
  }
});

test("no cost where the pool cannot be priced: root, no alpha in, no TAO in, no price, no fee rate", () => {
  const ok = rowOf(SLIP.pools[0]);
  assert.ok(tradeCosts(ok));
  const none = [
    { ...ok, netuid: 0 },
    { ...ok, netuid: -1 },
    { ...ok, netuid: 1.5 },
    { ...ok, alphaInTao: undefined },
    { ...ok, alphaInTao: null },
    { ...ok, alphaInTao: 0 },
    { ...ok, poolTao: null },
    { ...ok, poolTao: 0 },
    { ...ok, poolTao: Number.NaN },
    { ...ok, priceTao: null },
    { ...ok, priceTao: 0 },
    { ...ok, feeRate: undefined },
    { ...ok, feeRate: null },
    { ...ok, feeRate: 1.5 },
    { ...ok, feeRate: -1 },
    { ...ok, feeRate: FEE_UNIT },
  ];
  for (const r of none) {
    assert.equal(poolOf(r), null, JSON.stringify(r));
    assert.equal(tradeCosts(r), null, JSON.stringify(r));
  }
  // a size that is not a positive number has no cost
  const pool = POOLS.get(64);
  for (const S of [0, -10, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(buyCost(pool, S), null);
});

test("the screener's items carry the three costs from the snapshot's own pool, and none where it cannot be priced", () => {
  const base = { name: "x", marketCapTao: 1_000, emissionShare: null, emissionOn: true, started: true };
  const rows = [
    { ...rowOf(SLIP.pools[0]), ...base },
    { ...rowOf(SLIP.pools[5]), ...base },
    // a snapshot cached before hub-bittensor-v3: no alpha in, no fee rate
    { netuid: 3, priceTao: 0.01, poolTao: 5_000, ...base },
  ];
  const items = screenerItems({ rows, registeredAt: null, recent: null, ids: null, month: null });
  for (const [i, it] of items.slice(0, 2).entries()) {
    const want = tradeCosts(rows[i]);
    assert.equal(it.tc.length, 3);
    it.tc.forEach((c, k) => assert.equal(c, Number(want[k].toPrecision(6))));
  }
  assert.equal(items[0].tc[1].toFixed(6), "0.001039");
  assert.ok(!("tc" in items[2]));
  assert.equal(sizeWords(10), "10 τ");
  assert.equal(sizeWords(100), "100 τ");
  assert.equal(sizeWords(1_000), "1,000 τ");
});

test("the screener's How line for Cost 100τ fits one line from a 390 px phone, its block number never alone (Dec 15 review)", () => {
  // the dd holds about 50 characters on a phone of 390 px or wider and 37 at 320 px; the old text, "a 100 τ buy against
  // spot, swap fee in, pool at block 9,724,349" (62), left "9,724,349" alone on its second line at 390 and 1,440 px
  const src = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/Screener.tsx", import.meta.url), "utf8");
  const m = src.match(/term: `Cost \$\{COST_SIZE\} τ`, text: `([^`]+)`/);
  assert.ok(m, "the Cost line");
  const text = m[1]
    .replace("${sizeWords(COST_SIZE)}", sizeWords(COST_SIZE))
    .replace(/\\u00a0/g, "\u00a0")
    .replace("${num(block)}", "10,000,000");
  assert.ok(!text.includes("${"), text);
  assert.ok(text.length <= 48, `${text.length} characters: ${text}`);
  // the number is bound to "block" by a no-break space: at 320 px the second line is "block 10,000,000"
  const words = text.split(" ");
  assert.equal(words.at(-1), "block\u00a010,000,000");
  assert.equal(text, "100 τ buy against spot, fee in, block\u00a010,000,000");
});

test("what a trade gets, either way, and what the trade itself costs (the Terminal's buy and sell)", () => {
  const pool = POOLS.get(64);
  const buy = quote(pool, false, 100);
  assert.equal(buy.get, alphaOut(pool, 100));
  // the fee apart, it is what the cost says
  assert.ok(Math.abs(1 - (1 - buy.impact) * (1 - pool.fee) - buyCost(pool, 100)) < 1e-12);
  // sold again at once it brings back the same less what two trades cost, and never more
  const back = quote({ ...pool, alphaIn: pool.alphaIn - buy.get, taoIn: pool.taoIn + 100, price: ((pool.price * pool.alphaIn) / pool.taoIn) * ((pool.taoIn + 100) / (pool.alphaIn - buy.get)) }, true, buy.get);
  assert.ok(back.get < 100 && back.get > 100 * (1 - 2.2 * pool.fee), `${back.get}`);
  // a bigger one moves the price more, a small one next to nothing
  const sold = [1, 1e3, 1e5].map((x) => quote(pool, true, x));
  assert.ok(sold[0].impact < 1e-5 && sold[0].impact < sold[1].impact && sold[1].impact < sold[2].impact);
  assert.equal(sold[1].get, taoOut(pool, 1e3));
  for (const none of [0, -1, NaN, Infinity]) assert.equal(quote(pool, false, none), null);
});
