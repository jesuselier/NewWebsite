// The Whale tracker is gone from the hub (Jesus, Dec 15, 2026: "take off whale tracker"): its section and its one
// panel (Long vs short), the nav and menu entry, its Sources and method group, its CSS, its chart layout and the page
// title, description and share card that named it. The whale read itself (getWhales, hub-whales-v6) stayed while the
// TAO perp panel's Whales net read TAO's row of it; with that panel gone too (hub-noperp), the release candidate rel7
// deleted the read and everything only it used, and the last two tests here keep it that way.
// Like the hub's other guards these read the sources.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import * as definitions from "../lib/hub/definitions.ts";
import * as hyperliquid from "../lib/hub/hyperliquid.ts";
import { AGE_NOTE_AFTER } from "../lib/hub/freshness.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const HUB = "app/(swarm)/swarm/hub/";
/** Every file under a folder, as paths from the repo root. */
const walk = (dir) =>
  readdirSync(new URL(dir, root), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(fileURLToPath(root), join(e.parentPath, e.name)).replace(/\\/g, "/"));
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/<!--[\s\S]*?-->/g, "");

test("the tracker's files are deleted: its section, chart, words and tiles, CSS and pure layout", () => {
  for (const f of [
    `${HUB}_components/Whales.tsx`,
    `${HUB}_components/charts/LongShortChart.tsx`,
    `${HUB}_components/charts/WhaleWords.tsx`,
    `${HUB}charts-whales.css`,
    "lib/hub/charts/longShort.ts",
    "lib/hub/charts/tiles.ts",
    // the liquidation levels panel left in hub v3 (the sentiment section replaced it); this guard lived in the
    // tracker's own test until now
    `${HUB}_components/charts/LiqLevels.tsx`,
  ]) {
    assert.ok(!existsSync(new URL(f, root)), `${f} is gone`);
  }
});

