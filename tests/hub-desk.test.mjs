// The Terminal's two sides, Trade and Analytics (Jesus, Dec 30, 2026: "hub I'm sure we can keep it in the same page as main
// terminal hub"), and a new member's first page ("Do a better job at explaining and making onboarding nice"). HUB-NOTES.md "Dec 31, 2026".
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const W = "app/(swarm)/swarm/";
const DESK = `${W}m/[pass]/(desk)/`;
const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("both sides are under one layout, so the Terminal's tiles stay while Analytics is read", () => {
  for (const f of ["layout.tsx", "terminal/page.tsx", "hub/page.tsx"]) assert.match(read(DESK + f), /\.pass !== pagesPass\(process\.env\)\) notFound\(\);/, `${f} asks for the pass itself`);
  for (const f of ["m/[pass]/terminal/page.tsx", "m/[pass]/hub/page.tsx"]) assert.ok(!existsSync(new URL(W + f, root)), f);
  assert.match(code(`${DESK}layout.tsx`), /<DeskView links=\{hubLinks\(process\.env\.VERCEL_ENV\)\}>\{children\}<\/DeskView>/);
  const view = code(`${W}terminal/_views/DeskView.tsx`);
  assert.match(view, /<TradeRoom>\s*<main>[\s\S]*<TerminalDesk base=\{links\.subnets\} \/>[\s\S]*<\/main>\s*<\/TradeRoom>/);
  assert.match(code(`${W}terminal/_components/Rooms.tsx`), /was \|\| on \? <Activity mode=\{on \? "visible" : "hidden"\}>\{children\}<\/Activity> : null/, "not drawn until looked at, kept from then on");
});

test("the Terminal stays as light as it was: Analytics is asked for when a member goes near it, never before", () => {
  const go = code(`${W}terminal/_components/DeskSwitch.tsx`);
  assert.match(go, />Trade<Going \/><\/Link>/);
  assert.match(go, />Analytics<Going \/><\/Link>/);
  assert.match(go, /<Link href=\{analytics\} prefetch=\{near \? null : false\}/);
  assert.match(go, /<Link href=\{trade\} prefetch=\{false\}/);
  assert.match(go, /aria-current=\{on \? "page" : undefined\}[\s\S]*aria-current=\{on \? undefined : "page"\}/);
  // the one door for its panels: they never load with the tiles
  for (const f of ["terminal/_views/DeskView.tsx", "terminal/_components/TerminalDesk.tsx", "terminal/_components/Tiles.tsx"]) assert.ok(!/HubPage|BittensorSection|MarketSection/.test(code(W + f)), f);
});

test("a subnet opened from an Analytics panel lands on Trade's chart without a new page", () => {
  assert.match(code(`${W}terminal/_components/OpenOn.tsx`), /openOn\(n\);\s*if \(!aside && toTrade\(\)\) e\.preventDefault\(\);/);
  const desk = code(`${W}terminal/_components/desk.ts`);
  assert.match(desk, /if \(go === to\) go = null;/, "a switch that went away takes only its own way with it");
});

test("a new member's page: why, the three steps, one field, an example, and the way past it", () => {
  const hi = code(`${W}portfolio/_components/Welcome.tsx`);
  assert.deepEqual([...hi.matchAll(/<li>([A-Z][^<]*)<\/li>/g)].map((m) => m[1]), ["Open your wallet app", "Tap Receive", "Copy the address"]);
  assert.match(hi, /<AddWallet first paste onAdd=\{/);
  assert.match(hi, /onClick=\{\(\) => homeIs\("terminal"\)\}>Skip to the Terminal<\/a>/);
  // the example is a real wallet that belongs to nobody with a name, and says that it is one
  assert.match(hi, /kind \?\? "whale"\) === "whale" && !whales\.who\[x\.w\]\?\.name/);
  assert.match(hi, /A real whale&rsquo;s wallet/);
  // it looks like the page: the Portfolio's own line over a week, of a wallet that traded in it (Jesus, Dec 30, 2026: "What you'll see looks off")
  assert.match(hi, /<WorthNow b=\{useTheirBags\(bags, codes, w, "7d", stay, true\)\} about=\{about\} \/>/);
  assert.match(hi, /\[1, -1\]\.every\(\(way\) => week\.some/);
  assert.match(hi, /changeOf\(row, "d7", live\(row\), view\)/, "its subnets over the same week");
  assert.ok(!/fetch\(|\/api\//.test(hi), "an address never leaves the browser for our server");
});

test("the first visit is every subnet on Swarm's honeycomb, and a wallet lights its own up on the way to the page", () => {
  const hi = code(`${W}portfolio/_components/Welcome.tsx`);
  const hive = code(`${W}portfolio/_components/Hive.tsx`);
  const css = read(`${W}portfolio/_components/hive.css`);
  // one honeycomb for all of it: made anew, its subnets would fly in a second time instead of moving to the middle
  assert.equal([...hi.matchAll(/<Hive /g)].length, 1);
  assert.match(hi, /const wait = !w \? null : got \? \(held\?\.length \? LOOK_MS : 0\) : failed \? 0 : WAIT_MS;/, "nobody waits here for a node that is down, or for a wallet without subnets");
  assert.match(hi, /flushSync\(/);
  // the server draws it, so it stands before any code is there; a browser that keeps a wallet never sees it
  assert.match(code(`${W}portfolio/_components/Portfolio.tsx`), /\{ready && any \? null : <Welcome early=\{!ready\} /);
  assert.match(hi, /data-early=\{early \|\| undefined\}[^>]*inert=\{early\}/);
  assert.match(read(`${W}_member/waiting.css`), /html\[data-bags\] \.hi\[data-early\] \{ display: none; \}/);
  assert.match(hi, /startViewTransition/);
  assert.match(hive, /changeOf\(r, "d1", now, view\)/, "the day change every page shows");
  assert.match(hive, /matchMedia\("\(prefers-reduced-motion: reduce\)"\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.ok(!/fetch\(|\/api\//.test(hive));
});

test("joinswarm.ai opens on the Terminal for who skipped it, and on the Portfolio again once a wallet is in", () => {
  const home = read(`${W}portfolio/_components/home.ts`);
  assert.match(home, /swarm_home=\$\{page\}; path=\/; max-age=\$\{page === "terminal" \? 31_536_000 : 0\}; samesite=lax; secure/);
  assert.match(code(`${W}portfolio/_components/Wallets.tsx`), /homeIs\("portfolio"\)/);
  // the cookie only chooses between two pages of ours: whatever else it says is the Portfolio
  assert.match(read("proxy.ts"), /get\("swarm_home"\)\?\.value === "terminal" \? "\/terminal" : "\/portfolio"/);
});
