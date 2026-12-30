"use client";

import { useEffect, useRef, useState } from "react";
import { logoSrc, monogram } from "@/lib/hub/bittensorScreener";

/** A subnet's logo from our own route (the screener's, ScreenerLogo.tsx), its initials until it has loaded or without one.
 * Its number and name are on it for the answer to a tap (Opening.tsx). */
export default function Logo({ netuid, name, logo, size, eager }: { netuid: number; name: string; logo: string | null; size: number; eager?: boolean }) {
  const [state, setState] = useState<"wait" | "on" | "none">("wait");
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.currentSrc) setState(img.naturalWidth > 1 ? "on" : "none");
  }, []);
  return (
    <span className="sn-logo" data-n={netuid} data-name={name} data-on={state === "on" ? "" : undefined} style={{ width: size, height: size, fontSize: size * 0.42 }}>
      <i aria-hidden="true">{monogram(name)}</i>
      {logo && state !== "none" ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small icon from our own cached route
        <img ref={ref} src={logoSrc(netuid, logo, size >= 48)} alt={`${name} logo`} width={size} height={size} loading={eager ? "eager" : "lazy"} decoding="async" onError={() => setState("none")} onLoad={(e) => setState(e.currentTarget.naturalWidth > 1 ? "on" : "none")} />
      ) : null}
    </span>
  );
}
