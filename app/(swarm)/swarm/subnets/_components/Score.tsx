import { VERDICTS, type Verdict, type ScoreCard } from "@/lib/hub/holdScore";

/** The score as a number on a card or a row, in its verdict's colour. */
export function ScoreChip({ score, verdict }: { score: number; verdict: Verdict }) {
  return <b className="so-chip" data-v={verdict}><span className="sr-only">Score </span>{score}</b>;
}

/** From Trade to Hold, with the score's place on it. */
export function ScoreLine({ score }: { score: number }) {
  return (
    <div className="so-line">
      <div aria-hidden="true"><i style={{ left: `${Math.min(97, Math.max(3, score))}%` }} /></div>
      <ul className="sf-key ends"><li>Trade</li><li>Hold</li></ul>
    </div>
  );
}

/** Trade or hold: the score, the word for it, and how full each of its parts is. */
export default function Score({ card, href }: { card: ScoreCard; href: string }) {
  return (
    <article className="so" data-v={card.verdict}>
      <div className="so-main">
        <h3>Trade or hold?</h3>
        <p><b>{card.score}</b><span>out of 100</span></p>
        <strong>{VERDICTS[card.verdict]}{card.why ? <em>{card.why}</em> : null}</strong>
        <ScoreLine score={card.score} />
      </div>
      <ul className="so-parts">
        {card.parts.map((p) => (
          <li key={p.label} data-tone={p.tone}>
            <span>{p.label}</span>
            <i aria-hidden="true"><i style={{ width: `${Math.max((p.got ?? 0) * 100, 2)}%` }} /></i>
            <span className="sr-only">{p.got === null ? "Not known" : `${Math.round(p.got * 100)}% of its points`}</span>
          </li>
        ))}
        <li><a href={href}>See every score</a></li>
      </ul>
    </article>
  );
}
