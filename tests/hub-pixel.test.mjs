import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ANALYTICS_QUEUE_JS, ANALYTICS_SRC, JOIN_COUNT_JS, WHOP_PIXEL_JS } from "../lib/hub/pixel.ts";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");

test("the hub's Whop Pixel is the build script's, character for character", () => {
  const constant = read("scripts/build-swarm-site.mjs").match(/^const WHOP_PIXEL = (".*");$/m);
  assert.ok(constant, "WHOP_PIXEL constant not found in scripts/build-swarm-site.mjs");
  assert.equal(`<script>${WHOP_PIXEL_JS}</script>`, JSON.parse(constant[1]));
});

test("the legal pages carry the same Pixel and the same analytics queue", () => {
  for (const page of ["terms", "privacy", "refunds"].map((f) => read(`public/swarm-site/${f}.html`))) {
    assert.equal(page.split(`<script>${WHOP_PIXEL_JS}</script>`).length - 1, 1);
    assert.ok(page.includes(`<script>${ANALYTICS_QUEUE_JS}</script>\n<script defer src="${ANALYTICS_SRC}"></script>`));
  }
});

test("the Swarm layout renders the Pixel in <head> and the analytics at the end of <body>", () => {
  const layout = read("app/(swarm)/layout.tsx");
  const head = layout.slice(layout.indexOf("<head>"), layout.indexOf("</head>"));
  assert.equal(head.split("WHOP_PIXEL_JS").length - 1, 1);
  const body = layout.slice(layout.indexOf("<body"), layout.indexOf("</body>"));
  assert.ok(body.indexOf("ANALYTICS_QUEUE_JS") > body.indexOf("{children}"));
  assert.ok(body.indexOf("ANALYTICS_SRC") > body.indexOf("ANALYTICS_QUEUE_JS"));
  assert.ok(!/@vercel\/analytics/.test(layout), "the Swarm layout must not also load @vercel/analytics");
});

test("a press of Join Swarm is counted once, by page and button, and says nothing of who pressed", () => {
  const press = (inside, own = []) => {
    let on;
    const sent = [];
    const a = { closest: (s) => (inside.includes(s) ? {} : null), classList: { contains: (c) => own.includes(c) } };
    const document = { addEventListener: (type, f, first) => (assert.deepEqual([type, first], ["click", true]), (on = f)) };
    new Function("window", "document", "location", JOIN_COUNT_JS)({ va: (...x) => sent.push(x) }, document, { pathname: "/burns" });
    on({ target: { closest: () => null } });
    assert.equal(sent.length, 0, "any other press");
    on({ target: { closest: (s) => (assert.equal(s, "a[data-join]"), a) } });
    return sent;
  };
  const one = (button) => [["event", { name: "Join Swarm", data: { page: "/burns", button } }]];
  assert.deepEqual(press([".fp-door", "main"]), one("Front page"));
  assert.deepEqual(press([".cta-panel", "main"]), one("Price box"));
  assert.deepEqual(press(["footer,.ftr"]), one("Foot of the page"));
  assert.deepEqual(press([], ["tb-join"]), one("Menu"));
  assert.deepEqual(press([]), one("Top bar"));
  // before the count's script is there, the press still goes where it goes
  assert.match(JOIN_COUNT_JS, /if\(!a\|\|!window\.va\)return;/);
  assert.ok(!/cookie|localStorage|referrer|search|userAgent/.test(JOIN_COUNT_JS));
});
