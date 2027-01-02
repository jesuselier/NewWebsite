"use client";

import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { hasLine } from "../../_member/line";
import { waitForTrade } from "./desk";
import { useOnTrade } from "./Rooms";

/**
 * Trade or Analytics: the Terminal's own switch, first in its bar (Jesus, Dec 30, 2026: "hub I'm sure we can keep it in the
 * same page as main terminal hub"). Two plain links, so each side keeps its address; going over loads only the other side.
 * Analytics is some 100 KB: it is asked for when the pointer comes near, never before. The switch moves at the tap, not
 * when the other side is there (Going, terminal.css).
 */
export default function DeskSwitch({ trade, analytics }: { trade: string; analytics: string }) {
  const on = useOnTrade();
  const router = useRouter();
  const [near, setNear] = useState(false);
  // a subnet opened from Analytics lands on the chart without a new page
  const tapped = useRef(false);
  const go = (e: MouseEvent) => {
    // no signal: this side stays (NoLine.tsx)
    if (!hasLine()) return e.preventDefault();
    tapped.current = true;
  };
  useEffect(() => waitForTrade(() => {
    if (!hasLine()) return;
    tapped.current = true;
    router.push(trade, { scroll: false });
  }), [router, trade]);
  // the other side opens at its top, before it is painted; the browser's own Back goes to where one was
  useLayoutEffect(() => {
    if (tapped.current) scrollTo(0, 0);
    tapped.current = false;
  }, [on]);
  return (
    <nav className="tm-side" aria-label="Terminal">
      <Link href={trade} prefetch={false} scroll={false} onClick={go} aria-current={on ? "page" : undefined}>Trade<Going /></Link>
      <Link href={analytics} prefetch={near ? null : false} scroll={false} onClick={go} onPointerEnter={() => setNear(true)} onFocus={() => setNear(true)} aria-current={on ? undefined : "page"}>Analytics<Going /></Link>
    </nav>
  );
}

/** On the way there. */
function Going() {
  return useLinkStatus().pending ? <i data-going="" /> : null;
}
