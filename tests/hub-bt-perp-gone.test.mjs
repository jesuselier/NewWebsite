// The TAO perp panel is gone (Dec 15, 2026: Jesus, "tao perp isn't useful"): the panel, its chart, its pure module,
// its CSS, its footer lines, its funding history reads and their cache entries, its age window, TAO's perp context in
// the marks entry, and its tests and fixture. What it shared stays: the marks read (TAO's row is the TAO price's Now),
// the chart parts and the viz helpers. The whale read it shared with the Whale tracker went once both were gone
// (release candidate rel7, Dec 15, 2026; tests/hub-no-whale-tracker.test.mjs). "TAO perp" itself stays in TAO DCA's
// source line: those closes are Hyperliquid's TAO perp daily candles (lib/hub/charts/dca.ts DCA_SOURCE), so the phrase
// is not banned here.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import * as hyperliquid from "../lib/hub/hyperliquid.ts";
import * as definitions from "../lib/hub/definitions.ts";
import { AGE_NOTE_AFTER } from "../lib/hub/freshness.ts";
import { DCA_SOURCE } from "../lib/hub/charts/dca.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const walk = (dir) =>
  readdirSync(new URL(dir, root), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(fileURLToPath(root), join(e.parentPath, e.name)));
const HUB = "app/(swarm)/swarm/hub/";
const CODE = [...walk("app/"), ...walk("lib/")].filter((f) => /\.(tsx?|css|mjs)$/.test(f));

test("the panel's files are gone: its server panel, its chart, its pure module, its tests and its fixture", () => {
  for (const gone of [
    `${HUB}_components/TaoPerpPanel.tsx`,
    `${HUB}_components/charts/TaoPerp.tsx`,
    "lib/hub/charts/funding.ts",
    "tests/hub-bt-perp.test.mjs",
    "tests/fixtures/hub/hl-tao-funding-2026-12-14.json.gz",
  ]) {
    assert.ok(!existsSync(new URL(gone, root)), `${gone} is gone`);
  }
});

test("nothing in app/ or lib/ names the panel, its reads, its cache entries or its types", () => {
  assert.ok(CODE.length > 100 && CODE.some((f) => f.endsWith("swarm/hub/HubPage.tsx")), "the scan sees the hub");
  const banned = [
    /TaoPerpPanel|PerpSources|charts\/TaoPerp\b/,
    /charts\/funding(\.ts)?"/,
    /\bgetTaoFunding\b|\bfundingRead\b/,
    /\bfundingHistory\b/,
    /hub-hl-tao-funding|hub-tao-funding/,
    /\bTaoPerpCtx\b|\bFundingData\b|\bFundingRow\b/,
    /\bPERP_DEFINITIONS\b/,
    /id="taoperp"|title="TAO perp"|#taoperp/,
    /no TAO perp figures/,
  ];
  for (const f of CODE) {
    const text = read(f);
    for (const re of banned) assert.ok(!re.test(text), `${f} matches ${re}`);
  }
});

test("its CSS is gone: no tp- selector and no TAO perp block in the hub's stylesheets", () => {
  const css = CODE.filter((f) => f.startsWith(HUB) && f.endsWith(".css"));
  assert.ok(css.some((f) => f.endsWith("charts-bittensor.css")));
  for (const f of css) {
    const text = read(f);
    assert.ok(!/\.tp-[a-z]/.test(text), `${f} has a tp- selector`);
    assert.ok(!text.includes("TAO perp (tp- classes"), `${f} has the TAO perp block`);
  }
});

