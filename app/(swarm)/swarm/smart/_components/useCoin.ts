import { useEffect, useState } from "react";
import { CG_COIN_URL, MYSTERY, SMART_COINS, parseCoinRow, type SmartCoin } from "@/lib/hub/smart";

const known = new Map<string, SmartCoin>(SMART_COINS.map((c) => [c.id, c]));

/**
 * The other player's coin from its id: one of the eight tiles, else its name as CoinGecko gives it to this browser. Until
 * then, and for one it does not know, a mystery coin: nothing a stranger typed is ever shown.
 */
export function useCoin(id: string | null): SmartCoin {
  const [, found] = useState(0);
  const missing = !!id && !known.has(id);
  useEffect(() => {
    if (!missing) return;
    const ctl = new AbortController();
    void (async () => {
      try {
        const res = await fetch(CG_COIN_URL + encodeURIComponent(id!), { signal: ctl.signal, credentials: "omit", referrerPolicy: "no-referrer" });
        if (!res.ok) return;
        known.set(id!, parseCoinRow(await res.json(), id!));
        found((n) => n + 1);
      } catch {
        // it stays a mystery
      }
    })();
    return () => ctl.abort();
  }, [id, missing]);
  return (id && known.get(id)) || MYSTERY;
}
