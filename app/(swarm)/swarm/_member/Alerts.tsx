"use client";

import { useState, type ReactNode } from "react";
import { levelWords, type Level } from "@/lib/hub/alerts";
import { typed, usdPrice } from "@/lib/hub/format";
import { addLevel, dropLevel, toggleKind, useKindsOff, useLevels, usePush, type Kind, type PushState } from "./push";
import Window from "./Window";

// The bells (Jesus, Dec 28, 2026: "With alerts on if things have happened to their bags"; Dec 30: his signals, starred
// subnets, and prices members set): one window for all of a member's alerts, and one for the price of one coin.

const Drawn = ({ d, size = 28 }: { d: string; size?: number }) => <svg className="al-i" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d={d} /></svg>;
const BELL = "M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 21h4";
const Bell = ({ size }: { size: number }) => <Drawn d={BELL} size={size} />;

/** What stands in the way of notifications on this device; null: nothing. */
function Cannot({ state }: { state: PushState }) {
  if (state === "install")
    return (
      <>
        <ol className="al-steps">
          <li><Drawn d="M12 15V3.500M8 7l4-4 4 4M7.500 10.500H5.500v10h13v-10h-2" /><span>Tap Share in your browser, then <b>Add to Home Screen</b></span></li>
          <li><Drawn d="M12 3l7.800 4.500v9L12 21l-7.800-4.500v-9zM12 8.500l3 1.750v3.500l-3 1.750-3-1.750v-3.500z" /><span>Open Swarm from your Home Screen</span></li>
          <li><Drawn d={BELL} /><span>Tap the bell there</span></li>
        </ol>
        <p>An iPhone only shows notifications from apps on the Home Screen.</p>
      </>
    );
  if (state === "blocked") return <p>Your browser blocks notifications from Swarm. Allow them in its settings, then come back.</p>;
  return state === "none" ? <p>This browser can&rsquo;t show notifications.</p> : null;
}
const stuck = (s: PushState): boolean => s === "install" || s === "blocked" || s === "none";
const FAILED = <p role="alert">That didn&rsquo;t work. Please try again.</p>;

const Prices = ({ list, name }: { list: readonly Level[]; name?: (n: number) => string }) => (
  <ul className="al-set">
    {list.map((l) => {
      const words = levelWords(l);
      const all = name ? `${name(l[0])} ${words}` : `${words[0].toUpperCase()}${words.slice(1)}`;
      return <li key={l[3]}><span>{all}</span><button type="button" onClick={() => dropLevel(l[3])}><span className="sr-only">Remove {all}</span><Drawn d="M7 7l10 10M17 7L7 17" size={20} /></button></li>;
    })}
  </ul>
);

const ROWS: readonly [Kind, string, string?][] = [
  ["signals", "Jesus\u2019s signals"],
  ["held", "What you hold", "Moves over 5% in an hour, whales over $100,000, removal risk"],
  ["starred", "Starred subnets", "The same, for your watchlist"],
];
type AllProps = {
  /** What is held, from the page that knows; null: not known yet. */
  coins?: readonly number[] | null;
  name: (n: number) => string;
  className: string;
  /** Said beside the bell; such a one is there only until the alerts are on. */
  words?: string;
};
/** Every alert, on this device: the bell, and the window it opens. */
export function AlertsBell({ coins = null, name, className, words }: AllProps) {
  const { state, busy, failed, turn } = usePush(coins);
  const [open, setOpen] = useState(false);
  const off = useKindsOff();
  const set = useLevels();
  const on = state === "on";
  return (
    <>
      {words && (on || state === "wait" || state === "none") ? null : <button type="button" className={className} data-on={on || undefined} onClick={() => setOpen(true)}><Bell size={22} /><span className={words ? undefined : "sr-only"}>{words ?? (on ? "Alerts are on" : "Turn on alerts")}</span></button>}
      <Window open={open} label="Alerts" at={stuck(state) ? state : "alerts"} onClose={() => setOpen(false)}>
        <div className="al">
          <header className="mw-top"><h2>{on ? "Alerts are on" : "Alerts on this device"}</h2></header>
          {stuck(state) ? <Cannot state={state} /> : (
            <>
              <ul className="al-kinds">
                {ROWS.map(([key, title, line]) => (
                  <li key={key}><button type="button" role="switch" aria-checked={!off.includes(key)} onClick={() => toggleKind(key)}><span><b>{title}</b>{line ? <i>{line}</i> : null}</span><u /></button></li>
                ))}
              </ul>
              <h3>Prices you set</h3>
              {set.length ? <Prices list={set} name={name} /> : <p>Tap the bell on any subnet to set one.</p>}
              <button key={state} type="button" className={on ? "btn-out" : "al-go"} disabled={busy || state === "wait"} onClick={() => turn(!on)}>{busy ? "One moment" : on ? "Turn off" : "Turn on"}</button>
              {failed ? FAILED : null}
              <p>Swarm keeps these choices, never your address or amounts.</p>
            </>
          )}
        </div>
      </Window>
    </>
  );
}

/** A price to be told of, in dollars: what is typed, and those that are set. `now`: the price now. */
export function LevelForm({ n, name, now }: { n: number; name: string; now: number | null }) {
  const { state, busy, failed, turn } = usePush();
  const set = useLevels().filter((l) => l[0] === n);
  const [text, setText] = useState("");
  const usd = typed(text.replace("$", ""));
  if (stuck(state)) return <div className="al"><Cannot state={state} /></div>;
  return (
    <div className="al">
      <form className="lb" onSubmit={(e) => {
        e.preventDefault();
        if (!usd || now === null) return;
        addLevel(n, usd, usd > now);
        setText("");
        if (state === "off") turn(true);
      }}>
        <label>
          <span>Alert me when {name} reaches</span>
          <input value={text} onChange={(e) => setText(e.target.value)} inputMode="decimal" placeholder={now === null ? "$" : usdPrice(now)} autoComplete="off" enterKeyHint="done" maxLength={16} />
        </label>
        <button type="submit" disabled={!usd || now === null || busy || state === "wait"}>Set alert</button>
      </form>
      {set.length ? <Prices list={set} /> : null}
      {failed ? FAILED : null}
      {set.length && state === "off" && !busy ? <button type="button" className="al-go" onClick={() => turn(true)}>Turn on notifications</button> : null}
    </div>
  );
}

/** Whether one is set for this coin: its bell is filled. */
export const useHasLevel = (n: number): boolean => useLevels().some((l) => l[0] === n);
/** The bell of one coin. */
export function LevelButton({ n, name, className, open, onTap, children }: { n: number; name: string; className?: string; open?: boolean; onTap: () => void; children?: ReactNode }) {
  const has = useHasLevel(n);
  return <button type="button" className={className} title="Price alert" data-has={has || undefined} aria-expanded={open} onClick={onTap}><Bell size={20} /><span className="sr-only">{name} price alert{has ? ", set" : ""}</span>{children}</button>;
}
/** The same with a window of its own, for the Terminal's chart. */
export function LevelBell({ n, name, now }: { n: number; name: string; now: number | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <LevelButton n={n} name={name} onTap={() => setOpen(true)} />
      <Window open={open} label={`${name} price alert`} at="level" onClose={() => setOpen(false)}>
        <header className="mw-top"><h2>{name} price alert</h2></header>
        {now === null ? null : <p className="mw-note al-now">{usdPrice(now)} now</p>}
        <LevelForm n={n} name={name} now={now} />
      </Window>
    </>
  );
}
