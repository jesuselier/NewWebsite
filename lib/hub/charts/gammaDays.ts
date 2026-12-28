// The gamma page's day chart (app/(swarm)/swarm/gamma/_components/GammaDays.tsx, Dec 21, 2026): its scale and which
// days carry a label. Pure, no imports (the tests load it with Node's type stripping).

/** A round top for the scale and its gridlines, in mills (1, 2, 2.5 or 5 times a power of ten dollars; 3 to 5 steps). The top is never under `least`. */
export function axisSteps(max: number, least = 1000): { top: number; ticks: number[] } {
  const m = Math.max(max, least);
  const raw = m / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw * 0.999) ?? 10 * p;
  const top = Math.ceil((m / step) * 0.999) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
  return { top, ticks };
}

/** The bars that carry a date: about `want` of `n`, evenly apart, counted back from the newest. */
export function dayTicks(n: number, want: number): number[] {
  if (n <= 0) return [];
  const step = Math.max(1, Math.ceil(n / want));
  const out: number[] = [];
  for (let i = n - 1; i >= 0; i -= step) out.unshift(i);
  return out;
}
