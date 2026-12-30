"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { signedPct } from "@/lib/hub/format";
import type { Tone } from "@/lib/hub/subnetFacts";
import type { TermRow } from "@/lib/hub/terminal";
import Logo from "../../subnets/_components/Logo";
import { TaoMark } from "../../whales/_components/bits";

const lit: { el: HTMLElement; up: boolean }[] = [];
/** Every number one update changed, together: where they are is read once, and those out of sight are left alone. */
function light(): void {
  const all = lit.splice(0);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const seen = all.filter(({ el }) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.bottom > 0 && r.top < innerHeight;
  });
  if (!seen.length) return;
  const css = getComputedStyle(seen[0].el);
  const [up, dn] = ["--up", "--dn"].map((k) => css.getPropertyValue(k).trim());
  for (const x of seen) x.el.animate([{ backgroundColor: `${x.up ? up : dn}66` }, { backgroundColor: `${x.up ? up : dn}00` }], { duration: 900, easing: "ease-out" });
}
/**
 * A price that has just changed lights up for a moment, green up and red down, as on a trading screen. `value`: the price
 * itself, a subnet's in TAO whatever the unit on the screen: in dollars every one of them moves with TAO, and a whole
 * column that lights up says nothing (Dec 29, 2026). Played by hand, once: a style of its own played again whenever its
 * row was moved, so a sorted list lit up from top to bottom.
 */
export function Tick({ value, children }: { value: number | null; children: ReactNode }) {
  const el = useRef<HTMLSpanElement>(null);
  // as fine as a price is written: some 40 of them move by less than that with every block, and nobody sees it
  const seen = value === null ? null : Number(value < 1 ? value.toPrecision(4) : value.toFixed(2));
  const was = useRef(seen);
  useEffect(() => {
    const before = was.current;
    was.current = seen;
    if (seen === null || before === null || seen === before || !el.current) return;
    if (!lit.length) queueMicrotask(light);
    lit.push({ el: el.current, up: seen > before });
  }, [seen]);
  return <span ref={el} className="tm-tick">{children}</span>;
}

/** "+3.2%" in green, "-1.1%" in red, a gray word when it is not known. */
export function Pct({ by, none = "New" }: { by: number | null; none?: string }) {
  if (by === null) return <i className="tm-none">{none}</i>;
  // what rounds to nothing is neither up nor down
  if (Math.abs(by) < 0.0005) return <b className="tm-flat">0.0%</b>;
  return <b className={by > 0 ? "up" : "dn"}>{signedPct(by, Math.abs(by) >= 1 ? 0 : 1)}</b>;
}

/** A reading in its color: a dot for the color, the words in white. */
export function Toned({ tone, children }: { tone?: Tone; children: ReactNode }) {
  return <span className="tm-toned" data-tone={tone}>{children}</span>;
}

/** A subnet, or TAO at 0, as its mark and its name. */
export function Mark({ row, size }: { row: Pick<TermRow, "n" | "name" | "logo"> | null; size: number }) {
  return row && row.n > 0 ? <Logo key={row.n} netuid={row.n} name={row.name} logo={row.logo} size={size} /> : <TaoMark size={size} />;
}

export const UNITS = [
  { key: "usd", label: "$" },
  { key: "tao", label: "TAO" },
] as const;

/** One choice of a few in a title bar: the phone's or the computer's own menu. `name`: it is what the tile is called. */
export function Choose<T extends string>({ label, name, value, options, onPick }: { label: string; name?: boolean; value: T; options: readonly { key: T; label: string }[]; onPick: (key: T) => void }) {
  return (
    <label className="tm-choose" data-name={name || undefined}>
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onPick(e.target.value as T)}>
        {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
      </select>
    </label>
  );
}