test("the nav, the mobile menu, the scrollspy and the footer groups have no Whale tracker entry", () => {
  const sidebar = read(`${HUB}_components/Sidebar.tsx`);
  const list = sidebar.match(/export const SECTIONS = \[([\s\S]*?)\] as const;/)?.[1] ?? "";
  const ids = [...list.matchAll(/id: "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids.includes("sentiment") && ids.includes("bittensor") && ids.includes("attention"), ids.join());
  assert.ok(!ids.includes("whales"), "no whales section in the nav");
  assert.doesNotMatch(list, /whale/i);
});

test("the page renders no whale section, imports none of its parts and keeps no Whale tracker group in Sources and method", () => {
  const page = noComments(read(`${HUB}HubPage.tsx`));
  assert.doesNotMatch(page, /WhaleSection|_components\/Whales|charts-whales\.css|WHALE_DEFINITIONS/);
  assert.ok(!("WHALE_DEFINITIONS" in definitions), "definitions.ts exports no WHALE_DEFINITIONS");
  // no definition the footer shows names the section or its panel
  for (const [name, list] of Object.entries(definitions)) {
    if (!Array.isArray(list)) continue;
    for (const d of list) assert.doesNotMatch(`${d.term} ${d.text}`, /whale tracker|long vs short/i, `${name}: ${d.term}`);
  }
  for (const d of definitions.bittensorDefinitions()) assert.doesNotMatch(`${d.term} ${d.text}`, /whale tracker|long vs short/i, d.term);
});

test("no hub source draws the section, its panel or their anchors, and no hub CSS styles them", () => {
  for (const f of walk(HUB)) {
    if (!/\.(tsx?|css)$/.test(f)) continue;
    const src = noComments(read(f));
    assert.doesNotMatch(src, /id="(?:whales|longshort)"|#whales\b|#longshort\b|longshort-fig|"Whale tracker"|title="Long vs short"/, f);
    if (f.endsWith(".css")) assert.doesNotMatch(src, /\.ls-(?:p|pv|src|empty)\b/, f);
  }
});

test("the title, description, share card alt and share card copy no longer name Hyperliquid whales", () => {
  const page = read(`${HUB}page.tsx`);
  const title = page.match(/const TITLE = "([^"]+)";/)?.[1];
  const description = page.match(/const DESCRIPTION =\s*"([^"]+)";/)?.[1];
  const alt = page.match(/const OG_IMAGE = \{[\s\S]*?alt: "([^"]+)"/)?.[1];
  assert.ok(title && description && alt, "found the title, the description and the alt");
  for (const t of [title, description, alt]) {
    assert.doesNotMatch(t, /whale/i);
    assert.doesNotMatch(t, /[\u2013\u2014]/, "no dashes");
  }
  // the search phrase first, the brand last (Dec 16, 2026: "Bittensor Subnet Analytics"); was "Swarm Data Hub: " first
  assert.match(title, / \| Swarm Data Hub$/);
  assert.match(alt, /^Swarm Data Hub/);
  // the card's own text (its source; the PNG is rendered from it by render.mjs), comments aside
  const card = noComments(read("design-lab/landing/hub-og/share-og.html")).replace(/<script>[\s\S]*?<\/script>/g, "");
  assert.doesNotMatch(card, /whale/i);
  assert.match(card, /<h1 class="h">Swarm<br>Data Hub<\/h1>/);
});

test("no Swarm page promises the tracker: /join and the legal pages, their structured data, the hub's layout", () => {
  const files = [
    ...readdirSync(new URL("public/swarm-site/", root)).filter((f) => f.endsWith(".html")).map((f) => `public/swarm-site/${f}`),
    "design-lab/landing/swarm-site/structured-data.json",
    "app/(swarm)/layout.tsx",
  ];
  assert.ok(files.includes("public/swarm-site/index.html"), "the pitch at /join is checked");
  for (const f of files) assert.doesNotMatch(read(f), /whale/i, f);
});

/**
 * What the page loads and who reads it, from page.tsx parsed with the TypeScript compiler: every name its default export
 * declares (with the loader that fills it, for a call imported from lib/hub/sources or sources-*), how often the rest
 * of the file uses it and how often inside a JSX attribute (a component's prop); loader calls whose answer is thrown
 * away (a bare call, or a hole in a Promise.all binding); and the calls per loader.
 */
function pageReads(src) {
  const sf = ts.createSourceFile("page.tsx", src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const loaders = new Set();
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !/^@\/lib\/hub\/sources(-[a-z]+)?$/.test(st.moduleSpecifier.text)) continue;
    const named = st.importClause?.namedBindings;
    if (named && ts.isNamedImports(named)) for (const el of named.elements) loaders.add(el.name.text);
  }
  const page = sf.statements.find(
    (st) => ts.isFunctionDeclaration(st) && st.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) && st.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword),
  );
  assert.ok(page?.body, "found the page's default export");
  const loaderOf = (e) => (e && ts.isCallExpression(e) && ts.isIdentifier(e.expression) && loaders.has(e.expression.text) ? e.expression.text : null);
  const unwrap = (e) => (e && ts.isAwaitExpression(e) ? e.expression : e);
  const declared = [];
  const dropped = [];
  const calls = {};
  const visit = (node) => {
    const loader = loaderOf(node);
    if (loader) {
      calls[loader] = (calls[loader] ?? 0) + 1;
      if (ts.isExpressionStatement(node.parent) || ts.isVoidExpression(node.parent)) dropped.push(`${loader}()`);
    }
    if (ts.isVariableDeclaration(node)) {
      const init = unwrap(node.initializer);
      if (ts.isIdentifier(node.name)) declared.push({ name: node.name.text, decl: node.name, loader: loaderOf(init) });
      else if (ts.isArrayBindingPattern(node.name)) {
        // const [a, b] = await Promise.all([getA(), getB()]): each name with the loader at its place
        const all = init && ts.isCallExpression(init) && init.expression.getText(sf) === "Promise.all" && ts.isArrayLiteralExpression(init.arguments[0]) ? init.arguments[0].elements : [];
        all.forEach((e, i) => {
          const el = node.name.elements[i];
          if (loaderOf(e) && (!el || ts.isOmittedExpression(el))) dropped.push(`${loaderOf(e)}()`);
        });
        node.name.elements.forEach((el, i) => {
          if (ts.isBindingElement(el) && ts.isIdentifier(el.name)) declared.push({ name: el.name.text, decl: el.name, loader: loaderOf(all[i]) });
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(page.body);
  // a use: the name as a value, not a property's or a JSX attribute's own name and not the declaration itself
  const uses = new Map();
  const inJsxAttribute = (n) => {
    for (let p = n.parent; p; p = p.parent) if (ts.isJsxAttribute(p) || ts.isJsxSpreadAttribute(p)) return true;
    return false;
  };
  const count = (node) => {
    if (ts.isIdentifier(node)) {
      const p = node.parent;
      const isName =
        (ts.isPropertyAccessExpression(p) && p.name === node) ||
        ((ts.isPropertyAssignment(p) || ts.isJsxAttribute(p) || ts.isBindingElement(p) || ts.isVariableDeclaration(p) || ts.isParameter(p)) && p.name === node) ||
        ts.isImportSpecifier(p);
      if (!isName) {
        const u = uses.get(node.text) ?? { all: 0, jsx: 0 };
        u.all++;
        if (inJsxAttribute(node)) u.jsx++;
        uses.set(node.text, u);
      }
    }
    ts.forEachChild(node, count);
  };
  count(page.body);
  return { declared: declared.map((d) => ({ name: d.name, loader: d.loader, ...(uses.get(d.name) ?? { all: 0, jsx: 0 }) })), dropped, calls };
}

test("the page loads nothing it does not show: every read is used, and the whale read goes with its last reader", () => {
  // The check itself, on the shape a merge of this branch with hub-noperp leaves (both readers of `whales` gone, the
  // read still in Promise.all: 150 clearinghouseState, 300 Hyperliquid weight a regeneration for nothing; lint only
  // warns): it is caught, and so are a hole in the binding and a bare call.
  const merged = pageReads(`import { getMarks, getWhales } from "@/lib/hub/sources";
    export default async function HubPage() {
      const [marks, whales] = await Promise.all([getMarks(), getWhales()]);
      return <SentimentSection marks={marks} />;
    }`);
  assert.deepEqual(merged.declared, [
    { name: "marks", loader: "getMarks", all: 1, jsx: 1 },
    { name: "whales", loader: "getWhales", all: 0, jsx: 0 },
  ]);
  const holes = pageReads(`import { getMarks, getWhales } from "@/lib/hub/sources";
    export default async function HubPage() {
      getWhales();
      const [marks, ] = await Promise.all([getMarks(), getWhales()]);
      return <SentimentSection marks={marks} />;
    }`);
  assert.deepEqual(holes.dropped, ["getWhales()", "getWhales()"]);

  // the page: every name it declares is used (a read nobody uses still runs at every regeneration), and no loader's
  // answer is thrown away but the screener's preload (Screener.tsx awaits what it starts)
  const { declared, dropped, calls } = pageReads(read(`${HUB}HubPage.tsx`));
  assert.ok(declared.some((d) => d.loader === "getMarks") && declared.some((d) => d.name === "renderedAt"), "the parser found the page's reads");
  for (const d of declared) {
    assert.ok(d.all > 0, `page.tsx loads ${d.name}${d.loader ? ` (${d.loader})` : ""} at every regeneration and nothing reads it: delete the read and what only it used`);
  }
  assert.deepEqual(dropped.filter((c) => !/^preload[A-Z]/.test(c)), [], "a loader's answer is thrown away");
  // the whale read, were it loaded again, must reach a component; it is deleted (release candidate rel7, Dec 15, 2026),
  // so the page calls no getWhales at all (the next test)
  assert.ok(!calls.getWhales, "page.tsx calls getWhales()");
  if (calls.getWhales) {
    const w = declared.find((d) => d.loader === "getWhales");
    assert.ok(w && w.jsx > 0, "getWhales() is called but no component takes the whales: delete the whale read (HUB-NOTES, Whale tracker removed, Follow-up)");
  }
});

test("the whale read is deleted with its last reader: its loader, cache keys, parsers, types, source id, host and fixtures", () => {
  // the parsers and their constants (lib/hub/hyperliquid.ts); parseMarks and parseAllMids stay
  for (const gone of ["parseWhales", "pickWhaleCandidates", "hlpExclusions", "oldestStateTime", "LEADERBOARD_URL", "HLP_VAULT", "WHALE_ACCOUNTS"]) {
    assert.ok(!(gone in hyperliquid), `${gone} is gone`);
  }
  assert.equal(typeof hyperliquid.parseMarks, "function");
  assert.equal(typeof hyperliquid.parseAllMids, "function");
  // the source id and its age window
  assert.ok(!("whales" in AGE_NOTE_AFTER));
  assert.doesNotMatch(read("lib/hub/types.ts"), /SourceId = [^;]*"whales"/);
  // nothing in the app or lib/hub names the loader, its cache entries, its types, its requests or its host (comments
  // aside: the notes in sources.ts say what went and what it cost)
  const code = [...walk("app/"), ...walk("lib/")].filter((f) => /\.(tsx?|mjs|css)$/.test(f));
  assert.ok(code.includes("lib/hub/sources.ts") && code.includes(`${HUB}HubPage.tsx`));
  for (const f of code) {
    assert.doesNotMatch(
      noComments(read(f)),
      /\bgetWhales\b|whalesCached|candidatesCached|hub-whales-v|hub-whale-candidates-v|\bWhalesData\b|\bCoinSplit\b|\bWhaleCandidate\b|\bCoinLargest\b|clearinghouseState|vaultDetails|stats-data\.hyperliquid\.xyz/,
      f,
    );
  }
  // the info requests the hub sends now (hlInfo, in the Hyperliquid module and the loaders): the marks, the daily
  // candles and the live mids (weight 20, 20 plus 1 per 60 candles, and 2)
  const types = new Set();
  const hlFiles = code.filter((x) => /^lib\/hub\/(hyperliquid|sources[-a-z]*)\.ts$/.test(x));
  assert.ok(hlFiles.includes("lib/hub/sources-live.ts") && hlFiles.includes("lib/hub/sources-sentiment.ts"));
  for (const f of hlFiles) for (const [, t] of read(f).matchAll(/\{ type: "([A-Za-z]+)"/g)) types.add(t);
  assert.deepEqual([...types].sort(), ["allMids", "candleSnapshot", "metaAndAssetCtxs"]);
  // its fixtures
  for (const f of ["hl-hlp-exclusions-2026-12-02.json", "hl-leaderboard-2026-12-02.json.gz", "hl-leaderboard.json", "hl-states-2026-12-02.json.gz", "hl-states.json", "hl-vault-details.json", "hl-whale-states-2026-12-14.json.gz"]) {
    assert.ok(!existsSync(new URL(`tests/fixtures/hub/${f}`, root)), `${f} is gone`);
  }
});
