"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useBack } from "../../_member/back";
import { useRooms } from "../../_member/useRooms";
import { useNarrow } from "../../terminal/_components/store";
import Pick from "./Pick";

const ROOMS = [
  { key: "stats", label: "Stats" },
  { key: "score", label: "Score" },
  { key: "news", label: "News" },
  { key: "wallets", label: "Wallets" },
  { key: "about", label: "About" },
] as const;
export type Room = (typeof ROOMS)[number]["key"];
const isRoom = (x: unknown): x is Room => ROOMS.some((r) => r.key === x);

const Says = createContext<(room: Room, has: boolean) => void>(() => {});
/** Said by a list that fills or empties while the page is open: its tab comes and goes with it. */
export function useHas(room: Room, has: boolean): void {
  const say = useContext(Says);
  useEffect(() => say(room, has), [say, room, has]);
}

/** Everything on a subnet's page under its chart. A wide screen has it all side by side (one.css); a phone one at a time,
    behind a switch that stays in sight, and the next subnet opens on the same one. `rooms`: those this subnet has as the page is made. */
export default function NetRooms({ rooms: first, children }: { rooms: readonly Room[]; children: ReactNode }) {
  const [said, setSaid] = useState<Partial<Record<Room, boolean>>>({});
  const say = useCallback((room: Room, has: boolean) => setSaid((was) => (was[room] === has ? was : { ...was, [room]: has })), []);
  const rooms = ROOMS.map((r) => r.key).filter((key) => said[key] ?? first.includes(key));
  const [kept, setKept] = useBack<Room>("net-room", "stats", isRoom);
  const at = rooms.includes(kept) ? kept : (rooms[0] ?? "stats");
  const { bar, zone, go } = useRooms(rooms, at, (next) => setKept(() => next), useNarrow());
  return (
    <div className="nd-rooms">
      {rooms.length > 1 ? <div className="dk-tabs" ref={bar}><Pick label="What to show" value={at} options={ROOMS.filter((r) => rooms.includes(r.key))} onPick={go} wide /></div> : null}
      <div className="nd-in" ref={zone} data-at={at}><Says value={say}>{children}</Says></div>
    </div>
  );
}
