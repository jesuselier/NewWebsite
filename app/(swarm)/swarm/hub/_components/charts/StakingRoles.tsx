"use client";

import { useCallback } from "react";
import { layoutStaking } from "@/lib/hub/charts/staking";
import type { BtRoles } from "@/lib/hub/types";
import ChartFigure from "./ChartFigure";

/**
 * Daily emission by role (the Staking panel, Dec 14, 2026): one bar per role in TAO a day, root's bar in the first
 * categorical token and every other role neutral, hover and keyboard on every row. The stat tiles, the unit line, the
 * info and the table view are its siblings (StakingPanel.tsx, through ChartPanel). `summary` is one sentence for the
 * svg's <desc> (never shown).
 */
export default function StakingRoles({ roles, summary }: { roles: BtRoles; summary: string }) {
  const layout = useCallback((w: number) => layoutStaking(roles, w), [roles]);
  return <ChartFigure id="stk-f" question="Daily emission by role" answer={summary} layout={layout} design="full" />;
}
