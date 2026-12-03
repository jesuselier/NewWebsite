import type { ReactNode } from "react";

export type HowItem = { term: string; text: ReactNode };

/**
 * "How to read this", under a chart: the definitions, method, side totals, scope and source notes that would crowd the
 * space above the plot, as one short list. A native details element: closed by default, works without JavaScript and
 * for screen readers. No hooks: usable from the server sections and from the client charts. Text nodes only.
 */
export default function HowTo({ items }: { items: HowItem[] }) {
  if (!items.length) return null;
  return (
    <details className="how">
      <summary>How to read this</summary>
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

/** The row under a plot: "How to read this" and "Show as table" side by side; the one opened takes the full width. */
export function ChartMore({ how, table }: { how?: ReactNode; table?: ReactNode }) {
  if (!how && !table) return null;
  return (
    <div className="c-more">
      {how}
      {table}
    </div>
  );
}
