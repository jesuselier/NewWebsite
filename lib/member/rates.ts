import { createHash } from "node:crypto";
import { REFER_PERCENT } from "../hub/affiliate.ts";

// A share of what their link brings that is set apart for one member in Whop (Marketing, Affiliates): their own page says
// the same (Jan 2, 2027). Server only, and told to nobody but that member (api/member/link). This repository is public, so
// neither who nor how much stands here: a line is the seal of the username with its percentage.
const SEALS: readonly string[] = ["71b253b789b2f2e292e23c1bc8b3f79deea321ff1f4c1633f4ab3680cf665f29"];

/** The seal of a Whop username with a percentage. */
export const sealOf = (name: string, percent: number): string => createHash("sha256").update(`swarm share ${name.toLowerCase()} ${percent}`).digest("hex");

/** What this member gets of what their link brings, in percent. */
export function percentOf(name: string | null, seals: readonly string[] = SEALS): number {
  if (name) for (let p = 1; p <= 100; p++) if (seals.includes(sealOf(name, p))) return p;
  return REFER_PERCENT;
}
