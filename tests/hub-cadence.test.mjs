// The hub re-saves every 10 minutes (since Dec 15, 2026; every half hour on Dec 28 to 30, until the site was on Vercel
// Pro, which has room for this many and not for one a minute: HubPage.tsx). Vercel's Hobby plan counted every regeneration of
// the ISR page (about 1.7 MB of HTML and 0.5 MB of RSC) against 200,000 ISR writes (8 KB units) a month, and the team
// had used 100% of them (design-lab/landing/HUB-NOTES.md, "Dec 15, 2026: the hub re-saves every 10 minutes"). These
// checks pin the page's revalidate, the Data Cache entries its render reads (Next lowers the page's revalidate to the
// shortest one), and the browser's ask rhythm (lib/hub/freshness.ts, as HubClient.tsx runs it). The live prices keep
// their own 5 s endpoint, which is not ISR (tests/hub-live.test.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { MIN_GAP_MS, RECENT_COPY_MS, REFRESH_EVERY_MS, REGEN_WAIT_MS, RETRY_GAPS_MS, catchingUp, nextAskIn, sameCopy } from "../lib/hub/freshness.ts";
import { NO_HUB, builtHub } from "./built-hub.mjs";

const SEC = 1_000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const HUB = "app/(swarm)/swarm/hub";

test("the hub page is ISR with revalidate 600, and the browser's rhythm is that same 10 minutes", () => {
  // the member page renders HubPage.tsx; the page at /hub is its locked door (Dec 28, 2026)
  const page = read("app/(swarm)/swarm/m/[pass]/(desk)/hub/page.tsx");
  const all = [...page.matchAll(/^export const revalidate = (\d+);$/gm)];
  assert.equal(all.length, 1, "one revalidate export");
  assert.equal(Number(all[0][1]), 600);
  assert.equal(REFRESH_EVERY_MS, Number(all[0][1]) * 1000);
  assert.match(page, /^export const maxDuration = 60;$/m, "the render budget is unchanged");
  assert.ok(!/export const dynamic/.test(page), "never forced dynamic");
});

