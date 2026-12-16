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
  SAME_COPY_MS,
  STALE_MARGIN_MS,
  ageNote,
  catchingUp,
  clockSkew,
  freshnessState,
  nextAskIn,
  pageTaoMark,
  regenerating,
  sameCopy,
  showAgeNote,
} from "../lib/hub/freshness.ts";

const SEC = 1_000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
/** Each source's cache window (how old its data can be at render), Dec 15, 2026. */
const WINDOWS = { marks: 10 * MIN, tao: 10 * MIN, bittensor: 10 * MIN, bthist: HOUR, sentiment: HOUR, btroot: HOUR, btnet: 24 * HOUR };

test("one age-note threshold per cached source, several times its cache window", () => {
  // TAO's funding history (funding, Dec 14, 2026) went with the TAO perp panel on Dec 15, 2026, and the whale read
  // (whales) once neither the Whale tracker nor the TAO perp panel was left to read it (release candidate rel7)
  assert.deepEqual(Object.keys(AGE_NOTE_AFTER).sort(), ["bittensor", "bthist", "btnet", "btroot", "marks", "sentiment", "tao"]);
  // the marks 30 minutes since Dec 15, 2026 (10 when they were read every minute)
  assert.deepEqual(AGE_NOTE_AFTER, { marks: 30 * MIN, tao: 30 * MIN, bittensor: 30 * MIN, bthist: 3 * HOUR, sentiment: 3 * HOUR, btroot: 3 * HOUR, btnet: 26 * HOUR });
  // the marks, tao and the chain are read every 10 minutes since Dec 15, 2026 (the page's revalidate; the marks every
  // minute and tao and the chain every 5 minutes before), the archive, sentiment and the root metagraph every hour
  for (const [id, window] of Object.entries(WINDOWS)) {
    if (id === "btnet") continue;
    assert.ok(AGE_NOTE_AFTER[id] >= 3 * window, `${id}: the note waits for at least three missed reads`);
  }
});

test("no age note in normal running on a 10 minute page: the data's cache window plus the copy's time on screen stays under every threshold", () => {
  // the longest a copy stays on screen in normal running: the revalidate, the margin before the ask, the regeneration
  // the ask may wait for, and a render as long as the page's maxDuration (60 s)
  const onScreen = REFRESH_EVERY_MS + STALE_MARGIN_MS + REGEN_WAIT_MS + 60 * SEC;
  assert.equal(onScreen, 685 * SEC);
  for (const [id, window] of Object.entries(WINDOWS)) {
    assert.ok(window + onScreen < AGE_NOTE_AFTER[id], `${id}: ${(window + onScreen) / MIN} min in normal running, note after ${AGE_NOTE_AFTER[id] / MIN} min`);
  }
  // step by step: data up to its window old at render, a copy loaded at once and kept 9 minutes, then 11.4 minutes
  const rendered = 1_796_000_000_000;
  for (const [id, window] of Object.entries(WINDOWS)) {
    for (const atRender of [0, window]) {
      const asOf = rendered - atRender;
      assert.equal(showAgeNote(id, asOf, rendered, rendered + SEC, rendered), false, `${id} at render`);
      assert.equal(showAgeNote(id, asOf, rendered, rendered + SEC, rendered + 9 * MIN), false, `${id}, a copy 9 minutes old`);
      assert.equal(showAgeNote(id, asOf, rendered, rendered + SEC, rendered + onScreen), false, `${id}, a copy at its longest on screen`);
    }
  }
  // a source that really fails keeps its last entry with its own time: the note still shows, at render when the
  // source was already behind then, else once the threshold passes on screen
  assert.equal(showAgeNote("tao", rendered - 31 * MIN, rendered, rendered + SEC, rendered), true);
  assert.equal(showAgeNote("marks", rendered - 25 * MIN, rendered, rendered + SEC, rendered + 4 * MIN), false);
  assert.equal(showAgeNote("marks", rendered - 25 * MIN, rendered, rendered + SEC, rendered + 5 * MIN), true);
  assert.equal(showAgeNote("sentiment", rendered - 3 * HOUR, rendered, rendered + SEC, rendered), true);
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
  // the source itself is behind: old at render, so the note is in the server HTML and stays (40 minutes since the
  // marks' note moved to 30 minutes, Dec 15, 2026; 20 when it was 10)
  assert.equal(showAgeNote("marks", rendered - 40 * MIN, rendered, rendered, rendered), true);
  // a copy rendered 40 minutes ago with fresh data then: loaded now, its data is 41 minutes old, but a newer copy is
  // on its way, so no note for CATCH_UP_MS (it would only flash)
  const loaded = rendered + 40 * MIN;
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
  // after each ask that left the old copy on screen: 3, 5, 10, 15, 20, 30 s, then every 10 minutes (REFRESH_EVERY_MS)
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
  // a copy between 10 and 11 minutes old at load (past the page's revalidate, under RECENT_COPY_MS): one quick ask,
  // then the 10 minute rhythm (1 and 2 minutes when the page's revalidate was 60 s)
  const r2 = loaded - REFRESH_EVERY_MS - 30 * SEC;
  assert.equal(nextAskIn({ now: loaded, loadedAt: loaded, renderedAt: r2, lastAskAt: null, retries: 0 }), FIRST_ASK_MS);
  assert.equal(catchingUp({ now: loaded + FIRST_ASK_MS, loadedAt: loaded, renderedAt: r2, lastAskAt: null }), true);
  assert.equal(catchingUp({ now: loaded + 20 * SEC, loadedAt: loaded, renderedAt: r2, lastAskAt: loaded + FIRST_ASK_MS }), false);
  // a copy 90 s old at load is a current copy now: no quick ask, the first when it turns 10 minutes old
  const r3 = loaded - 90 * SEC;
  assert.equal(nextAskIn({ now: loaded, loadedAt: loaded, renderedAt: r3, lastAskAt: null, retries: 0 }), REFRESH_EVERY_MS + STALE_MARGIN_MS - 90 * SEC);
  assert.equal(catchingUp({ now: loaded + FIRST_ASK_MS, loadedAt: loaded, renderedAt: r3, lastAskAt: null }), false);
});

