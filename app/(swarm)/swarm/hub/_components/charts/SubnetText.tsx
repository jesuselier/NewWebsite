import type { HistoryChange } from "@/lib/hub/btHistory";
import { dataValue, signedPct } from "@/lib/hub/format";

// Small text pieces for the Bittensor section (BUILD-SPEC 7.6 and 7.9): a 7D / 30D change, sign and colour, in the
// small multiples' headers and the screener. No hooks: usable from the server section and from the client charts.
// Every string is a React text node.

/**
 * A 7D or 30D change: the signed percent, one decimal, teal when up and coral when down (sign and colour, no
 * triangle); "new" (muted) when the subnet registered after the anchor block, "n/a" when the archive had no reading
 * there.
 */
export function SubnetChange({ value, decimals = 1 }: { value: HistoryChange | undefined; decimals?: number }) {
  if (value === "new") return <span className="sm-new">new</span>;
  if (value === null || value === undefined || !Number.isFinite(value)) return <span className="num na">n/a</span>;
  const text = signedPct(value, decimals);
  const dir = text.startsWith("+") ? "up" : text.startsWith("-") ? "down" : "flat";
  return (
    <span className={`chg ${dir}`}>
      <data value={dataValue(value)} className="num">
        {text}
      </data>
    </span>
  );
}
