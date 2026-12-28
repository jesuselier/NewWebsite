import type { Tone } from "@/lib/hub/subnetFacts";

export const TONES: { tone: Tone; word: string }[] = [
  { tone: "good", word: "Good" },
  { tone: "mid", word: "Okay" },
  { tone: "risk", word: "Watch" },
];

/** A reading's bar: up to five parts lit in its colour, longer is always better (levelOf in lib/hub/holdScore.ts), so
    green, orange and red read without the colour too. */
export function Meter({ tone, level }: { tone?: Tone; level: number | null }) {
  if (!tone || level === null) return null;
  return (
    <span className="mt" data-tone={tone}>
      {[1, 2, 3, 4, 5].map((i) => <i key={i} data-on={i <= level || undefined} aria-hidden="true" />)}
      <span className="sr-only">{TONES.find((t) => t.tone === tone)!.word}</span>
    </span>
  );
}

/** What the three colours mean. */
export function ToneKey() {
  return (
    <ul className="mt-key" aria-label="What the colors mean">
      {TONES.map(({ tone, word }) => <li key={tone} data-tone={tone}>{word}</li>)}
    </ul>
  );
}

/** Beside the answer that is ahead of the others (`quiet`: the words next to it say so). */
export function Ahead({ quiet }: { quiet?: boolean }) {
  return (
    <svg className="ah" viewBox="0 0 20 20" width="20" height="20" {...(quiet ? { "aria-hidden": true } : { role: "img", "aria-label": "Ahead" })}>
      <circle cx="10" cy="10" r="10" />
      <path d="M5.8 10.4 8.8 13.3 14.3 7" />
    </svg>
  );
}
