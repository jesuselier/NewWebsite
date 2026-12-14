"use client";

import { useCallback } from "react";
import { layoutEmission, type EmissionInput } from "@/lib/hub/charts/emission";
import ChartFigure from "./ChartFigure";

/**
 * Emission share (BUILD-SPEC 7.7): the top 5 subnets as ranked bars and Other as a text row, hover and keyboard on
 * every row. The stat tiles, the unit line, the info and the table view are its siblings (charts/EmissionLive.tsx,
 * through ChartPanel). `title` is the panel's title (the svg's <title>), `summary` one sentence for the svg's <desc>
 * (never shown).
 */
export default function EmissionShare({ input, title, summary }: { input: EmissionInput; title: string; summary: string }) {
  const layout = useCallback((w: number) => layoutEmission(input, w), [input]);
  return <ChartFigure id="em-f" question={title} answer={summary} layout={layout} design="half" />;
}
