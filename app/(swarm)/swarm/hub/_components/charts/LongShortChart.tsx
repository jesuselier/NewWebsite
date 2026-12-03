"use client";

import { useCallback } from "react";
import { layoutLongShort } from "@/lib/hub/charts/longShort";
import type { CoinSplit } from "@/lib/hub/types";
import ChartFigure from "./ChartFigure";

/**
 * Long vs short by coin (BUILD-SPEC 7.2): the figure only (its svg title is the panel title, its desc the summary).
 * The tiles, How to read this and the table view do not change in the browser, so the server renders them through
 * ChartPanel. No legend row: the plot's own SHORT and LONG captions name the two sides.
 */
export default function LongShortChart({ rows, question, answer }: { rows: CoinSplit[]; question: string; answer: string }) {
  const layout = useCallback((w: number) => layoutLongShort({ rows }, w), [rows]);
  return <ChartFigure id="longshort-fig" question={question} answer={answer} label="Long and short notional by coin." layout={layout} design="half" />;
}
