/**
 * "How these numbers work": the page's one closing disclosure, closed, text only (CONTENT.md item 47). No numbers
 * beyond the ones the panels show, no cadence, no dash. A server component: it ships as HTML and nothing else.
 */
export const HOW: { term: string; text: string }[] = [
  {
    term: "TAO burned",
    text: "SubtensorModule.TotalTaoBurned: the TAO taken out of supply since runtime 508's first block, 9,737,441 (Dec 16, 20:41 UTC). Burns before that block are not in it, so the page shows no all time total.",
  },
  {
    term: "Burn or recycle",
    text: "RemovalMode decides whether TAO the chain takes out is burned (counted in TotalTaoBurned) or recycled (counted in TotalTaoRecycled). A Recycled tile shows only when TotalTaoRecycled is above 0.",
  },
  {
    term: "The pool tax",
    text: "Each block, each non-root pool holding more than 1,000,000 rao of TAO gives up a share of its TAO set by PoolLiquidityTaxBps (1,800 is 18% a year), and that TAO is burned. The page works it out from each pool's SubnetTAO: within 44 rao of the chain's own figure when worked from that block's pools. A new block's split in the ledger uses the newest pools the page has read, so it can differ a little from the chain's. Each subnet's total since the start is modelled from its pool's TAO at the tax's start, at blocks 7,200 apart after it, and at the newest read.",
  },
  {
    term: "Other burns",
    text: "TotalTaoBurned less the pool tax: transaction fees and tips, EVM base fees, Lending interest and squeeze burns, root registration, key swaps and dust.",
  },
  {
    term: "Not a burn here",
    text: "Registering a non-root subnet (its TAO goes into the pool), AlphaRecycled, and the alpha side of the pool tax.",
  },
  {
    term: "Alpha burned",
    text: "AlphaAssets.AlphaBurned between two UTC days' first blocks, valued at each pool's price now (SubnetTAO over SubnetAlphaIn), not at the day's own prices. The counter was backfilled before block 8,283,784, so only day differences since Dec 16 are used.",
  },
  {
    term: "Burn rate",
    text: "From the newest UTC day row at least 7,200 blocks before the newest block, or from the counter's start, to the newest block.",
  },
  {
    term: "Without JavaScript",
    text: "Each number is as of the block and UTC time in the pill. With it, your browser reads them from the chain itself, through Bittensor's public nodes.",
  },
];

export default function HowBurns() {
  return (
    <details className="how bs-how">
      <summary>How these numbers work</summary>
      <dl>
        {HOW.map((h) => (
          <div key={h.term}>
            <dt>{h.term}</dt>
            <dd>{h.text}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

