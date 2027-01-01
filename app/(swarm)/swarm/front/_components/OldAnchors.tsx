"use client";

import { useEffect } from "react";

/** The hub was at joinswarm.ai/ until Dec 28, 2026: a link to one of its panels (/#screener) goes on to the hub. Not one to a
 *  part of the pitch page, which led here from /join#checkout and the like (Jan 1, 2027): this page is where that goes now. */
const PITCH = /^(?:checkout|join|pricing|inside|members|faq|who|why|founder|curve|honest|final|top)(?:-h)?$/;

export default function OldAnchors({ hub }: { hub: string }) {
  useEffect(() => {
    const id = location.hash.slice(1);
    if (/^[a-z][a-z0-9-]{2,30}$/.test(id) && !PITCH.test(id) && !document.getElementById(id)) location.replace(`${hub}#${id}`);
  }, [hub]);
  return null;
}
