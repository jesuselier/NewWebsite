import { Fragment } from "react";

/**
 * "How the TAO burn works": the page's one closing disclosure, closed, text only (CONTENT.md item 47). Dec 18, 2026,
 * Jesus: the old list ("How these numbers work") was "kinda overlapping on text" and "doesn't look easy to understand":
 * it was written in chain storage names, on a two column grid that its items alternated into, so the left column was a
 * thin strip and SubtensorModule.TotalTaoBurned ran out of it into the text beside it. Now one column (burns.css
 * .bs-how): short questions with plain answers first (HOW: no storage names, no rao, no bps), then a nested closed
 * "Chain details" with the precise notes (CHAIN), where a name in backticks shows as code in the page's mono font and
 * wraps anywhere. No numbers beyond the ones the panels show and the 21 million cap, no cadence, no dash. Every "18% a
 * year" here is static text for POOL_TAX_RATES's rate (lib/hub/subnetFlows.ts), and the only percent in either list:
 * tests/hub-burns-page.test.mjs fails once a new rate's row is added to POOL_TAX_RATES, until this copy and its pins
 * follow. It does not watch the chain: when root sets a new rate, the seed script's poolTaxCanary
 * (scripts/build-netday-seed.mjs) is what flags it, and refuses to run until that row is added. The 21 million answer
 * holds only while RemovalMode is Burn, so the same test file pins lib/hub/poolBurn.ts POOL_TAX_REMOVAL_MODE beside it.
 * A server component: it ships as HTML only.
 */
export type HowItem = { term: string; text: string; link?: { href: string; text: string } };

/**
 * The plain answers, for anyone who follows crypto, asked the way people search (Dec 18, 2026): why Bittensor burns TAO
 * (Jesus's bathtub, first, with a link up to his video), the pool liquidity tax, how much TAO has been burned, whether
 * TAO is deflationary now, whether max supply is now below 21 million, the top numbers, alpha, what is not a burn, and
 * where the numbers come from. The 21 million answer is v508's RemovalMode, Burn: it destroys TAO without lowering
 * TotalIssuance, so the schedule counts burned TAO as issued and the halvings do not move (HUB-NOTES.md "RemovalMode
 * and the supply line"). Each a question of 40 characters or less and at most three sentences of 25 words or less
 * (tests/hub-burns-page.test.mjs); the lists and the precise notes live in CHAIN.
 */
export const HOW: HowItem[] = [
  {
    term: "Why is Bittensor burning TAO?",
    text: "Think of each subnet as a bathtub: the TAO in its pool is the water, and its emissions are the faucet. Some tubs stayed full with the faucet off, so Bittensor opened a drain, and the TAO going down it is burned.",
    // the video panel's id (VideoPanel.tsx) as a literal: a value imported from a client module is only a reference here
    link: { href: "#burns-video", text: "Jesus explains it in the video at the top" },
  },
  {
    term: "What is the pool liquidity tax?",
    text: "The drain is the pool liquidity tax: each subnet pool except root pays 18% a year on its TAO, taken a little in each block. A subnet with strong emissions can still fill up, while one with little or none slowly empties.",
  },
  {
    term: "How much TAO has been burned?",
    text: "The total at the top counts burns since Bittensor's v508 upgrade on Dec 16, 2026, 20:41 UTC, when the chain began counting them. Most are the pool tax; the rest are transaction fees, lending charges and a few rarer actions.",
  },
  {
    term: "Is TAO deflationary now?",
    text: "Not while the burn is smaller than the new TAO minted. “Of TAO minted” at the top compares a day of burns with a day of new TAO.",
  },
  {
    term: "Is max supply now below 21 million?",
    text: "Burned TAO still counts as issued, so the chain never mints it again: at most 21 million less the TAO burned can ever exist. The halvings do not move.",
  },
  {
    term: "What do the numbers at the top mean?",
    text: "“Today, UTC” (or a date) is the burn since 00:00 UTC that day, and “A day” is a full day at the recent pace. “Of TAO minted” compares a day of burns with a day of new TAO. “Next” is the next round number for the total, and about how long until it gets there.",
  },
  {
    term: "What is alpha burned?",
    text: "Each subnet has its own token, called alpha, and some of it is burned too. Alpha burned is not in the TAO total, and its panel shows the newest full UTC day, valued in TAO.",
  },
  {
    term: "What is not a burn?",
    text: "Paying to register a miner or validator on a subnet other than root is not a burn, and neither is starting a new subnet. That TAO goes into the subnet's pool.",
  },
  {
    term: "Where do the numbers come from?",
    text: "From Bittensor's chain: your browser reads the newest numbers from its public nodes, and past UTC days come through this site. Without JavaScript, each number is as of the block and UTC time shown at the top.",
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
    text: "Registering a neuron on a non-root subnet, or registering a new subnet: the TAO goes into the subnet's pool. `AlphaRecycled`, which includes the alpha side of the pool tax, is in neither total, because the chain can issue that alpha again.",
  },
  {
    term: "Alpha burned",
    text: "`AlphaAssets.AlphaBurned` between two UTC days' first blocks, valued at each pool's price now (`SubnetTAO` over `SubnetAlphaIn`), not at the day's own prices. Values before block 8,283,784 were backfilled; the page uses only day differences since Dec 16, so the backfill drops out.",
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
            {h.link ? (
              <>
                {" "}
                <a href={h.link.href}>{h.link.text}</a>.
              </>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function HowBurns() {
  return (
    <details className="bs-how">
      <summary>How the TAO burn works</summary>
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
