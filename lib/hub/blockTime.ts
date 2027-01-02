// A block's time counted from one whose time is known, at the chain's twelve seconds a block. Bittensor stood still on
// Dec 30, 2026, from 06:22:48 to 09:50:36 UTC, and made its first 300 blocks after that slowly: everything counted back
// across it was 3 hours 46 minutes too late (Jan 1, 2027: a short opened on Dec 28 said so much later than it was). Pure.
const BLOCK_MS = 12_000;
/** The first block after it, and how much longer than twelve seconds a block it all took (read from the chain's own clock). */
export const STOOD = { block: 9_833_944, ms: 13_584_000 } as const;
/** From its last block before it to the half hour in which the chain was back to its pace. */
export const STILL = { from: Date.UTC(2026, 11, 30, 6, 22, 48), to: Date.UTC(2026, 11, 30, 10, 30) } as const;

/** When `block` was made, or will be: `at` is when `known` was. */
export function blockTime(block: number, known: number, at: number): number {
  const over = block < STOOD.block && known >= STOOD.block ? -STOOD.ms : block >= STOOD.block && known < STOOD.block ? STOOD.ms : 0;
  return at + (block - known) * BLOCK_MS + over;
}
