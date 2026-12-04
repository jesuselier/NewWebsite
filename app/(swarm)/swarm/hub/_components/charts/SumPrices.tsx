"use client";

import { useCallback } from "react";
import { layoutSumPrices, type SumPoint } from "@/lib/hub/charts/sumPrices";
import ChartFigure from "./ChartFigure";

export type SumPricesProps = {
  /** The line, oldest first (lib/hub/charts/sumPrices.ts sumSeries): one point a day, the archive head, then live. */
  points: SumPoint[];
  /** The panel's title (the svg's <title>) and its one-sentence summary (the <desc>, never shown). */
  title: string;
  summary: string;
};

/**
 * Sum of subnet prices: the 30-day line of the daily sum plus the live point, one crosshair stop per point (the
 * keyboard starts on the newest). The figure is the panel body's plot itself, so the table view replaces it. Never gold.
 */
export default function SumPrices({ points, title, summary }: SumPricesProps) {
  const layout = useCallback((w: number) => layoutSumPrices(points, w), [points]);
  return <ChartFigure id="sum-f" question={title} answer={summary} layout={layout} design="full" className="bt-ts" focusStart="last" />;
}
