// A wallet pasted into the search (Jesus, Dec 28, 2026: "on that search bar I should be able to just paste a wallet and get
// its holding info as well not just subnets" / "I also see two search bars").
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { cutWallet, isWallet, lookOf } from "../lib/hub/walletLook.ts";
import { bytesOf } from "../lib/hub/myWallet.ts";
import { flowOf, totalOf } from "../lib/hub/whales.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const A = "app/(swarm)/swarm/";
const W = "5GZJzCoZ6PcWjDtGp6gKSh7rHgpMxWgd6vHMq8rUq6eKSsBs";

test("an address is told from a subnet's name, a piece of one from both", () => {
  assert.ok(isWallet(W) && isWallet(`  ${W}\n`));
  for (const x of ["", "lium", "sn 64", "64", W.slice(0, 40), `${W}a`, W.replace("Z", "0"), `x${W}`]) assert.ok(!isWallet(x), x);
  assert.ok(cutWallet(W.slice(0, 40)) && cutWallet(`${W}a`));
  for (const x of [W, "", "5", "5 subnets", "chutes", "hippius cloud storage"]) assert.ok(!cutWallet(x), x);
  // right letters, wrong address: the checksum's to say
  const typo = `${W.slice(0, -1)}t`;
  assert.ok(isWallet(typo) && bytesOf(typo) === null && bytesOf(W) !== null);
});

test("what it holds now and what changed, the most worth first, its TAO apart", () => {
  const price = (n) => ({ 4: 0.05, 51: 0.12, 64: 0.06 })[n] ?? 0;
  const at = (h) => ({ t: 1, x: 3, h });
  const now = at([[0, 20], [64, 100], [51, 1000], [9, 5]]);
  const x = lookOf(W, now, [at([[0, 25], [64, 100], [51, 900], [9, 5]]), at([[64, 400]]), null], price, { w: W, holds: [[51, 990, 0, 0, 0, 7]] });
  assert.equal(x.tao, 20);
  assert.deepEqual(x.holds, [[51, 1000, 100, 1000, null, 7], [64, 100, 0, -300, null, 0], [9, 5, 0, 5, null, 0]]);
  assert.equal(totalOf(x, price), 126);
  assert.ok(Math.abs(flowOf(x, "7d", price) - (120 - 18)) < 1e-9);
  assert.equal(flowOf(x, "30d", price), null, "a day that could not be read is not a zero");
  // before the past is read
  assert.deepEqual(lookOf(W, now, null, price).holds[0], [51, 1000, null, null, null, 0]);
  // all of a subnet sold stays in the list, what a sale left behind does not
  assert.deepEqual(lookOf(W, at([[4, 0.001]]), [at([]), at([[64, 50]]), at([[4, 0.01]])], price).holds.map((h) => h.slice(0, 4)), [[64, 0, 0, -50]]);
  assert.deepEqual(lookOf(W, at([]), null, price), { w: W, holds: [], tao: 0 });
});

test("the address stays in the browser: the chain's own public nodes are asked, no route of ours", () => {
  const use = read(`${A}whales/_components/useLook.ts`), box = read(`${A}_member/WalletLook.tsx`), ask = read(`${A}_member/walletAsk.ts`), sheet = ["Sheet.tsx", "WhalePort.tsx", "useWhale.ts"].map((f) => read(`${A}whales/_components/${f}`)).join("\n");
  assert.deepEqual([...(use + box + ask + sheet).matchAll(/fetch\(([^)]*)\)/g)].map((m) => m[1]), ['"/swarm/api/hub/whales/names"'], "the whole list of names, never one wallet");
  for (const src of [use, box, ask, sheet]) assert.ok(!/searchParams|URLSearchParams|sendBeacon|history\.(?:push|replace)State|localStorage|sessionStorage/.test(src));
  assert.match(use, /bytesOf\(w\) !== null/);
  for (const f of ["subnets/_components/NetTable.tsx", "subnets/_components/Finder.tsx"]) assert.ok(!/api\/hub\/whales|readWallet/.test(read(A + f)), f);
  // a visitor reads nothing: the search leads to the members' door
  const finder = read(`${A}subnets/_components/Finder.tsx`);
  assert.match(finder, /if \(!bar \|\| !isWallet\(value\) \|\| !signedIn\(\)\) return;/);
  assert.match(finder, /<b>See what it holds<\/b><span>For members<\/span>/);
  assert.match(ask, /dynamic\(\(\) => part\(load\), \{ ssr: false \}\)/, "loaded when it is needed; its file gone with an older version, the page comes again (newer.ts)");
});

test("one search on a page: the bar's", () => {
  for (const f of ["Glance.tsx", "NetTable.tsx"]) assert.ok(!/<input/.test(read(`${A}subnets/_components/${f}`)), f);
  assert.ok(!existsSync(new URL(`../${A}hub/_components/QuickFind.tsx`, import.meta.url)), "the hub's own is gone: it is the Terminal's other side");
});
