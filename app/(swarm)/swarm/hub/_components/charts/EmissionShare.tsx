"use client";

import { useCallback } from "react";
import { layoutEmission, type EmissionInput } from "@/lib/hub/charts/emission";
import ChartFigure from "./ChartFigure";

/**
 * Emission share (BUILD-SPEC 7.7): the top 15 subnets and Other as ranked bars, hover and keyboard on every row. The
 * stat tiles, the info and the table view come from the server (BittensorSection, through ChartPanel). `title` is the
 * panel's title (the svg's <title>), `summary` one sentence for the svg's <desc> (never shown).
 */
export default function EmissionShare({ input, title, summary }: { input: EmissionInput; title: string; summary: string }) {
  const layout = useCallback((w: number) => layoutEmission(input, w), [input]);
  return <ChartFigure id="em-f" question={title} answer={summary} layout={layout} design="half" />;
}
