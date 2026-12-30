"use client";

import { useEffect } from "react";

/** lib/member/session.ts SHOWN_COOKIE: "signed in", for the look alone. */
const SHOWN = /(?:^|; )swarm_in=1/;
const ASKED = "swarm-asked-again";

/**
 * On every screen that asks for the sign-in: such a screen can be older than the sign-in itself (Jesus, Dec 30, 2026: "Once
 * I've signed in through whop it keeps asking me to sign in again"). It stays open in another tab, or a browser keeps it
 * behind its Back button. As soon as it is looked at again and this browser is signed in, it opens the page anew, or goes `to`
 * a member's own. Still the same screen after that: the browser only says it is signed in, and stops saying so.
 */
export default function SignedIn({ to }: { to?: string }) {
  useEffect(() => {
    let leaving = false; // two events come at once
    const look = () => {
      if (leaving || document.visibilityState !== "visible" || !SHOWN.test(document.cookie)) return;
      leaving = true;
      if (to) return location.replace(to);
      const now = Date.now();
      try {
        const [path, at] = (sessionStorage.getItem(ASKED) ?? "").split(" ");
        sessionStorage.setItem(ASKED, `${location.pathname} ${now}`);
        if (path !== location.pathname || !(now - Number(at) < 60_000)) return location.reload();
      } catch {
        return; // no storage: nothing would end it
      }
      document.cookie = "swarm_in=; Max-Age=0; Path=/; Secure; SameSite=Lax";
      delete document.documentElement.dataset.in;
    };
    // a page back from the browser's memory draws nothing anew: only these two tell it
    const back = (e: PageTransitionEvent) => {
      if (e.persisted) leaving = false;
      look();
    };
    look();
    addEventListener("pageshow", back);
    addEventListener("focus", look);
    document.addEventListener("visibilitychange", look);
    return () => {
      removeEventListener("pageshow", back);
      removeEventListener("focus", look);
      document.removeEventListener("visibilitychange", look);
    };
  }, [to]);
  return null;
}
