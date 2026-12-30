import { VERDICTS, type Verdict, type ScoreCard } from "@/lib/hub/holdScore";

/** The score as a number on a card or a row, in its verdict's colour. `why`: what makes a red one red. */
export function ScoreChip({ score, verdict, why }: { score: number; verdict: Verdict; why?: string }) {
  return <><b className="so-chip" data-v={verdict}><span className="sr-only">Score </span>{score}</b>{why ? <em className="so-why">{why}</em> : null}</>;
}

/** The ring's lit part: from the top, clockwise, its rounded end where the score is. */
function arc(score: number): string {
  const turn = (Math.min(99.9, Math.max(1.5, score) - 1) / 100) * 2 * Math.PI;
  const at = (v: number) => (50 + 45 * v).toFixed(2);
  return `M50 5A45 45 0 ${turn > Math.PI ? 1 : 0} 1 ${at(Math.sin(turn))} ${at(-Math.cos(turn))}`;
}

/** The score as a ring that fills up to 100. */
export function Ring({ score, verdict, words }: { score: number; verdict: Verdict; /** With "out of 100" under the number. */ words?: boolean }) {
  return (
    <div className="rg" data-v={verdict}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="rg-t" cx="50" cy="50" r="45" />
        {score > 0 ? <path className="rg-v" d={arc(score)} /> : null}
      </svg>
      <p><b>{score}</b><span className={words ? undefined : "sr-only"}>out of 100</span></p>
    </div>
  );
}

/** Trade or hold: the score, and the word for it. */
export default function Score({ card, href }: { card: ScoreCard; href: string }) {
  return (
    <article className="so">
      <h3>Trade or Hold?</h3>
      <Ring score={card.score} verdict={card.verdict} words />
      <p className="so-word"><strong>{VERDICTS[card.verdict]}</strong>{card.why ? <em>{card.why}</em> : null}</p>
      <a href={href}>See every score</a>
    </article>
  );
}
