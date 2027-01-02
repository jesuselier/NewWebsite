// Answers ready to hand out (Jesus, Dec 28, 2026: "Terminal takes too long to load" / "When I clicked on reax in all
// subnets it took forever to load"): the store keeps the last answer any server made, a page somebody waits for takes
// the last reading, and the live tape starts from what a server read.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
process.env.KV_REST_API_URL = "https://store.test";
process.env.KV_REST_API_TOKEN = "t";
register("./hub-node-hooks.mjs", import.meta.url);

/** A store that answers MGET and SET, and can be made to fail. */
const kept = new Map();
let down = false;
const asked = [];
globalThis.fetch = async (url, init) => {
  if (down) throw new Error("no store");
  const commands = JSON.parse(init.body);
  asked.push(...commands);
  return Response.json(commands.map(([c, k, ...v]) => ({ result: c === "MGET" ? [k, ...v].map((x) => kept.get(x) ?? null) : (kept.set(k, v[0]), "OK") })));
};
const { putReady, takeReady } = await import("../lib/hub/ready.ts");

test("what one server made, the next one hands out: the text and when it was made, small, for two days", async () => {
  const body = JSON.stringify({ rows: Array.from({ length: 400 }, (_, i) => ({ n: i, name: "Lium" })) });
  await putReady([{ name: "desk:whales", at: 1_798_000_000_000, body }]);
  const [set] = asked;
  assert.deepEqual([set[0], set[1], set[3], set[4]], ["SET", "smart:local:ready:desk:whales", "EX", 172_800]);
  assert.ok(set[2].length < body.length / 4, "packed");
  assert.deepEqual(await takeReady(["desk:whales", "desk:terminal"]), [{ at: 1_798_000_000_000, body }, null]);
  assert.deepEqual(asked.slice(1), [["MGET", "smart:local:ready:desk:whales", "smart:local:ready:desk:terminal"]], "one command for both: the store counts each");
});

test("without the store a page is slower, never wrong: nothing is thrown", async () => {
  down = true;
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.deepEqual(await takeReady(["desk:whales"]), [null]);
    await putReady([{ name: "x", at: 1, body: "{}" }]);
  } finally {
    down = false;
    console.warn = warn;
  }
  assert.deepEqual(await takeReady([]), []);
});

