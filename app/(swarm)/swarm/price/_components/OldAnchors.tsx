"use client";

import { useEffect } from "react";

/** The hub was at joinswarm.ai/ until Dec 28, 2026: a link to one of its panels (/#screener) goes on to the hub. */
export default function OldAnchors({ hub }: { hub: string }) {
  useEffect(() => {
    const id = location.hash.slice(1);
    if (/^[a-z][a-z0-9-]{2,30}$/.test(id) && !document.getElementById(id)) location.replace(`${hub}#${id}`);
  }, [hub]);
  return null;
}
