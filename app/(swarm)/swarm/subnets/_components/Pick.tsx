"use client";

/** A row of choices, one of them on: the ranges, dollars or TAO, the order of the cards. */
export default function Pick<T extends string>({ label, value, options, onPick, wide }: { label: string; value: T; options: readonly { key: T; label: string }[]; onPick: (key: T) => void; wide?: boolean }) {
  return (
    <div className={wide ? "sn-pick wide" : "sn-pick"} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={o.key === value} onClick={() => onPick(o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
