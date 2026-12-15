/**
 * A chart's source line in its key row (TAO price and TAO vs BTC, Dec 15, 2026; TAO DCA's .c-src words): the words for
 * the selected range, in a box as wide as the longest of the panel's `words`, so switching ranges never rewraps the
 * row or moves the toggle beside it. The other words sit in the same grid cell unseen (visibility: hidden, so neither
 * shown nor read; charts-bittensor.css .tao-src).
 */
export default function SourceLine({ text, words }: { text: string; words: readonly string[] }) {
  return (
    <p className="c-src tao-src">
      <span>{text}</span>
      {words
        .filter((w) => w !== text)
        .map((w) => (
          <span key={w} aria-hidden="true">
            {w}
          </span>
        ))}
    </p>
  );
}
