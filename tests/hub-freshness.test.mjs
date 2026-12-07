// The hub's age rules after Jesus's Dec 7, 2026 request ("the colors seem like they have a dark overcast while they're
// updating" / "they should always have data, it can update live as it updates in the market"): the age of the data
// never dims, hides or covers a number, a clearly old panel only adds a muted age note, and the page asks for a newer
// copy of itself on a schedule (lib/hub/freshness.ts, used by PanelShell and HubClient).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  AGE_NOTE_AFTER,
  CATCH_UP_MS,
  FIRST_ASK_MS,
  MARK_PREFERRED_MS,
  MIN_GAP_MS,
  OLD_COPY_MS,
  RECENT_COPY_MS,
  REFRESH_EVERY_MS,
  REGEN_WAIT_MS,
  RETRY_GAPS_MS,
  STALE_MARGIN_MS,
  ageNote,
  catchingUp,
  clockSkew,
  freshnessState,
  nextAskIn,
  pageTaoMark,
  regenerating,
  showAgeNote,
} from "../lib/hub/freshness.ts";

const SEC = 1_000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");

test("one age-note threshold per cached source, several times its cache window", () => {
  assert.deepEqual(Object.keys(AGE_NOTE_AFTER).sort(), ["bittensor", "bthist", "marks", "sentiment", "tao", "whales"]);
  assert.deepEqual(AGE_NOTE_AFTER, { marks: 10 * MIN, whales: 10 * MIN, tao: 30 * MIN, bittensor: 30 * MIN, bthist: 3 * HOUR, sentiment: 3 * HOUR });
  // marks and whales are read every minute, tao and the chain every 5 minutes, the archive and sentiment every hour
  for (const [id, window] of Object.entries({ marks: MIN, whales: MIN, tao: 5 * MIN, bittensor: 5 * MIN, bthist: HOUR, sentiment: HOUR })) {
    assert.ok(AGE_NOTE_AFTER[id] >= 3 * window, `${id}: the note waits for at least three missed reads`);
  }
});

test("fresh under the threshold, old from it on, and nothing else: no stale band, no expiry", () => {
  const t = 1_796_000_000_000;
  for (const [id, after] of Object.entries(AGE_NOTE_AFTER)) {
    assert.equal(freshnessState(id, t, t), "fresh", id);
    assert.equal(freshnessState(id, t, t + after - 1), "fresh", id);
    assert.equal(freshnessState(id, t, t + after), "old", id);
    // a week old is still only "old": the numbers stay on screen
    assert.equal(freshnessState(id, t, t + 7 * 24 * HOUR), "old", id);
  }
});

test("a clock behind the server's reads fresh, never negative", () => {
  assert.equal(freshnessState("marks", 2_000_000, 1_000_000), "fresh");
  assert.equal(freshnessState("marks", NaN, 1_000_000), "fresh");
});

test("the age note: absolute in the server HTML and at hydration, relative afterwards", () => {
  const asOf = Date.UTC(2026, 11, 7, 15, 2);
  assert.equal(ageNote(asOf, null), "updated 15:02 UTC");
  assert.equal(ageNote(asOf, asOf + 12 * MIN + 30 * SEC), "updated 12 min ago");
  assert.equal(ageNote(asOf, asOf + 3 * HOUR), "updated 3 h ago");
  // the server's words are never longer than the relative ones that replace them (no reflow at hydration)
  assert.ok(ageNote(asOf, null).length <= ageNote(asOf, asOf + 12 * MIN).length);
});

test("the note shows for data that was old at render at once, and for an old CDN copy only after the catch-up window", () => {
  const rendered = 1_796_000_000_000;
  // the source itself is behind: old at render, so the note is in the server HTML and stays
  assert.equal(showAgeNote("marks", rendered - 20 * MIN, rendered, rendered, rendered), true);
  // a copy rendered 20 minutes ago with fresh data then: loaded now, its data is 21 minutes old, but a newer copy is
  // on its way, so no note for CATCH_UP_MS (it would only flash)
  const loaded = rendered + 20 * MIN;
  assert.equal(showAgeNote("marks", rendered - MIN, rendered, loaded, loaded + 2 * SEC), false);
  assert.equal(showAgeNote("marks", rendered - MIN, rendered, loaded, loaded + CATCH_UP_MS - 1), false);
  assert.equal(showAgeNote("marks", rendered - MIN, rendered, loaded, loaded + CATCH_UP_MS), true);
  // fresh data never has a note
  assert.equal(showAgeNote("marks", loaded, rendered, loaded, loaded + 5 * MIN), false);
  assert.equal(showAgeNote("sentiment", rendered - HOUR, rendered, rendered, rendered + HOUR), false);
});

