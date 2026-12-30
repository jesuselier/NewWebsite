// What a buy costs on a subnet's pool (TAO hub B4, Dec 15, 2026): the one-way loss against the spot price on a buy of
// S TAO, the swap fee included, from the 5-minute snapshot's own numbers (never the live price). The subnet screener's
// detail shows it for 100 TAO ("Cost 100τ", in the split tile Market cap and liquidity) and the screener's How to read
// this for 10, 100 and 1,000 TAO on the open subnet. Pure: no run-time imports, so the tests load it with Node's type
// stripping and the browser bundle may use it.
//
// Pools are balancer pools (opentensor/subtensor, pallets/swap/src/pallet/balancer.rs): x alpha (SubnetAlphaIn) against
// y TAO (SubnetTAO) with weights w_alpha and w_tao, spot price p = (w_alpha y) / (w_tao x), so w_alpha / w_tao =
// p x / y. The chain takes the fee from the TAO paid in (Swap.FeeRate parts of 65,535: 33 = 0.0504%, every subnet on
// Dec 14, 2026; the chain's tao_fee was S x 33 / 65,535 exactly), so a buy of S TAO gives
//   alpha out = x (1 - (y / (y + S (1 - f)))^(y / (p x)))
//   cost      = 1 - p x alpha out / S
// written below with expm1 and log1p, so a small buy on a deep pool keeps its precision. Checked against the chain's
// own simulator (SwapRuntimeApi_sim_swap_tao_for_alpha) on 6 subnets x 3 sizes at block 9,721,897 (probe-trader
// slip.mjs; tests/hub-bt-tradecost.test.mjs): largest relative gap in alpha out 3.3e-7, the chain rounding its answer
// down to the rao. The cost is good to about 5e-7 absolute (the test holds it to 1e-6), not 1e-6 relative: the price
// is read in rao, so the exponent y / (p x) is a hair off and a small cost on a deep pool can sit 1e-4 off in relative
// terms (Dec 15 review: SN88 at 10 TAO 0.00238125 against the chain's 0.00238145); the detail shows 0.01% steps (1e-4).
// With every pool at weights of 0.5 (all 138 read 0.4999996 to 0.5000001 that day) the exponent is 1 and this is the
// constant product x S' / (y + S'); a sell of alpha worth S at spot costs the same while the weights are 0.5.
//
// Which pools can be priced: a subnet's (netuid 1 and up) with alpha in the pool, TAO in the pool, a spot price and a
// fee rate read. Root (netuid 0) is a stable pool (SubnetMechanism 0: one TAO for one alpha, no curve) and has no
// cost here; registration requires the dynamic mechanism (subnets/subnet.rs) and every one of the 138 subnets read
// mechanism 1 (probe P1, Dec 14, 2026), so no other stable subnet can exist. A snapshot cached before hub-bittensor-v3
// has no alpha in, and an unread fee rate is null: no cost then, never a guess.

/** Swap.FeeRate's denominator: the stored rate is parts of 65,535 (u16::MAX). */
export const FEE_UNIT = 65_535;

/** The buys the screener prices, in TAO: How to read this shows all three, the detail's column the middle one. */
export const COST_SIZES = [10, 100, 1_000] as const;

/** The detail's column: a 100 TAO buy (COST_SIZES[1]). */
export const COST_SIZE = 100;

/** A pool as the formula reads it: alpha and TAO in the pool, the spot price (TAO per alpha), the fee (a fraction). */
export type Pool = { alphaIn: number; taoIn: number; price: number; fee: number };

/** What a pool is read from: a screener or snapshot row (TAO amounts and the fee rate as stored). */
export type PoolInput = {
  netuid: number;
  priceTao: number | null;
  poolTao: number | null;
  alphaInTao?: number | null;
  feeRate?: number | null;
};

const pos = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** The pool behind a row, or null when it cannot be priced: root, or no alpha in, TAO in, price or fee rate. */
export function poolOf(r: PoolInput): Pool | null {
  if (!(Number.isInteger(r.netuid) && r.netuid > 0)) return null;
  const raw = r.feeRate;
  if (!pos(r.alphaInTao) || !pos(r.poolTao) || !pos(r.priceTao)) return null;
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0 || raw >= FEE_UNIT) return null;
  return { alphaIn: r.alphaInTao, taoIn: r.poolTao, price: r.priceTao, fee: raw / FEE_UNIT };
}

/** Alpha a buy of `sizeTao` TAO takes out of the pool, after the fee (the chain's alpha_amount, before its rounding). */
export function alphaOut(pool: Pool, sizeTao: number): number {
  const { alphaIn: x, taoIn: y, price: p, fee: f } = pool;
  const paid = sizeTao * (1 - f);
  // x (1 - (y / (y + paid))^(y / (p x))), as -x expm1(-(y / (p x)) log1p(paid / y))
  return -x * Math.expm1(-(y / (p * x)) * Math.log1p(paid / y));
}

/** TAO a sale of `tokens` brings out of it, after the fee, which the chain takes from the tokens. */
export function taoOut(pool: Pool, tokens: number): number {
  const { alphaIn: x, taoIn: y, price: p, fee: f } = pool;
  return -y * Math.expm1(((p * x) / y) * -Math.log1p((tokens * (1 - f)) / x));
}

/** What a trade gets (tokens for TAO, or TAO for tokens) and by how much the trade itself moves the price against it, the fee apart; null: nothing to trade. */
export function quote(pool: Pool, sell: boolean, amount: number): { get: number; impact: number } | null {
  if (!pos(amount)) return null;
  const get = sell ? taoOut(pool, amount) : alphaOut(pool, amount);
  const fair = (sell ? amount * pool.price : amount / pool.price) * (1 - pool.fee);
  return pos(get) ? { get, impact: Math.max(0, 1 - get / fair) } : null;
}

/** The one-way cost of a buy of `sizeTao` TAO against the spot price, fee included, as a fraction (0.001 = 0.10%). */
export function buyCost(pool: Pool, sizeTao: number): number | null {
  if (!pos(sizeTao)) return null;
  const c = 1 - (pool.price * alphaOut(pool, sizeTao)) / sizeTao;
  return Number.isFinite(c) && c >= 0 && c < 1 ? c : null;
}

/** A row's costs at COST_SIZES (10, 100 and 1,000 TAO), or null when its pool cannot be priced. */
export function tradeCosts(r: PoolInput): [number, number, number] | null {
  const pool = poolOf(r);
  if (!pool) return null;
  const [a, b, c] = COST_SIZES.map((s) => buyCost(pool, s));
  return a === null || b === null || c === null ? null : [a, b, c];
}

/** A size in words for a key or a How line: "10 τ", "1,000 τ". */
export function sizeWords(sizeTao: number): string {
  return `${String(sizeTao).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} τ`;
}
