"use client";

import { useState } from "react";
import type { ScreenerItem } from "@/lib/hub/bittensorScreener";
import Finder from "../../subnets/_components/Finder";
import Logo from "../../subnets/_components/Logo";

type One = { n: number; name: string; logo: string | null };

/**
 * Two subnets to put side by side, on top of the screener (Jesus, Dec 28, 2026: "people should be able to have that
 * awesome comparison"): the two largest until the reader picks others, each its own finder, and the way to their
 * comparison (joinswarm.ai/subnets/51-vs-64). Plain links without JavaScript.
 */
export default function CompareBar({ items, base }: { items: readonly ScreenerItem[]; base: string }) {
  const top = (rank: number): One | null => {
    const r = items.find((x) => x.rank === rank);
    return r ? { n: r.netuid, name: r.name, logo: r.logo } : null;
  };
  const [a, setA] = useState(() => top(1));
  const [b, setB] = useState(() => top(2));
  if (!a || !b) return null;
  const side = (one: One, other: One, set: (r: One) => void) => (
    <Finder base={base} onPick={({ n, name, logo }) => set({ n, name, logo })} not={other.n} className="cmp-one" label={`${one.name}, choose another subnet`}>
      <Logo key={one.n} netuid={one.n} name={one.name} logo={one.logo} size={28} eager />
      <b>{one.name}</b>
    </Finder>
  );
  return (
    <div className="cmp" role="group" aria-label="Compare two subnets">
      {side(a, b, setA)}
      <span>vs</span>
      {side(b, a, setB)}
      <a className="cmp-go" href={`${base}/${a.n}-vs-${b.n}`} aria-label={`Compare ${a.name} with ${b.name}`}>
        <span>Compare</span>
      </a>
    </div>
  );
}
