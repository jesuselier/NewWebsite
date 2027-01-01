/**
 * "How the burn works": the page's one closing disclosure, closed, text only, as the gamma page's (HowGamma.tsx). Short
 * questions, plain answers (tests/hub-venice.test.mjs holds them to 40 characters and three sentences). A server component.
 */
export const HOW: { term: string; text: string }[] = [
  {
    term: "What is Venice AI?",
    text: "An AI app for chat, images, video and code, built around privacy. Venice says your chats stay on your own device, not on its servers.",
  },
  {
    term: "How is VVV burned?",
    text: "Each new paid plan burns $2, $5 or $10 of VVV, and every $100 of credits burns $5. Once a month Venice also burns VVV it bought with part of its revenue.",
  },
  {
    term: "Why does burning matter?",
    text: "Burned VVV can never be used again, so less of it is left. New VVV is still being made for stakers, and supply only shrinks once more is burned than made.",
  },
  {
    term: "What is burned a day?",
    text: "The average over the last 30 days, with the monthly burn in it. The share burned compares it with the new VVV made in a day.",
  },
  {
    term: "When does the count start?",
    text: "On Dec 8, 2025, the day of the first monthly burn. The 33.5 million VVV burned in March 2025 is left out: most of it was launch tokens nobody claimed.",
  },
  {
    term: "Is the revenue read from the chain?",
    text: "No. Venice is a private company, so the revenue is what it has said in public, with the source for each number in the table.",
  },
  {
    term: "Where do the numbers come from?",
    text: "The burns, new VVV and staking are read straight from Base, the chain VVV lives on. The price is Hyperliquid's. VeniceStats, a community site, counts the plans and credits from the same burns.",
  },
];

export default function HowVenice() {
  return (
    <details className="ga-how">
      <summary>How the burn works</summary>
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
