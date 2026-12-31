// The past of the biggest wallets, read once for everybody (lib/hub/whaleBooks.ts; Dec 31, 2026). The Portfolio's own engine
// reads them, in a browser on a local server, as it would for a member: "read" lets it, a few wallets at a time, one file a
// wallet into <work>, and goes on where it stopped (the archive node answers so many questions a minute and no more: a
// wallet takes from half a minute to five). "pack" leaves out what the rest of a book says as well, and every wallet that
// isn't read to the end, and writes data/books/whales.bin.gz.
//
//   NODE_PATH=$(npm root -g) node --experimental-strip-types scripts/build-whale-books.mjs read <work> <prices> <addresses> [server] [wallets at once] [most seconds]
//   node --experimental-strip-types scripts/build-whale-books.mjs pack <work> <prices>
//
// <addresses>: one a line. <prices>: the Whale Watch desk's answer (/swarm/api/hub/desk/whales), for what is a crumb.
// While there is a file <work>/pause no new wallet is begun.
// Do it again when the notes no longer reach back to where the books end (DEED_DAYS in lib/hub/deeds.ts): by the end of March 2027.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { gzipSync } from "node:zlib";

const [what, work, ...rest] = process.argv.slice(2);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ACTS = "swarm-bags-acts";
const W = await import("../lib/hub/walletBook.ts");
const desk = JSON.parse(readFileSync(rest[0], "utf8"));
const price = (desk.whales ?? desk).price;
const px = (n) => price[n] ?? 0;
/** Read to the end: nothing is left to ask of the past 30 days, nor of what was before, unless how it came by all it holds is known without. */
function whole(k) {
  if (!k?.fulls?.length) return false;
  const last = k.fulls[k.fulls.length - 1].b;
  const month = Math.max(1, last - 30 * 7_200);
  const first = Math.max(k.fulls[0].b, W.lineOf(k)[0][0]);
  const left = (from) => W.nextLooks(W.lineOf(k), from).length + W.nextActs(k, from).length;
  return first <= month && !left(month) && !W.nextHeld(k, month, px, true).fulls.length && (W.wholeStory(k, px, month) || !left(first));
}
const bookOfFile = (w) => {
  try {
    const { looks, fulls, acts } = JSON.parse(readFileSync(`${work}/${w}.json`, "utf8"));
    return { looks, fulls, acts };
  } catch {
    return null;
  }
};

if (what === "read") {
  const { chromium } = createRequire(import.meta.url)("playwright");
  const [, addresses, server = "http://localhost:3000", at = "2", most = "110"] = rest;
  mkdirSync(work, { recursive: true });
  const all = readFileSync(addresses, "utf8").split("\n").map((x) => x.trim()).filter(Boolean);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.route(/_vercel|whop\.com|t\.whop\.tw|swarm-analytics|\/logo\//, (r) => r.abort());
  const first = await context.newPage();
  await first.goto(`${server}/swarm/api/member/in?to=/affiliate`);
  await first.close();
  const turns = new Map();
  for (;;) {
    // what isn't whole after six turns stays as it is, and out of the file
    const wallets = all.filter((w) => (turns.get(w) ?? 0) < 6 && !whole(bookOfFile(w))).slice(0, Number(at));
    if (!wallets.length) break;
    while (existsSync(`${work}/pause`)) await wait(1_000);
    const so = Object.fromEntries(wallets.map((w) => [w, bookOfFile(w)]).filter((x) => x[1]));
    const page = await context.newPage();
    let [last, open, calls] = [Date.now(), 0, 0];
    const chain = (r) => /opentensor/.test(r.url());
    page.on("pageerror", (e) => console.log("the page broke:", e.message.slice(0, 120)));
    page.on("request", (r) => {
      if (!chain(r)) return;
      open++;
      last = Date.now();
      if (/archive/.test(r.url())) calls += [JSON.parse(r.postData() ?? "[]")].flat().length;
    });
    for (const over of ["requestfinished", "requestfailed"]) page.on(over, (r) => chain(r) && (open--, (last = Date.now())));
    await page.goto(`${server}/swarm/affiliate`);
    await page.evaluate(([key, wallets, so]) => {
      for (const k of [key, "swarm-bags-now"]) localStorage.removeItem(k);
      localStorage.setItem("swarm-bags", JSON.stringify(wallets));
      localStorage.setItem("swarm-bags-range", JSON.stringify(["30d"]));
      localStorage.setItem(key, JSON.stringify(so));
    }, [ACTS, wallets, so]);
    await page.goto(`${server}/swarm/portfolio`);
    const began = Date.now();
    for (let quiet = false; !quiet && Date.now() - began < Number(most) * 1000; ) {
      await wait(400);
      const busy = await page.evaluate(() => /\bReading\b|Looking for|chain is slow|Finding/.test(document.querySelector("main")?.innerText ?? ""));
      quiet = !busy && open <= 0 && Date.now() - began > 5_000 && Date.now() - last > 7_000;
    }
    const got = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), ACTS)) ?? "{}");
    await page.close();
    for (const w of wallets) {
      turns.set(w, (turns.get(w) ?? 0) + 1);
      if (got[w]) writeFileSync(`${work}/${w}.json`, JSON.stringify(got[w]));
    }
    console.log(new Date().toISOString().slice(11, 19), wallets.map((w) => `${w.slice(0, 6)} ${whole(got[w]) ? "whole" : "goes on"}`).join(", "), `${calls} questions, ${Math.round((Date.now() - began) / 1000)} s`);
    await wait(Math.min(25_000, 2_000 + calls * 10));
  }
  await browser.close();
}

