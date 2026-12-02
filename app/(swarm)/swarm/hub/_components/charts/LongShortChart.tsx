"use client";

import { useCallback } from "react";
import { layoutLongShort } from "@/lib/hub/charts/longShort";
import type { CoinSplit } from "@/lib/hub/types";
import ChartFigure from "./ChartFigure";

/**
 * Long vs short by coin (BUILD-SPEC 7.2): the figure only. The answer, legend, table view and footnote do not change
 * in the browser, so the server renders them through ChartPanel.
 */
export default function LongShortChart({ rows, question, answer }: { rows: CoinSplit[]; question: string; answer: string }) {
  const layout = useCallback((w: number) => layoutLongShort({ rows }, w), [rows]);
  return <ChartFigure id="longshort-fig" question={question} answer={answer} label="Long and short notional by coin." layout={layout} design="half" />;
}
