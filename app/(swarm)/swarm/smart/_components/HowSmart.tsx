/** "How the quiz works": closed, text only, short questions and plain answers. A server component. */
export const HOW: { term: string; text: string }[] = [
  { term: "How do I play?", text: "It takes two. Send a friend your link, or search and play whoever else is waiting. You both get the same five questions at the same time." },
  { term: "How does scoring work?", text: "A right answer is worth 100 points, plus up to 100 more for speed. Most points wins." },
  { term: "What is crypto IQ?", text: "Your place on the curve. Everyone starts at 100. A fast right answer moves you up by as much as 9, and a miss moves you down 9, so a perfect game is 145. It's a game, not a real IQ test." },
  { term: "How does the leaderboard work?", text: "Every finished game adds both players' crypto IQ to their coin. The leaderboard shows each coin's average, from its third game on." },
  { term: "Why do you ask what I hold?", text: "You play for your coin. Your opponent sees it, and it's printed on your score picture." },
  { term: "What if someone leaves?", text: "If a player misses two questions in a row, the game ends and the other player wins." },
  { term: "Do you save anything?", text: "There is no sign-up. A game holds your coin and your answers, and is deleted within half an hour. Only each coin's totals stay, for the leaderboard. The coin search uses CoinGecko's list." },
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