test("the Bittensor section's TAO price: a recent mark, else the oracle, else the last mark at any age", () => {
  const t = 1_796_000_000_000;
  assert.equal(MARK_PREFERRED_MS, 3 * MIN);
  assert.equal(pageTaoMark({ px: 155.95, asOf: t - 2 * MIN }, 150.1, t), 155.95, "a recent mark wins");
  assert.equal(pageTaoMark({ px: 155.95, asOf: t - 5 * MIN }, 150.1, t), null, "older: the chain's oracle (taoUsdFor takes it)");
  assert.equal(pageTaoMark({ px: 155.95, asOf: t - 5 * HOUR }, null, t), 155.95, "no oracle: the last mark, never n/a");
  assert.equal(pageTaoMark({ px: 155.95, asOf: t - 5 * MIN }, 0, t), 155.95, "a zero oracle is no oracle");
  assert.equal(pageTaoMark(null, 150.1, t), null);
  assert.equal(pageTaoMark({ px: 0, asOf: t }, null, t), null, "a zero mark is no mark");
});

test("refresh plan: an old copy is asked again 1.5 s after load, then a few seconds apart until a recent copy arrives", () => {
  const loaded = 1_796_000_000_000;
  const rendered = loaded - 20 * MIN;
  assert.equal(FIRST_ASK_MS, 1_500);
  assert.equal(nextAskIn({ now: loaded, loadedAt: loaded, renderedAt: rendered, lastAskAt: null, retries: 0 }), FIRST_ASK_MS);
  assert.equal(nextAskIn({ now: loaded + 5 * SEC, loadedAt: loaded, renderedAt: rendered, lastAskAt: null, retries: 0 }), 0, "overdue: at once");
  // after each ask that left the old copy on screen: 3, 5, 10, 15, 20, 30 s, then once a minute
  assert.deepEqual([...RETRY_GAPS_MS], [3_000, 5_000, 10_000, 15_000, 20_000, 30_000]);
  let at = loaded + FIRST_ASK_MS;
  const gaps = [];
  for (let retries = 1; retries <= RETRY_GAPS_MS.length + 2; retries++) {
    const gap = nextAskIn({ now: at, loadedAt: loaded, renderedAt: rendered, lastAskAt: at, retries });
    gaps.push(gap);
    at += gap;
  }
  assert.deepEqual(gaps, [...RETRY_GAPS_MS, REFRESH_EVERY_MS, REFRESH_EVERY_MS]);
  // these asks refresh at once, even while the CDN is regenerating
  assert.equal(catchingUp({ now: loaded + FIRST_ASK_MS, loadedAt: loaded, renderedAt: rendered, lastAskAt: null }), true);
  assert.equal(catchingUp({ now: loaded + 10 * SEC, loadedAt: loaded, renderedAt: rendered, lastAskAt: loaded + FIRST_ASK_MS }), true);
  // a copy between 1 and 2 minutes old at load: one quick ask, then the minute rhythm
  const r2 = loaded - 90 * SEC;
  assert.equal(nextAskIn({ now: loaded, loadedAt: loaded, renderedAt: r2, lastAskAt: null, retries: 0 }), FIRST_ASK_MS);
  assert.equal(catchingUp({ now: loaded + FIRST_ASK_MS, loadedAt: loaded, renderedAt: r2, lastAskAt: null }), true);
  assert.equal(catchingUp({ now: loaded + 20 * SEC, loadedAt: loaded, renderedAt: r2, lastAskAt: loaded + FIRST_ASK_MS }), false);
});

