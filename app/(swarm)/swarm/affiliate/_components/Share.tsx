"use client";

import { earnedIn } from "@/lib/hub/affiliate";
import type { SaleState } from "@/lib/hub/sale";
import { usePercent } from "../../_member/myName";

/** The member's own share, in percent (MyLink asks for it with their name). */
export function Percent() {
  return <>{usePercent()}%</>;
}

/** What so many people bring them in a month. */
export function Earned({ state, people }: { state: SaleState; people: number }) {
  return <>{earnedIn(state, people, usePercent())}</>;
}
