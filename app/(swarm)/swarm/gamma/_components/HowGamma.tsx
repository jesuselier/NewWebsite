/**
 * "How gamma works": the page's one closing disclosure, closed, text only: short questions as people ask them, plain
 * answers (tests/hub-gamma.test.mjs holds them to 40 characters and three sentences of 25 words). A server component.
 */
export const HOW: { term: string; text: string }[] = [
  {
    term: "What is gamma?",
    text: "Gamma is prepaid credit for one subnet's services, priced in US dollars: 1 gamma is $1. You buy it for a subnet, then spend it on what that subnet sells, like computing power or AI models.",
  },
  {
    term: "How is gamma made?",
    text: "The chain takes the subnet's own token, called alpha, and burns it: $1 of alpha becomes 1 gamma. Pay with TAO and the chain buys the alpha for you first.",
  },
  {
    term: "Why does it matter?",
    text: "It shows real spending. Each dollar of gamma bought takes a dollar of that subnet's token out of supply for good, and it can only be used to pay for services.",
  },
  {
    term: "Can subnets buy gamma too?",
    text: "Yes. A subnet can put part of its own emissions into another subnet's gamma, to pay for services it uses. Those purchases are counted here as well.",
  },
  {
    term: "Can gamma be sold back?",
    text: "No. The alpha is already burned, so gamma can be spent or sent to another wallet, never turned back into TAO.",
  },
  {
    term: "Why do some subnets show nothing spent?",
    text: "Their gamma has been bought and is still held. It counts as spent once a buyer uses it at one of the subnet's services.",
  },
  {
    term: "When does the count start?",
    text: "On Nov 20, 2026, when the chain began to record spent gamma. What was bought and used up in the first days before that isn't in the total.",
  },
  {
    term: "How is the TAO amount worked out?",
    text: "Gamma is priced in dollars. Each day's purchases are turned into TAO at the price TAO began that day with, so days that are over never change.",
  },
  {
    term: "Where do the numbers come from?",
    text: "Straight from the Bittensor chain: the gamma each key holds, plus the gamma it has spent. A day's total is the difference between its first block and the next day's. TAO's price is Hyperliquid's.",
  },
];

export default function HowGamma() {
  return (
    <details className="ga-how">
      <summary>How gamma works</summary>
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
