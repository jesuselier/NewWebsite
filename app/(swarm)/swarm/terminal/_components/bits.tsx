"use client";

import { useState, type ReactNode } from "react";
import { signedPct } from "@/lib/hub/format";
import type { Tone } from "@/lib/hub/subnetFacts";
import type { TermRow } from "@/lib/hub/terminal";
import Logo from "../../subnets/_components/Logo";
import { TaoMark } from "../../whales/_components/bits";

/** A number that has just changed lights up for a moment, green up and red down, as on a trading screen. */
export function Tick({ value, children }: { value: number | null; children: ReactNode }) {
  const [was, setWas] = useState(value);
  const [dir, setDir] = useState<"up" | "dn" | null>(null);
  if (value !== was) {
    setWas(value);
    setDir(value === null || was === null ? null : value > was ? "up" : "dn");
  }
  return <span key={value} className="tm-tick" data-dir={dir ?? undefined}>{children}</span>;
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

/** One choice of a few in a title bar: the phone's or the computer's own menu. */
export function Choose<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: readonly { key: T; label: string }[]; onPick: (key: T) => void }) {
  return (
    <label className="tm-choose">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onPick(e.target.value as T)}>
        {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
      </select>
    </label>
  );
}
