import { unpackShape } from "@/lib/hub/subnetCandles";

/**
 * A card's candlesticks: 30 daily candles between their own low and high, drawn as four paths (up and down, wicks and
 * bodies) that stretch with the card while their lines keep their width. No axis: the page has the chart to read.
 */
export default function Shape({ shape, label }: { shape: string; label: string }) {
  const c = unpackShape(shape);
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
