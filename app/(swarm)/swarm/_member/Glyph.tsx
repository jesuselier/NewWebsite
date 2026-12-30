import type { ShowIcon } from "./shows";

/** The tiles' marks: one line weight, one color, drawn on a 24 px grid. */
const PATHS: Record<ShowIcon, string> = {
  score: "M4 17a8 8 0 1 1 16 0M12 17l4-5",
  compare: "M8 4v16M16 4v16M4 9l4-4 4 4M12 15l4 4 4-4",
  wallet: "M4 7.5A2.5 2.5 0 0 1 6.5 5H17v3M4 7.5A2.5 2.5 0 0 0 6.5 10H20v9H6.5A2.5 2.5 0 0 1 4 16.5zM16 14.5h.01",
  whale: "M3 13c0 3.5 3 6 7.5 6 5 0 8-2.5 8-7M18.5 12c0-2-1-3.5-3-4 1.5-.5 2.5-.5 3 .5.5-1 1.5-1 3-.5-2 .5-3 2-3 4M3 13c0-3 2.5-4 5.5-4 4 0 5 3 10 3M8 13h.01",
  terminal: "M4 4h9v7H4zM16 4h4v7h-4zM4 14h4v6H4zM11 14h9v6h-9z",
  screener: "M4 6h16M4 12h11M4 18h6",
  flow: "M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4",
  shorts: "M4 6l6 6 4-3 6 8M20 12v5h-5",
  signal: "M12 12h.01M8.5 15.5a5 5 0 0 1 0-7M15.5 8.5a5 5 0 0 1 0 7M5.5 18.5a9 9 0 0 1 0-13M18.5 5.5a9 9 0 0 1 0 13",
  news: "M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M7 9h7M7 12.5h7M7 16h4",
  candles: "M7 4v3M7 14v4M5 7h4v7H5zM17 6v3M17 16v4M15 9h4v7h-4z",
  coins: "M9 15a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM14.5 9.2a5 5 0 1 1-5 6",
  map: "M4 4h9v9H4zM16 4h4v6h-4zM16 13h4v7h-4zM4 16h9v4H4z",
};

export default function Glyph({ icon }: { icon: ShowIcon }) {
  return (
    <svg className="mo-g" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
      <path d={PATHS[icon]} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
