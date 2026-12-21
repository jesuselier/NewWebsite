/** "How the quiz works": closed, text only, short questions and plain answers. A server component. */
export const HOW: { term: string; text: string }[] = [
  { term: "How does scoring work?", text: "A right answer is worth 100 points, plus up to 100 more for speed. A perfect round is 1,000." },
  { term: "Why do you ask what I hold?", text: "Your score goes up for that coin's holders. The coin is printed on your score picture, so you can take it to the timeline." },
  { term: "What are the topics?", text: "General crypto, Bitcoin, Bittensor and trading. Each round picks five questions you haven't had yet." },
  { term: "Do you save my answers?", text: "No. The quiz runs in your browser, with no sign-up. The coin search uses CoinGecko's list." },
];

export default function HowSmart() {
  return (
    <details className="ga-how">
      <summary>How the quiz works</summary>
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
