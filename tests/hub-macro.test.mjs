// The macro calendar under the crypto heatmap (lib/hub/macro.ts, charts/MacroTable.tsx): the next FOMC rate
// decision and the next US CPI release. Every stored UTC instant is checked against the official schedules' own Eastern
// dates and times with Intl's America/New_York (daylight time Mar 14 to Nov 7, 2027 moves the UTC hour), the list
// covers all of 2027, and a test fails once fewer than 2 future events of either kind remain, so the list is renewed
// from the Fed's and the BLS's pages before the table runs dry.
//
// The official schedules, as read on Dec 14, 2026:
//   Fed (www.federalreserve.gov/monetarypolicy/fomccalendars.htm): 2026 Dec 8-9; 2027 Jan 26-27, Mar 16-17,
//   Apr 27-28, Jun 8-9, Jul 27-28, Sep 14-15, Oct 26-27, Nov 16-17. The statement at 2:00 p.m. and the press
//   conference at 2:30 p.m. on the last day (the Fed's December 2026 calendar; its 2027 monthly calendars are not out).
//   BLS (www.bls.gov/schedule/news_release/cpi.htm): CPI at 8:30 a.m. on the dates below, each for the month before.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { CPI_PAGE, FOMC_PAGE, MACRO_DEFINITIONS, MACRO_EVENTS, countdown, macroClock, macroName, macroWhen, nextMacro, upcoming } from "../lib/hub/macro.ts";

const at = (iso) => Date.parse(iso);
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

