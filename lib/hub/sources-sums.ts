import "server-only";
import type { SnapshotRef } from "./btHistory";
import { snapshotSum, sumPoints, sumView, type SumView } from "./charts/sumPrices";
import { HALF, type Halves } from "./halfHours";
import type { CandleBook } from "./sources-candles";
import { HOUR } from "./subnetCandles";
import file from "./sumHalves.json";

// The Hub's Sum of subnet prices (Jan 2, 2027): what its candles are made of, from what the page has read already. Without
// the chain's readings (`book`) or its snapshot the committed half hours alone are the chart.
const FILE = file as unknown as Halves;
const END = (FILE.from + FILE.v.length / 2) * HALF;

export function sumsOf(snapshot: SnapshotRef | null, book: CandleBook | null): SumView | null {
  // a few readings from before the file's end, so that what was traded across it is known
  const points = sumPoints(FILE, book ? book.sums(END - 4 * HOUR) : []);
  const now = snapshot && snapshot.ts !== null ? snapshotSum(snapshot.data.subnets) : null;
  const last = points.at(-1);
  if (now && snapshot!.ts! > (last?.[0] ?? 0)) return sumView(points, { t: snapshot!.ts!, ...now });
  return last ? sumView(points, { t: last[0], sum: last[1], n: 0 }) : null;
}
