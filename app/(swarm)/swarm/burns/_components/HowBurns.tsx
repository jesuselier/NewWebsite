import { Fragment } from "react";

/**
 * "How the burn works": the page's one closing disclosure, closed, text only (CONTENT.md item 47). Dec 18, 2026, Jesus:
 * the old list ("How these numbers work") was "kinda overlapping on text" and "doesn't look easy to understand": it was
 * written in chain storage names, on a two column grid that its items alternated into, so the left column was a thin
 * strip and SubtensorModule.TotalTaoBurned ran out of it into the text beside it. Now one column (burns.css .bs-how):
 * short questions with plain answers first (HOW: no storage names, no rao, no bps), then a nested closed "Chain details"
 * with the precise notes (CHAIN), where a name in backticks shows as code in the page's mono font and wraps anywhere.
 * No numbers beyond the ones the panels show, no cadence, no dash. A server component: it ships as HTML only.
 */
export type HowItem = { term: string; text: string };

/** The plain answers, for anyone who follows crypto: what is burned, where from, why, and what the top numbers mean. */
export const HOW: HowItem[] = [
  {
    term: "What is burned TAO?",
    text: "TAO the chain takes out of supply, so nobody can spend it again. Bittensor started counting burns with its v508 upgrade on Dec 16, 2026 at 20:41 UTC, so the total at the top counts burns since then, not all time.",
  },
  {
    term: "Where does it come from?",
    text: "Most of it is the new pool tax, which the page works out from the TAO in each pool, since the chain keeps no total for it. The rest is small: transaction fees and tips, EVM base fees, lending interest, root registration, key swaps and dust. The “Where it comes from” panel shows the split.",
  },
  {
    term: "Why is there a pool tax?",
    text: "Think of each subnet as a bathtub: the water is the TAO in its pool and the faucet is its emissions. Some subnets with little or no emissions were sitting on far more liquidity than they need, so Bittensor opened a drain: each subnet pool except root now pays a tax of 18% a year, taken a little in each block, and that TAO is burned. A subnet with healthy emissions keeps filling up, while one with little or none slowly empties.",
  },
  {
    term: "What do the numbers at the top mean?",
    text: "“Today, UTC” is what has burned since 00:00 UTC, and “A day” is a full day of burns at the pace of the last one to two days. “Of TAO minted” compares that day of burns with the new TAO minted in a day. “Next” is the next round number the total will pass, with about how long it takes at this pace.",
  },
  {
    term: "What is alpha burned?",
    text: "Each subnet has its own alpha token, and some subnets burn their own alpha on purpose. The “Alpha burned” panel shows the newest full UTC day, priced in TAO at each pool's price now. It is not part of the TAO total.",
  },
  {
    term: "What is not a burn?",
    text: "Registering a new subnet: that TAO goes into the new subnet's pool. Recycled alpha, and the alpha the pool tax takes along with its TAO, are not counted as TAO burned either.",
  },
  {
    term: "Where do the numbers come from?",
    text: "Your browser reads them straight from Bittensor's chain, through its public nodes, and the dollar amounts use TAO's price from Hyperliquid. Without JavaScript, each number is as of the block and UTC time in the pill at the top.",
  },
];

/** The precise notes, as the chain names things: a name in backticks renders as code. */
export const CHAIN: HowItem[] = [
  {
    term: "TAO burned",
    text: "`SubtensorModule.TotalTaoBurned`, counted from runtime 508's first block, 9,737,441 (Dec 16, 20:41 UTC). Burns before that block are not in it, so the page shows no all time total.",
  },
  {
    term: "Burn or recycle",
    text: "`RemovalMode` decides whether TAO the chain takes out is burned (counted in `TotalTaoBurned`) or recycled (counted in `TotalTaoRecycled`). A Recycled tile shows only when `TotalTaoRecycled` is above 0.",
  },
  {
    term: "The pool tax",
    text: "In each block, each non-root pool holding more than 1,000,000 rao (0.001 TAO) of `SubnetTAO` gives up a share of it set by `PoolLiquidityTaxBps` (1,800 is 18% a year), and that TAO is burned. The first taxed block is 9,737,501 (Dec 16, 20:53 UTC).",
  },
  {
    term: "Pool tax figures",
    text: "The page works the tax out from each pool's `SubnetTAO`: within 44 rao of the chain's own figure when worked from that block's pools. A new block's split in the ledger uses the newest pools the page has read, so it can differ a little from the chain's. Each subnet's total since the start is modelled from its pool's TAO at the tax's start, at blocks 7,200 apart after it, and at the newest read.",
  },
  {
    term: "Other burns",
    text: "`TotalTaoBurned` less the pool tax: transaction fees and tips, EVM base fees, Lending interest and squeeze burns, root registration, key swaps and dust.",
  },
  {
    term: "Not a burn here",
    text: "Registering a non-root subnet (its TAO goes into the pool), `AlphaRecycled`, and the alpha side of the pool tax.",
  },
  {
    term: "Alpha burned",
    text: "`AlphaAssets.AlphaBurned` between two UTC days' first blocks, valued at each pool's price now (`SubnetTAO` over `SubnetAlphaIn`), not at the day's own prices. The counter was backfilled before block 8,283,784, so only day differences since Dec 16 are used.",
  },
  {
    term: "Burn rate",
    text: "From the newest UTC day row at least 7,200 blocks before the newest block, or from the counter's start, to the newest block.",
  },
  {
    term: "Of TAO minted",
    text: "The change in `TotalTaoBurned` over the change in `SubtensorModule.TotalIssuance`, over the burn rate's window.",
  },
];

/** A note's text with its backticked names as code. */
function Note({ text }: { text: string }) {
  return (
    <>
      {text.split("`").map((part, i) => (i % 2 ? <code key={i}>{part}</code> : <Fragment key={i}>{part}</Fragment>))}
    </>
  );
}

function List({ items }: { items: HowItem[] }) {
  return (
    <dl>
      {items.map((h) => (
        <div key={h.term}>
          <dt>{h.term}</dt>
          <dd>
            <Note text={h.text} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function HowBurns() {
  return (
    <details className="bs-how">
      <summary>How the burn works</summary>
      <div className="bs-how-in">
        <List items={HOW} />
        <details className="bs-chain">
          <summary>Chain details</summary>
          <List items={CHAIN} />
        </details>
      </div>
    </details>
  );
}
