"use client";

import { useCallback } from "react";
import { layoutRunUp, type RunUpRow } from "@/lib/hub/charts/runUp";
import ChartFigure from "./ChartFigure";

/**
 * The 2021 proof's run up (The Attention Cycle): each gaming stock's and token's multiple as a bar on a log scale, in
 * two labelled groups, hover and keyboard on every row. The tiles, the info and the table view come from the server
 * (AttentionSection). `title` is the panel's title (the svg's <title>), `summary` one sentence for its <desc>.
 */
export default function AttentionRunUp({ rows, title, summary }: { rows: RunUpRow[]; title: string; summary: string }) {
  const layout = useCallback((w: number) => layoutRunUp(rows, w), [rows]);
  return <ChartFigure id="ac-ru" question={title} answer={summary} label={`${title}: each run's multiple, start to 2021 peak, on a log scale.`} layout={layout} design="full" />;
}
