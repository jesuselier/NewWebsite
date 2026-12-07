"use client";

import { utcClock } from "@/lib/hub/format";
import type { SourceId } from "@/lib/hub/types";
import { useLiveAsOf } from "./liveStore";

/**
 * A read time ("22:52 UTC"): the server's (`at`), or the live numbers' for `source` once they are newer (liveStore.ts),
 * so a stamp next to live numbers says when those were read. The server HTML and hydration show the server's.
 */
export default function LiveClock({ source, at }: { source: SourceId; at: number }) {
  const live = useLiveAsOf(source);
  return <>{utcClock(live !== null && live > at ? live : at)}</>;
}
