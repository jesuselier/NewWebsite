"use client";

import { CPI_PAGE, FOMC_PAGE, MACRO_EVENTS, countdown, macroClock, macroName, macroWhen, nextMacro } from "@/lib/hub/macro";
import { useNow } from "../clock";

/**
 * The macro calendar in the Crypto heatmap panel, under its figure (MarketHeatmap.tsx, charts/Heatmap.tsx .hm-mac): the
 * next FOMC rate decision (its statement time, the press conference on the same row) and the next US CPI release,
 * soonest first, with a countdown. Three columns, Event, When (ET), In; the sources (the Fed's and the BLS's own
 * schedules) linked in its head. Fixed facts (lib/hub/macro.ts): nothing is read. The server HTML and hydration count
 * from the page's render time; after that the shared clock (clock.ts useNow, every 30 s and on return to the tab) moves
 * the countdown, and a passed event gives its row to the next one of its kind. The In column has a fixed width that
 * holds its longest text ("44d 18h", "13h 05m"), so a countdown never moves a column. With no event left of either
 * kind there is no table at all.
 */
export default function MacroTable({ renderedAt }: { renderedAt: number }) {
  const now = useNow() ?? renderedAt;
  const rows = nextMacro(MACRO_EVENTS, now);
  if (!rows.length) return null;
  return (
    <div className="mac" id="us-macro">
      <div className="mac-head">
        <h4 className="mac-t" id="mac-t">
          US macro
        </h4>
        <p className="c-src mac-src">
          <a href={FOMC_PAGE} target="_blank" rel="noopener">
            Fed<span className="sr-only"> meeting calendar (opens in a new tab)</span>
          </a>
          <span aria-hidden="true"> · </span>
          <a href={CPI_PAGE} target="_blank" rel="noopener">
            BLS<span className="sr-only"> CPI release schedule (opens in a new tab)</span>
          </a>
        </p>
      </div>
      <table className="mac-tb" aria-labelledby="mac-t">
        <thead>
          <tr>
            <th scope="col">Event</th>
            <th scope="col">When (ET)</th>
            <th scope="col" className="n">
              In
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.kind}>
              <th scope="row">{macroName(e)}</th>
              <td>
                <span className="mac-w">{macroWhen(e.at)}</span>
                {e.press !== undefined ? (
                  <>
                    {" "}
                    <span className="mac-p">press {macroClock(e.press)}</span>
                  </>
                ) : null}
              </td>
              <td className="n">
                <span className="mac-in">{countdown(e.at - now)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
