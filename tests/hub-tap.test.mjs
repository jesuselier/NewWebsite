// A tap on a subnet (Jesus, Dec 30, 2026: "biggest subnets when i go to click on a subnet it takes forever to actually
// load the subnet page"): the page is made of what is kept, whatever has to be read is read once it is on its way, and
// the tap is answered on the page it was made on.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { register } from "node:module";
import { packPrice, packVol, sinceAfter, unpackPrice, unpackVol, withKnown } from "../lib/hub/subnetCandles.ts";

register("./hub-node-hooks.mjs", import.meta.url);
const { afterwards, cached, gaveOld, hurried, inHurry, patiently, within } = await import("../lib/hub/cached.ts");
const { entryKey } = await import("./hub-node-stubs.mjs");
const stub = globalThis.__hubStub;
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const W = "app/(swarm)/swarm/";
/** What after() keeps runs once the answer has gone out. */
const sent = () => Promise.all(stub.afters.splice(0).map((run) => run()));

/** A cached reading and how often it was read; `kept`: what the Data Cache has, past its time. */
function reading(key, revalidate, kept) {
  const of = { reads: 0 };
  of.ask = cached(async () => ((of.reads += 1), { data: `new ${of.reads}`, asOf: Date.now() }), [key], { revalidate });
  if (kept) {
    stub.store.set(entryKey([key], []), kept);
    stub.old.add(entryKey([key], []));
  }
  return of;
}

test("a page somebody waits for gets the last reading at once; it is read again when the page is on its way, once", async () => {
  const of = reading("tap-1", 600, { data: "kept", asOf: Date.now() - 20 * 60_000 });
  const pages = await Promise.all([1, 2, 3].map(() => inHurry(of.ask)));
  assert.deepEqual(pages.map((p) => [p.got.data, p.old]), [["kept", false], ["kept", false], ["kept", false]]);
  assert.equal(of.reads, 0, "nothing was read while they waited");
  assert.equal(stub.afters.length, 1, "three pages in a row are one reading");
  await sent();
  assert.equal(of.reads, 1);
  assert.equal((await inHurry(of.ask)).got.data, "new 1");
});

test("nobody waiting, the page is made of new readings, as before; and with nothing kept there is only the new one", async () => {
  const of = reading("tap-2", 600, { data: "kept", asOf: 0 });
  assert.equal((await of.ask()).data, "new 1");
  const none = reading("tap-3", 600);
  assert.equal((await inHurry(none.ask)).got.data, "new 1");
  stub.afters.length = 0;
});

test("made of prices over twenty-five minutes old, an answer says so", async () => {
  const at = (min) => ({ data: "kept", asOf: Date.now() - min * 60_000 });
  assert.equal((await inHurry(reading("tap-4", 600, at(26)).ask)).old, true);
  // what is read once an hour or once a day may be that old
  assert.equal((await inHurry(reading("tap-5", 3600, at(26)).ask)).old, false);
  assert.equal((await inHurry(async () => gaveOld())).old, true);
  // said for one answer, never for the next
  assert.equal((await inHurry(async () => 1)).old, false);
  stub.afters.length = 0;
});

test("nobody waiting, an answer in a route is made of the new readings, not of the ones Next hands out before them", async () => {
  // Next, asked by a route for an entry past its time: the one it has, and a new one read beside that
  const next = globalThis.__hubStub;
  const of = reading("tap-6", 600, { data: "kept", asOf: 0 });
  next.route = true;
  try {
    assert.equal((await of.ask()).data, "kept", "what Next does by itself");
    next.old.add(entryKey(["tap-6"], []));
    assert.equal((await patiently(of.ask)).data, "new 2");
    // a second reader of the same round gets the same one
    assert.equal((await patiently(of.ask)).data, "new 2");
    assert.equal(of.reads, 2);
    // a reading that fails leaves the one before it
    const down = cached(async () => Promise.reject(new Error("no node")), ["tap-7"], { revalidate: 600 });
    next.store.set(entryKey(["tap-7"], []), { data: "kept" });
    next.old.add(entryKey(["tap-7"], []));
    assert.equal((await patiently(down)).data, "kept");
  } finally {
    next.route = false;
  }
  const desk = read("lib/hub/sources-desk.ts");
  assert.match(desk, /const run = \(asked \? make\(page\) : patiently\(\(\) => make\(page\)\)\)/);
  assert.match(desk, /patiently\(whalesNow\)/);
});

