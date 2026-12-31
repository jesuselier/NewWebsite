// Bittensor made no blocks from Dec 30, 2026, 06:22 UTC on, and the members' pages showed that block's prices as the past
// hour's: the pages say so by themselves now, and no hour is measured from a chain that stands still.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stillSince } from "../lib/hub/live.ts";
import { changeOf } from "../lib/hub/terminal.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const T = Date.UTC(2026, 11, 30, 6, 22, 24);
const MIN = 60_000;
const data = (late) => ({ hl: { t: T + late, mids: new Map() }, bt: { t: T, block: 9833941, prices: new Map(), list: [] } });

test("a chain that stands still is told from one that runs", () => {
  for (const late of [-5_000, 0, 30_000, 5 * MIN, 15 * MIN]) assert.equal(stillSince(data(late)), null, String(late));
  assert.equal(stillSince(data(16 * MIN)), T);
  assert.equal(stillSince({ hl: null, bt: data(0).bt }), null);
  assert.equal(stillSince({ hl: data(MIN).hl, bt: null }), null);
});

test("no 1H from a chain that stopped hours ago, the longer changes stand", () => {
  const view = { at: T, taoHour: [172, 171, 170, 169, 168, 167, 166] };
  const r = { hour: [1, 1, 1, 1, 1, 1, 1], was: { usd: [180, 170, 190, 200], tao: [1, 1, 1, 1] } };
  const live = (at) => ({ px: 1, usd: 156, unit: "usd", at });
  assert.ok(changeOf(r, "h1", live(T), view) < -0.09, "measured from its own time it was the fall of another hour");
  assert.equal(changeOf(r, "h1", live(T + 7 * 60 * MIN), view), null);
  assert.ok(Math.abs(changeOf(r, "d1", live(T + 7 * 60 * MIN), view) - (156 / 180 - 1)) < 1e-9);
});

test("the pages say it, and where", () => {
  const src = read("app/(swarm)/swarm/_member/Still.tsx");
  assert.match(src, /if \(since === null\) return null;/);
  assert.match(src, /timeZone: "America\/New_York"/);
  assert.match(read("app/(swarm)/swarm/gamma/_components/GammaBarTop.tsx"), /\{live \? <StillRoom welcome=\{links\.welcome\} \/> : null\}/);
  // the hub is under the Terminal's bar, which has it for both sides
  assert.match(read("app/(swarm)/swarm/terminal/_views/DeskView.tsx"), /<GammaBarTop links=\{links\} live /);
  assert.match(read("app/(swarm)/swarm/terminal/_components/live.ts"), /const now = useStillNow\(\) \?\? at;/);
  // the Subnets table too: hours into the stop of Dec 30 its 1H was still the hour before it
  assert.match(read("app/(swarm)/swarm/subnets/_components/NetTable.tsx"), /const at = useStillNow\(\) \?\? Math\.max\(page\.at, minute\);/);
  // a trade of hours ago is not "12s" old because no block came after it
  for (const f of ["Tape", "NetTrades"]) assert.match(read(`app/(swarm)/swarm/whales/_components/${f}.tsx`), /still \?\? /, f);
});

test("the page's two small scripts run one after the other, each to its end", async () => {
  const { liveScript } = await import("../lib/hub/deskAsk.ts");
  const { DISCORD_JS } = await import("../lib/member/discordKept.ts");
  const room = read("app/(swarm)/swarm/_member/StillRoom.tsx");
  const joined = /__html: (`[^`]*`)/.exec(room)[1];
  const js = new Function("liveScript", "DISCORD_JS", `return ${joined}`)(liveScript, DISCORD_JS);
  const dataset = {};
  const window = {};
  new Function("window", "document", "localStorage", "fetch", "AbortSignal", js)(window, { documentElement: { dataset } }, { getItem: (k) => (k === "swarm-discord" ? "no 1798655193004" : null) }, () => new Promise(() => {}), AbortSignal);
  assert.ok("nodc" in dataset && window.swarmFirst["/swarm/api/hub/live"]);
});

test("its room is there before it is, so the page does not jump", async () => {
  const { STILL_KEY, liveScript } = await import("../lib/hub/deskAsk.ts");
  // the page's own script, run as a browser runs it
  const run = async (kept, wire) => {
    const dataset = {};
    const asked = [];
    const window = {};
    const answer = { clone: () => ({ json: async () => wire }) };
    const fetch = (u) => (asked.push(u), wire ? Promise.resolve(answer) : Promise.reject(new Error("no answer")));
    new Function("window", "document", "localStorage", "fetch", "AbortSignal", liveScript())(window, { documentElement: { dataset } }, { getItem: (k) => (k === STILL_KEY ? kept : null) }, fetch, AbortSignal);
    const atOnce = "still" in dataset;
    await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(asked, ["/swarm/api/hub/live"], "one request, taken by the poller");
    assert.ok(window.swarmFirst["/swarm/api/hub/live"]);
    return [atOnce, "still" in dataset];
  };
  const wire = (late) => ({ hl: { t: T + late }, bt: { t: T } });
  assert.deepEqual(await run(null, wire(0)), [false, false], "a chain that runs");
  assert.deepEqual(await run(null, wire(16 * MIN)), [false, true], "as soon as the answer says so");
  assert.deepEqual(await run(String(Date.now() - 60 * MIN), wire(16 * MIN)), [true, true], "seen an hour ago: from the first paint");
  assert.deepEqual(await run(String(Date.now() - 25 * 60 * MIN), wire(0)), [false, false], "a day is too long ago");
  assert.deepEqual(await run(null, { hl: null, bt: { t: T } }), [false, false]);
  await run(null, null);
  // every page with the live prices keeps the room, and only those ask at once
  const SW = "app/(swarm)/swarm/";
  for (const f of ["terminal/_views/DeskView", "subnets/_views/SubnetsView", "trending/_views/Trending", "crypto/_views/Crypto", "portfolio/_views/PortfolioView", "subnets/_views/SubnetPair", "subnets/_views/SubnetList", "subnets/_views/SubnetOne", "subnets/_views/SubnetDesk", "whales/_views/Whales", "price/page"]) {
    const src = read(`${SW}${f}.tsx`);
    assert.match(src, /<GammaBarTop links=\{links\} live /, f);
    assert.match(src, /<SubnetLife live \/>/, f);
  }
  // and gives it back when the blocks do
  assert.match(read(`${SW}_member/Still.tsx`), /if \(still\) html\.dataset\.still = "";\s*else clear\(\);/);
});
