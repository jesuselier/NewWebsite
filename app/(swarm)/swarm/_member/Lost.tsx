"use client";

import { useLayoutEffect } from "react";

/** Next draws a page that was not found in the browser alone, where the layout's own scripts (app/(swarm)/layout.tsx) do not
    run: whether a member is signed in, and what the tab says, are said here, before the first paint. */
export default function Lost({ title, cookie }: { title: string; cookie: string }) {
  useLayoutEffect(() => {
    if (document.cookie.split("; ").includes(`${cookie}=1`)) document.documentElement.dataset.in = "";
    document.title = title;
  }, [title, cookie]);
  return null;
}
