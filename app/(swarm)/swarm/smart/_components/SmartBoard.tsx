import { useEffect, useState } from "react";
import { SMART_API, type SmartCoin } from "@/lib/hub/smart";
import type { BoardRow } from "@/lib/hub/smartBoard";
import { CoinMark } from "./CoinPick";

/**
 * The leaderboard: each coin's players and their average crypto IQ, the smartest first. Read once with the page and again
 * after a game of this player's (`after`, its code). Nothing is drawn until a coin is ranked, or when the read fails.
 */
export default function SmartBoard({ after, mine }: { after: string; mine: string | null }) {
  const [rows, setRows] = useState<BoardRow[]>([]);
  useEffect(() => {
    const ctl = new AbortController();
    fetch(after ? `${SMART_API}?after=${after}` : SMART_API, { signal: ctl.signal, credentials: "omit" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { rows?: BoardRow[] } | null) => b?.rows && setRows(b.rows))
      .catch(() => null);
    return () => ctl.abort();
  }, [after]);
  if (!rows.length) return null;
  return (
    <section className="sm-board" aria-labelledby="sm-board">
      <h2 className="sm-h" id="sm-board">
        Leaderboard
      </h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Coin</th>
            <th scope="col">Games</th>
            <th scope="col">Crypto IQ</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id} data-mine={r.id === mine || undefined}>
              <th scope="row">
                <span>
                  <span className="sm-rank">{i + 1}</span>
                  <CoinMark coin={r satisfies SmartCoin} />
                  <b>{r.sym}</b>
                </span>
              </th>
              <td>{r.games.toLocaleString("en-US")}</td>
              <td>{r.iq.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