test("the section and the page: no perp prop or read, and TAO price is followed by the section's HashLanding alone", () => {
  const sec = read(`${HUB}_components/BittensorSection.tsx`);
  assert.ok(!/\bperp[=:?]/.test(sec), "no perp prop on the section");
  // TAO vs BTC is TAO price's BTC view since Dec 16, 2026, and the heatmap follows TAO price (Jesus, Dec 16, 2026):
  // between them only the section's HashLanding (told whether TAO price offers its BTC view), so nothing took the
  // perp's place
  const from = sec.indexOf("<TaoPanel ");
  const to = sec.indexOf("<SubnetHeatmap ");
  assert.ok(from > 0 && to > from);
  const between = sec.slice(sec.indexOf("\n", from) + 1, to).replace(/\{\/\*[^]*?\*\/\}/g, "").trim();
  assert.equal(between, "<HashLanding btc={taoBtc !== null} />");
  const page = read(`${HUB}HubPage.tsx`);
  assert.ok(!/\bperp=/.test(page) && !/\bfunding\b/.test(page), "the page reads no funding and passes no perp prop");
  // the Whale tracker, the whale read's other reader, left too (hub-nowh, merged in the release candidate rel7)
  assert.ok(!/<WhaleSection\b/.test(page), "no Whale tracker on the page");
  // the jump bar never had a perp chip; it still has none
  assert.ok(!/perp/i.test(read(`${HUB}_components/BtJump.tsx`)));
});

