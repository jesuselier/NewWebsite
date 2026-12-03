import { NA } from "@/lib/hub/format";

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
