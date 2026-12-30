"use client";

import { useMemo, useState } from "react";
import { findNames } from "@/lib/hub/subnetNames";
import { VERDICTS } from "@/lib/hub/holdScore";
import { COLS, COLUMNS, CUTS, CUTTABLE, CUT_SCORES, MAX_H, TILES, WATCH_COLS, isOne, type ColKey, type Cut, type TermRow, type TileState } from "@/lib/hub/terminal";
import Pick from "../../subnets/_components/Pick";
import { toggleSubnet, useSubnets } from "../../whales/_components/follow";
import { Mark } from "./bits";
import Icon from "./Icon";
import type { Desk } from "./Tiles";
import { WalletStars } from "./WatchWallets";

/** What stands first in the list of subnets: every one at once. */
const ZERO: Partial<Record<TileState["kind"], string>> = { tape: "All subnets", moves: "All subnets", news: "All subnets" };

/** One tile's window: which subnet (a chart and a rating have that under their own name, NetMenu.tsx), which numbers, how big, where (a phone has the Edit list for that). */
export default function EditTile({ t, desk, title, place, count, onMove, onDrop }: { t: TileState; desk: Desk; title: string; place: number; count: number; onMove: (to: number) => void; onDrop: () => void }) {
  const { narrow } = desk;
  const spec = TILES[t.kind];
  const set = (next: Partial<TileState>) => desk.set(t.id, next);
  const one = isOne(t.kind);
  const wallets = t.kind === "list" && t.tab === "wallets" && !t.all;
  const goes = t.kind === "tape" || t.kind === "moves" || t.kind === "news";
  return (
    <>
      <header className="mw-top"><div><h2>{one ? spec.name : title}</h2></div></header>
      {one ? (
        <label className="tm-check"><input type="checkbox" checked={t.pin === true} onChange={(e) => set({ pin: e.target.checked || undefined })} /><span><b>Stay on {t.kind === "holders" ? "this subnet" : title}</b><i>Otherwise it follows the subnet you tap in a list</i></span></label>
      ) : null}
      {goes ? (
        <label className="tm-check"><input type="checkbox" checked={t.go === true} onChange={(e) => set(e.target.checked ? { go: true, stars: undefined, n: desk.on || undefined } : { go: undefined, n: undefined })} /><span><b>Follow the subnet I tap</b><i>Otherwise it stays on the one picked here</i></span></label>
      ) : null}
      {t.kind === "holders" || (goes && !t.go) ? <Nets rows={desk.view.rows} zero={ZERO[t.kind]} is={(n) => (n === 0 ? !t.n : t.n === n)} onPick={(n) => set({ stars: undefined, n: n || undefined })} /> : null}
      {wallets ? <WalletStars view={desk.whales} /> : t.kind === "list" ? <ListChoices t={t} rows={desk.view.rows} set={set} /> : null}
      {CUTTABLE.includes(t.kind) && !wallets ? <Cuts cut={t.cut ?? {}} set={(cut) => set({ cut })} /> : null}
      {narrow ? null : (
        <>
          <h3>Place and size</h3>
          <div className="tm-steps">
            <Step label="Place" value={`${place + 1} of ${count}`} less={place > 0 ? () => onMove(place - 1) : null} more={place < count - 1 ? () => onMove(place + 1) : null} words={["Earlier", "Later"]} />
            <Step label="Width" value={`${t.w} of ${COLUMNS}`} less={t.w > spec.minW ? () => set({ w: t.w - 1 }) : null} more={t.w < COLUMNS ? () => set({ w: t.w + 1 }) : null} words={["Narrower", "Wider"]} />
            <Step label="Height" value={`${t.h}`} less={t.h > spec.minH ? () => set({ h: t.h - 1 }) : null} more={t.h < MAX_H ? () => set({ h: t.h + 1 }) : null} words={["Shorter", "Taller"]} />
          </div>
        </>
      )}
      <button type="button" className="btn-out tm-drop" onClick={onDrop}>Remove this tile</button>
    </>
  );
}

