"use client";

import { useEffect, useMemo, useState } from "react";
import { ask as askFirst, tradesUrl } from "@/lib/hub/deskAsk";
import type { TapeCodes } from "@/lib/hub/tape";
import { joinTrades, type Book } from "@/lib/hub/tradeBook";
import { useTape } from "./tapeStore";

// One subnet's trades (Dec 29, 2026): the past day's from our server, asked for once (lib/hub/sources-trades.ts), and after
// that the same live tape everything else on the page listens to (tapeStore.ts).

const books = new Map<number, Book>();
const asking = new Map<number, Promise<Book | null>>();
/** While the server still reads the hours before, it is asked again so many times. */
const AGAIN_MS = 25_000;
const TRIES = 6;

function ask(n: number): Promise<Book | null> {
  let p = asking.get(n);
  if (!p) {
    p = askFirst(tradesUrl(n), { cache: "no-store", signal: AbortSignal.timeout(30_000) })
      .then(async (res) => (res.ok ? ((await res.json()) as Book) : null))
      .catch(() => null)
      .then((book) => {
        asking.delete(n);
        if (book) books.set(n, book);
        return book;
      });
    asking.set(n, p);
  }
  return p;
}

export function useNetTrades(n: number, codes: TapeCodes) {
  const tape = useTape(codes);
  const [got, setGot] = useState<{ n: number; book: Book | null; /** It will not be asked again. */ over: boolean; apart: boolean } | null>(null);
  const answered = got?.n === n;
  const book = answered ? got.book : (books.get(n) ?? null);
  const joined = useMemo(() => joinTrades(book, tape, n), [book, tape, n]);
  const { apart } = joined;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let on = true;
    let tries = 0;
    const go = async () => {
      const had = books.get(n);
      const next = had && !had.more && !apart ? had : await ask(n);
      if (!on) return;
      const over = (next !== null && !next.more) || ++tries >= TRIES;
      setGot({ n, book: next ?? had ?? null, over, apart });
      if (!over) timer = setTimeout(go, AGAIN_MS);
    };
    void go();
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [n, apart]);
  // the newest block's time, so the ages move on with the chain when nobody trades
  return { ...joined, /** Its past day is here, or nobody could read it. */ read: answered || book !== null, on: tape.on, now: Math.max(tape.at ?? 0, tape.trades[0]?.ts ?? 0, book?.at ?? 0), wait: !answered || !got.over || got.apart !== apart };
}
