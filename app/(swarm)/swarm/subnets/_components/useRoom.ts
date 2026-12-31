"use client";

import { useEffect, useState, type RefObject } from "react";
import { MARK_PX } from "./TradeMark";

/** Room for the circles on a chart: how near to each other two may stand, of a hundred, and how many go up or down from one spot. `on`: there are some to draw; `px`: how wide the widest is. */
export function useRoom(plot: RefObject<HTMLElement | null>, on: boolean, px = MARK_PX): { least: number; most: number } {
  const [room, setRoom] = useState({ least: 3, most: 3 });
  useEffect(() => {
    const el = plot.current;
    if (!on || !el) return;
    const see = new ResizeObserver(([{ contentRect: r }]) => {
      if (!r.width) return;
      const least = Math.max(3, Math.ceil(((px + 2) / r.width) * 200) / 2);
      const most = Math.max(1, Math.floor(r.height / 80));
      setRoom((was) => (was.least === least && was.most === most ? was : { least, most }));
    });
    see.observe(el);
    return () => see.disconnect();
  }, [plot, on, px]);
  return room;
}