/** A list's filters: one choice of each, tapped again to take it off. */
function Cuts({ cut, set }: { cut: Cut; set: (next: Cut) => void }) {
  const row = (label: string, key: keyof Cut, options: readonly { key: string; label: string }[]) => (
    <div className="tm-cut" role="group" aria-label={label}>
      <h3>{label}</h3>
      <div className="tm-cols">{options.map((o) => <button key={o.key} type="button" aria-pressed={cut[key] === o.key} onClick={() => set({ ...cut, [key]: cut[key] === o.key ? undefined : o.key })}>{o.label}</button>)}</div>
    </div>
  );
  return (
    <>
      {row("Filter by market cap", "cap", CUTS.cap)}
      {row("Filter by volume, 24 hours", "vol", CUTS.vol)}
      {row("Filter by score", "score", CUT_SCORES.map((s) => ({ key: s, label: VERDICTS[s] })))}
    </>
  );
}

/** The member's watchlist: every subnet with its star. */
export function Stars({ rows }: { rows: readonly TermRow[] }) {
  return <><header className="mw-top"><h2>Watchlist</h2></header><Starred rows={rows} /></>;
}
function Starred({ rows }: { rows: readonly TermRow[] }) {
  const on = useSubnets() ?? [];
  return <Nets rows={rows} many is={(n) => on.includes(n)} onPick={toggleSubnet} />;
}

function Step({ label, value, less, more, words }: { label: string; value: string; less: (() => void) | null; more: (() => void) | null; words: [string, string] }) {
  return (
    <div>
      <span>{label}</span>
      <button type="button" disabled={!less} onClick={() => less?.()}>{words[0]}</button>
      <b>{value}</b>
      <button type="button" disabled={!more} onClick={() => more?.()}>{words[1]}</button>
    </div>
  );
}

/** Every subnet, the biggest first, found by name or number. `many`: each has a star, lit or not. */
export function Nets({ rows, zero, is, onPick, many }: { rows: readonly TermRow[]; zero?: string; is: (n: number) => boolean; onPick: (n: number) => void; many?: boolean }) {
  const [text, setText] = useState("");
  const found = useMemo(() => findNames(rows, text), [rows, text]);
  return (
    <div className="tm-nets">
      <label className="sg-find"><span className="sr-only">Search by name or number</span><input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Name or number" autoComplete="off" spellCheck={false} /></label>
      <ul data-many={many || undefined}>
        {zero && !text.trim() ? <li><button type="button" aria-pressed={is(0)} onClick={() => onPick(0)}><Mark row={null} size={28} /><b>{zero}</b>{is(0) ? <Icon of="check" size={20} /> : null}</button></li> : null}
        {found.map((r) => (
          <li key={r.n}><button type="button" aria-pressed={is(r.n)} onClick={() => onPick(r.n)}><Mark row={r} size={28} /><b>{r.name}</b><i>{r.n}</i>{many ? <Icon of="star" size={24} /> : is(r.n) ? <Icon of="check" size={20} /> : null}</button></li>
        ))}
      </ul>
      {found.length ? null : <p className="tm-note">No subnet matches.</p>}
    </div>
  );
}

const WHICH = [
  { key: "mine", label: "Starred" },
  { key: "all", label: "All subnets" },
] as const;
/** A list's subnets and its numbers. */
function ListChoices({ t, rows, set }: { t: TileState; rows: readonly TermRow[]; set: (next: Partial<TileState>) => void }) {
  const cols: readonly ColKey[] = t.cols ?? WATCH_COLS;
  const toggle = (key: ColKey) => {
    const next = cols.includes(key) ? cols.filter((c) => c !== key) : [...cols, key];
    if (next.length) set({ cols: next, ...(t.sort && !next.includes(t.sort) ? { sort: undefined, up: undefined } : {}) });
  };
  return (
    <>
      <h3>Numbers</h3>
      <div className="tm-cols">{COLS.map((c) => <button key={c.key} type="button" aria-pressed={cols.includes(c.key)} onClick={() => toggle(c.key)}>{c.label}</button>)}</div>
      <h3>Subnets</h3>
      <div className="wh-bar"><Pick label="Which subnets" value={t.all ? "all" : "mine"} options={WHICH} onPick={(k) => set({ all: k === "all" })} /></div>
      {t.all ? null : <Starred rows={rows} />}
    </>
  );
}
