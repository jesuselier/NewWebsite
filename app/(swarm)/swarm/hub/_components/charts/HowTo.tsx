import type { ReactNode } from "react";
import { InfoIcon } from "./Icons";

export type HowItem = { term: string; text: ReactNode };

/**
 * "How to read this" on the burns, gamma and Venice pages (no panel of the hub has one: Jesus, Dec 30, 2026, took off the
 * explanations nobody reads): the panel's data lines (totals, read times, counts), one short line each. A native
 * details element, closed by default, that works without JavaScript and for screen readers. Its summary is an icon
 * button (aria-label "How to read this") that CSS places at the right end of the panel's header (hub.css "panel
 * tools"); the list opens full width where the details sits, under the chart. No hooks: usable from the server
 * sections and from the client charts. Text nodes only.
 */
export default function HowTo({ items }: { items: HowItem[] }) {
  if (!items.length) return null;
  return (
    <details className="how">
      <summary className="p-tool" aria-label="How to read this" title="How to read this">
        <InfoIcon />
      </summary>
      <dl>
        {items.map((it) => (
          <div key={it.term}>
            <dt>{it.term}</dt>
            <dd>{it.text}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/**
 * Under a plot: the "How to read this" and table view disclosures. Nothing visible while both are closed (their icon
 * summaries sit in the panel header); the one opened takes the full width under the chart.
 */
export function ChartMore({ how, table }: { how?: ReactNode; table?: ReactNode }) {
  if (!how && !table) return null;
  return (
    <div className="c-more">
      {how}
      {table}
    </div>
  );
}
