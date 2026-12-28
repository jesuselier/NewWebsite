"use client";

import { useMemo, useState } from "react";
import { findNames } from "@/lib/hub/subnetNames";
import { COLS, COLUMNS, MAX_H, TILES, WATCH_COLS, type ColKey, type TermRow, type TileState } from "@/lib/hub/terminal";
import Pick from "../../subnets/_components/Pick";
import { Mark } from "./bits";
import Icon from "./Icon";
import type { Desk } from "./Tiles";

/** What stands first in the list of subnets: TAO's own chart, or every subnet at once. */
const ZERO: Partial<Record<TileState["kind"], string>> = { chart: "TAO", tape: "All subnets", moves: "All subnets" };

/** One tile's window: which subnet, which numbers, how big, where. */
export default function EditTile({ t, desk, title, place, count, onMove, onDrop }: { t: TileState; desk: Desk; title: string; place: number; count: number; onMove: (to: number) => void; onDrop: () => void }) {
  const { narrow } = desk;
  const spec = TILES[t.kind];
  const set = (next: Partial<TileState>) => desk.set(t.id, next);
  const nets = t.kind === "chart" || t.kind === "stats" || t.kind === "tape" || t.kind === "moves";
  return (
    <>
      <header className="mw-top"><div><h2>{t.kind === "chart" || t.kind === "stats" ? spec.name : title}</h2></div></header>
      {t.kind === "chart" || t.kind === "stats" ? (
        <label className="tm-check"><input type="checkbox" checked={t.pin === true} onChange={(e) => set({ pin: e.target.checked || undefined })} /><span><b>Stay on {title}</b><i>Otherwise it follows the subnet you tap in a list</i></span></label>
      ) : null}
      {nets ? <Nets rows={desk.view.rows} zero={ZERO[t.kind]} is={(n) => (n === 0 ? !t.n : t.n === n)} onPick={(n) => set({ n: n || (t.kind === "chart" ? 0 : undefined) })} /> : null}
      {t.kind === "list" ? <ListChoices t={t} rows={desk.view.rows} set={set} /> : null}
      <h3>Place{narrow ? "" : " and size"}</h3>
      <div className="tm-steps">
        <Step label="Place" value={`${place + 1} of ${count}`} less={place > 0 ? () => onMove(place - 1) : null} more={place < count - 1 ? () => onMove(place + 1) : null} words={["Earlier", "Later"]} />
        {narrow ? null : (
          <>
            <Step label="Width" value={`${t.w} of ${COLUMNS}`} less={t.w > spec.minW ? () => set({ w: t.w - 1 }) : null} more={t.w < COLUMNS ? () => set({ w: t.w + 1 }) : null} words={["Narrower", "Wider"]} />
            <Step label="Height" value={`${t.h}`} less={t.h > spec.minH ? () => set({ h: t.h - 1 }) : null} more={t.h < MAX_H ? () => set({ h: t.h + 1 }) : null} words={["Shorter", "Taller"]} />
          </>
        )}
      </div>
      <button type="button" className="btn-out tm-drop" onClick={onDrop}>Remove this tile</button>
    </>
  );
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

/** Every subnet, the biggest first, with a search over them. `many`: more than one can be on. */
function Nets({ rows, zero, is, onPick, many }: { rows: readonly TermRow[]; zero?: string; is: (n: number) => boolean; onPick: (n: number) => void; many?: boolean }) {
  const [text, setText] = useState("");
  const found = useMemo(() => findNames(rows, text), [rows, text]);
  return (
    <div className="tm-nets">
      <label className="sg-find"><span className="sr-only">Search by name or number</span><input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Name or number" autoComplete="off" spellCheck={false} /></label>
      <ul>
        {zero && !text.trim() ? <li><button type="button" aria-pressed={is(0)} onClick={() => onPick(0)}><Mark row={null} size={28} /><b>{zero}</b>{is(0) ? <Icon of="check" size={20} /> : null}</button></li> : null}
        {found.map((r) => (
          <li key={r.n}><button type="button" aria-pressed={is(r.n)} onClick={() => onPick(r.n)}><Mark row={r} size={28} /><b>{r.name}</b><i>{r.n}</i>{is(r.n) ? <Icon of="check" size={20} /> : many ? <Icon of="plus" size={20} /> : null}</button></li>
        ))}
      </ul>
      {found.length ? null : <p className="tm-note">No subnet matches.</p>}
    </div>
  );
}

const WHICH = [
  { key: "all", label: "All subnets" },
  { key: "mine", label: "Only mine" },
] as const;
/** A watchlist's subnets and its numbers. */
function ListChoices({ t, rows, set }: { t: TileState; rows: readonly TermRow[]; set: (next: Partial<TileState>) => void }) {
  const cols: readonly ColKey[] = t.cols ?? WATCH_COLS;
  const mine = t.ns ?? [];
  const [which, setWhich] = useState<"all" | "mine">(t.ns ? "mine" : "all");
  const toggle = (key: ColKey) => {
    const next = cols.includes(key) ? cols.filter((c) => c !== key) : [...cols, key];
    if (next.length) set({ cols: next, ...(t.sort && !next.includes(t.sort) ? { sort: undefined, up: undefined } : {}) });
  };
  return (
    <>
      <h3>Numbers</h3>
      <div className="tm-cols">{COLS.map((c) => <button key={c.key} type="button" aria-pressed={cols.includes(c.key)} onClick={() => toggle(c.key)}>{c.label}</button>)}</div>
      <h3>Subnets</h3>
      <div className="wh-bar"><Pick label="Which subnets" value={which} options={WHICH} onPick={(k) => { setWhich(k); if (k === "all") set({ ns: undefined }); }} /></div>
      {which === "mine" ? <Nets rows={rows} many is={(n) => mine.includes(n)} onPick={(n) => { const next = mine.includes(n) ? mine.filter((x) => x !== n) : [...mine, n]; set({ ns: next.length ? next : undefined }); }} /> : null}
    </>
  );
}
