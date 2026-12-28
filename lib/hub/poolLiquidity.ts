import type { Tone } from "./subnetFacts.ts";

// Whether a subnet's pool gains or loses TAO (Dec 28, 2026, Jesus: "Leaking liquidity from the pool tax is also a good
// data point / If it's gaining or losing against emissions"): what emissions put in the pool against what the pool
// liquidity tax burns from it. Pure arithmetic, for the subnet pages (subnetFacts.ts, holdScore.ts) and the burns page
// (PoolGain.tsx). What the chain puts in a block: SubnetTaoInEmission, and SubnetExcessTao, which it spends on the
// subnet's token, so it lands in the same pool. People's own trades are not in it.

/** TAO a day in and out; `year`: how much bigger (0.75) or smaller (-0.18) the pool is a year from now at this pace;
 * `rate`: the tax alone over a year (0.18). */
export type Liquidity = { emitted: number; taxed: number; year: number; rate: number };

/** `tax`: the part of a pool the tax burns a day (null: not known). The year compounds as the chain does, block by block. */
export function liquidityOf(poolTao: number | null, emitted: number, tax: number | null): Liquidity | null {
  if (!poolTao || !(poolTao > 0) || tax === null || !(tax >= 0) || !(emitted >= 0)) return null;
  const kept = Math.exp(-tax * 365);
  const added = (emitted / poolTao) * (tax > 0 ? (1 - kept) / tax : 365);
  return { emitted, taxed: poolTao * tax, year: kept - 1 + added, rate: 1 - kept };
}

/** Green when emissions make up for the pool tax, red when they cover less than half of it. */
export const poolTone = ({ emitted, taxed }: Liquidity): Tone => (emitted >= taxed ? "good" : emitted >= taxed / 2 ? "mid" : "risk");

/** The pool's gain or loss a year: "+75%", "-18%". */
export const poolWords = (year: number): string => (year >= 10 ? "Over 1,000%" : Math.abs(year) < 0.005 ? "0%" : `${year > 0 ? "+" : "-"}${Math.round(Math.abs(year) * 100)}%`);