/** An instant as the schedules print it: "2027-03-17 Wed 14:00" in New York time. */
const ET = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
function eastern(ms) {
  const p = Object.fromEntries(ET.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.weekday} ${p.hour}:${p.minute}`;
}

const FOMC_ET = ["2026-12-09", "2027-01-27", "2027-03-17", "2027-04-28", "2027-06-09", "2027-07-28", "2027-09-15", "2027-10-27", "2027-11-17"];
const CPI_ET = [
  ["2026-12-10", "Nov"],
  ["2027-01-13", "Dec"],
  ["2027-02-11", "Jan"],
  ["2027-03-10", "Feb"],
  ["2027-04-13", "Mar"],
  ["2027-05-12", "Apr"],
  ["2027-06-10", "May"],
  ["2027-07-14", "Jun"],
  ["2027-08-11", "Jul"],
  ["2027-09-14", "Aug"],
  ["2027-10-14", "Sep"],
  ["2027-11-10", "Oct"],
  ["2027-12-10", "Nov"],
];
const fomc = MACRO_EVENTS.filter((e) => e.kind === "fomc");
const cpi = MACRO_EVENTS.filter((e) => e.kind === "cpi");

test("FOMC: every statement at 14:00 and press conference at 14:30 New York time, on the meeting's last day (a Wednesday)", () => {
  assert.deepEqual(
    fomc.map((e) => eastern(e.at)),
    FOMC_ET.map((d) => `${d} Wed 14:00`),
  );
  assert.deepEqual(
    fomc.map((e) => eastern(e.press)),
    FOMC_ET.map((d) => `${d} Wed 14:30`),
  );
  for (const e of fomc) assert.equal(e.press - e.at, 30 * 60_000);
});

test("CPI: every release at 08:30 New York time, for the month before", () => {
  assert.deepEqual(
    cpi.map((e) => eastern(e.at).replace(/ \w{3} /, " ")),
    CPI_ET.map(([d]) => `${d} 08:30`),
  );
  assert.deepEqual(
    cpi.map((e) => e.ref),
    CPI_ET.map(([, ref]) => ref),
  );
});

test("daylight time moves the UTC hour: 19:00 and 13:30 UTC in winter, 18:00 and 12:30 UTC from Mar 14 to Nov 7, 2027", () => {
  const utc = (ms) => new Date(ms).toISOString().slice(11, 16);
  for (const e of fomc) {
    const summer = e.at > at("2027-03-14T07:00:00Z") && e.at < at("2027-11-07T06:00:00Z");
    assert.equal(utc(e.at), summer ? "18:00" : "19:00", new Date(e.at).toISOString());
  }
  for (const e of cpi) {
    const summer = e.at > at("2027-03-14T07:00:00Z") && e.at < at("2027-11-07T06:00:00Z");
    assert.equal(utc(e.at), summer ? "12:30" : "13:30", new Date(e.at).toISOString());
  }
  assert.equal(utc(fomc.find((e) => eastern(e.at).startsWith("2027-03-17")).at), "18:00", "Mar 17, 2027 is after the change");
  assert.equal(utc(cpi.find((e) => eastern(e.at).startsWith("2027-03-10")).at), "13:30", "Mar 10, 2027 is before it");
});

test("the list covers every 2027 FOMC decision (8) and CPI release (12), oldest first, no repeats", () => {
  const in2027 = (e) => new Date(e.at).getUTCFullYear() === 2027;
  assert.equal(fomc.filter(in2027).length, 8);
  assert.equal(cpi.filter(in2027).length, 12);
  for (let i = 1; i < MACRO_EVENTS.length; i++) assert.ok(MACRO_EVENTS[i].at > MACRO_EVENTS[i - 1].at, `sorted at ${i}`);
  for (const e of MACRO_EVENTS) assert.ok(Number.isFinite(e.at) && (e.kind === "fomc" || e.kind === "cpi"));
});

test("renew the calendar: fewer than 2 future FOMC decisions or CPI releases fails (lib/hub/macro.ts, from the Fed's and the BLS's pages)", () => {
  const now = Date.now();
  const f = upcoming(MACRO_EVENTS, "fomc", now).length;
  const c = upcoming(MACRO_EVENTS, "cpi", now).length;
  assert.ok(f >= 2, `${f} future FOMC decisions left: add the next ones from ${FOMC_PAGE}`);
  assert.ok(c >= 2, `${c} future CPI releases left: add the next ones from ${CPI_PAGE}`);
});

test("the renewal check bites: it fails from Oct 27, 2027 (FOMC) and Nov 10, 2027 (CPI) with this list", () => {
  assert.equal(upcoming(MACRO_EVENTS, "fomc", at("2027-10-27T17:59:59Z")).length, 2);
  assert.equal(upcoming(MACRO_EVENTS, "fomc", at("2027-10-27T18:00:00Z")).length, 1);
  assert.equal(upcoming(MACRO_EVENTS, "cpi", at("2027-11-10T13:29:59Z")).length, 2);
  assert.equal(upcoming(MACRO_EVENTS, "cpi", at("2027-11-10T13:30:00Z")).length, 1);
});

test("nextMacro: one row of each kind, soonest first; a passed event gives its row to the next of its kind", () => {
  const rows = (iso) => nextMacro(MACRO_EVENTS, at(iso)).map((e) => `${e.kind} ${new Date(e.at).toISOString().slice(0, 16)}`);
  // Dec 14, 2026: the Jan 13 CPI release, then the Jan 27 decision
  assert.deepEqual(rows("2026-12-14T00:28:03Z"), ["cpi 2027-01-13T13:30", "fomc 2027-01-27T19:00"]);
  // before the Dec 9 decision: it is the next one
  assert.deepEqual(rows("2026-12-09T18:59:59Z"), ["fomc 2026-12-09T19:00", "cpi 2026-12-10T13:30"]);
  // at the release time the row moves on (the countdown never sits at 0m)
  assert.deepEqual(rows("2027-01-13T13:30:00Z"), ["fomc 2027-01-27T19:00", "cpi 2027-02-11T13:30"]);
  // after the last decision only CPI is left; after the last release, no table
  assert.deepEqual(rows("2027-11-17T19:00:00Z"), ["cpi 2027-12-10T13:30"]);
  assert.deepEqual(rows("2027-12-10T13:30:00Z"), []);
});

test("When (ET) and In: the table's words, US Eastern whatever the season (Dec 21, 2026; UTC before)", () => {
  const jan = MACRO_EVENTS.find((e) => e.kind === "fomc" && e.at === at("2027-01-27T19:00:00Z"));
  assert.equal(macroWhen(jan.at), "Wed Jan 27, 2:00 PM");
  assert.equal(macroClock(jan.press), "2:30 PM");
  assert.equal(macroWhen(at("2027-01-13T13:30:00Z")), "Wed Jan 13, 8:30 AM");
  assert.equal(macroWhen(at("2027-03-10T13:30:00Z")), "Wed Mar 10, 8:30 AM");
  // every event reads as its source prints it, summer and winter: the statement at 2:00 PM, its press conference at
  // 2:30 PM, CPI at 8:30 AM, on the Eastern date, with plain spaces only (engines differ in the one before AM and PM)
  for (const e of MACRO_EVENTS) {
    const when = macroWhen(e.at);
    assert.match(when, e.kind === "fomc" ? /^Wed [A-Z][a-z]{2} \d{1,2}, 2:00 PM$/ : /^(Mon|Tue|Wed|Thu|Fri) [A-Z][a-z]{2} \d{1,2}, 8:30 AM$/, when);
    assert.equal(`${when.split(" ")[1]} ${parseInt(when.split(" ")[2], 10)}`, new Date(`${eastern(e.at).slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" }));
    if (e.press !== undefined) assert.equal(macroClock(e.press), "2:30 PM");
  }
  assert.match(read("app/(swarm)/swarm/hub/_components/charts/MacroTable.tsx"), /<th scope="col">When \(ET\)<\/th>/);
  assert.equal(macroName(jan), "FOMC rate decision");
  assert.equal(macroName(cpi.find((e) => e.ref === "Dec")), "US CPI (Dec)");
  // the countdown: two units at most, minutes padded under a day
  const D = 86_400_000;
  const H = 3_600_000;
  const M = 60_000;
  assert.equal(countdown(44 * D + 18 * H + 59 * M), "44d 18h");
  assert.equal(countdown(30 * D + 12 * H), "30d 12h");
  assert.equal(countdown(1 * D), "1d 0h");
  assert.equal(countdown(5 * H + 7 * M + 59_000), "5h 07m");
  assert.equal(countdown(42 * M), "42m");
  assert.equal(countdown(59_999), "<1m");
  for (const ms of [0, -1, -5 * D, Number.NaN]) assert.equal(countdown(ms), "0m");
});

