"use client";

import { useEffect, useRef, useState } from "react";
import { logoSrc, monogram, monogramSlot } from "@/lib/hub/bittensorScreener";

/** A subnet's logo from our own route (the screener's, ScreenerLogo.tsx), its initials until it has loaded or without one. */
export default function Logo({ netuid, name, logo, size, eager }: { netuid: number; name: string; logo: string | null; size: number; eager?: boolean }) {
  const [state, setState] = useState<"wait" | "on" | "none">("wait");
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.currentSrc) setState(img.naturalWidth > 1 ? "on" : "none");
  }, []);
  return (
    <span className="sn-logo" data-s={monogramSlot(netuid)} data-on={state === "on" ? "" : undefined} style={{ width: size, height: size, fontSize: size * 0.42 }}>
      <i aria-hidden="true">{monogram(name)}</i>
      {logo && state !== "none" ? (
        // eslint-disable-next-line @next/next/no-img-element -- a small icon from our own cached route
        <img ref={ref} src={logoSrc(netuid, logo, size >= 48)} alt={`${name} logo`} width={size} height={size} loading={eager ? "eager" : "lazy"} decoding="async" onError={() => setState("none")} onLoad={(e) => setState(e.currentTarget.naturalWidth > 1 ? "on" : "none")} />
      ) : null}
    </span>
  );
}