test("refresh plan: about once every 10 minutes while visible, 15 s after the copy turns 10 minutes old, 15 s to 625 s apart", () => {
  const loaded = 1_796_000_000_000;
  assert.equal(STALE_MARGIN_MS, 15 * SEC);
  // a copy rendered 10 s before load: first ask when it turns 615 s old (revalidate counts from the store, the
  // render's end, about 8 s after renderedAt on Vercel and 13 s on next start: 615 s is past it either way)
  assert.equal(nextAskIn({ now: loaded, loadedAt: loaded, renderedAt: loaded - 10 * SEC, lastAskAt: null, retries: 0 }), 605 * SEC);
  assert.equal(catchingUp({ now: loaded + 605 * SEC, loadedAt: loaded, renderedAt: loaded - 10 * SEC, lastAskAt: null }), false, "a normal ask waits for a regenerating CDN");
  // a new copy (rendered 8 s after the ask) arrived: the next ask when it turns 615 s old
  const ask = loaded + 605 * SEC;
  const fresh = ask + 8 * SEC;
  assert.equal(nextAskIn({ now: ask + 12 * SEC, loadedAt: loaded, renderedAt: fresh, lastAskAt: ask, retries: 0 }), fresh + 615 * SEC - (ask + 12 * SEC));
  // the ask brought the same copy back (the CDN was slow): asked again MIN_GAP_MS later, not 10 minutes later
  const same = loaded - 10 * SEC;
  assert.equal(nextAskIn({ now: ask + 11 * SEC, loadedAt: loaded, renderedAt: same, lastAskAt: ask, retries: 0 }), MIN_GAP_MS - 11 * SEC);
  // a browser clock far behind the server's (renderedAt looks in the future): 615 s after load, then at most 625 s
  // between asks (the 10 minutes, the margin and the regeneration wait)
  assert.equal(nextAskIn({ now: loaded, loadedAt: loaded, renderedAt: loaded + 30 * MIN, lastAskAt: null, retries: 0 }), REFRESH_EVERY_MS + STALE_MARGIN_MS);
  assert.equal(nextAskIn({ now: ask, loadedAt: loaded, renderedAt: loaded + 30 * MIN, lastAskAt: ask, retries: 0 }), REFRESH_EVERY_MS + STALE_MARGIN_MS + REGEN_WAIT_MS);
  // 5 minutes behind: never later than that cap either
  assert.equal(nextAskIn({ now: loaded, loadedAt: loaded, renderedAt: loaded + 5 * MIN, lastAskAt: null, retries: 0 }), REFRESH_EVERY_MS + STALE_MARGIN_MS);
  assert.ok(nextAskIn({ now: ask, loadedAt: loaded, renderedAt: loaded + 5 * MIN, lastAskAt: ask, retries: 0 }) <= REFRESH_EVERY_MS + STALE_MARGIN_MS + REGEN_WAIT_MS);
  // a lone reader, step by step, for both render lengths: each HEAD finds the CDN's copy past revalidate (counted from
  // its store), so the CDN starts a new render then; the refresh brings that new copy, never the one on screen
  for (const renderMs of [8 * SEC, 13 * SEC]) {
    let rendered = loaded - 10 * SEC;
    let last = null;
    let t = loaded;
    const cycle = [];
    for (let i = 0; i < 5; i++) {
      t += nextAskIn({ now: t, loadedAt: loaded, renderedAt: rendered, lastAskAt: last, retries: 0 });
      last = t;
      const storedAt = rendered + renderMs;
      assert.ok(t - storedAt > REFRESH_EVERY_MS, `the CDN's copy is past revalidate at every ask (${renderMs} ms renders)`);
      rendered = t + 500; // the HEAD started the regeneration; renderedAt is stamped at its start
      cycle.push(t);
    }
    const gaps = cycle.slice(1).map((x, i) => x - cycle[i]);
    assert.ok(gaps.every((g) => g >= 615 * SEC && g <= 625 * SEC), `about 615 s apart: ${gaps}`);
  }
  // back after 11 or 20 minutes away (no timer ran while hidden): at once; after 5 minutes away, not yet due
  assert.equal(nextAskIn({ now: ask + 11 * MIN, loadedAt: loaded, renderedAt: fresh, lastAskAt: ask, retries: 0 }), 0);
  assert.equal(nextAskIn({ now: ask + 20 * MIN, loadedAt: loaded, renderedAt: fresh, lastAskAt: ask, retries: 0 }), 0);
  assert.ok(nextAskIn({ now: ask + 5 * MIN, loadedAt: loaded, renderedAt: fresh, lastAskAt: ask, retries: 0 }) > 4 * MIN);
  // never negative, and the copy thresholds are what the page's ISR window implies: old past the revalidate, still
  // old a minute after it (as 60 s and 120 s were for revalidate 60)
  assert.equal(OLD_COPY_MS, REFRESH_EVERY_MS);
  assert.equal(RECENT_COPY_MS, REFRESH_EVERY_MS + MIN);
  assert.equal(RECENT_COPY_MS, 11 * MIN);
});

