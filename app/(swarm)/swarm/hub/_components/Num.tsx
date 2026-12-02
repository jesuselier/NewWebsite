import { NA, direction, signedPct } from "@/lib/hub/format";

/** A number: the rounded text on screen, the exact value in <data value> for machines. Tabular mono figures (CSS). */
export function Val({ value, children, className }: { value: number | null | undefined; children: string; className?: string }) {
  const ok = typeof value === "number" && Number.isFinite(value);
  const cls = `num${className ? ` ${className}` : ""}${ok ? "" : " na"}`;
  return ok ? (
    <data value={String(value)} className={cls}>
      {children}
    </data>
  ) : (
    <span className={cls}>{NA}</span>
  );
}

/** A change with its sign and a drawn triangle (up or down), never colour alone. Zero shows 0.00% muted, no triangle. */
export function Change({ value, className }: { value: number | null | undefined; className?: string }) {
  const dir = direction(value);
  return (
    <span className={`chg ${dir}${className ? ` ${className}` : ""}`}>
      {dir !== "flat" ? <span className="tri" aria-hidden="true" /> : null}
      <Val value={value}>{signedPct(value)}</Val>
    </span>
  );
}