test("refresh plan: about once a minute while visible, when the copy turns a minute old, 15 s to 70 s apart", () => {
  const loaded = 1_796_000_000_000;
  // a copy rendered 10 s before load: first ask when it turns 61 s old (the CDN regenerates it then)
  assert.equal(nextAskIn({ now: loaded, loadedAt: loaded, renderedAt: loaded - 10 * SEC, lastAskAt: null, retries: 0 }), 50 * SEC + STALE_MARGIN_MS);
  assert.equal(catchingUp({ now: loaded + 51 * SEC, loadedAt: loaded, renderedAt: loaded - 10 * SEC, lastAskAt: null }), false, "a normal ask waits for a regenerating CDN");
  // a new copy (rendered 5 s ago) arrived after an ask: the next one when it turns 61 s old
  const ask = loaded + 51 * SEC;
  const fresh = ask + 8 * SEC;
  assert.equal(nextAskIn({ now: ask + 12 * SEC, loadedAt: loaded, renderedAt: fresh, lastAskAt: ask, retries: 0 }), fresh + 61 * SEC - (ask + 12 * SEC));
  // the ask brought the same copy back (the CDN was slow): asked again MIN_GAP_MS later, not a minute later
  const same = loaded - 10 * SEC;
  assert.equal(nextAskIn({ now: ask + 11 * SEC, loadedAt: loaded, renderedAt: same, lastAskAt: ask, retries: 0 }), MIN_GAP_MS - 11 * SEC);
  // a browser clock far behind the server's (renderedAt looks in the future): a minute after load, then at most 70 s
  // between asks (the minute plus the regeneration wait)
  assert.equal(nextAskIn({ now: loaded, loadedAt: loaded, renderedAt: loaded + 5 * MIN, lastAskAt: null, retries: 0 }), REFRESH_EVERY_MS);
  assert.equal(nextAskIn({ now: ask, loadedAt: loaded, renderedAt: loaded + 5 * MIN, lastAskAt: ask, retries: 0 }), REFRESH_EVERY_MS + REGEN_WAIT_MS);
  // a lone reader, step by step: the CDN regenerates on each ask (about 8 s), the page waits 10 s for it, so every
  // refresh brings a new copy and none is wasted on the copy already on screen
  let copy = loaded - 10 * SEC;
  let last = null;
  let t = loaded;
  const cycle = [];
  for (let i = 0; i < 4; i++) {
    t += nextAskIn({ now: t, loadedAt: loaded, renderedAt: copy, lastAskAt: last, retries: 0 });
    last = t;
    assert.ok(t - copy > 60 * SEC, "the CDN's copy is due for regeneration at every ask");
    copy = t + 8 * SEC; // regenerated during the 10 s wait, fetched by the refresh
    cycle.push(t);
  }
  const gaps = cycle.slice(1).map((x, i) => x - cycle[i]);
  assert.ok(gaps.every((g) => g >= 60 * SEC && g <= 70 * SEC), `about a minute apart: ${gaps}`);
  // back after 10 minutes away (no timer ran while hidden): at once
  assert.equal(nextAskIn({ now: ask + 10 * MIN, loadedAt: loaded, renderedAt: fresh, lastAskAt: ask, retries: 0 }), 0);
  // never negative, and the copy thresholds are what the page's ISR window implies
  assert.equal(OLD_COPY_MS, REFRESH_EVERY_MS);
  assert.equal(RECENT_COPY_MS, 2 * MIN);
});

test("the server's clock from a HEAD answer: Date (when the CDN cached it) plus Age", () => {
  const date = "Mon, 07 Dec 2026 15:50:55 GMT";
  const browser = Date.parse(date) + 92 * SEC;
  assert.equal(clockSkew(date, "92", browser), 0);
  assert.equal(clockSkew(date, null, Date.parse(date) - 5 * MIN), 5 * MIN, "a browser 5 minutes behind");
  assert.equal(clockSkew(date, "x", Date.parse(date)), 0, "an unreadable Age counts as 0");
  assert.equal(clockSkew(null, "4", browser), null);
  assert.equal(clockSkew("not a date", "4", browser), null);
});

test("the CDN regenerating the page: STALE from Vercel's CDN or Next's own cache", () => {
  assert.equal(regenerating("STALE", null), true);
  assert.equal(regenerating(null, "STALE"), true);
  assert.equal(regenerating("HIT", null), false);
  assert.equal(regenerating("MISS", "STALE"), false, "Vercel's header wins when both are present");
  assert.equal(regenerating(null, null), false);
});

test("no overcast: no hub style dims, greys or hides a panel for the age of its data", () => {
  const dir = "app/(swarm)/swarm/hub/";
  const css = readdirSync(new URL(dir, root)).filter((f) => f.endsWith(".css"));
  assert.ok(css.length >= 8);
  for (const f of css) {
    const text = read(dir + f).replace(/\/\*[\s\S]*?\*\//g, "");
    assert.ok(!/data-state="(?:stale|expired)"/.test(text), `${f}: a stale or expired rule`);
    assert.ok(!/--viz-stale|tao-stale/.test(text), `${f}: the stale dimming token`);
    assert.ok(!/\.refresh\b/.test(text), `${f}: the Refresh button`);
    // the only covered state is a panel the server has never had data for
    for (const [rule] of text.matchAll(/[^{}]*\{[^}]*visibility:\s*hidden[^}]*\}/g)) {
      if (/\.p-body/.test(rule)) assert.match(rule.trim(), /^\.panel\[data-state="unavailable"\] \.p-body \{/, `${f}: ${rule.trim()}`);
    }
  }
  const shell = read(`${dir}_components/PanelShell.tsx`);
  assert.ok(!/RefreshButton|Updating|expiredMessage|awaitingNewCopy/.test(shell), "PanelShell: no Refresh button, Updating or expiry");
  assert.match(shell, /state === "unavailable" \? \(\s*<p className="p-msg" role="status">/, "the cover is for a panel with no data only");
  const tao = read(`${dir}_components/charts/TaoPrice.tsx`);
  assert.ok(!/stale|useSourceState/.test(tao), "TaoPrice: the Now tile and its chip are never muted for age");
});
