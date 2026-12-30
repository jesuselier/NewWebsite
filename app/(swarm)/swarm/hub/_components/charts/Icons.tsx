// The panel header's two icon buttons (HowTo, TableView) and the sidebar's social links: inline SVG in currentColor,
// decorative (the summary or link that holds each icon carries the accessible name). No hooks: server and client.

/** An "i" in a circle: How to read this (HowTo), and the Subnet limits footnote (ShortsPanel.tsx). */
export function InfoIcon() {
  return (
    <svg className="ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <circle cx="8" cy="8" r="6.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 7.1v4.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="8" cy="4.85" r="1" fill="currentColor" />
    </svg>
  );
}

/** A small grid: Show as table. */
export function TableIcon() {
  return (
    <svg className="ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="1.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M1.75 6.5h12.5M1.75 9.75h12.5M6.25 6.5v6.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

/** YouTube: a rounded screen with a play mark (the sidebar's social link; the link carries the name). */
export function YouTubeIcon() {
  return (
    <svg className="ic" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
      <rect x="1.5" y="4" width="17" height="12" rx="3.5" fill="currentColor" />
      <path d="M8.25 7.25v5.5L13 10z" fill="var(--swarm-ground, #0B0B0D)" />
    </svg>
  );
}

/** X: the letter as two strokes (the sidebar's social link; the link carries the name). */
export function XIcon() {
  return (
    <svg className="ic" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
      <path d="M3.5 3.5h3.6l9.4 13h-3.6z" fill="currentColor" />
      <path d="M15.9 3.5 11.3 8.7M4.1 16.5l4.6-5.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
