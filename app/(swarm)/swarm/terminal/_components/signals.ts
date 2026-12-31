"use client";

import { useMemo } from "react";
import { SIGNALS_URL } from "@/lib/hub/deskAsk";
import { namer } from "@/lib/hub/named";
import { POLL_MS, type SignalsView } from "@/lib/hub/signals";
import type { TermRow } from "@/lib/hub/terminal";
import { useAnswer, type Answer } from "./answer";

export type Signals = Answer<SignalsView>;
const every = (): number => POLL_MS;
/** The signals as our server has them (api/hub/signals). */
export const useSignals = (on: boolean): Signals => useAnswer(SIGNALS_URL, on, every);

/** The charts each signal is about, by its number: subnets, or 0 for TAO's (lib/hub/named.ts). Read again when a post comes or a subnet is renamed, not with every price. */
export type Named = ReadonlyMap<string, readonly number[]>;
export function useNamed(data: SignalsView | null, rows: readonly TermRow[]): Named {
  const posts = data?.signals;
  const names = JSON.stringify(rows.map((r) => ({ n: r.n, name: r.name })));
  return useMemo(() => {
    const of = namer(JSON.parse(names));
    return new Map(posts?.map((s) => [s.id, of(s.text)]));
  }, [posts, names]);
}
