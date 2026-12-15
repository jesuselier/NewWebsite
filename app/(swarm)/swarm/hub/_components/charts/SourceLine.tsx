/**
 * A chart's source line in its key row (TAO price and TAO vs BTC, Dec 15, 2026; TAO DCA's .c-src words): the words for
 * the selected range, in a box as wide as the longer of the panel's two `words`, so switching ranges never rewraps the
 * row or moves the toggle beside it. Both words hold the box from data attributes, drawn unseen by the line's ::before
 * and ::after in the same grid cell (charts-bittensor.css .tao-src): the page's text is only the selected range's words,
 * so a page read without its styles (reader view, a text browser, a search snippet) never runs the two together
 * (review fixes, Dec 15, 2026).
 */
export default function SourceLine({ text, words }: { text: string; words: readonly [string, string] }) {
  return (
    <p className="c-src tao-src" data-w0={words[0]} data-w1={words[1]}>
      <span>{text}</span>
    </p>
  );
}
