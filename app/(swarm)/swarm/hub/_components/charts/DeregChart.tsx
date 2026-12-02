"use client";

import { useCallback } from "react";
import { layoutDereg, type DeregRow } from "@/lib/hub/charts/dereg";
import ChartFigure from "./ChartFigure";

/**
 * Deregistration watch (BUILD-SPEC 7.8): a dot plot of EMA price from the next-out line, hover and keyboard on every
 * row. The answer, legend, table view and footnote come from the server (BittensorSection, through ChartPanel).
 */
export default function DeregChart({ rows, next, question, answer }: { rows: DeregRow[]; next: DeregRow; question: string; answer: string }) {
  const layout = useCallback((w: number) => layoutDereg({ rows, next }, w), [rows, next]);
  return <ChartFigure id="dr-f" question={question} answer={answer} layout={layout} design="half" />;
}
