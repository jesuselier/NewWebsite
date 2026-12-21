"use client";

import { useEffect, useRef, useState } from "react";
import { logoSrc, monogram, monogramSlot } from "@/lib/hub/bittensorScreener";

/**
 * A subnet's 16 px logo in the screener: our own logo route (app/(swarm)/swarm/api/hub/logo/[netuid]: the server
 * fetches the logo in the subnet's on-chain identity, else its website's icon, with the SSRF guards and answers a
 * 96 x 96 WebP, cached a day; `logo` is the URL's version, so a new logo on chain is a new image URL), so
 * the browser never calls the subnet's own host. The subnet's monogram disc is always drawn; a logo sits over it on a
 * light backing with a light ring and fades in once it has loaded, so a slow logo shows the monogram, never an empty
 * circle, and a dark logo stays visible on the dark row. Without a logo on chain, or when the route answers its 1 px
 * "no logo" image (or fails), the monogram stays alone. Its alt is the subnet's name (Dec 20, 2026: Bing counts alt="" as missing); the wrapper is aria-hidden, so screen readers still read the name once, from the row. Lazy, so
 * the rows behind "Show all" fetch nothing until they show.
 */
export default function ScreenerLogo({ netuid, name, logo }: { netuid: number; name: string; logo: string | null }) {
  const [state, setState] = useState<"wait" | "on" | "none">("wait");
  const ref = useRef<HTMLImageElement>(null);
  // an image that loaded or failed before hydration fired its event before React listened (a lazy image that has not
  // started loading has no currentSrc yet, so it is not taken for either)
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.currentSrc) setState(img.naturalWidth > 1 ? "on" : "none");
  }, []);
  const mono = (
    <span className="scr-mono" data-s={monogramSlot(netuid)} aria-hidden="true">
      {monogram(name)}
    </span>
  );
  if (!logo || state === "none") return mono;
  return (
    <span className="scr-lw" aria-hidden="true">
      {mono}
      {/* eslint-disable-next-line @next/next/no-img-element -- a 16 px icon from our own cached route; next/image adds nothing here */}
      <img
        ref={ref}
        className={`scr-logo${state === "on" ? " on" : ""}`}
        src={logoSrc(netuid, logo)}
        loading="lazy"
        fetchPriority="low"
        decoding="async"
        width={16}
        height={16}
        alt={name}
        onError={() => setState("none")}
        onLoad={(e) => setState(e.currentTarget.naturalWidth > 1 ? "on" : "none")}
      />
    </span>
  );
}
