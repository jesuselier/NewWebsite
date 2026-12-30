"use client";

import { useState } from "react";
import { usePush } from "../../_member/push";
import Window from "../../_member/Window";

/** Alerts as notifications, on this device: the bell, and the window it opens. */
export default function Bell({ ns }: { /** Null: not known yet. */ ns: readonly number[] | null }) {
  const { state, busy, failed, turn } = usePush(ns);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="pf-bell" data-on={state === "on" || undefined} onClick={() => setOpen(true)}>
        <span className="sr-only">{state === "on" ? "Notifications are on" : "Get notifications"}</span>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 21h4" /></svg>
      </button>
      <Window open={open} label="Notifications" at={state} onClose={() => setOpen(false)}>
        <div className="pf-push">
          <header className="mw-top"><h2>{state === "on" ? "Notifications are on" : "Get alerts as notifications"}</h2></header>
          {state === "install" ? (
            <>
              <ol>
                <li><Share /><span>Tap Share in your browser, then <b>Add to Home Screen</b></span></li>
                <li><Mark /><span>Open Swarm from your Home Screen and add your wallet</span></li>
                <li><Bellish /><span>Tap the bell there</span></li>
              </ol>
              <p>An iPhone only shows notifications from apps on the Home Screen.</p>
            </>
          ) : state === "blocked" ? <p>Your browser blocks notifications from Swarm. Allow them in its settings, then come back.</p>
            : state === "none" ? <p>This browser can&rsquo;t show notifications.</p>
            : (
              <>
                <ul>
                  <li><span>Moves over 5% in an hour, and big days</span></li>
                  <li><span>Whales that buy or sell over $100,000</span></li>
                  <li><span>A high risk of removal</span></li>
                </ul>
                <p>Only for the coins you hold. Swarm keeps which coins those are, never your address or amounts.</p>
                <button key={state} type="button" className={state === "on" ? "btn-out" : "pf-go"} disabled={busy || state === "wait" || (ns === null && state !== "on")} onClick={() => turn(state !== "on")}>{busy ? "One moment" : state === "on" ? "Turn off" : "Turn on"}</button>
                {failed ? <p role="alert">That didn&rsquo;t work. Please try again.</p> : null}
              </>
            )}
        </div>
      </Window>
    </>
  );
}

const Share = () => <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M12 15V3.500M8 7l4-4 4 4M7.500 10.500H5.500v10h13v-10h-2" /></svg>;
const Mark = () => <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M12 3l7.800 4.500v9L12 21l-7.800-4.500v-9zM12 8.500l3 1.750v3.500l-3 1.750-3-1.750v-3.500z" /></svg>;
const Bellish = () => <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 21h4" /></svg>;
