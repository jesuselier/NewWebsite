"use client";

/**
 * A row of choices, one of them on: the ranges, dollars or TAO, the order of the cards. A choice with a `short` name
 * shows it on small phones, where six long ones are wider than the screen.
 */
export default function Pick<T extends string>({ label, value, options, onPick, wide }: { label: string; value: T; options: readonly { key: T; label: string; short?: string }[]; onPick: (key: T) => void; wide?: boolean }) {
  return (
    <div className={wide ? "sn-pick wide" : "sn-pick"} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={o.key === value} aria-label={o.short && o.label} onClick={() => onPick(o.key)}>
          {o.short ? <><span className="pk-l">{o.label}</span><span className="pk-s">{o.short}</span></> : o.label}
        </button>
      ))}
    </div>
  );
}
