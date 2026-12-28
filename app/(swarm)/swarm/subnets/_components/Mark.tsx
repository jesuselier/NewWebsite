import type { Tone } from "@/lib/hub/subnetFacts";

export const TONES: { tone: Tone; word: string }[] = [
  { tone: "good", word: "Good" },
  { tone: "mid", word: "Okay" },
  { tone: "risk", word: "Watch" },
];
const MARK: Record<Tone, string> = { good: "M4.6 8.4 7 10.8l4.6-5.4", mid: "M4.8 8h6.4", risk: "M8 4.2v4.6M8 11.6v.1" };

/** Its colour's mark, so green, amber and red read without the colour too. */
export default function Mark({ tone }: { tone: Tone }) {
  return (
    <svg className="sf-m" viewBox="0 0 16 16" width="24" height="24" aria-hidden="true">
      <circle cx="8" cy="8" r="8" />
      <path d={MARK[tone]} />
    </svg>
  );
}

/** What the three colours mean. */
export function ToneKey() {
  return (
    <ul className="sf-tones" aria-label="What the colors mean">
      {TONES.map(({ tone, word }) => (
        <li key={tone} data-tone={tone}><Mark tone={tone} />{word}</li>
      ))}
    </ul>
  );
}