test("In never outgrows its column: 8 characters at most for every minute the table can show", () => {
  let longest = "";
  for (let now = MACRO_EVENTS[0].at - 60 * 86_400_000; now < MACRO_EVENTS.at(-1).at; now += 10 * 60_000) {
    for (const e of nextMacro(MACRO_EVENTS, now)) {
      const s = countdown(e.at - now);
      if (s.length > longest.length) longest = s;
    }
  }
  assert.ok(longest.length <= 8, longest);
  // the reserved width (charts-sentiment.css .mac-in) holds it
  assert.match(read("app/(swarm)/swarm/hub/charts-sentiment.css"), /\.mac-in \{ display: inline-block; min-width: 8\.5ch;/);
});

test("facts only: schedules linked, no forecasts or previous values, plain words in the footer", () => {
  assert.equal(new URL(FOMC_PAGE).host, "www.federalreserve.gov");
  assert.equal(new URL(CPI_PAGE).host, "www.bls.gov");
  for (const f of ["lib/hub/macro.ts", "app/(swarm)/swarm/hub/_components/charts/MacroTable.tsx"]) {
    const code = read(f).replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.ok(!/forecast|consensus|previous|expected|prior/i.test(code), `${f}: no forecasts or previous values`);
    assert.ok(!/fetch\(/.test(code), `${f}: nothing is read`);
  }
  for (const d of MACRO_DEFINITIONS) {
    assert.ok(!/[–—]/.test(d.text) && d.text.length < 140, d.text);
    assert.ok(!/locked in|forever|for life|lifetime|coming soon/i.test(d.text), d.text);
  }
});

test("its place (Jesus, Dec 21, 2026: 'put us macro under the crypto bubbles'): in the crypto heatmap's panel, under the figure", (t) => {
  const HUB = "app/(swarm)/swarm/hub/";
  // made once by the server's panel and handed to the client body, so the live prices' renders never make it again
  assert.match(read(`${HUB}_components/MarketHeatmap.tsx`), /macro=\{<MacroTable renderedAt=\{renderedAt\} \/>\}/);
  const src = read(`${HUB}_components/charts/Heatmap.tsx`);
  const body = src.slice(src.indexOf("export function MarketHeatmapBody"), src.indexOf("export function SubnetHeatmapBody"));
  const order = ["<HeatFigure", '<div className="hm-under">', '<div className="mv">', '<div className="hm-mac">{macro}</div>', "<ChartMore how={<HowTo items={how} />} table={table} />"].map((x) => body.indexOf(x));
  assert.ok(order.every((x, i) => x > (i ? order[i - 1] : 0)), order.join(", "));
  assert.match(body, /\{ term: "US macro", text: "Fed and BLS schedules, in US Eastern time" \}/);
  // beside the lists where the body has the room, under them on a phone; its own box sets its compact widths
  const css = read(`${HUB}charts-heatmap.css`);
  assert.ok(css.includes("@container (min-width: 1030px) { .hm .hm-under { grid-template-columns: minmax(0, 640px) minmax(0, 1fr); column-gap: 16px; } }"));
  // no Gainers (every perp of $10M+ down) or no Losers: the calendar right beside the one list, never past an empty half
  assert.ok(css.includes("@container (min-width: 700px) { .hm .hm-under:has(.mv-l:only-child) { grid-template-columns: minmax(0, 312px) minmax(0, 1fr); column-gap: 16px; } }"));
  assert.ok(css.includes(".hm .hm-under .mv:has(> .mv-l:only-child) { grid-template-columns: minmax(0, 1fr); }"));
  assert.match(css, /\.hm \.hm-mac \{ container-type: inline-size;/);
  assert.match(css, /\.hm \.c-body:has\(details\.tv\[open\]\) :is\(\.hm-fig, \.hm-d, \.hm-under, \.mv\) \{ display: none; \}/);
  const file = new URL("../.next/server/app/swarm/hub.html", import.meta.url);
  if (!existsSync(file)) {
    t.skip("no build output (.next/server/app/swarm/hub.html): run npm run build first");
    return;
  }
  const html = readFileSync(file, "utf8").replace(/<script[^]*?<\/script>/g, "");
  const at = (x) => {
    assert.equal(html.split(x).length, 2, `${x} once`);
    return html.indexOf(x);
  };
  assert.ok(at('id="crypto-heatmap"') < at('id="mv-down-t"') && at('id="mv-down-t"') < at('id="mac-t"') && at('id="mac-t"') < at('id="trending"'));
});
