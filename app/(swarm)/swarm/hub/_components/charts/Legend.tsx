import type { KeyName } from "@/lib/hub/viz/model";

export type LegendItem = {
  label: string;
  key: KeyName;
  /** The key mirrors the mark: rect for bars, line for lines, step for a stepped line, dot or ring for dot plots. */
  shape?: "rect" | "line" | "step" | "dot" | "ring";
  /** A value printed after the label in text colour, e.g. the mark "59,709". */
  value?: string;
  /** A line drawn fainter (Supply and halving's schedule, .bt-sup-proj): its key is too. */
  faint?: boolean;
};

/** A chart legend: keys that mirror the marks, labels in tick colour, long always listed first. */
export default function Legend({ items, label }: { items: LegendItem[]; label?: string }) {
  return (
    <ul className="legend" aria-label={label ?? "Legend"}>
      {items.map((it) => (
        <li key={`${it.key}-${it.label}`}>
          <span className={`lk lk-${it.shape ?? "rect"} k-${it.key}${it.faint ? " lk-faint" : ""}`} aria-hidden="true" />
          <span>{it.label}</span>
          {it.value ? <b className="num">{it.value}</b> : null}
        </li>
      ))}
    </ul>
  );
}