test("what is done afterwards takes its time, and what fails there breaks nothing", async () => {
  const warn = console.warn;
  const said = [];
  console.warn = (x) => said.push(x);
  let rushed = null;
  try {
    await inHurry(async () => {
      assert.equal(hurried(), true);
      afterwards("a", async () => void (rushed = hurried()));
      afterwards("b", async () => {
        throw new Error("no node");
      });
    });
    await sent();
  } finally {
    console.warn = warn;
  }
  assert.equal(rushed, false);
  assert.deepEqual(said, ["[hub] b: no node"]);
  assert.equal(await within(5, new Promise(() => {}), "late"), "late");
  assert.equal(await within(1_000, Promise.resolve("here"), "late"), "here");
});

test("the candles' ten minutes: the first page of a new one takes the last ones gathered, never the fifteen seconds", () => {
  const src = read("lib/hub/sources-candles.ts");
  assert.match(src, /const last = hurried\(\) \? await lastSince\(slot\) : null;\n {2}if \(!last\) return gatherNow\(head, slot\);\n {2}afterwards\(`candles \$\{slot\}`, \(\) => gatherNow\(head, slot\)\);\n {2}return last;/);
  // whoever gathers keeps them for the servers that come after
  assert.match(src, /since\.t\.length \? putReady\(\[\{ name: LAST, at: Date\.now\(\), body: JSON\.stringify\(since\) \}\]\)/);
});

test("kept candles fit a newer seed: what it holds is cut off, and the first rise after it is not known", () => {
  const since = { t: [10, 20, 30], p: { 64: packPrice(1) + packPrice(2) + packPrice(3) }, v: { 64: packVol(5) + packVol(6) + packVol(7) } };
  assert.equal(sinceAfter(since, 9), since);
  const cut = sinceAfter(since, 10);
  assert.deepEqual(cut.t, [20, 30]);
  assert.deepEqual([0, 1].map((i) => Math.round(unpackPrice(cut.p[64], i))), [2, 3]);
  assert.equal(unpackVol(cut.v[64], 0), null);
  assert.equal(Math.round(unpackVol(cut.v[64], 1)), 7);
  assert.deepEqual(sinceAfter(since, 30), { t: [], p: { 64: "" }, v: { 64: "" } });
});

