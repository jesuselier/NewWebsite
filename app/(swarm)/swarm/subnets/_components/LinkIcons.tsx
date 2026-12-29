import { LINK_KINDS, type LinkRow } from "@/lib/hub/glance";

export const DISCORD_MARK = "M20.317 4.370a19.790 19.790 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.865-.608 1.250a18.270 18.270 0 0 0-5.487 0 12.640 12.640 0 0 0-.617-1.250.077.077 0 0 0-.079-.037A19.740 19.740 0 0 0 3.677 4.370a.070.070 0 0 0-.032.027C.533 9.046-.319 13.580.099 18.058a.082.082 0 0 0 .031.056 19.900 19.900 0 0 0 5.993 3.030.078.078 0 0 0 .084-.028c.462-.630.874-1.295 1.226-1.994a.076.076 0 0 0-.042-.106 13.110 13.110 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.011c3.928 1.793 8.180 1.793 12.061 0a.074.074 0 0 1 .079.010c.120.099.246.198.373.292a.077.077 0 0 1-.007.128 12.300 12.300 0 0 1-1.873.891.077.077 0 0 0-.041.107c.360.698.772 1.363 1.225 1.993a.076.076 0 0 0 .084.029 19.840 19.840 0 0 0 6.002-3.030.077.077 0 0 0 .031-.055c.500-5.177-.838-9.674-3.549-13.660a.061.061 0 0 0-.031-.029zM8.020 15.331c-1.183 0-2.157-1.086-2.157-2.419s.955-2.419 2.157-2.419c1.211 0 2.176 1.095 2.157 2.419 0 1.333-.956 2.419-2.157 2.419zm7.975 0c-1.183 0-2.157-1.086-2.157-2.419s.955-2.419 2.157-2.419c1.211 0 2.176 1.095 2.157 2.419 0 1.333-.946 2.419-2.157 2.419z";
const IDS = ["lk-w", "lk-c", "lk-x", "lk-d"];

/** The four icons, once a page; every row draws from here. */
export function LinkSprite() {
  return (
    <svg width="0" height="0" className="lk-all" aria-hidden="true">
      <symbol id="lk-w" viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3.4 12h17.2M12 3c2.6 2.5 3.8 5.4 3.8 9s-1.2 6.5-3.8 9c-2.6-2.5-3.8-5.4-3.8-9S9.4 5.5 12 3z" fill="none" stroke="currentColor" strokeWidth="1.7" /></symbol>
      <symbol id="lk-c" viewBox="0 0 24 24"><path d="M8 6.5 2.5 12 8 17.5M16 6.5 21.5 12 16 17.5M13.7 4.5l-3.4 15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></symbol>
      <symbol id="lk-x" viewBox="0 0 24 24"><path fill="currentColor" d="M17.7 3.5h2.900l-6.400 7.300 7.500 9.900h-5.900l-4.600-6-5.300 6H3l6.800-7.800L2.6 3.5h6l4.2 5.5zm-1 15.5h1.6L7.900 5.100H6.200z" /></symbol>
      <symbol id="lk-d" viewBox="0 0 24 24"><path fill="currentColor" d={DISCORD_MARK} /></symbol>
    </svg>
  );
}

/** A subnet's own resources, each always in the same place; a gap where it has none. */
export default function LinkIcons({ links, name }: { links: LinkRow; name: string }) {
  return (
    <span className="lk">
      {LINK_KINDS.map((kind, i) =>
        links[i] ? (
          <a key={kind} href={links[i]} target="_blank" rel="noopener nofollow" aria-label={`${name}: ${kind}`} title={kind}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><use href={`#${IDS[i]}`} /></svg>
          </a>
        ) : <i key={kind} />,
      )}
    </span>
  );
}
