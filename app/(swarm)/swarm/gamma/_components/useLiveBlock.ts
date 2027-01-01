"use client";

import { useEffect, useState } from "react";
import { KEY, QUIET_MS, liveNode, rpcBody, storageOfMessage, uintLE } from "@/lib/hub/burnsLive";

// The chain's newest block, for the pill over the gamma page's number (Jesus, Dec 22, 2026: "with the live block on the
// top"): the burns page's own subscription (burnsStore.ts) to one key, System.Number, read by the browser from the
// public node at no server cost. A hidden tab closes the socket; visible again, it reopens. One that does not open in
// OPEN_WAIT_MS, closes or goes quiet is tried again after RETRY_MS, at the other node, and until it is back the answer is
// null.

const OPEN_WAIT_MS = 5_000;
const RETRY_MS = [5_000, 15_000, 60_000] as const;

/** The newest block, or null while the chain is not heard. */
export function useLiveBlock(): number | null {
  const [block, setBlock] = useState<number | null>(null);
  useEffect(() => {
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let tries = 0;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const hear = () => {
      clearTimeout(quiet);
      quiet = setTimeout(again, QUIET_MS);
    };
    const visible = () => document.visibilityState === "visible";
    const drop = () => {
      clearTimeout(timer);
      clearTimeout(quiet);
      const s = ws;
      ws = null;
      if (!s) return;
      s.onopen = s.onmessage = s.onclose = null;
      try {
        s.close();
      } catch {}
    };
    const again = () => {
      drop();
      setBlock(null);
      if (visible()) timer = setTimeout(open, RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)]);
    };
    function open() {
      drop();
      let s: WebSocket;
      try {
        s = new WebSocket(liveNode(tries));
      } catch {
        again();
        return;
      }
      ws = s;
      timer = setTimeout(again, OPEN_WAIT_MS);
      s.onopen = () => {
        clearTimeout(timer);
        hear();
        s.send(rpcBody(1, "state_subscribeStorage", [[KEY.number]]));
      };
      s.onmessage = (e: MessageEvent) => {
        let set: ReturnType<typeof storageOfMessage>;
        try {
          set = storageOfMessage(JSON.parse(String(e.data)));
        } catch {
          return;
        }
        const n = Number(uintLE(set?.changes[0]?.[1]) ?? 0);
        if (!(n > 0)) return;
        tries = 0;
        hear();
        // a fork's block can come after a higher one: the pill never counts back
        setBlock((b) => (b === null ? n : Math.max(b, n)));
      };
      s.onclose = again;
    }
    const onVis = () => {
      if (visible()) open();
      else drop();
    };
    document.addEventListener("visibilitychange", onVis);
    if (visible()) open();
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      drop();
    };
  }, []);
  return block;
}