test("a server that just started never puts less in the kept candles than was there", () => {
  const [H, M] = [3_600_000, 60_000];
  const now = 100 * H;
  const make = (rows) => ({ t: rows.map((r) => r[0]), p: { 8: rows.map((r) => packPrice(r[1])).join("") }, v: { 8: rows.map((r) => packVol(r[2] ?? null)).join("") } });
  // what was known: every hour, and every ten minutes of the last day between them
  const was = make([...Array.from({ length: 60 }, (_, i) => [(39 + i) * H, 2, 10]), [98 * H + 10 * M, 3], [98 * H + 20 * M, 3]].sort((a, b) => a[0] - b[0]));
  // what it has read itself so far: an old hour, and two new ones; the counter rose by 590 in the 59 hours between, 10 of it since
  const fresh = make([[39 * H, 2, 10], [98 * H, 2, 590], [99 * H, 4, 7]]);
  const got = withKnown(fresh, was, now);
  assert.deepEqual(got.t, was.t.concat(99 * H));
  assert.equal(got.p[8].length, 3 * got.t.length);
  assert.equal(got.v[8].length, 2 * got.t.length);
  // all that was traded is still counted once
  const sum = (x) => x.t.reduce((a, _, i) => a + (unpackVol(x.v[8], i) ?? 0), 0);
  assert.ok(Math.abs(sum(got) / sum(fresh) - 1) < 0.02, `${sum(got)} for ${sum(fresh)}`);
  // nothing missing: nothing changes, and yesterday's ten minutes do not pile up behind the hours
  assert.equal(withKnown(got, was, now), got);
  const hours = make(Array.from({ length: 60 }, (_, i) => [(39 + i) * H, 2, 10]));
  assert.equal(withKnown(hours, make([[50 * H + 10 * M, 9], [50 * H + 30 * M, 9]]), now), hours);
  // a subnet the new readings do not know yet keeps its own
  assert.equal(Math.round(unpackPrice(withKnown({ t: [99 * H], p: {}, v: {} }, was, now).p[8], 0)), 2);
  const candles = read("lib/hub/sources-candles.ts");
  assert.match(candles, /const since = was \? withKnown\(read, was, Date\.now\(\)\) : read;/);
  // what was known did not come: that is not "nothing was", so nothing is put in its place (Dec 31, 2026)
  assert.match(candles, /known\(\)\.catch\(\(\) => undefined\)/);
  assert.match(candles, /if \(was === undefined\) \{\n {8}stash = \{ slot, since, short: true \};\n {8}return since;\n {6}\}\n {6}stash = \{ slot, since \};/);
  assert.match(candles, /if \(stash && !stash\.short\) return stash\.since;\n {2}const \[kept\] = await sureReady\(\[LAST\]\);/);
});

