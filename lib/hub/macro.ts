// The macro calendar under the crypto heatmap: the next Fed rate decision and the next US CPI release, each with a
// countdown. Fixed public facts, nothing is read at run time (no data host, no cache entry, no Hyperliquid weight).
// Pure: no run-time imports (the tests load it with Node's type stripping).
//
// Every time is stored as a UTC instant and shown in US Eastern time, as the sources publish it (Dec 21, 2026; in UTC
// before). Daylight time moves the UTC hour (Mar 14 and Nov 7, 2027), so each instant was converted from its Eastern
// date and time; tests/hub-macro.test.mjs checks every one against America/New_York with Intl and fails once fewer than 2 future events of a kind remain, so
// the list is renewed before it runs out.
//
// FOMC: the Federal Reserve's meeting calendar (FOMC_PAGE, fetched Dec 14, 2026): 2026 Dec 8 to 9; 2027 Jan 26 to 27,
// Mar 16 to 17, Apr 27 to 28, Jun 8 to 9, Jul 27 to 28, Sep 14 to 15, Oct 26 to 27, Nov 16 to 17. The decision is the
// statement on the meeting's last day at 2:00 p.m. ET, the press conference at 2:30 p.m. ET (the Fed's own calendar for
// Dec 2026 lists both; every 2026 meeting kept those times).
// CPI: the Bureau of Labor Statistics' release schedule (CPI_PAGE, fetched Dec 14, 2026), every release at 8:30 a.m. ET.

export const FOMC_PAGE = "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm";
export const CPI_PAGE = "https://www.bls.gov/schedule/news_release/cpi.htm";

export type MacroKind = "fomc" | "cpi";

/** One scheduled release: its kind and time (ms, UTC). FOMC: the statement (`at`) and the press conference (`press`).
 * CPI: the data's reference month (`ref`, "Dec"). */
export type MacroEvent = { kind: MacroKind; at: number; press?: number; ref?: string };

const t = (iso: string): number => Date.parse(iso);

/** FOMC decisions: [statement, press conference], UTC. */
const FOMC: [string, string][] = [
  ["2026-12-09T19:00:00Z", "2026-12-09T19:30:00Z"],
  ["2027-01-27T19:00:00Z", "2027-01-27T19:30:00Z"],
  ["2027-03-17T18:00:00Z", "2027-03-17T18:30:00Z"],
  ["2027-04-28T18:00:00Z", "2027-04-28T18:30:00Z"],
  ["2027-06-09T18:00:00Z", "2027-06-09T18:30:00Z"],
  ["2027-07-28T18:00:00Z", "2027-07-28T18:30:00Z"],
  ["2027-09-15T18:00:00Z", "2027-09-15T18:30:00Z"],
  ["2027-10-27T18:00:00Z", "2027-10-27T18:30:00Z"],
  ["2027-11-17T19:00:00Z", "2027-11-17T19:30:00Z"],
];

/** CPI releases: [release, reference month], UTC. */
const CPI: [string, string][] = [
  ["2026-12-10T13:30:00Z", "Nov"],
  ["2027-01-13T13:30:00Z", "Dec"],
  ["2027-02-11T13:30:00Z", "Jan"],
  ["2027-03-10T13:30:00Z", "Feb"],
  ["2027-04-13T12:30:00Z", "Mar"],
  ["2027-05-12T12:30:00Z", "Apr"],
  ["2027-06-10T12:30:00Z", "May"],
  ["2027-07-14T12:30:00Z", "Jun"],
  ["2027-08-11T12:30:00Z", "Jul"],
  ["2027-09-14T12:30:00Z", "Aug"],
  ["2027-10-14T12:30:00Z", "Sep"],
  ["2027-11-10T13:30:00Z", "Oct"],
  ["2027-12-10T13:30:00Z", "Nov"],
];

/** Every scheduled event, oldest first. */
export const MACRO_EVENTS: readonly MacroEvent[] = [
  ...FOMC.map(([at, press]): MacroEvent => ({ kind: "fomc", at: t(at), press: t(press) })),
  ...CPI.map(([at, ref]): MacroEvent => ({ kind: "cpi", at: t(at), ref })),
].sort((a, b) => a.at - b.at);

/** Events of a kind still ahead at `now` (an event drops off at its own time). */
export function upcoming(events: readonly MacroEvent[], kind: MacroKind, now: number): MacroEvent[] {
  return events.filter((e) => e.kind === kind && e.at > now);
}

/** The next event of each kind at `now`, soonest first: at most one FOMC decision and one CPI release. */
export function nextMacro(events: readonly MacroEvent[], now: number): MacroEvent[] {
  const out: MacroEvent[] = [];
  for (const kind of ["fomc", "cpi"] as const) {
    const next = upcoming(events, kind, now)[0];
    if (next) out.push(next);
  }
  return out.sort((a, b) => a.at - b.at);
}

/** US Eastern, whatever the reader's own zone. Only the parts are used: engines differ in the space before AM and PM,
 * and the server's text has to be the browser's. */
const EASTERN = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

function eastern(ms: number): Record<string, string> {
  return Object.fromEntries(EASTERN.formatToParts(ms).map((p) => [p.type, p.value]));
}

/** "Wed Jan 27, 2:00 PM" (US Eastern). */
export function macroWhen(ms: number): string {
  const p = eastern(ms);
  return `${p.weekday} ${p.month} ${p.day}, ${p.hour}:${p.minute} ${p.dayPeriod}`;
}

/** "2:30 PM" (US Eastern time of day). */
export function macroClock(ms: number): string {
  const p = eastern(ms);
  return `${p.hour}:${p.minute} ${p.dayPeriod}`;
}

/** Time left, two units at most: "44d 18h", "5h 07m", "42m", "<1m"; "0m" once the time has come. */
export function countdown(ms: number): string {
  if (!(ms > 0)) return "0m";
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "<1m";
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}m`;
}

/** The event's name in the table: "FOMC rate decision", "US CPI (Dec)". */
export function macroName(e: MacroEvent): string {
  return e.kind === "fomc" ? "FOMC rate decision" : `US CPI${e.ref ? ` (${e.ref})` : ""}`;
}

/** "Sources and method" in the footer, the macro calendar's lines. Plain words, no dashes. */
export const MACRO_DEFINITIONS: { term: string; text: string }[] = [
  { term: "FOMC rate decision", text: "From the Federal Reserve's meeting calendar: the statement at 2:00 p.m. ET on the meeting's last day, the press conference at 2:30." },
  { term: "US CPI", text: "From the BLS release schedule, at 8:30 a.m. ET; the month in brackets is the month the prices are for." },
  { term: "When, In", text: "US Eastern time (ET); In counts down to the statement or the release." },
];
