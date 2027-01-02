import { unpackShape } from "@/lib/hub/subnetCandles";

type Bar = ReturnType<typeof unpackShape>[number];
/** Every `by` candles as one: where the first opened, where the last closed, and the furthest between. */
function folded(bars: readonly Bar[], by: number): Bar[] {
  return Array.from({ length: Math.ceil(bars.length / by) }, (_, i) => {
    const own = bars.slice(i * by, (i + 1) * by).filter((b) => b !== null);
    return own.length ? [own[0][0], Math.max(...own.map((b) => b[1])), Math.min(...own.map((b) => b[2])), own[own.length - 1][3]] : null;
  });
}

/**
 * A card's candlesticks: 30 daily candles between their own low and high, drawn as four paths (up and down, wicks and
 * bodies) that stretch with the card while their lines keep their width. No axis: the page has the chart to read.
 * `by`: that many candles as one, where the card is so small that they would be lines.
 */
export default function Shape({ shape, label, by = 1 }: { shape: string; label: string; by?: number }) {
  const c = folded(unpackShape(shape), by);
  if (!c.length) return null;
  const W = 10;
  const p = { uw: "", ub: "", dw: "", db: "" };
  c.forEach((k, i) => {
    if (!k) return;
    const [o, h, l, e] = k;
    const x = i * W + W / 2;
    const up = e >= o;
    p[up ? "uw" : "dw"] += `M${x} ${64 - h}V${64 - l}`;
    const top = 64 - Math.max(o, e);
    p[up ? "ub" : "db"] += `M${x - 3.4} ${top}h6.8v${Math.max(1.2, Math.abs(e - o))}h-6.8z`;
  });
  return (
    <svg className="sh" viewBox={`0 -1 ${c.length * W} 67`} preserveAspectRatio="none" role="img" aria-label={label}>
      <path className="sh-w up" d={p.uw} />
      <path className="sh-w dn" d={p.dw} />
      <path className="sh-b up" d={p.ub} />
      <path className="sh-b dn" d={p.db} />
    </svg>
  );
}
