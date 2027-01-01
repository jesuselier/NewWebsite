// A page left open while a newer version of the site goes out, and a page that breaks (lib/hub/newer.ts; Jan 1, 2027).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AWAY_MS, QUICK, SITE_HEADER, STILL_MS, mendOf, mended, part, quiet } from "../lib/hub/newer.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const S = "app/(swarm)/swarm";

test("an old page loads itself again only when nobody is using it", () => {
  assert.equal(quiet(0, 0, false), false, "in use");
  assert.equal(quiet(AWAY_MS - 1, 0, false), false);
  assert.equal(quiet(AWAY_MS, 0, false), true, "nobody looked for two minutes");
  assert.equal(quiet(0, STILL_MS - 1, false), false, "a chart somebody is reading");
  assert.equal(quiet(0, STILL_MS, false), true, "a second screen, not touched for ten minutes");
  for (const [away, still] of [[AWAY_MS * 9, 0], [0, STILL_MS * 9]]) assert.equal(quiet(away, still, true), false, "a window is open, or something is half typed");
});

test("a page that broke: again, then without what it can do without, then it says so", () => {
  const t = 1_798_800_000_000;
  const one = mendOf(null, t);
  const two = mendOf(one.keep, t + 5_000);
  const three = mendOf(two.keep, t + 10_000);
  assert.deepEqual([one.step, two.step, three.step], ["again", "clean", "say"]);
  assert.equal(mendOf(three.keep, t + 10_000 + 600_000).step, "again", "ten minutes later it is a new one");
  assert.equal(mendOf(one.keep, t - 1).step, "again", "a clock that went back");
  for (const junk of ["", "x", "NaN 4", "5"]) assert.equal(mendOf(junk, t).step, "again", junk);
});

test("what it can do without is never a member's own: wallets, stars, names and layout stay", () => {
  for (const key of ["swarm-desk-terminal", "swarm-desk-subnets", "swarm-bags-acts", "swarm-bags-now", "swarm-terminal-next"]) assert.ok(QUICK.test(key), key);
  for (const key of ["swarm-terminal", "swarm-bags", "swarm-bags-own", "swarm-bags-range", "swarm-still", "swarm-discord", "swarmTierListState", "swarmTierListShared"]) assert.ok(!QUICK.test(key), key);
  assert.match(read("lib/hub/newer.ts"), /for \(const key of Object\.keys\(localStorage\)\) if \(QUICK\.test\(key\)\) localStorage\.removeItem\(key\);/);
});

test("a part whose file is gone: the page loads itself again; where it can't keep that it did, the error is the page's own", async () => {
  const kept = {};
  let loads = 0;
  globalThis.location = { reload: () => void loads++ };
  globalThis.sessionStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => void (kept[k] = v) };
  Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
  try {
    assert.equal(await part(async () => 7), 7);
    assert.equal(loads, 0);
    const first = await Promise.race([part(() => Promise.reject(new Error("gone"))), new Promise((r) => setTimeout(() => r("waits"), 20))]);
    assert.deepEqual([first, loads], ["waits", 1]);
    // offline a new page would be no page at all
    Object.defineProperty(globalThis, "navigator", { value: { onLine: false }, configurable: true });
    await assert.rejects(part(() => Promise.reject(new Error("gone"))), /gone/);
    Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
    globalThis.sessionStorage.setItem = () => {
      throw new Error("full");
    };
    assert.equal(mended(), false, "it would not know that it had, and do it for ever");
    assert.equal(loads, 1);
  } finally {
    for (const k of ["location", "sessionStorage", "navigator"]) delete globalThis[k];
  }
});

test("the version: in the page before any other code runs, and on every answer of the members' pages", async () => {
  const layout = read("app/(swarm)/layout.tsx");
  assert.match(layout, /const VERSION_JS = "window\.swarmSite=document\.documentElement\.dataset\.dplId";/);
  const head = layout.slice(layout.indexOf("<head>"), layout.indexOf("</head>"));
  assert.ok(head.includes("__html: VERSION_JS"));
  assert.ok(!/async|defer|type="module"/.test(head.slice(0, head.indexOf("VERSION_JS"))), "an inline script: Next takes the name off <html> as soon as its own code runs");
  const config = read("next.config.ts");
  assert.ok(config.includes(`{ source: "/swarm/api/hub/:path*", headers: [{ key: "${SITE_HEADER}", value: VERSION }] }`));
  assert.ok(config.includes("process.env.NEXT_DEPLOYMENT_ID || process.env.VERCEL_DEPLOYMENT_ID"));
  for (const f of ["lib/hub/deskAsk.ts", `${S}/hub/_components/livePoll.ts`]) assert.match(read(f), /sawVersion\([^)]*\.headers\.get\(SITE_HEADER\)\)/, f);
});

test("a page that broke says so in the site's look, with both ways out", () => {
  const page = read(`${S}/error.tsx`);
  assert.match(page, /^"use client";/);
  assert.ok(page.includes("if (!mended())") && page.includes('role="alert"') && page.includes("location.reload()") && page.includes('href="/swarm/front"'));
  assert.ok(read("app/(swarm)/swarm.css").includes(".er"));
  // the windows loaded on demand go through part()
  assert.match(read(`${S}/_member/walletAsk.ts`), /part\(load\)/);
});

test("Copy works where a browser has no clipboard, and only says it did when it did", () => {
  const copy = read(`${S}/_member/copy.ts`);
  assert.ok(copy.includes('at?.closest("dialog") ?? document.body'), "inside an open window the rest of the page is out of reach");
  assert.match(copy, /const done = document\.execCommand\("copy"\);/);
  assert.match(read(`${S}/whales/_components/WhalePort.tsx`), /copied\(/);
});
