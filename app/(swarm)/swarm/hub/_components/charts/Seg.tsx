"use client";

import { useRef, type KeyboardEvent } from "react";

/** `short`: a shorter label for narrow panels (under a 440 px body, hub.css .seg-s); screen readers always get `label`. */
export type SegOption<T extends string> = { value: T; label: string; short?: string; disabled?: boolean };

/**
 * A segmented control (the coin switch, the TAO range): a radiogroup of buttons with a roving tabindex. Arrows move and
 * select (disabled options are skipped, never hidden), the selected one is the cream chip. Standard UI, not a chart
 * mark, never gold.
 */
export default function Seg<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: SegOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (e: KeyboardEvent<HTMLButtonElement>, from: number) => {
    const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    for (let k = 1; k <= options.length; k++) {
      const i = (from + dir * k + options.length * k) % options.length;
      if (!options[i].disabled) {
        onChange(options[i].value);
        refs.current[i]?.focus();
        return;
      }
    }
  };
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={o.disabled}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => move(e, i)}
          >
            {o.short ? (
              <>
                <span className="seg-l">{o.label}</span>
                <span className="seg-s" aria-hidden="true">
                  {o.short}
                </span>
              </>
            ) : (
              o.label
            )}
          </button>
        );
      })}
    </div>
  );
}
