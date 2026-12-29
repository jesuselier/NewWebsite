"use client";

import { useEffect, useMemo, useState } from "react";
import { priceIn } from "@/lib/hub/bags";
import type { ChartData } from "@/lib/hub/terminal";
import { oldPrices } from "../../terminal/_components/useTravel";

type Old = ReadonlyMap<number, readonly (readonly [t: number, p: number])[]>;
const NONE: Old = new Map();

/** The price at any time: from the shortest candles that go back that far, and before the charts begin from the older readings. Dollars for TAO, TAO for a subnet. `old`: the subnets those are needed for; null: none, not even TAO's. */
export function usePriceAt(charts: ReadonlyMap<number, ChartData>, old: readonly number[] | null): (n: number, t: number) => number | null {
  const [had, setHad] = useState<{ key: string; old: Old } | null>(null);
  const tao = charts.get(0)?.sinceTao?.v;
  const key = old && tao ? `${tao} ${old.filter((n) => charts.get(n)?.since).join()}` : "";
  useEffect(() => {
    if (!key) return;
    let on = true;
    const [v, ns] = key.split(" ");
    oldPrices(v, ns ? ns.split(",").map(Number).flatMap((n) => { const since = charts.get(n)?.since; return since ? [{ n, since }] : []; }) : []).then((got) => on && setHad({ key, old: got }), () => undefined);
    return () => {
      on = false;
    };
    // the charts are asked for again every ten minutes: the older prices don't change with them
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const older = had && had.key === key ? had.old : NONE;
  return useMemo(() => (n, t) => {
    const c = charts.get(n);
    const sets = n === 0 ? c?.usd : c?.tao;
    for (const r of c?.ranges ?? []) {
      const p = priceIn(sets?.[r.key] ?? [], r.step, t);
      if (p !== null) return p;
    }
    const list = older.get(n);
    const i = list?.findIndex((x) => x[0] > t) ?? -1;
    if (!list || i === 0) return null;
    if (i < 0) return list[list.length - 1]?.[1] ?? null;
    const [a, b] = [list[i - 1], list[i]];
    return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]);
  }, [charts, older]);
}
