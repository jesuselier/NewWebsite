import type { ReactNode } from "react";
import type { HistoryChange } from "@/lib/hub/btHistory";
import { signedPct } from "@/lib/hub/format";

// Small text pieces for the Bittensor section's charts (BUILD-SPEC 7.5 to 7.9): the answer line with its numbers in
// text colour, and a 7D / 30D change with a drawn triangle. No hooks: usable from the server section and from the
// client charts. Every string is a React text node.

/** Money, percents and TAO amounts inside an answer sentence: the parts printed in text colour (`.c-a .num`). */
const NUMBER = /([+-]?\$[\d,]+(?:\.\d+)?|[+-]?\d[\d,]*(?:\.\d+)?%|\d[\d,]*(?:\.\d+)? TAO)/g;

/** An answer sentence with its numbers emphasised, plus an optional jargon line under it. */
export function AnswerText({ text, explain }: { text: string; explain?: ReactNode }) {
  const parts = text.split(NUMBER);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <b key={i} className="num">
            {p}
          </b>
        ) : (
          p
        ),
      )}
      {explain ? <span className="bt-x">{explain}</span> : null}
    </>
  );
}

/**
 * A 7D or 30D change: a drawn triangle and the signed percent, one decimal, in text colour (never a data colour);
 * "new" (muted) when the subnet registered after the anchor block, "n/a" when the archive had no reading there.
 */
export function SubnetChange({ value, decimals = 1 }: { value: HistoryChange | undefined; decimals?: number }) {
  if (value === "new") return <span className="sm-new">new</span>;
  if (value === null || value === undefined || !Number.isFinite(value)) return <span className="num na">n/a</span>;
  const text = signedPct(value, decimals);
  const dir = text.startsWith("+") ? "up" : text.startsWith("-") ? "down" : "flat";
  return (
    <span className={`chg ${dir}`}>
      {dir !== "flat" ? <span className="tri" aria-hidden="true" /> : null}
      <data value={String(value)} className="num">
        {text}
      </data>
    </span>
  );
}
