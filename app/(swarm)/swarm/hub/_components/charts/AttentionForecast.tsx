"use client";

import { useCallback } from "react";
import { layoutForecast, type ForecastRow } from "@/lib/hub/charts/forecast";
import ChartFigure from "./ChartFigure";

/**
 * The pandemic gaming boom's chart (The Attention Cycle): Newzoo's 2019 games forecast, cut mid-year, against its 2020
 * forecast, raised in five months, hover and keyboard on both rows. The tiles, the info and the table view come from
 * the server (AttentionSection). `title` is the chart's name (the svg's <title>), `summary` one sentence for its <desc>.
 */
export default function AttentionForecast({ rows, title, summary }: { rows: ForecastRow[]; title: string; summary: string }) {
  const layout = useCallback((w: number) => layoutForecast(rows, w), [rows]);
  return (
    <ChartFigure
      id="ac-nz"
      question={title}
      answer={summary}
      label={`${title}: each year's forecast and its revision, in billions of US dollars.`}
      layout={layout}
      design="half"
    />
  );
}
