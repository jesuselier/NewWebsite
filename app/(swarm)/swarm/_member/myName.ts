"use client";

import { useEffect, useState } from "react";
import { whopName } from "@/lib/hub/affiliate";
import { keptList } from "./kept";

/** What the member typed when Whop did not say, in their own browser: the affiliate page and a trade's card share it. */
const typed = keptList<string>("swarm-whop-name", (x): x is string => typeof x === "string" && whopName(x) !== null, 1);
/** One answer a page. None: asked again by whoever needs it next. */
let asked: Promise<string | null> | null = null;
const ask = (): Promise<string | null> =>
  (asked ??= fetch("/swarm/api/member/link", { cache: "no-store", signal: AbortSignal.timeout(8_000) })
    .then((r) => (r.ok ? (r.json() as Promise<{ name?: unknown }>) : null))
    .then((j) => whopName(typeof j?.name === "string" ? j.name : null))
    .catch(() => null)
    .then((name) => {
      if (name === null) asked = null;
      return name;
    }));

/**
 * The member's own Whop username, which their affiliate link ends with. It comes from our server (api/member/link), which
 * asks Whop and keeps nothing. `whop`: undefined while asked, null when Whop does not say; `name`: that, or what they
 * typed. `keep`: what they type.
 */
export function useMyName(): { whop: string | null | undefined; name: string | null; keep: (words: string) => void } {
  const [whop, setWhop] = useState<string | null | undefined>(undefined);
  const mine = typed.use()?.[0] ?? null;
  useEffect(() => {
    let on = true;
    ask().then((name) => on && setWhop(name));
    return () => {
      on = false;
    };
  }, []);
  return { whop, name: whop ?? whopName(mine), keep: (words) => typed.put(whopName(words) ? [whopName(words)!] : []) };
}