test("every Data Cache entry the page's render reads is kept 10 minutes or longer, so Next never lowers the page's revalidate", () => {
  // Next 16 (unstable_cache in a prerender) sets the page's revalidate to the shortest entry its render reads: one at
  // 300 s made the build read "5m" (measured Dec 15, 2026). The live endpoint's entries (sources-live.ts, 5 s and 12 s)
  // are read by the endpoint only, never by the page.
  // every module under lib/hub/ that defines an entry, so a new one (a feed at 60 s, say) fails here: the Discord
  // announcements entry was one, at 60 s until Dec 16, 2026 (read only where DISCORD_BOT_TOKEN is set, so a build
  // without the token never showed it)
  const files = readdirSync(new URL("lib/hub/", root), { recursive: true })
    .filter((f) => f.endsWith(".ts") && /= cached\(/.test(read(`lib/hub/${f}`)))
    .map((f) => `lib/hub/${f}`);
  // the burns page's entries (Dec 17, 2026) are a day or kept for good, read by the burns page and its days route only
  const must = ["lib/hub/sources.ts", "lib/hub/sources-net.ts", "lib/hub/sources-subnets.ts", "lib/hub/sources-sentiment.ts", "lib/hub/sources-discord.ts", "lib/hub/sources-shorters.ts",
    "lib/hub/sources-burns.ts", "lib/hub/sources-burns-days.ts", "lib/hub/sources-trend.ts",
    // the gamma page's (Dec 21, 2026), read by that page only: an hour, six hours, and a UTC day kept for good
    "lib/hub/sources-gamma.ts",
    // the Crypto page's (Dec 29, 2026): a finished day kept for good, CoinMarketCap's list six hours, an opened coin's chart an hour
    "lib/hub/sources-coins.ts",
    // the Venice page's (Dec 28, 2026), read by that page only: six hours, or a UTC day kept for good
    "lib/hub/sources-venice.ts",
    // when each subnet's code last changed (Dec 28, 2026): the store's copy, an hour; GitHub itself is asked by the tick
    "lib/hub/sources-code.ts",
    // and when each team last posted on X (Dec 28, 2026): the same way
    "lib/hub/sources-posts.ts",
    // the subnet pages' (Dec 26, 2026), read by those pages only: ten minutes, or a finalized block kept for good
    "lib/hub/sources-candles.ts",
    // and what to know about a subnet (Dec 27, 2026): an hour each
    "lib/hub/sources-subnet-facts.ts",
    // the locks that stand (Jan 1, 2027), for members only: half an hour
    "lib/hub/sources-locks.ts",
    // subnet revenue (Dec 28, 2026), read by the same pages: twice a day
    "lib/hub/sources-revenue.ts",
    // crypto's narratives (Dec 28, 2026), read by the price page only: an hour
    "lib/hub/sources-narratives.ts",
    // whale watch (Dec 28, 2026), read by the members' desk route only: twenty minutes, or a past day kept for good
    "lib/hub/sources-whales.ts",
    // what the wallets did on a whole day (Dec 31, 2026), read by the members' notes route only: kept for good
    "lib/hub/sources-deeds.ts",
    // the subnet logos (a day), read by the logo route and the share picture, never by the hub page
    "lib/hub/sources-logo.ts"];
  assert.deepEqual(files.sort(), must.sort());
  for (const f of files) {
    const src = read(f);
    const entries = (src.match(/= cached\(/g) || []).length;
    const values = [...src.matchAll(/\brevalidate:\s*([^,}\n]+?)\s*[,}\n]/g)].map((m) => m[1].trim());
    assert.ok(entries > 0 && values.length === entries, `${f}: ${entries} entries, ${values.length} revalidate values`);
    for (const v of values) {
      if (v === "false") continue;
      assert.match(v, /^[\d_]+(?: \* [\d_]+)?$/, `${f}: ${v}`);
      const secs = v.split(" * ").reduce((a, x) => a * Number(x.replaceAll("_", "")), 1);
      assert.ok(secs >= 600, `${f}: an entry at ${secs} s would make the page regenerate every ${secs} s`);
    }
  }
  const sources = read("lib/hub/sources.ts");
  for (const key of ["hub-marks-v5", "hub-hl-tao-1d-v1", "hub-bittensor-v3"]) {
    assert.match(sources, new RegExp(`\\["${key}"\\],\\s*(?://[^\\n]*\\n\\s*)?\\{ revalidate: 600,`), `${key} at 600`);
  }
  assert.match(read("lib/hub/sources-subnets.ts"), /\["hub-bt-recent-v9"\],\s*\{ revalidate: 600,/);
  // Subnet shorts (Dec 16, 2026): every open short, read at the head; exactly 600, as the page
  assert.match(read("lib/hub/sources-subnets.ts"), /\["hub-bt-shorts-v2"\],\s*\{ revalidate: 600,/);
  // Shorter wallets (Dec 16, 2026): read by GET /swarm/api/hub/shorters only, never by the page; a block's hash and a
  // wallet at a past block never change, so both are kept until their tag is cleared
  const shorters = read("lib/hub/sources-shorters.ts");
  assert.match(shorters, /\["hub-bt-blockhash-v1"\],\s*\{ revalidate: false, tags: \["hub-bt-shorters"\] \}/);
  assert.match(shorters, /\["hub-bt-shorter-30d-v1"\],\s*\{ revalidate: false, tags: \["hub-bt-shorters"\] \}/);
  assert.match(read("lib/hub/sources-discord.ts"), /\["hub-discord-announce-v1"\],\s*(?:\/\/[^\n]*\n\s*)*\{ revalidate: 600,/);
  // nothing else defines an entry: unstable_cache is called in lib/hub/cached.ts only, and none is outside lib/hub/
  const code = [...readdirSync(new URL("app/", root), { recursive: true }).map((f) => `app/${f}`),
    ...readdirSync(new URL("lib/", root), { recursive: true }).map((f) => `lib/${f}`)].filter((f) => /\.tsx?$/.test(f));
  const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  assert.deepEqual(code.filter((f) => /unstable_cache\(/.test(strip(read(f)))), ["lib/hub/cached.ts"]);
  const outside = code.filter((f) => !f.startsWith("lib/hub/") && /= cached\(/.test(read(f)));
  assert.deepEqual(outside, []);
  assert.match(read("lib/hub/sources-logo.ts"), /\["hub-bt-logo-v2"\],\s*\{ revalidate: 86400,/);
  // the live endpoint keeps its reads in memory (entries of 5 s and 12 s cost about 730,000 cache writes a month with a
  // tab open around the clock), and nothing the page renders imports them
  assert.ok(!/cached\(/.test(read("lib/hub/sources-live.ts")));
  const route = read("app/(swarm)/swarm/api/hub/live/route.ts");
  assert.match(route, /export const dynamic = "force-dynamic";/);
  assert.match(route, /const LIVE_CACHE = "public, s-maxage=5, stale-while-revalidate=30";/);
  const hubFiles = readdirSync(new URL(`${HUB}/`, root), { recursive: true }).filter((f) => /\.tsx?$/.test(f));
  assert.ok(hubFiles.length > 20);
  for (const f of hubFiles) assert.ok(!/sources-live/.test(read(`${HUB}/${f}`)), `${f} imports the live endpoint's reads`);
});

test("the browser's loop: one planned timer, one refresh call, no fixed interval", () => {
  const hub = read(`${HUB}/_components/HubClient.tsx`);
  const code = hub.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  assert.equal((code.match(/router\.refresh\(\)/g) || []).length, 1);
  assert.match(hub, /startRefresh\(\(\) => router\.refresh\(\)\)/);
  assert.ok(!/setInterval\(/.test(hub), "no fixed interval");
  assert.match(hub, /st\.timer = setTimeout\(ask, nextAskIn\(/, "every ask is planned by nextAskIn");
});

/**
 * Vercel's CDN in front of the page, as HubClient meets it: one copy at a time; a request (the HEAD or the refresh)
 * that finds the copy past revalidate, counted from its store, gets it with STALE and starts one regeneration
 * (renderedAt stamped 0.5 s in, stored `renderMs` later). `stuck`: a regeneration never lands. Age: seconds since the
 * store. Each landed regeneration is one ISR write. The reader loads a copy stored `copyAge` before.
 */
function cdn({ start, renderMs = 8 * SEC, stuck = false, copyAge = 10 * SEC }) {
  let copy = { renderedAt: start - copyAge - renderMs, storedAt: start - copyAge };
  let regen = null;
  let writes = 0;
  return {
    request(t) {
      if (regen && regen.storedAt <= t) {
        copy = regen;
        regen = null;
        writes++;
      }
      const stale = t - copy.storedAt > REFRESH_EVERY_MS;
      if (stale && !regen && !stuck) regen = { renderedAt: t + 500, storedAt: t + renderMs };
      return { stale, age: String(Math.floor((t - copy.storedAt) / SEC)), renderedAt: copy.renderedAt };
    },
    writes: () => writes,
  };
}

/** HubClient's ask loop (ask, plan, the renderedAt and pending effects) against a CDN, for a tab kept visible. */
function reader(server, start, minutes) {
  const st = { loadedAt: start, lastAskAt: null, retries: 0 };
  let rendered = server.request(start).renderedAt;
  const heads = [];
  const refreshes = [];
  const end = start + minutes * MIN;
  let t = start;
  for (;;) {
    t += nextAskIn({ now: t, loadedAt: st.loadedAt, renderedAt: rendered, lastAskAt: st.lastAskAt, retries: st.retries });
    if (t > end) break;
    const urgent = catchingUp({ now: t, loadedAt: st.loadedAt, renderedAt: rendered, lastAskAt: st.lastAskAt });
    if (t - rendered > RECENT_COPY_MS) st.retries++;
    st.lastAskAt = t;
    const head = server.request(t);
    heads.push(t);
    let at = t;
    if (!urgent && head.stale) at += REGEN_WAIT_MS;
    else if (sameCopy(head.age, t, rendered)) continue;
    const got = server.request(at);
    refreshes.push({ at, same: got.renderedAt === rendered });
    if (got.renderedAt !== rendered) {
      rendered = got.renderedAt;
      if (at - rendered <= RECENT_COPY_MS) st.retries = 0;
    }
    t = at;
  }
  return { heads, refreshes };
}

const gapsOf = (xs) => xs.slice(1).map((x, i) => x - xs[i]);

test("a reader with the hub open: no ask for 10 minutes, then one every 10 minutes, each bringing a new copy", () => {
  // a regeneration that lands within REGEN_WAIT_MS: one HEAD and one download per 10 minutes
  const start = 1_796_000_000_000;
  const server = cdn({ start, renderMs: 8 * SEC });
  const { heads, refreshes } = reader(server, start, 2 * 60);
  // nothing is asked in the first 9 minutes (every minute before Dec 15, 2026), the first ask at the 10 minute mark
  assert.equal(heads.filter((t) => t < start + 9 * MIN).length, 0);
  const first = heads[0] - (start - 10 * SEC);
  assert.ok(first >= REFRESH_EVERY_MS && first <= REFRESH_EVERY_MS + 25 * SEC, `first ask at copy age ${first / SEC} s`);
  // then every 10 minutes and a few seconds, never closer
  const gaps = gapsOf(heads);
  assert.ok(gaps.every((g) => g >= REFRESH_EVERY_MS && g <= REFRESH_EVERY_MS + 25 * SEC), `${gaps.map((g) => g / SEC)}`);
  assert.ok(heads.length >= 11 && heads.length <= 12, `${heads.length} asks in 2 hours (95 with revalidate 60)`);
  // each ask downloads once, and never the copy already on screen
  assert.equal(refreshes.length, heads.length);
  assert.ok(refreshes.every((r) => !r.same), "a refresh never brings the same copy back");
  // the page is saved once per ask: about 6 writes an hour (about 48 to 60 with revalidate 60)
  assert.ok(server.writes() >= 11 && server.writes() <= 12, `${server.writes()} writes in 2 hours`);
});

test("a regeneration longer than the 10 s wait: one or two follow-up asks 15 s apart, still one write per 10 minutes", () => {
  const start = 1_796_000_000_000;
  for (const renderMs of [13 * SEC, 25 * SEC]) {
    const server = cdn({ start, renderMs });
    const { heads, refreshes } = reader(server, start, 2 * 60);
    assert.equal(heads.filter((t) => t < start + 9 * MIN).length, 0, `${renderMs} ms: nothing in the first 9 minutes`);
    // the follow-up comes MIN_GAP_MS later (the copy is still the one on screen), then 10 minutes again
    const gaps = gapsOf(heads);
    const ok = (g) => g === MIN_GAP_MS || (g >= REFRESH_EVERY_MS && g <= REFRESH_EVERY_MS + 25 * SEC);
    assert.ok(gaps.every(ok), `${renderMs} ms renders: ${gaps.map((g) => g / SEC)}`);
    const cycles = gaps.filter((g) => g >= REFRESH_EVERY_MS).length + 1;
    assert.ok(cycles >= 11 && cycles <= 12, `${cycles} cycles in 2 hours`);
    assert.ok(heads.length <= 3 * cycles, `${heads.length} asks in ${cycles} cycles`);
    assert.ok(refreshes.filter((r) => !r.same).length >= 11, "a new copy every cycle");
    assert.ok(server.writes() >= 11 && server.writes() <= 12, `${server.writes()} writes in 2 hours`);
  }
});

test("a slow regeneration (40 s): the catch-up's quick asks until the new copy lands, then the 10 minute rhythm again", () => {
  // the in-cycle pattern is the one revalidate 60 had (15 s apart, then the catch-up's 3 to 30 s gaps once the copy is
  // older than RECENT_COPY_MS), but once per 10 minutes instead of once a minute
  const start = 1_796_000_000_000;
  const server = cdn({ start, renderMs: 40 * SEC });
  const { heads, refreshes } = reader(server, start, 2 * 60);
  const gaps = gapsOf(heads);
  assert.ok(gaps.every((g) => g >= RETRY_GAPS_MS[0]), `never closer than ${RETRY_GAPS_MS[0] / SEC} s: ${gaps.map((g) => g / SEC)}`);
  assert.equal(heads.filter((t) => t < start + 9 * MIN).length, 0, "nothing in the first 9 minutes");
  // after each new copy the next ask is at least 9 minutes away
  const news = refreshes.filter((r) => !r.same);
  for (const n of news) assert.equal(heads.filter((t) => t > n.at && t < n.at + 9 * MIN).length, 0, `ask within 9 min of ${n.at}`);
  const cycles = news.length;
  assert.ok(cycles >= 11 && cycles <= 12, `${cycles} new copies in 2 hours`);
  assert.ok(heads.length <= 8 * cycles, `${heads.length} asks in ${cycles} cycles (545 in 2 hours with revalidate 60)`);
  assert.ok(server.writes() >= 11 && server.writes() <= 12, `${server.writes()} writes in 2 hours`);
});

test("a copy that never changes (regeneration failing): a few quick asks, then one every 10 minutes, never a download loop", () => {
  const start = 1_796_000_000_000;
  const server = cdn({ start, stuck: true });
  const { heads, refreshes } = reader(server, start, 3 * 60);
  // the due ask and the MIN_GAP_MS asks under RECENT_COPY_MS, the catch-up's 3 to 30 s gaps, then 10 minutes apart
  const late = heads.filter((t) => t > start + HOUR);
  assert.ok(late.length <= 2 * 6 + 1, `${late.length} asks in hours 2 and 3`);
  assert.ok(gapsOf(late).every((g) => g === REFRESH_EVERY_MS), `${gapsOf(late).map((g) => g / SEC)}`);
  // downloads of the same copy stop once the copy is old: the CDN's Age shows it is the one on screen (sameCopy)
  assert.ok(refreshes.length <= 4, `${refreshes.length} downloads in 3 hours`);
  assert.ok(refreshes.every((r) => r.at < start + RECENT_COPY_MS));
  assert.equal(server.writes(), 0);
});

test("an old copy at load (after a quiet spell): asked again 1.5 s after load, the new copy within seconds", () => {
  const start = 1_796_000_000_000;
  const server = cdn({ start, copyAge: 25 * MIN });
  const { heads, refreshes } = reader(server, start, 30);
  assert.equal(heads[0], start + 1_500);
  const got = refreshes.find((r) => !r.same);
  assert.ok(got && got.at - start < 15 * SEC, `the new copy ${(got?.at - start) / SEC} s after load`);
  // then the 10 minute rhythm: no ask between 15 s and 10 minutes after the new copy
  assert.equal(heads.filter((t) => t > got.at && t < got.at + 9 * MIN).length, 0);
});

// ---------- Dec 16, 2026, Jesus: "dont have every 10 mins on the page", "unnecessary". No text the page shows states how
// often the page itself is read or re-saved, in any form, and never a false one ("every minute"): not the footer's
// Sources and method, not How to read this, a table, a tooltip, a title, the description or the structured data,
// with or without JavaScript. The intervals that stay are the live ones and the slow ones, which are true: prices
// every 5 seconds, the chain's newest block every 12 seconds, hourly, daily. Comments and HUB-NOTES may keep the
// number; only what reaches the reader is checked.

/** A cadence phrase: "10 min", "10 minutes", "10-minute", "every minute", "every 5 min", "each minute", "600 s"; and the
 * false minute cadences earlier copies of the page had (review, Dec 16, 2026): "about a minute", "the 5 minute
 * snapshot", "the 5-minute chain snapshot", "the minute's marks read", "every couple of minutes". */
const CADENCE = [
  /\b(?:10|ten)[\s-]*min(?:ute)?s?\b/i,
  /\bevery\s+(?:\d+\s+|few\s+|couple\s+(?:of\s+)?|other\s+|several\s+)?min(?:ute)?s?\b/i,
  /\b(?:each|once a|per|about a|roughly a|around a)\s+minute\b/i,
  /\b\d+[\s-]*min(?:ute)?s?\s+(?:[a-z]+\s+)?(?:snapshot|read|refresh|update|re-save)s?\b/i,
  /\bminute(?:'|&#x27;)s\s+(?:refresh|read|marks|mid|snapshot)\b/i,
  /\b(?:600|1,?800)\s*s(?:ec(?:ond)?s?)?\b/i,
  /\b(?:every|each|per)\s+half[\s-]*(?:an?\s+)?hour\b/i,
];
const cadenceIn = (t) => CADENCE.find((re) => re.test(t));

test("the rule's own phrases are caught, the true intervals are not", () => {
  for (const t of ["every 10 min", "every 10 minutes", "the 10 min snapshot", "ordered at each 10 minute refresh", "about every 10 min",
    "read every 10 minutes", "a 10-minute refresh", "read every minute", "read each minute", "at each minute's refresh", "every 5 minutes",
    "rows and Cap # as of the page's last refresh, about a minute", "at the 5 minute snapshot", "the 5-minute chain snapshot",
    "at the minute's marks read", "every couple of minutes", "once a minute", "a 5 min read", "every other minute", "every 30 minutes", "every half hour", "every half an hour"]) {
    assert.ok(cadenceIn(t), t);
  }
  for (const t of ["prices every 5 seconds while the page is open", "Hyperliquid's mid, live every 5 s", "read every few seconds while the page is open",
    "every 12 seconds", "read hourly", "once a day", "over 3 minutes old", "updated 34 min ago", "as of the page's last refresh", "League of Legends Worlds average minute audience",
    "Hyperliquid's BTC mid as of the page's last refresh, and every few seconds while the page is open.", "prices every 5 s, last at Dec 16, 01:25 UTC",
    "the price times the alpha supply of the chain snapshot", "the price against recent archive blocks", "five months"]) {
    assert.equal(cadenceIn(t), undefined, t);
  }
});

test("Jesus, Dec 16, 2026: no component copy states the page's cadence", async () => {
  // every piece of text in the hub's code: string literals, template literal text and JSX text in the page, its
  // components and lib/hub (How to read this, tables, tooltips, summaries, titles, the metadata), comments left out;
  // and the structured data the page takes from the pitch
  const files = [
    ...readdirSync(new URL(`${HUB}/`, root), { recursive: true }).map((f) => `${HUB}/${f}`),
    ...readdirSync(new URL("lib/hub/", root), { recursive: true }).map((f) => `lib/hub/${f}`),
    "app/(swarm)/layout.tsx",
  ].filter((f) => /\.tsx?$/.test(f));
  assert.ok(files.length > 100, `${files.length} files`);
  const { default: ts } = await import("typescript");
  const bad = [];
  let pieces = 0;
  for (const f of files) {
    const sf = ts.createSourceFile(f, read(f), ts.ScriptTarget.Latest, true, f.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (node) => {
      let text = null;
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isJsxText(node)) text = node.text;
      else if (ts.isTemplateExpression(node)) text = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join("X");
      if (text !== null && text.trim()) {
        pieces++;
        const re = cadenceIn(text);
        if (re) bad.push(`${f}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1} ${JSON.stringify(text.trim().slice(0, 120))}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  assert.ok(pieces > 3000, `${pieces} pieces of text read`);
  assert.deepEqual(bad, []);
  assert.equal(cadenceIn(read("design-lab/landing/swarm-site/structured-data.json")), undefined);
});

test("Jesus, Dec 16, 2026: the built page (HTML, RSC and segments) states no cadence", (t) => {
  // the prerender `next build` writes (npm run build comes before npm test in the hub's gates); skipped without one
  const dir = builtHub();
  if (!dir) {
    t.skip(NO_HUB);
    return;
  }
  const files = ["hub.html", "hub.rsc", "hub.meta", ...readdirSync(new URL("hub.segments/", dir), { recursive: true })
    .filter((f) => f.endsWith(".rsc")).map((f) => `hub.segments/${f}`)];
  const bad = [];
  for (const f of files) {
    const body = readFileSync(new URL(f, dir), "utf8");
    // the page's own text only: the JSON payload escapes quotes, the HTML its apostrophes
    // and not how long ago a subnet moved, which can happen to be "10 min ago" (Trending subnets)
    const text = body.replace(/\\"/g, '"').replace(/&#x27;/g, "'").replace(/\b\d+ min ago\b/g, "ago");
    for (const re of CADENCE) {
      const m = re.exec(text);
      if (m) bad.push(`${f}: ${JSON.stringify(text.slice(Math.max(0, m.index - 60), m.index + 40))}`);
    }
  }
  assert.ok(files.length >= 4, files.join(", "));
  assert.deepEqual(bad, []);
});

// ---------- the burns page (joinswarm.ai/burns, Dec 17, 2026): ISR at a day ("○ /swarm/burns 1d 1y"), so it reads only
// entries kept a day or for good, never the hub's 600 s or 3600 s ones (Next would lower it to them), and it never
// states how often it or the hub is read
const BURNS = "app/(swarm)/swarm/burns";

test("the burns page is ISR with revalidate 86400, maxDuration 60, never dynamic", () => {
  const page = read(`${BURNS}/page.tsx`);
  const all = [...page.matchAll(/^export const revalidate = (\d+);$/gm)];
  assert.equal(all.length, 1, "one revalidate export");
  assert.equal(Number(all[0][1]), 86400);
  assert.match(page, /^export const maxDuration = 60;$/m);
  assert.ok(!/export const (?:dynamic|fetchCache|dynamicParams)/.test(page), "never forced dynamic");
  assert.ok(!/\b(?:headers|cookies|connection|draftMode)\(\)|searchParams|no-store/.test(page), "no request-time API");
});

test("the burns page's entries: the head at a day, each UTC day kept for good, nothing shorter", () => {
  const head = read("lib/hub/sources-burns.ts");
  assert.match(head, /\["hub-burns-head-v3"\],\s*\{ revalidate: 86400, tags: \["hub-burns"\] \}/);
  assert.equal((head.match(/= cached\(/g) || []).length, 1);
  const days = read("lib/hub/sources-burns-days.ts");
  assert.match(days, /\["hub-burns-day-v1"\],\s*\{ revalidate: false, tags: \["hub-burns-day"\] \}/);
  // and one that only says "again in ten minutes", read by a page that is still missing a day (Jan 1, 2027)
  assert.equal((days.match(/= cached\(/g) || []).length, 2);
  assert.match(days, /\["hub-burns-soon-v1"\], \{ revalidate: 600, tags: \["hub-burns-soon"\] \}/);
  assert.match(days, /if \(!daysWhole\(days, upTo\)\) await soonCached\(\)/);
  // a held-back read (Deferred) throws inside the cached function, so it is never kept: the memo skips it too
  assert.match(days, /e\?\.name !== "Deferred"/);
  // what the page and its server modules import from lib/hub: never the hub's short entries or their modules
  const FORBIDDEN = /from "(?:@\/lib\/hub|\.)\/(?:sources|sources-live|sources-subnets|sources-sentiment|sources-discord|sources-shorters)"/;
  const pageFiles = readdirSync(new URL(`${BURNS}/`, root), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => `${BURNS}/${f}`);
  assert.ok(pageFiles.includes(`${BURNS}/page.tsx`));
  for (const f of pageFiles) {
    const text = read(f);
    assert.ok(!FORBIDDEN.test(text), `${f} imports a hub source module`);
    assert.ok(!/getBittensor|getBtNet|getMarks|getTao\b/.test(text), `${f} reads a hub entry`);
  }
  const page = read(`${BURNS}/page.tsx`);
  const libs = [...page.matchAll(/from "(@\/lib\/[^"]+)"/g)].map((m) => m[1]).filter((m) => /sources/.test(m));
  assert.deepEqual(libs, ["@/lib/hub/sources-burns"]);
  // its server modules read from sources.ts only the archive queue, the RPC helpers and the size log, and from
  // sources-net.ts only the day blocks between two blocks (the hub's 3600 s entry is never looked up: netDaysBetween
  // reads the seed and the kept-for-good day entries)
  assert.match(head, /^import \{ BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc, sized \} from "\.\/sources";$/m);
  assert.match(head, /^import \{ netDaysBetween \} from "\.\/sources-net";$/m);
  assert.match(days, /^import \{ DAY_BUDGET_MS, DAY_RETRY_MS, DAY_WAIT_MS, archiveTurn, histRpc, sized \} from "\.\/sources";$/m);
  const net = read("lib/hub/sources-net.ts");
  const body = net.slice(net.indexOf("export async function netDaysBetween"));
  const fn = body.slice(0, body.indexOf("\n}\n"));
  assert.ok(fn.length > 50 && !/getBtNet|netCached|btNetCached/.test(fn), "netDaysBetween reads no 3600 s entry");
});

test("GET /swarm/api/burns/days: force-dynamic, its own CDN cache, the day reads only", () => {
  const route = read("app/(swarm)/swarm/api/burns/days/route.ts");
  assert.match(route, /export const dynamic = "force-dynamic";/);
  // an hour (and a day stale) once the rows reach today's UTC date, 30 s before (lib/hub/sources-burns-days.ts daysCache)
  assert.match(route, /"Cache-Control": daysCache\(body, Date\.now\(\)\)/);
  assert.ok(!/request|searchParams|headers\(\)/.test(route.slice(route.indexOf("export async function GET"))), "the handler reads no query");
  const days = read("lib/hub/sources-burns-days.ts");
  assert.match(days, /export const DAYS_CACHE = "public, s-maxage=3600, stale-while-revalidate=86400";/);
  assert.match(days, /export const DAYS_CACHE_SHORT = "public, s-maxage=30";/);
  // the browser asks with the date, 90 s after midnight by the chain's clock
  const store = read("app/(swarm)/swarm/burns/_components/burnsStore.ts");
  assert.match(store, /ask\(`\$\{DAYS_PATH\}\?d=\$\{today\}`/);
  assert.match(store, /const DAYS_AFTER_MS = 90_000;/);
  assert.match(store, /checkDays\(utcDate\(blk\.ts - DAYS_AFTER_MS\)\)/);
  assert.match(store, /checkDays\(utcDate\(Date\.now\(\) - DAYS_AFTER_MS\)\)/);
});

test("no burns page text states a cadence: not the hub's, not its own", async () => {
  const BURNS_CADENCE = [...CADENCE, /\bevery\s+(?:new\s+)?block\b/i, /\bevery\s+\d+\s*s(?:ec(?:ond)?s?)?\b/i, /\bupdates?\s+every\b/i, /\bdaily\b/i, /\b10\s*min\b/i];
  const files = [
    ...readdirSync(new URL(`${BURNS}/`, root), { recursive: true }).map((f) => `${BURNS}/${f}`),
    "lib/hub/burns.ts", "lib/hub/burnsLive.ts", "lib/hub/burnsBlock.ts",
  ].filter((f) => /\.tsx?$/.test(f));
  const { default: ts } = await import("typescript");
  const bad = [];
  for (const f of files) {
    const sf = ts.createSourceFile(f, read(f), ts.ScriptTarget.Latest, true, f.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (node) => {
      let text = null;
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isJsxText(node)) text = node.text;
      else if (ts.isTemplateExpression(node)) text = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join("X");
      if (text !== null && text.trim() && BURNS_CADENCE.some((re) => re.test(text))) bad.push(`${f}: ${JSON.stringify(text.trim().slice(0, 120))}`);
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  assert.deepEqual(bad, []);
});

test("the built burns page (HTML and RSC) states no cadence", (t) => {
  const dir = new URL(".next/server/app/swarm/", root);
  if (!existsSync(new URL("burns.html", dir))) {
    t.skip("no build output (.next/server/app/swarm/burns.html): run npm run build first");
    return;
  }
  const bad = [];
  for (const f of ["burns.html", "burns.rsc"]) {
    const text = readFileSync(new URL(f, dir), "utf8").replace(/\\"/g, '"').replace(/&#x27;/g, "'");
    for (const re of [...CADENCE, /\bevery\s+(?:new\s+)?block\b/i, /\bupdates?\s+every\b/i, /\bdaily\b/i]) {
      const m = re.exec(text);
      if (m) bad.push(`${f}: ${JSON.stringify(text.slice(Math.max(0, m.index - 60), m.index + 40))}`);
    }
  }
  assert.deepEqual(bad, []);
});
