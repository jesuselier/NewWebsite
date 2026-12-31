"use client";

import type { ReactNode } from "react";
import { terminalBeside } from "@/lib/hub/links";
import { toTrade } from "./desk";
import { openOn, useCanOpen } from "./store";

/**
 * The way from a subnet on any page to its chart on the Terminal (Dec 30, 2026; until then only Trending had one). A plain
 * link: what the Terminal opens on is kept in this browser as the browser goes, in a new tab too. A member who took every
 * tile off that could show it gets no link. `base`: the subnet pages' address. `onOpen`: the page is the Terminal itself.
 */
export default function OpenOn({ n, name, base, onOpen, className = "btn-out", children }: { n: number; name: string; base: string; onOpen?: (n: number) => void; className?: string; children?: ReactNode }) {
  if (!useCanOpen()) return null;
  return (
    <a
      className={className}
      href={terminalBeside(base)}
      onClick={(e) => {
        const aside = e.metaKey || e.ctrlKey || e.shiftKey;
        if (onOpen && !aside) {
          e.preventDefault();
          return onOpen(n);
        }
        openOn(n);
        // from the Terminal's own Analytics: its other side, not a new page
        if (!aside && toTrade()) e.preventDefault();
      }}
      onAuxClick={() => void openOn(n)}
    >
      {children ?? "Open in Terminal"}
      <span className="sr-only">, {name}</span>
    </a>
  );
}
