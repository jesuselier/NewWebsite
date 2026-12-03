"use client";

import { useCallback } from "react";
import { layoutDereg, type DeregRow } from "@/lib/hub/charts/dereg";
import ChartFigure from "./ChartFigure";

/**
 * Deregistration watch (BUILD-SPEC 7.8): a dot plot of EMA price from the next-out line, hover and keyboard on every
 * row. The stat tiles, the info and the table view come from the server (BittensorSection, through ChartPanel).
 * `title` is the panel's title (the svg's <title>), `summary` one sentence for the svg's <desc> (never shown).
 */
export default function DeregChart({ rows, next, title, summary }: { rows: DeregRow[]; next: DeregRow; title: string; summary: string }) {
  const layout = useCallback((w: number) => layoutDereg({ rows, next }, w), [rows, next]);
  return <ChartFigure id="dr-f" question={title} answer={summary} layout={layout} design="half" />;
}