test("the Hyperliquid module: no funding parser, no TAO perp context, and every info read the hub sends is one it knows", () => {
  for (const gone of ["parseFunding", "readFundingPages", "mergeFunding", "FUNDING_PAGE_ROWS", "FUNDING_FRESH_MS", "taoPerpCtx", "TAO_PERP"]) {
    assert.ok(!(gone in hyperliquid), `${gone} is gone`);
  }
  // the marks entry is the coins and the count again; TAO's own row stays (the TAO price's Now and the page's TAO/USD)
  const raw = JSON.parse(gunzipSync(readFileSync(new URL("tests/fixtures/hub/hl-meta-ctxs-2026-12-14.json.gz", root))).toString("utf8"));
  const m = hyperliquid.parseMarks(raw);
  assert.deepEqual(Object.keys(m).sort(), ["coins", "listed"]);
  assert.ok(m.coins.some((c) => c.coin === "TAO"));
  // the info request types the hub sends (weight 20, or 2 for allMids; candleSnapshot adds 1 per 60 candles):
  // fundingHistory (20 plus 1 per 20 rows) is no longer one of them, nor, since the whale read went, vaultDetails and
  // clearinghouseState
  const types = new Set();
  const hlFiles = CODE.filter((x) => /^lib\/hub\/(hyperliquid|sources[-a-z]*)\.ts$/.test(x));
  assert.ok(hlFiles.includes("lib/hub/hyperliquid.ts") && hlFiles.includes("lib/hub/sources.ts"));
  for (const f of hlFiles) for (const [, t] of read(f).matchAll(/\{ type: "([A-Za-z]+)"/g)) types.add(t);
  assert.ok(types.has("metaAndAssetCtxs") && types.has("candleSnapshot") && types.has("allMids"), [...types].join(", "));
  for (const t of types) assert.ok(["metaAndAssetCtxs", "candleSnapshot", "allMids"].includes(t), `${t}: a read this test does not know`);
});

test("the age windows and the footer: no funding source, none of the panel's six lines", () => {
  assert.ok(!("funding" in AGE_NOTE_AFTER));
  assert.ok(!("PERP_DEFINITIONS" in definitions));
  const terms = definitions.bittensorDefinitions().map((d) => d.term);
  for (const t of ["TAO perp source", "Funding", "Funding averages", "Resting rate", "TAO open interest", "Whales net"]) {
    assert.ok(!terms.includes(t), `${t} is gone from the footer`);
  }
  // TAO price's BTC view's last line is followed by the subnet heatmap's first (the page's order since Dec 16, 2026)
  assert.equal(terms[terms.indexOf("Volatility 30D") + 1], "Subnet heatmap");
});

test("TAO DCA keeps naming its data: Hyperliquid's TAO perp daily closes", () => {
  assert.equal(DCA_SOURCE, "Hyperliquid TAO perp daily closes");
});

test("a shared link to the retired panel's anchor opens TAO price's BTC view, where TAO vs BTC went (HashLanding.tsx)", () => {
  // the TAO perp panel was live before this release, so links to its anchor may be out there (release candidate rel7);
  // its links opened TAO vs BTC, which became TAO price's BTC view on Dec 16, 2026: both anchors open that view
  const land = read(`${HUB}_components/HashLanding.tsx`);
  assert.match(land, /^export const MOVED_ANCHORS: ReadonlyMap<string, string> = new Map\(\[\n {2}\["taobtc", "tao"\],\n {2}\["taoperp", "tao"\],\n\]\);$/m);
  // looked up after the fragment is decoded, only when the new panel is on the page; the same landing (inside
  // #bittensor, instant, before the reader moves) runs on the new target
  assert.match(
    land,
    /const asked = id;\s*const moved = MOVED_ANCHORS\.get\(asked\);\s*if \(moved && document\.getElementById\(moved\)\) id = moved;\s*const el = id \? document\.getElementById\(id\) : null;\s*if \(!el \|\| !el\.closest\("#bittensor, #trending, #attention, #exchanges"\)\) return;/,
  );
  // still landing: the first LAND_MS, or later (a slow phone) with the panel's top on screen, where the browser put it
  assert.match(land, /const top = el\.getBoundingClientRect\(\)\.top;\s*const here = performance\.now\(\) <= LAND_MS \|\| \(top >= 0 && top < innerHeight\);/);
  // the BTC view is set before the landing measures the panel, only when the panel offers it (BTC's closes in)
  assert.match(land, /const btc = here && offered && id !== asked && BTC_ANCHORS\.includes\(asked\);\s*if \(btc\) setTaoView\("btc"\);/);
  // the page as served: the flag is read once, so a later refresh of the data never lands the page again
  assert.match(land, /^export default function HashLanding\(\{ btc \}: \{ btc: boolean \}\) \{\n.*\n {2}const \[offered\] = useState\(btc\);\n {2}useEffect\(\(\) => \{$/m);
  assert.match(land, /\n {2}\}, \[offered\]\);\n {2}return null;\n\}\n$/);
  // the address then names what is shown (#taobtc for the BTC view), only while the page still lands, and a task later:
  // the effect runs before the app router's own (children first), which is what makes a native replaceState part of
  // Next's router; called at once, the router's next update (HubClient's first refresh of an old copy) wrote the old
  // anchor back (rel7 smoke check)
  assert.match(
    land,
    /const address = btc \? BTC_ANCHOR : id;\s*let rename = 0;\s*if \(address !== asked && here\) rename = window\.setTimeout\(\(\) => history\.replaceState\(null, "", `#\$\{address\}`\), 0\);/,
  );
  assert.equal(land.match(/history\.replaceState\(/g).length, 1, "never called at once");
  assert.match(land, /return \(\) => \{\s*live = false;\s*clearTimeout\(rename\);/, "cancelled with the effect");
  const store = read(`${HUB}_components/taoViewStore.ts`);
  assert.match(store, /^export const BTC_ANCHORS: readonly string\[\] = \["taobtc", "taoperp"\];$/m);
  assert.match(store, /^export const BTC_ANCHOR = "taobtc";$/m);
  // the target is a panel of the section: TAO price's own id
  assert.match(read(`${HUB}_components/BittensorSection.tsx`), /<TaoShell\s+id="tao"/);
  // Both old ids are on the page again since the fix review of Dec 16, 2026, as TAO price's aliases only: empty,
  // hidden boxes at the panel's top (PanelShell `aliases`, hub.css .p-alias), so the browser lands a shared link
  // itself, before the page runs (a slow phone hydrated after LAND_MS and stayed at the top) and without JavaScript
  // (this supersedes the rel7 rule that no element carry id="taoperp"). Nothing else renders either id, and no element
  // names or links to the TAO perp panel (the scan above).
  assert.match(read(`${HUB}_components/charts/TaoView.tsx`), /<ChartPanel \{\.\.\.props\} aliases=\{BTC_ANCHORS\} /);
  assert.match(read(`${HUB}_components/PanelShell.tsx`), /\{props\.aliases\?\.map\(\(a\) => \(\s*<span key=\{a\} id=\{a\} className="p-alias" aria-hidden="true" \/>\s*\)\)\}/);
  for (const f of CODE) assert.ok(!/id="taobtc"|id=\{?["'`]taobtc/.test(read(f)), f);
  for (const f of CODE) assert.ok(!/id="taoperp"|id=\{?["'`]taoperp/.test(read(f)), f);
  assert.equal(CODE.filter((f) => /aliases=\{/.test(read(f))).length, 3, "TaoShell sets them, ChartPanel passes them on; the Trending panel's own (its id until Dec 21, 2026)");
});