test("a subnet nobody has opened: the page does not wait for the chain, says so, and asks again soon", () => {
  const facts = read("lib/hub/sources-subnet-facts.ts");
  assert.match(facts, /const FACTS_WAIT_MS = 400;/);
  assert.match(facts, /if \(whole \|\| !hurried\(\)\) return now;\n {2}after\(\(\) => now\);\n {2}const got = await within\(FACTS_WAIT_MS, now, undefined\);/);
  const pages = read("lib/hub/sources-subnet-pages.ts");
  // whale watch's window is nothing but them: it waits
  assert.match(pages, /getSubnetFacts\(netuid, got\.holders, true\);\n {2}if \(!raw\?\.top\) return null;/);
  assert.match(pages, /within\(NEWS_WAIT_MS, getNetNews\(netuid\)\.catch\(\(\) => null\), null\)/);
  assert.match(pages, /late: raw === undefined/);
  // no box is left behind when the chain never answers
  assert.match(read(`${W}subnets/_components/Wallets.tsx`), /return late && wait \? \(/);
  // the copy of old readings is kept for five seconds, and a member's page asks for the next one
  assert.match(read("lib/hub/cached.ts"), /\["hub-moment-v1"\], \{ revalidate: 5 \}/);
  assert.match(read(`${W}m/[pass]/subnets/[slug]/page.tsx`), /soon=\{await forNow\(\)\}/);
  assert.match(read(`${W}_member/KeepFresh.tsx`), /const wait = soon \|\| [^\n]*SOON_S\.map/);
  // the page anyone may read is made the same way
  const free = read(`${W}subnets/[slug]/page.tsx`);
  assert.match(free, /quickly\(`free \$\{slug\}`\);/);
  assert.match(free, /\n {2}await forNow\(\);\n/);
  assert.doesNotMatch(free, /soon=/);
  // the terminal's chart, made of old candles, is not kept for ten minutes
  assert.match(read(`${W}api/hub/chart/[n]/route.ts`), /json\(200, chart, old \? 30 : 300\)/);
});

test("a tap on a subnet is answered at once, from every list", () => {
  const src = read(`${W}subnets/_components/Opening.tsx`);
  // on every Swarm page
  assert.match(read("app/(swarm)/layout.tsx"), /\{children\}\s*(?:\{\/\*[^\n]*\*\/\}\s*)?<Opening \/>/);
  const page = new RegExp(/const PAGE = \/(.+)\/;/.exec(src)[1]);
  const n = (p) => page.exec(p)?.[1] ?? null;
  assert.deepEqual(["/subnets/64-chutes", "/swarm/subnets/4-targon", "/subnets/7-vs-code"].map(n), ["64", "4", "7"]);
  for (const p of ["/subnets", "/subnets/scores", "/subnets/64-vs-51", "/subnets/64-chutes/x", "/hub/subnets/64-chutes", "/subnets/0-x"]) assert.equal(n(p), null, p);
  // a new tab, and a tap the page answers itself, are not its business
  assert.match(src, /e\.defaultPrevented \|\| e\.button \|\| e\.metaKey \|\| e\.ctrlKey \|\| e\.shiftKey \|\| e\.altKey \|\| \(a\.target && a\.target !== "_self"\)/);
  // a subnet's page is loaded as every page is: only the member's own pages change without it (below)
  assert.doesNotMatch(src, /location\.(?:href|assign)\s*[=(][^=]/);
  assert.equal(src.match(/preventDefault\(\)/g).length, 2, "the open tab, and a page that changes inside");
  // gone when the page is left, and when the new one never comes
  assert.match(src, /addEventListener\("pagehide", close\);/);
  assert.match(src, /setTimeout\(close, LONGEST_MS\)/);
  // the bars at the top and the bottom stay; over an open window (the search) it covers everything
  assert.match(src, /const over = !!document\.querySelector\("dialog\[open\]"\);/);
  assert.match(src, /const bar = over \|\| side \? 0 :/);
  assert.match(src, /const side = document\.documentElement\.dataset\.in !== undefined && matchMedia\("\(min-width: 1024px\)"\)\.matches;/);
  assert.match(read(`${W}subnets/_components/opening.css`), /\.op\[data-over\] \{ bottom: 0; \}/);
  // the logo and the name are the tapped row's
  assert.match(read(`${W}subnets/_components/Logo.tsx`), /className="sn-logo" data-n=\{netuid\} data-name=\{name\}/);
});

test("a tab is the open one as soon as it is tapped, and its page is asked for a little sooner", () => {
  const src = read(`${W}subnets/_components/Opening.tsx`);
  const tabs = /const TABS = "(.+)";/.exec(src)[1].split(", ");
  // every row of tabs there is, and only those: a page asked for early is a request
  const files = { ".pt": "hub/_components/PageTabs.tsx", ".sn-tabs": "_member/MemberTabs.tsx", ".tb": "_member/TabBar.tsx", ".mem-nav": "_member/MemberNav.tsx" };
  assert.deepEqual(tabs, Object.keys(files));
  for (const [c, f] of Object.entries(files)) assert.match(read(W + f), new RegExp(`<nav[^>]*className=(?:"|\\{\`)(?:[\\w-]+ )*${c.slice(1)}(?![\\w-])`), c);
  const rules = new Function(`return ${/const TABS_SOONER = (\{.+\});/.exec(src)[1]}`)();
  const [mouse, touch] = [rules.mouse, rules.touch].map((r) => JSON.parse(r).prefetch);
  assert.deepEqual(mouse, [{ where: { selector_matches: ":is(.pt, .sn-tabs, .mem-nav) a" }, eagerness: "moderate" }]);
  assert.deepEqual(touch, [{ where: { selector_matches: ".tb a" }, eagerness: "conservative" }]);
  // never opened ahead of the tap: that would run the page, its counting and its questions to our server too
  assert.doesNotMatch(src, /prerender/);
  // the old tab is the open one again when the page is left (the back button) or the new one never comes
  assert.match(src, /const close = \(\) => \{\n\s*clearTimeout\(timer\);\n\s*untap\(\);/);
});

test("between a member's own pages nothing is loaded anew (Jesus, Dec 31, 2026: \"more clicky on mobile\")", () => {
  const src = read(`${W}subnets/_components/Opening.tsx`);
  const mine = new RegExp(/const MINE = \/(.+)\/;/.exec(src)[1]);
  for (const p of ["/portfolio", "/subnets", "/trending", "/whales", "/terminal", "/hub", "/crypto", "/affiliate", "/swarm/terminal"]) assert.ok(mine.test(p), p);
  // a subnet's page is loaded (Back in a list stands where one was), and so is every page anyone may read
  for (const p of ["/subnets/64-chutes", "/subnets/scores", "/burns", "/gamma", "/venice", "/tierlist", "/bittensor", "/", "/welcome", "/swarm/api/member/out"]) assert.ok(!mine.test(p), p);
  // members only, and never a link to a place on a page
  assert.match(src, /dataset\.in !== undefined && \(MINE\.test\(from\) \|\| PAGE\.test\(from\)\) && MINE\.test\(to\.pathname\) && !to\.hash/);
  // a tab opens where its page was left, any other link at the top
  assert.match(src, /startTransition\(\(\) => router\.push\(to\.pathname, \{ scroll: !nav \}\)\)/);
  // asked for as the finger lands; a visitor's tabs keep the browser's own way
  assert.match(src, /addEventListener\("pointerover", near\)/);
  assert.match(src, /const tabs = document\.documentElement\.dataset\.in === undefined;/);
  // the tab stays lit until the page is there, not after
  assert.match(src, /useEffect\(\(\) => \{\n\s*at\.current = path;\n\s*landed\.current\(\);\n\s*\}, \[path\]\);/);
  // the browser's own Back keeps the place of the page it leaves, which is the one still drawn
  assert.match(src, /if \(at\.current !== location\.pathname && !document\.querySelector\("\.tmv"\)\) leave\(at\.current\);/);
  // the Terminal's first script runs in a page that was not loaded too, once, before anything is drawn
  const desk = read(`${W}terminal/_views/DeskView.tsx`);
  const js = /dangerouslySetInnerHTML=\{\{ __html: (`[^`]+`) \}\}/.exec(desk)[1];
  assert.ok(desk.includes(`<DeskStart js={${js}} />`), "the same script");
  const start = read(`${W}terminal/_components/DeskStart.tsx`);
  assert.match(start, /useLayoutEffect\(\(\) => \{\n\s*if \(document\.documentElement\.dataset\.panel\) return;/);
});

test("a tab opens where it was left, for ten minutes", async () => {
  const seen = [];
  const doc = { tall: 5000 };
  const heard = new Map();
  Object.assign(globalThis, {
    scrollY: 0,
    scrollTo: ({ top, behavior }) => { seen.push(behavior); globalThis.scrollY = Math.min(top, doc.tall); },
    document: { body: {} },
    addEventListener: (k, f) => heard.set(k, f),
    removeEventListener: (k) => heard.delete(k),
    ResizeObserver: class { constructor(f) { doc.grew = f; } observe() {} disconnect() { doc.grew = null; } },
  });
  const { leave, forget, placeOf, toPlace } = await import(`../${W}_member/place.ts`);
  scrollY = 1200; leave("/subnets"); scrollY = 40; leave("tile a 47");
  assert.deepEqual([placeOf("/subnets"), placeOf("tile a 47"), placeOf("/whales")], [1200, 40, 0]);
  forget("tile a 47"); assert.equal(placeOf("tile a 47"), 0);
  const now = Date.now; Date.now = () => now() + 600_001;
  assert.equal(placeOf("/subnets"), 0, "what is new is at the top"); Date.now = now;
  // a list that is still being drawn: as far as it goes, then on as it grows
  doc.tall = 300; toPlace(1200); assert.equal(scrollY, 300);
  doc.tall = 2000; doc.grew(); assert.equal(scrollY, 1200); assert.equal(doc.grew, null);
  // whoever scrolls meanwhile is not pulled back
  doc.tall = 300; toPlace(1200); heard.get("pointerdown")(); assert.equal(doc.grew, null); assert.equal(heard.size, 0);
  assert.ok(seen.every((b) => b === "instant"));
  const src = read(`${W}subnets/_components/Opening.tsx`);
  assert.match(src, /\(location\.hash \? forget : leave\)\(location\.pathname\);/);
  assert.match(src, /if \(going\.current !== path\) return;\n\s*going\.current = "";\n\s*toPlace\(placeOf\(path\)\);/);
  // a subnet tapped on another page opens the chart, not the tile that was open last
  assert.match(read(`${W}terminal/_components/store.ts`), /dropBack\(OPEN_TILE\);\s*return true;/);
});

test("a sideways swipe goes to the next tab, and leaves alone what moves sideways itself", () => {
  const src = read(`${W}_member/useSwipe.ts`);
  // the phone's own swipe back, charts, wide rows and fields
  assert.match(src, /e\.clientX < EDGE \|\| e\.clientX > innerWidth - EDGE\) return;/);
  // and under a tab that is short, while it is read, the empty page turns it too
  assert.match(src, /el\.contains\(spot\) \? taken\(spot, el\) : !spot\.contains\(el\) \|\| e\.clientY < el\.getBoundingClientRect\(\)\.bottom/);
  assert.match(src, /css\.touchAction !== "auto" && css\.touchAction !== "manipulation"/);
  assert.match(src, /e\.pointerType !== "touch"/);
  assert.match(src, /prefers-reduced-motion: reduce/);
  // what slides out at the side must not make the page wider: a phone would zoom out
  assert.match(read("app/(swarm)/swarm.css"), /html \{ overflow-x: clip;/);
  // every page with a row of tabs over one list has it
  for (const f of ["terminal/_components/Terminal.tsx", "trending/_components/TrendBoard.tsx", "whales/_components/WhaleWatch.tsx", "subnets/_components/NetTable.tsx"]) assert.match(read(W + f), /useSwipe<HTML\w+>\(/, f);
  // on a phone the subnets' filters stay under the bar, and another list starts at its top
  assert.match(read(`${W}subnets/_components/nets.css`), /\.nb-tools \{ display: contents; \} \.nb-tools \.gl-chips \{ position: sticky; top: var\(--ga-h\);/);
  // and every chart says itself which way it is dragged
  const all = readdirSync(new URL(`../${W}`, import.meta.url), { recursive: true }).filter((f) => f.endsWith(".css")).map((f) => read(W + f)).join("\n");
  for (const c of ["cc-plot", "pf-plot"]) assert.match(all, new RegExp(`\\.${c}[^{}]*\\{[^}]*touch-action: (?:pan-y|none)`), c);
});

test("the open tab, tapped again, goes to the top", () => {
  const src = read(`${W}subnets/_components/Opening.tsx`);
  assert.match(src, /if \(here && !to\.hash && a\.closest\("\.tb"\)\) \{/);
  assert.match(src, /prefers-reduced-motion: reduce/);
});

test("under a finger everything that can be tapped answers", () => {
  const css = read("app/(swarm)/press.css");
  assert.match(read("app/(swarm)/layout.tsx"), /import "\.\/press\.css";/);
  assert.match(css, /@media \(pointer: coarse\) \{[^@]*\.swarm :is\(a, button, summary\):active:not\(:disabled\) \{ opacity: \.55; \}/);
  // what moves, moves only for those who let it
  for (const part of css.split("@media").slice(1)) if (/scale|animation/.test(part)) assert.match(part, /^ \(pointer: coarse\) and \(prefers-reduced-motion: no-preference\)/);
  // the site beside the hub
  assert.match(read("app/(funnel)/funnel.css"), /@media \(pointer: coarse\) \{ [^\n]*:active \{ opacity/);
});

test("a subnet page is only ever asked for by a tap: no list in view and no scrolling finger costs a page", () => {
  const src = read(`${W}subnets/_components/Opening.tsx`);
  const rules = new Function(`return ${/const ASK_SOONER = JSON\.stringify\((\{.+\})\);/.exec(src)[1]}`)();
  assert.deepEqual(rules.prefetch.map((r) => r.eagerness), ["conservative"]);
  // a mouse only: a finger that scrolls a list presses too
  assert.match(src, /const mouse = matchMedia\("\(hover: hover\) and \(pointer: fine\)"\)\.matches;/);
  assert.match(src, /const all = \[mouse && add\(ASK_SOONER\), tabs && add\(mouse \? TABS_SOONER\.mouse : TABS_SOONER\.touch\)\]/);
  // whoever leaves for a subnet without a link says it first
  const all = readdirSync(new URL(`../${W}`, import.meta.url), { recursive: true }).filter((f) => f.endsWith(".tsx"));
  const leaves = all.filter((f) => /location\.href = (?!=)/.test(read(W + f)));
  assert.deepEqual(leaves.filter((f) => /subnets/.test(f)), ["subnets/_components/CandleField.tsx"]);
  assert.match(read(`${W}subnets/_components/CandleField.tsx`), /dispatchEvent\(new CustomEvent\(OPENING, \{ detail: \[href, list\[i\]\.it\.name\] \}\)\);\s*location\.href = href;/);
});

test("without a signal a tap leaves the page where it is, and it goes on by itself when the signal is back", () => {
  assert.match(read("app/(swarm)/layout.tsx"), /<Opening \/>\s*<NoLine \/>/);
  const src = read(`${W}_member/NoLine.tsx`);
  // the server and a page with a signal say nothing; a browser that says it has none is asked to prove it
  assert.match(src, /useSyncExternalStore\(onLine, hasLine, \(\) => true\)/);
  assert.match(read(`${W}_member/line.ts`), /navigator\.onLine \? say\(true\) : tryLine\(\)/);
  assert.match(src, /return on \? null : <p className="no-line" role="status">No connection<\/p>;/);
  // after the page's own rows and buttons: what they do on the page they still do, and only what would leave it is held
  assert.match(src, /addEventListener\("click", hold\)/);
  assert.match(src, /if \(!a \|\| e\.defaultPrevented \|\|/);
  assert.match(read(`${W}subnets/_components/Opening.tsx`), /if \(!a \|\| !hasLine\(\) \|\| e\.defaultPrevented/);
  assert.match(read(`${W}terminal/_components/DeskSwitch.tsx`), /if \(!hasLine\(\)\) return e\.preventDefault\(\);/);
  assert.match(read(`${W}subnets/_components/CandleField.tsx`), /const i = show\(e\.clientX\);\s*if \([^\n]* \|\| !hasLine\(\)\) return;/, "a candle still says what it is");
  for (const f of ["hub/_components/livePoll.ts", "hub/_components/HubClient.tsx", "_member/KeepFresh.tsx"]) assert.doesNotMatch(read(`${W}${f}`), /navigator\.onLine/, `${f}: a browser can be wrong about it`);
  assert.match(src, /void tryLine\(\)\.then\(\(got\) => got && location\.assign\(a\.href\)\);/);
  assert.match(read(`${W}trending/_components/TrendBoard.tsx`), /hasLine\(\) && openOn\(n\) \? router\.push\(terminal\) : setLook\(\{ n \}\)/);
  for (const f of ["_member/useDesk.ts", "terminal/_components/answer.ts"]) assert.match(read(`${W}${f}`), /const back = \(\) => \{\s*due = (?:bad = )?0;[\s\S]{0,40}addEventListener\("online", back\);/, f);
});
