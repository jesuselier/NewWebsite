// joinswarm.ai/welcome (Dec 30, 2026, from Jesus's business partner: Whop gives the Swarm role only to a member whose
// Discord is connected there): the three steps for a new buyer, and the way to them from every page's bar.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { CLAIM, PAY_JS } from "../lib/hub/claim.ts";

const root = new URL("../", import.meta.url);
const SW = "app/(swarm)/swarm/";
const read = (p) => readFileSync(new URL(p, root), "utf8");
const page = read(`${SW}welcome/page.tsx`);
const css = read(`${SW}welcome/_components/welcome.css`).replace(/\/\*[\s\S]*?\*\//g, "");

test("three steps in Whop's own order: sign in, connect Discord, claim", () => {
  assert.deepEqual(CLAIM.map((s) => s.href), [
    "https://whop.com/@me/settings/orders/",
    "https://whop.com/@me/settings/external-accounts/",
    "https://whop.com/swarmai/exp_ixzX6p4Xb7RTP5/app/",
  ]);
  // signed out, that one is the sales page with a Join button: a member could pay twice
  assert.ok(!CLAIM.some((s) => s.href.includes("/joined/")));
  for (const s of CLAIM) {
    assert.ok(s.name.split(" ").length <= 4 && s.go.split(" ").length <= 2, s.name);
    assert.ok(s.line.split(" ").length <= 12, s.line);
    assert.doesNotMatch(s.name + s.line + s.go, /[\u2013\u2014]/);
  }
  assert.match(page, /<Steps steps=\{CLAIM\} \/>/);
  // the page stays open behind each step, and says nothing was done that it cannot know
  const steps = read(`${SW}welcome/_components/Steps.tsx`);
  assert.match(steps, /target="_blank" rel="noopener"/);
  assert.doesNotMatch(steps.replace(/\/\*[\s\S]*?\*\//g, ""), /done|check|localStorage|fetch\(/i);
});

test("what came of the payment: Whop's own words for it, and nothing without one", () => {
  const pay = (search) => {
    const html = { dataset: {} };
    runInNewContext(PAY_JS, { location: { search }, document: { documentElement: html } });
    return html.dataset.pay;
  };
  assert.equal(pay(""), undefined);
  assert.equal(pay("?payment=pay_x&status=succeeded"), undefined);
  assert.equal(pay("?status="), undefined);
  assert.equal(pay("?payment=pay_x&status=failed"), "no");
  assert.equal(pay("?status=canceled&payment=pay_x"), "no");
  assert.equal(pay("?status=processing"), "wait");
  assert.equal(pay("?mystatus=failed"), undefined);
  // no steps to take for one who has not paid; a pending one still sees them
  assert.match(css, /\.wc-no, \.wc-wait, html\[data-pay\] \.wc-yes, html\[data-pay="no"\] \.wc-do \{ display: none; \}/);
  assert.match(css, /html\[data-pay="no"\] \.wc-no, html\[data-pay="wait"\] \.wc-wait \{ display: block; \}/);
});

test("the page asks nobody anything, stays out of the search engines, and sells nothing to who came to get in", () => {
  assert.doesNotMatch(page.replace(/^\/\/.*$/gm, ""), /sources|fetch\(|await |cookies\(|headers\(|searchParams/);
  assert.match(page, /robots: \{ index: false, follow: true \}/);
  assert.match(css, /\.wc\.wc :is\(\.ga-join, \.ga-claim, \.tb-join, \.tb-claim, \.ftr-join\) \{ display: none; \}/);
  // the one gold button is the retry's
  assert.equal(page.split("btn-gold").length, 2);
  assert.doesNotMatch(read("lib/swarm-pages.json"), /welcome/);
});

test("the way there: in every bar for a visitor, behind the phones' button, at the foot, on the front page's first screen on a phone", () => {
  const tabs = read(`${SW}_member/TabBar.tsx`);
  assert.match(tabs, /<a className="ga-claim" href=\{links\.welcome\}>\s*<span className="ga-claim-l">Member\? Claim your access<\/span>/);
  assert.equal(tabs.split('<a className="tb-claim" href={links.welcome}>').length, 3, "a visitor's sheet and a member's");
  for (const f of ["burns/_components/BurnsBar.tsx", "gamma/_components/GammaBarTop.tsx"]) assert.match(read(SW + f), /<ClaimLink links=\{links\} \/>\s*<a className="join-side/, f);
  assert.match(read(`${SW}_member/SiteFoot.tsx`), /<li><a href=\{links\.welcome\}>Claim access<\/a><\/li>/);
  assert.match(read(`${SW}front/page.tsx`), /<a className="fp-claim" href=\{links\.welcome\}>Member\? Claim your access<\/a>/);
  const bar = read(`${SW}hub/page-tabs.css`);
  assert.match(bar, /^\.ga-claim \{ display: none;/m);
  assert.match(bar, /@media \(min-width: 1024px\) \{ html:not\(\[data-in\]\) \.ga-claim \{ display: flex; \} html:not\(\[data-in\]\) \.pt-bar \.hub-go \{ display: none; \} \}/);
});

test("the built page (when present): the steps are in the server's HTML, under the link the site's pages use", (t) => {
  const file = new URL(".next/server/app/swarm/welcome.html", root);
  if (!existsSync(file)) return t.skip("no build output: run npm run build first");
  const html = readFileSync(file, "utf8");
  for (const s of CLAIM) assert.ok(html.includes(`href="${s.href}"`), s.href);
  assert.match(html, /<meta name="robots" content="noindex, follow"\/>/);
  assert.ok(!existsSync(new URL("public/swarm-site/welcome.html", root)), "one welcome page, not two");
});
