"use client";

import { useState } from "react";
import { TableIcon } from "./Icons";

export type TableCell = string | { text: string; href?: string };

/**
 * The table view under a chart (BUILD-SPEC section 5, "Accessibility"): a <details> with a captioned table, scope on
 * the headers, the full equivalent of the chart. Made when its button is first pressed (Dec 30, 2026: the hub's tables were
 * a third of the page, all of them closed). Its summary is an icon button (the table icon, aria-label `summary`) that CSS
 * places at the right end of the panel's header (hub.css "panel tools"); the table opens full width where the details sits,
 * under the chart. Links (explorer addresses) open in a new tab and say so to screen readers. Text cells only (chain and
 * coin names are untrusted).
 */
export default function TableView({
  caption,
  columns,
  rows,
  summary = "Show as table",
}: {
  caption: string;
  /** Column headers; numeric columns align right (the first column is the row header, left). */
  columns: { label: string; numeric?: boolean }[];
  rows: TableCell[][];
  /** The icon button's accessible name (never shown). */
  summary?: string;
}) {
  const [made, setMade] = useState(false);
  const make = () => setMade(true);
  const cell = (c: TableCell) =>
    typeof c === "string" ? (
      c
    ) : c.href ? (
      <a href={c.href} target="_blank" rel="noopener">
        {c.text}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    ) : (
      c.text
    );
  return (
    <details className="tv">
      <summary className="p-tool" aria-label={summary} title={summary} onClick={make}>
        <TableIcon />
      </summary>
      {/* a scrolling region a keyboard can reach and scroll */}
      {made ? (
        <div className="tv-wrap" role="region" aria-label={caption} tabIndex={0}>
          <table>
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.label} scope="col" className={c.numeric ? "n" : undefined}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) =>
                    j === 0 ? (
                      <th key={j} scope="row">
                        {cell(c)}
                      </th>
                    ) : (
                      <td key={j} className={columns[j]?.numeric ? "n" : undefined}>
                        {cell(c)}
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </details>
  );
}
