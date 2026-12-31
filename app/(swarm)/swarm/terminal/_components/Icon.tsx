import type { TileKind } from "@/lib/hub/terminal";

/** Each tile's mark, and the title bar's: one line weight, one color, on a 24 px grid (as _member/Glyph.tsx). */
const PATHS: Record<TileKind | "edit" | "close" | "up" | "down" | "check" | "plus" | "pen" | "star" | "big" | "small", string> = {
  chart: "M7 3v3M7 14v4M5 6h4v8H5zM17 6v4M17 17v4M15 10h4v7h-4z",
  board: "M4 6h.01M4 12h.01M4 18h.01M8 6h12M8 12h8M8 18h10",
  list: "M4 6h16M4 12h16M4 18h16M4 6v12",
  stats: "M5 6h8M5 12h12M5 18h5M17 6h2M20 12h.01M14 18h5",
  holders: "M12 4v8h8A8 8 0 1 1 12 4zM15.5 3.8a8 8 0 0 1 4.7 4.7h-4.7z",
  feed: "M3 12h4l3-7 4 14 3-7h4",
  trending: "M13 3L5 13.5h6L10.5 21 19 10.5h-6z",
  fresh: "M12 3v4M12 17v4M3 12h4M17 12h4M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  tape: "M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4",
  movers: "M4 17l5-6 4 3 7-8M20 11V6h-5",
  flow: "M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4",
  moves: "M3 13c0 3.5 3 6 7.5 6 5 0 8-2.5 8-7M18.5 12c0-2-1-3.5-3-4 1.5-.5 2.5-.5 3 .5.5-1 1.5-1 3-.5-2 .5-3 2-3 4M3 13c0-3 2.5-4 5.5-4 4 0 5 3 10 3M8 13h.01",
  whales: "M7 20V10M12 20V4M17 20v-7M4 20h16",
  teams: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c.5-3 3-5 6-5s5.5 2 6 5M16 11.5a2.5 2.5 0 1 0 0-5M18 14.5c1.5.7 2.6 2.3 3 4.5",
  wallet: "M4 7.5A2.5 2.5 0 0 1 6.5 5H17v3M4 7.5A2.5 2.5 0 0 0 6.5 10H20v9H6.5A2.5 2.5 0 0 1 4 16.5zM16 14.5h.01",
  alerts: "M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21h4",
  news: "M4 5h12v14H6a2 2 0 0 1-2-2zM16 9h4v8a2 2 0 0 1-4 0M7 9h6M7 12.5h6M7 16h4",
  signals: "M12 13a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3zM8.500 15a5 5 0 0 1 0-7M15.500 8a5 5 0 0 1 0 7M5.700 17.800a9 9 0 0 1 0-12.600M18.300 5.200a9 9 0 0 1 0 12.600M12 13v7",
  swap: "M7 4v14M3.500 14.500 7 18l3.500-3.500M17 20V6M13.500 9.500 17 6l3.500 3.500",
  trend: "M3 15c4-6 6 2 10-4 2-3 4-3 8-5M3 20c4-6 6 2 10-4 2-3 4-3 8-5",
  months: "M5 6h14v14H5zM5 10h14M9 3v5M15 3v5M9 14h.01M12 14h.01M15 14h.01",
  season: "M4 17a8 8 0 1 1 16 0M12 17l4-5",
  edit: "M4 8h9M17 8h3M15 5.5v5M4 16h3M11 16h9M9 13.5v5",
  close: "M6 6l12 12M18 6L6 18",
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  check: "M5 12.5l4.5 4.5L19 7.5",
  plus: "M12 5v14M5 12h14",
  pen: "M4 20l1-4.5L15.5 5l3.5 3.5L8.5 19zM13 7.5l3.5 3.5",
  star: "M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z",
  big: "M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7",
  small: "M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7",
};

export default function Icon({ of, size = 24 }: { of: keyof typeof PATHS; size?: number }) {
  return (
    <svg className="tm-i" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path d={PATHS[of]} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
