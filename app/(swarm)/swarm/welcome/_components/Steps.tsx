"use client";

import { useState } from "react";

type Step = { name: string; line: string; go: string; href: string };

/**
 * The steps, one under the other on a phone. Each opens in a tab of its own, so this page is still there for the next one,
 * and the lit button moves on to it. Whop knows what was really done, this page does not, so nothing is ticked off.
 */
export default function Steps({ steps }: { steps: readonly Step[] }) {
  const [now, setNow] = useState(0);
  return (
    <ol className="wc-steps">
      {steps.map((s, i) => (
        <li key={s.name} data-now={i === now ? "" : undefined}>
          <i aria-hidden="true">{i + 1}</i>
          <h2>{s.name}</h2>
          <p>{s.line}</p>
          <a href={s.href} target="_blank" rel="noopener" onClick={() => setNow(Math.min(i + 1, steps.length - 1))}>
            {s.go}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </li>
      ))}
    </ol>
  );
}
