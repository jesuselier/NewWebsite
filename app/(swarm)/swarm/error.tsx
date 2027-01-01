"use client";

import { useEffect, useState } from "react";
import { mended } from "@/lib/hub/newer";

/**
 * A page that broke (Jan 1, 2027: until now the browser showed a bare white page). It loads itself again first, and the second
 * time without what it had kept to be quicker; only then does it say so. A member's wallets, stars and layout stay.
 */
export default function Broken() {
  const [said, setSaid] = useState(false);
  useEffect(() => {
    if (!mended()) queueMicrotask(() => setSaid(true));
  }, []);
  if (!said) return null;
  return (
    <main className="er" role="alert">
      <h1>This page stopped</h1>
      <p>Your wallets and settings are safe.</p>
      <button type="button" onClick={() => location.reload()}>Reload</button>
      {/* joinswarm.ai/ (next.config.ts), as a plain link: everything starts anew */}
      <a href="/swarm/front">Go to Swarm</a>
    </main>
  );
}