test("the CDN still holding the copy on screen (its Age): no download, asked again later", () => {
  const rendered = 1_796_000_000_000;
  // the copy on screen was rendered at `rendered` and stored about 8 s later; 70 s on, the CDN's copy is 62 s old: ours
  assert.equal(sameCopy("62", rendered + 70 * SEC, rendered), true);
  assert.equal(sameCopy(" 62 ", rendered + 70 * SEC, rendered), true);
  // just after the store: still ours
  assert.equal(sameCopy("0", rendered + 9 * SEC, rendered), true);
  // the CDN's copy was stored 67 s after ours was rendered: a newer copy (copies are at least revalidate apart)
  assert.equal(sameCopy("3", rendered + 70 * SEC, rendered), false);
  assert.equal(sameCopy(String(70 - SAME_COPY_MS / SEC), rendered + 70 * SEC, rendered), true, "the edge: stored within SAME_COPY_MS of the render");
  assert.equal(sameCopy(String(70 - SAME_COPY_MS / SEC - 1), rendered + 70 * SEC, rendered), false);
  // no Age (next start sends none) or an unreadable one: refresh as before
  for (const age of [null, "", "x", "-3", "1.5"]) assert.equal(sameCopy(age, rendered + 70 * SEC, rendered), false, String(age));
  assert.ok(SAME_COPY_MS < REFRESH_EVERY_MS, "two copies are never that close");
  // the page checks STALE first: a regenerating CDN still serves the old copy (Age says ours), and that ask waits for
  // the new one instead of skipping it
  const hub = readFileSync(new URL("app/(swarm)/swarm/hub/_components/HubClient.tsx", root), "utf8");
  assert.match(hub, /if \(!urgent && stale\) \{[\s\S]*?\} else if \(sameCopy\(res\.headers\.get\("age"\), Date\.now\(\), renderedLocal\(\)\)\) \{\s*\/\/[^\n]*\n\s*return;/);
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
  // 7 since charts-whales.css left with the Whale tracker (Dec 15, 2026)
  assert.ok(css.length >= 7);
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
