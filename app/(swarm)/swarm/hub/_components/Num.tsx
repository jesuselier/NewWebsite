import { NA, dataValue } from "@/lib/hub/format";

/** A number: the rounded text on screen, the value in <data value> for machines (six significant digits, never fewer
 * than its whole part: dataValue). Tabular mono figures (CSS). */
export function Val({ value, children, className }: { value: number | null | undefined; children: string; className?: string }) {
  const ok = typeof value === "number" && Number.isFinite(value);
  const cls = `num${className ? ` ${className}` : ""}${ok ? "" : " na"}`;
  return ok ? (
    <data value={dataValue(value)} className={cls}>
      {children}
    </data>
  ) : (
    <span className={cls}>{NA}</span>
  );
}