if (what === "pack") {
  const { bookKey, bookOf, packBooks } = await import("../lib/hub/whaleBooks.ts");
  const { rawOfAddress } = await import("../lib/hub/tape.ts");
  const worth = (h) => h.reduce((s, [n, x]) => s + x * px(n), 0);
  /** How much the engine would still ask for, of each range. */
  const asks = (k) => [1, 7, 30, 90, 365, 99_999].flatMap((days) => {
    const from = Math.max(1, k.fulls.at(-1).b - days * 7_200);
    return [true, false].map((rough) => {
      const { fulls, prints } = W.nextHeld(k, from, px, rough);
      return fulls.length + [...prints.values()].flat().length + W.nextLooks(W.lineOf(k), from).length + W.nextActs(k, from).length;
    });
  });
  /** What a member is told of it: every trade, whatever else came or went and when, what was paid for what it holds, what it made and earned. */
  const tale = (k) => {
    const story = W.storyOf([k], px);
    const { lots, closed, blind, grown } = W.lotsOf(story, W.beganWith([k]), (n, b) => W.heldAt(k, b - 1).get(n) ?? 0, () => 1, (n) => px(n));
    const all = [...story.deeds.map((d) => [`deed ${d.b} ${d.n} ${d.buy}`, d.tokens * px(d.n), d.tao]), ...story.flows.map((f) => [`flow ${f.b} ${f.n} ${f.tokens > 0}`, f.tokens * px(f.n)]), ...[...lots].map(([n, l]) => [`lot ${n}`, l.paid * px(n), l.tao]), ...[...grown].map(([n, g]) => [`grown ${n}`, g.grown * px(n)]), [`closed ${closed.length}`, 0], [`blind ${blind.length}`, 0], [`whole ${W.wholeStory(k, px, k.fulls.at(-1).b - 30 * 7_200)}`, 0]];
    return new Map(all.map(([key, ...x]) => [key, x]));
  };
  /** The same to a hundredth, or to what is next to nothing for this wallet. */
  const alike = (a, b, most) => a.size === b.size && [...a].every(([key, x]) => b.get(key)?.every((y, i) => Object.is(x[i], y) || Math.abs(x[i] - y) <= Math.max(Math.abs(x[i]) / 100, most / 5_000, 0.01)));
  const books = [];
  const checks = new Map();
  const open = [];
  let [read, left, odd] = [0, 0, 0];
  for (const f of readdirSync(work).filter((x) => x.endsWith(".json"))) {
    let k = bookOfFile(f.slice(0, -5));
    if (!whole(k)) {
      open.push(f.slice(0, 6));
      continue;
    }
    const all = k.fulls;
    const most = Math.max(...all.map((r) => worth(r.h)));
    const [base, told] = [asks(k), tale(k)];
    // a reading goes when nothing more is asked for without it, and all there is to tell stays the same
    for (let i = k.fulls.length - 2; i > 0; i--) {
      const r = k.fulls[i];
      const less = { looks: [...k.looks, [r.b, r.x, r.f]].sort((a, b) => a[0] - b[0]), fulls: k.fulls.filter((x) => x !== r), acts: k.acts };
      if (asks(less).some((x, j) => x > base[j]) || !alike(told, tale(less), most)) continue;
      const [a, b] = [less.fulls[i - 1].b, less.fulls[i].b];
      const same = all.filter((o) => o.b >= a && o.b <= b).every((o) => {
        const [is, was] = [W.heldAt(less, o.b), new Map(o.h)];
        return [...new Set([...is.keys(), ...was.keys()])].reduce((s, n) => s + Math.abs((is.get(n) ?? 0) - (was.get(n) ?? 0)) * px(n), 0) <= 0.01 * Math.max(worth(o.h), most / 20);
      });
      if (same) k = less;
    }
    read += all.length;
    left += k.fulls.length;
    const key = bookKey(rawOfAddress(f.slice(0, -5)));
    checks.set(key, { base, told, most });
    books.push([key, k]);
  }
  const file = packBooks(books);
  // and out of the file again, as a browser reads it
  for (const [key, { base, told, most }] of checks) {
    const k = bookOf(file, key);
    if (asks(k).some((x, j) => x > base[j]) || !alike(told, tale(k), most)) console.log(`not the same: ${key}`, ++odd);
  }
  mkdirSync("data/books", { recursive: true });
  const small = gzipSync(file, { level: 9 });
  writeFileSync("data/books/whales.bin.gz", small);
  console.log(`${books.length} wallets, ${read} readings, ${left} left, ${Math.round(file.length / 1024)} KB, ${Math.round(small.length / 1024)} KB as it is sent, ${odd} odd${open.length ? `; not read to the end and left out: ${open.join(" ")}` : ""}`);
}
