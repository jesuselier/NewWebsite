/** What a candle is, drawn once for each color, and where the prices come from. Closed until asked for. */
export default function HowRead() {
  return (
    <details className="hr">
      <summary>How to read this chart</summary>
      <div className="hr-in">
        <svg className="hr-art" viewBox="0 0 300 150" role="img" aria-label="A green candle: the price starts at the bottom of the thick part and ends at its top. A red candle: it starts at the top and ends at the bottom. The thin lines reach the highest and lowest price.">
          <g className="up"><line x1="62" x2="62" y1="14" y2="136" /><rect x="50" y="42" width="24" height="62" rx="2" /></g>
          <g className="dn"><line x1="222" x2="222" y1="14" y2="136" /><rect x="210" y="42" width="24" height="62" rx="2" /></g>
          <g className="hr-t">
            <text x="82" y="19">Highest</text><text x="82" y="47">End</text><text x="82" y="108">Start</text><text x="82" y="139">Lowest</text>
            <text x="202" y="47" textAnchor="end">Start</text><text x="202" y="108" textAnchor="end">End</text>
          </g>
        </svg>
        <div className="hr-w">
          <p>Each candle is one slice of time. Green means the price went up in it, red means it went down. The thin lines show how high and how low it went.</p>
          <p>The bars at the bottom show how much was traded.</p>
          <p>Prices are read straight from the Bittensor chain, every hour for the past week and several times a day before that. A quick jump between two readings won&rsquo;t show.</p>
        </div>
      </div>
    </details>
  );
}
