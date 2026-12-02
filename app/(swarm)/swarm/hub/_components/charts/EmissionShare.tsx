"use client";

import { useCallback } from "react";
import { layoutEmission, type EmissionInput } from "@/lib/hub/charts/emission";
import ChartFigure from "./ChartFigure";

/**
 * Emission share (BUILD-SPEC 7.7): the top 15 subnets and Other as ranked bars, hover and keyboard on every row. The
 * answer, jargon line, table view and footnote come from the server (BittensorSection, through ChartPanel).
 */
export default function EmissionShare({ input, question, answer }: { input: EmissionInput; question: string; answer: string }) {
  const layout = useCallback((w: number) => layoutEmission(input, w), [input]);
  return <ChartFigure id="em-f" question={question} answer={answer} layout={layout} design="half" />;
}