test("an old answer is handed out and a new one made after it, never while somebody waits", () => {
  const desk = read("lib/hub/sources-desk.ts");
  assert.match(desk, /if \(!last\) return again\(page, true\);\n {2}if \(old\(last\)\) after\(\(\) => again\(page\)\);\n {2}return last;/);
  const facts = read("lib/hub/sources-subnet-facts.ts");
  assert.match(facts, /const \[ready\] = await takeReady\(\[readyFacts\(netuid\)\]\);/);
  // the pages a member opens ask for the last reading first
  assert.match(read("app/(swarm)/swarm/m/[pass]/subnets/[slug]/page.tsx"), /quickly\(/);
  // and the list of them all has no numbers of its own to wait for: they are the desk's (sources-desk.ts)
  for (const f of ["page.tsx", "scores/page.tsx"]) assert.doesNotMatch(read(`app/(swarm)/swarm/m/[pass]/subnets/${f}`), /await get|from "@\/lib\/hub\/sources/, f);
});

test("the live tape starts from the server's read: no block's events are asked for by the browser", () => {
  const store = read("app/(swarm)/swarm/whales/_components/tapeStore.ts");
  assert.match(store, /\/swarm\/api\/hub\/tape/);
  assert.doesNotMatch(store, /state_getStorage/);
  // the prices come over the same line, for the block just heard; the events only where trades are shown
  assert.match(store, /send\("state_call", \[PRICES_CALL, "0x", set\.block\]\)/);
  assert.match(store, /events = listeners\.size > 0;\n {2}send\("state_subscribeStorage", \[events \? \[KEY\.number, KEY\.now, EVENTS_KEY\] : \[KEY\.number, KEY\.now\]\]\);/);
  // a line that has gone quiet is opened again, at the other node until a block comes, and so is one that was lost with the network
  assert.match(store, /quiet = setTimeout\(again, QUIET_MS\);/);
  assert.match(store, /if \(!\(block > 0\)\) return;\n {4}tries = 0;/);
  assert.match(store, /addEventListener\("online", onOnline\);/);
  assert.match(read("app/(swarm)/swarm/terminal/_components/Terminal.tsx"), /useEffect\(\(\) => followBlocks\(\), \[\]\);/);
  const route = read("app/(swarm)/swarm/api/hub/tape/route.ts");
  assert.match(route, /if \(!isMember\(request\)\) return Response\.json\(\{ error: "members only" \}, \{ status: 403, headers: HEAD \}\);\n {2}try/);
  assert.match(route, /"Cache-Control": "private, no-store", "X-Robots-Tag": "noindex"/);
  const source = read("lib/hub/sources-tape.ts");
  assert.match(source, /export const TAPE_BACK = 30;/);
  assert.match(source, /const FRESH_MS = 6_000;/);
  // each block's own time comes with its events
  assert.match(source, /\["state_queryStorageAt", \[\[EVENTS_KEY, KEY\.now\], h\]\]/);
});

test("the tape's first trades carry their blocks' own times, so an older one never reads younger than a newer one", async () => {
  const { timeIn } = await import("../lib/hub/tape.ts");
  const T = 1_798_519_656_000;
  // block 97 was missed by a slot (24 s), block 98's time and block 96's were not read
  const got = { block: 100, at: T, times: [T, T - 12_000, null, T - 48_000, null], trades: [] };
  assert.deepEqual([100, 99, 98, 97, 96].map((b) => (T - timeIn(got, b)) / 1_000), [0, 12, 24, 48, 60]);
  // none read: from the moment we asked
  assert.equal(timeIn({ ...got, times: [] }, 97), T - 36_000);
});

test("the clock makes every answer of new readings, whatever a visit made of the old ones a moment before, and Discord saying no stops nothing", () => {
  const desk = read("lib/hub/sources-desk.ts");
  assert.match(desk, /const all = Date\.now\(\) - ticked >= FRESH_MS;\n {2}ticked = Date\.now\(\);/);
  assert.match(desk, /\(all \|\| old\(have\[i\]\) \? again\(p\) : null\)/);
  assert.match(desk, /alerts: alerts\.status === "fulfilled" \? alerts\.value : "failed"/);
  assert.doesNotMatch(desk, /throw alerts/);
});

test("what a page asks for by the clock is asked for at once when somebody comes back to it", async () => {
  const { whileSeen } = await import("../app/(swarm)/swarm/_member/whileSeen.ts");
  const was = globalThis.document;
  const on = new Set();
  globalThis.document = { visibilityState: "visible", addEventListener: (_, f) => on.add(f), removeEventListener: (_, f) => on.delete(f) };
  const line = new Set();
  const kept = { addEventListener: globalThis.addEventListener, removeEventListener: globalThis.removeEventListener };
  Object.assign(globalThis, { addEventListener: (k, f) => k === "online" && line.add(f), removeEventListener: (_, f) => line.delete(f) });
  try {
    let asked = 0;
    const stop = whileSeen(() => asked++, 60_000);
    assert.equal(asked, 1);
    document.visibilityState = "hidden";
    for (const f of on) f();
    assert.equal(asked, 1, "nothing is asked for a page nobody sees");
    document.visibilityState = "visible";
    for (const f of on) f();
    assert.equal(asked, 2);
    // and as soon as a phone has its signal again
    for (const f of line) f();
    assert.equal(asked, 3);
    stop();
    assert.equal(on.size + line.size, 0);
  } finally {
    globalThis.document = was;
    Object.assign(globalThis, kept);
  }
  // the charts, their minutes, a subnet's ten and a coin's candles
  for (const f of ["terminal/_components/live.ts", "terminal/_components/fine.ts", "whales/_components/SubnetCard.tsx", "crypto/_components/CoinCard.tsx"]) {
    const src = read(`app/(swarm)/swarm/${f}`);
    assert.match(src, /whileSeen\(/, f);
    assert.doesNotMatch(src, /setInterval\(/, f);
  }
  // the trades missed while away are asked for again when that failed
  assert.match(read("app/(swarm)/swarm/whales/_components/tapeStore.ts"), /if \(!came && ws && listeners\.size\) later = setTimeout/);
});

test("a page asks for its numbers before its code has loaded, once, and again soon when it was handed old ones", () => {
  const W = "app/(swarm)/swarm/";
  // a script of its own words only: the page's name is one of four, what the browser kept is held to three shapes
  assert.match(read(`${W}_member/DeskFirst.tsx`), /page: DeskPage;[\s\S]*__html: firstScript\(page, next\)/);
  assert.match(read(`${W}_member/useDesk.ts`), /const res = await askFor\(deskUrl\(page\),/);
  // the Terminal's is in its own page, not in the layout it shares with Analytics, which does not need it
  assert.match(read(`${W}m/[pass]/(desk)/terminal/page.tsx`), /<DeskFirst page="terminal" next \/>/);
  assert.doesNotMatch(read(`${W}terminal/_views/DeskView.tsx`), /<DeskFirst/);
  assert.match(read(`${W}subnets/_views/SubnetsView.tsx`), /<DeskFirst page="subnets" \/>\s*<GammaBarTop/);
  assert.match(read(`${W}whales/_views/Whales.tsx`), /<DeskFirst page="whales" \/>\s*<GammaBarTop/);
  assert.match(read(`${W}trending/_views/Trending.tsx`), /<DeskFirst page="trending" \/>\s*<GammaBarTop/);
  assert.match(read(`${W}portfolio/_views/PortfolioView.tsx`), /<DeskFirst page="terminal" \/>\s*<GammaBarTop/);
  assert.match(read(`${W}crypto/_views/Crypto.tsx`), /<DeskFirst page="crypto" \/>\s*<GammaBarTop/);
  // never from the pages everyone can open
  for (const f of ["terminal/page.tsx", "whales/page.tsx", "trending/page.tsx", "portfolio/page.tsx", "crypto/page.tsx", "_member/MembersPage.tsx"]) assert.ok(!/DeskFirst|hub\/desk/.test(read(W + f)), f);
  // an old answer (X-Made): twice in a row at most, then every ten minutes as before
  const desk = read(`${W}_member/useDesk.ts`);
  assert.match(desk, /soon = old \? soon - 1 : 2;\s*due = Date\.now\(\) \+ \(old && soon >= 0 \? SOON_MS : EVERY_MS\);/);
  // a chart's room is kept while its prices are read, so nothing under it moves
  assert.match(read(`${W}terminal/_components/Tiles.tsx`), /<p className="tm-note tm-soon">Reading the prices<\/p>/);
  assert.match(read(`${W}terminal/_components/terminal.css`), /\.tm-soon \{ min-height: 582px; \}[\s\S]*\.tmv \{ --plot: clamp\(200px, [^;]+, 480px\); \}[\s\S]*\.tm-soon \{ min-height: calc\(108px \+ var\(--plot\)\); \}[^@]*\.tm-body \.cc-box \{ grid-template: "plot y" calc\(var\(--plot\) - var\(--key, 0px\)\) /);
});

test("the Terminal's first script asks at once for what its open screen reads, and for nothing else; each answer is taken once", async () => {
  const D = await import("../lib/hub/deskAsk.ts");
  const run = (page, next, kept) => {
    const asked = [];
    const window = {};
    new Function("window", "localStorage", "fetch", D.firstScript(page, next))(window, { getItem: () => kept }, (u) => (asked.push(u), Promise.resolve({ u, headers: new Headers() })));
    return { asked, window };
  };
  assert.deepEqual(run("whales", false, null).asked, ["/swarm/api/hub/desk/whales"]);
  assert.deepEqual(run("terminal", true, null).asked, ["desk/terminal", "chart/64", "desk/trending", "trades/64?known", "whales/64", "news", "signals"].map((p) => `/swarm/api/hub/${p}`));
  assert.deepEqual(run("terminal", true, JSON.stringify(["/swarm/api/hub/chart/8", "https://x.test/", "/swarm/api/hub/chart/8/../../out", "//x"])).asked, ["/swarm/api/hub/desk/terminal", "/swarm/api/hub/chart/8"]);
  assert.deepEqual(run("terminal", true, "{broken").asked, ["/swarm/api/hub/desk/terminal"]);
  const { window } = run("terminal", true, null);
  globalThis.window = window;
  const was = globalThis.fetch;
  globalThis.fetch = async (u) => ({ u: `new ${u}`, headers: new Headers() });
  try {
    assert.equal((await D.ask(D.chartUrl(64))).u, "/swarm/api/hub/chart/64");
    assert.equal((await D.ask(D.chartUrl(64))).u, "new /swarm/api/hub/chart/64");
  } finally {
    globalThis.fetch = was;
    delete globalThis.window;
  }
});

test("a kept answer: this version's, under half an hour old, or none", async () => {
  const D = await import("../lib/hub/deskAsk.ts");
  const text = D.writeKept('{"a":1}', 1_000);
  assert.equal(D.readKept(text, 2_000), '{"a":1}');
  assert.equal(D.readKept(text, 1_000 + D.KEPT_MS), null);
  assert.equal(D.readKept(text, 999), null);
  assert.equal(D.readKept(text.replace(/^\d+/, "3"), 2_000), null);
  assert.equal(D.readKept(null, 0), null);
});

test("a members' page waits in its own shape: its real tabs and rows, one line for a screen reader, nothing to press", async () => {
  const W = "app/(swarm)/swarm/";
  const wait = read(`${W}_member/Waiting.tsx`);
  assert.match(wait, /<div className="wt" data-hush=\{hush \|\| undefined\} inert>\{children\}<\/div>/);
  assert.match(wait, /role="status" className=\{failed \? "wt-say" : "sr-only"\}/);
  assert.doesNotMatch(wait, /use client|useEffect|useState/);
  for (const [f, own] of [["trending/_components/TrendDesk.tsx", "options={SIDES}"], ["whales/_components/WhalesDesk.tsx", "options={SHOWS}"], ["subnets/_components/NetDesk.tsx", "options={VIEWS}"], ["crypto/_components/CoinDesk.tsx", "options={SORTS}"], ["portfolio/_components/Portfolio.tsx", "options={BAG_RANGES}"]]) {
    const s = read(`${W}${f}`);
    assert.match(s, /<Waiting failed=\{failed\}/, f);
    assert.ok(s.slice(s.indexOf("function Waits(")).includes(own), f);
  }
  const { firstScript } = await import("../lib/hub/deskAsk.ts");
  const run = (kept, page = "terminal") => { const el = { dataset: {} }; new Function("window", "fetch", "localStorage", "document", firstScript(page))({}, async () => 0, { getItem: (k) => kept[k] ?? null }, { documentElement: el }); return "bags" in el.dataset; };
  assert.equal(run({}), false);
  assert.equal(run({ "swarm-bags": "[]", "swarm-bags-own": "[]" }), false);
  assert.equal(run({ "swarm-bags": '["5x"]' }), true);
  assert.equal(run({ "swarm-bags-own": '[{"n":1}]' }), true);
  assert.equal(run({ "swarm-bags": '["5x"]' }, "whales"), false);
});
