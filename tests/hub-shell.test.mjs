// The hub's shell after the "no sentences" round ("all of this extra text isn't useful at all"): the page title only,
// section heads that are a title and an updated time, and panels that are a header (title, meta, an info icon and a
// table icon), stat tiles, the controls and their keys, then the chart, with nothing under it. Every definition is in the
// footer's "Sources and method". Like the hub's other guards these read the sources; the TSX is parsed with the
// TypeScript compiler, so text is found by what it is (a JSX text node, a string rendered as a child), not by line.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { DCA_SOURCE, DCA_SOURCE_EARLY } from "../lib/hub/charts/dca.ts";
import { MOVER_FLOOR, subnetMoverFloor } from "../lib/hub/charts/heatmap.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const walk = (dir) =>
  readdirSync(new URL(dir, root), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(fileURLToPath(root), join(e.parentPath, e.name)).replace(/\\/g, "/"));

const HUB = "app/(swarm)/swarm/hub/";
const COMPONENTS = walk(`${HUB}_components/`).filter((f) => f.endsWith(".tsx"));
/** Where sentences may stay: the sale CTA, the footer, and a Bittensor announcement's own text
 * (DiscordText.tsx, the one panel with prose, by Jesus's request, Dec 15, 2026; its panel, Announcements.tsx, keeps
 * every rule here). */
const PROSE_OK = new Set(["SaleCta.tsx", "Footer.tsx", "DiscordText.tsx"]);
const PANEL_FILES = [`${HUB}HubPage.tsx`, ...COMPONENTS.filter((f) => !PROSE_OK.has(basename(f)))];
const LIB = walk("lib/hub/").filter((f) => f.endsWith(".ts"));

const words = (s) => s.replace(/\s+/g, " ").trim().split(" ").filter(Boolean).length;
const parse = (f) => ts.createSourceFile(f, read(f), ts.ScriptTarget.Latest, true, f.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

/** A string or template literal's text, each `${...}` as one word ("X"); null for anything else. */
function literal(node) {
  if (!node) return null;
  if (ts.isParenthesizedExpression(node)) return literal(node.expression);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map((s) => ` X ${s.literal.text}`).join("");
  return null;
}

function className(open, sf) {
  const a = open.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText(sf) === "className");
  if (!a || !a.initializer) return "";
  if (ts.isStringLiteral(a.initializer)) return a.initializer.text;
  return a.initializer.getText(sf);
}

// Text the reader does not see by default, or may see: inside the info and table disclosures (HowTo, TableView, any
// details), visually hidden (sr-only), the Unavailable cover (p-msg), an empty-data state (*-empty), a How item's text.
const HIDDEN_TAGS = new Set(["details", "HowTo", "TableView", "title", "desc"]);
const HIDDEN_CLASS = /(?:^|[\s"'`])(?:sr-only|p-msg|how)(?:$|[\s"'`])|-empty\b/;
const HIDDEN_PROPS = new Set(["text", "dd", "unavailableText", "caption", "summary"]);

/** Inline formatting that continues its parent's sentence ("<b>72</b> of 150 accounts"). */
const INLINE = new Set(["b", "strong", "em", "i", "span", "a", "data", "Fragment"]);
const hasJsx = (n) => ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n) || (ts.forEachChild(n, hasJsx) ?? false);

/**
 * Every text a TSX file renders as a JSX child (text nodes, and string or template literals in a child expression),
 * with whether it sits in a hidden context and the classes of the elements around it; plus, per element, its whole
 * line as the reader sees it (its text, inline children and literals joined, any other expression as one word), so a
 * sentence split by {expressions} is still one sentence. Attribute values are not rendered text, but JSX passed in an
 * attribute (tiles={<StatTiles />}, legend={<Legend />}) is.
 */
function jsxTexts(f) {
  const sf = parse(f);
  const out = [];
  const own = (children) =>
    children
      .map((ch) => {
        if (ts.isJsxText(ch)) return ch.text;
        if (ts.isJsxExpression(ch)) {
          if (!ch.expression) return "";
          const t = literal(ch.expression);
          return t !== null ? t : hasJsx(ch.expression) ? " " : " X ";
        }
        if (ts.isJsxElement(ch) && INLINE.has(ch.openingElement.tagName.getText(sf)) && !HIDDEN_CLASS.test(className(ch.openingElement, sf))) return own(ch.children);
        return " ";
      })
      .join("")
      .replace(/\s+/g, " ")
      .trim();
  const visit = (node, c) => {
    if (ts.isJsxFragment(node)) {
      const t = own(node.children);
      if (t) out.push({ text: t, hidden: c.hidden, classes: c.classes, tags: c.tags, at: `${f}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}` });
    }
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const open = ts.isJsxElement(node) ? node.openingElement : node;
      const tag = open.tagName.getText(sf);
      const cls = className(open, sf);
      c = { ...c, attr: false, child: false, tags: [...c.tags, tag], classes: [...c.classes, cls], hidden: c.hidden || HIDDEN_TAGS.has(tag) || HIDDEN_CLASS.test(cls) };
      const t = ts.isJsxElement(node) ? own(node.children) : "";
      if (t) out.push({ text: t, hidden: c.hidden, classes: c.classes, tags: c.tags, at: `${f}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}` });
    } else if (ts.isJsxAttribute(node)) {
      c = { ...c, attr: true, hidden: c.hidden || HIDDEN_PROPS.has(node.name.getText(sf)) };
    } else if (ts.isPropertyAssignment(node)) {
      c = { ...c, hidden: c.hidden || HIDDEN_PROPS.has(node.name.getText(sf)) };
    } else if (ts.isJsxExpression(node) && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      c = { ...c, attr: false, child: true };
    }
    const line = () => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
    if (ts.isJsxText(node)) {
      const t = node.text.replace(/\s+/g, " ").trim();
      if (t) out.push({ text: t, hidden: c.hidden, classes: c.classes, tags: c.tags, at: `${f}:${line()}` });
      return;
    }
    if (c.child && !c.attr) {
      const t = literal(node);
      if (t !== null) {
        if (t.trim()) out.push({ text: t.trim(), hidden: c.hidden, classes: c.classes, tags: c.tags, at: `${f}:${line()}` });
        return;
      }
    }
    ts.forEachChild(node, (ch) => visit(ch, c));
  };
  visit(sf, { attr: false, child: false, hidden: false, tags: [], classes: [] });
  return out;
}

/** Every object literal in a file with these properties, as { props: name -> initializer node, at }. */
function objects(f, need) {
  const sf = parse(f);
  const out = [];
  const visit = (node) => {
    if (ts.isObjectLiteralExpression(node)) {
      const props = new Map();
      for (const p of node.properties) if (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) props.set(p.name.getText(sf), p.initializer ?? p.name);
      if (need.every((k) => props.has(k))) out.push({ props, at: `${f}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}` });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

test("shell guard parses the hub's components", () => {
  assert.ok(PANEL_FILES.some((f) => f.endsWith("charts/ChartPanel.tsx")) && PANEL_FILES.some((f) => f.endsWith("BittensorSection.tsx")));
  assert.ok(!PANEL_FILES.some((f) => f.endsWith("SaleCta.tsx")));
  // the parser sees what it should: the footer's links, a visible unit
  const foot = jsxTexts(`${HUB}_components/Footer.tsx`);
  assert.ok(foot.some((t) => t.text === "Refund policy" && !t.hidden));
  const bt = jsxTexts(`${HUB}_components/BittensorSection.tsx`);
  assert.ok(bt.some((t) => !t.hidden && t.classes.includes("c-unit")), "the unit over the subnets grid is visible");
});

test("no question or answer lines: no .c-q, .c-a or .c-foot anywhere in the hub", () => {
  const left = [];
  for (const f of walk(HUB).filter((x) => /\.(tsx|css)$/.test(x))) {
    read(f)
      .split("\n")
      .forEach((l, i) => {
        if (/(?:className=\{?[`"'][^`"']*|\.)\bc-(?:q|a|foot)\b(?![-\w])/.test(l)) left.push(`${f}:${i + 1}: ${l.trim().slice(0, 60)}`);
      });
  }
  assert.deepEqual(left, [], "question, answer or footnote lines left");
});

test("no sentence above or below a plot: nothing over 6 words renders outside the info and table disclosures", () => {
  const long = new Set();
  // PageTabs is the pages' names, one link each, never over a plot (six pages since Dec 28, 2026)
  for (const f of PANEL_FILES.filter((x) => !x.endsWith("PageTabs.tsx"))) for (const t of jsxTexts(f)) if (!t.hidden && words(t.text) > 6) long.add(`${t.at}: "${t.text.slice(0, 70)}"`);
  assert.deepEqual([...long], [], "visible text over 6 words");
});

test("no prose paragraphs in panels: a <p> is the meta, the Unavailable cover, hidden, a chart's unit, a source line, a section's time or a picture on its way", () => {
  const ok = new Set(["p-meta", "p-msg", "sr-only", "sec-upd", "c-unit", "c-src", "scr-wait", "mf-wait"]);
  const bad = [];
  for (const f of PANEL_FILES) {
    const sf = parse(f);
    const visit = (node, hidden) => {
      if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
        const open = ts.isJsxElement(node) ? node.openingElement : node;
        const tag = open.tagName.getText(sf);
        const cls = className(open, sf);
        hidden = hidden || HIDDEN_TAGS.has(tag) || HIDDEN_CLASS.test(cls);
        if (tag === "p" && !hidden && !cls.split(/\s+/).some((c) => ok.has(c))) {
          bad.push(`${f}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1} <p className="${cls}">`);
        }
      }
      ts.forEachChild(node, (ch) => visit(ch, hidden));
    };
    visit(sf, false);
  }
  assert.deepEqual(bad, []);
});

test("source lines (.c-src): a name and a count, at most 5 words, never a sentence", () => {
  // every one-line source line, whatever classes it adds to c-src (Dec 15, 2026: Long vs short's line in parts left with
  // the Whale tracker; the panels' own lines, such as TAO perp's and the movers' floor, are held to the rule instead):
  // its text, a quoted string, or every value of a known expression ("{floor}" and "{dcaSource(r)}" had been read as
  // the one words "floor}" and "dcaSource(r)}"; review fix, Dec 15, 2026)
  const EXPRESSIONS = new Map([
    ["dcaSource(r)", [DCA_SOURCE, DCA_SOURCE_EARLY]],
    ["floor", [`${MOVER_FLOOR}+ vol`, `${subnetMoverFloor()}+ cap`, `${subnetMoverFloor(177)}+ cap`]],
  ]);
  const lines = [];
  for (const f of COMPONENTS) {
    for (const [, body] of read(f).matchAll(/<p className="c-src[^"]*">([^<]*)<\/p>/g)) {
      const t = body.trim();
      const quoted = /^\{\s*([`"])([^`"]*)\1\s*\}$/.exec(t);
      const expr = /^\{([^}]*)\}$/.exec(t);
      if (quoted) lines.push(quoted[2]);
      else if (expr) {
        const values = EXPRESSIONS.get(expr[1].trim());
        assert.ok(values, `${basename(f)}: a source line from {${expr[1]}}; add its values to this test`);
        lines.push(...values);
      } else lines.push(t);
    }
  }
  // a text line (the announcements') and both expression lines (TAO DCA's, the movers' floor) are read
  assert.ok(lines.includes("Bittensor Discord, #announce") && lines.includes(DCA_SOURCE) && lines.includes(`${MOVER_FLOOR}+ vol`), lines.join(" | "));
  for (const t of lines) {
    const w = t.replace(/\$\{[^}]*\}/g, "N");
    assert.ok(words(w) <= 5 && !/[.!?]$/.test(w), `"${t}"`);
  }
});

test("stat tiles: every label is at most 4 words, no trailing colon", () => {
  const found = [];
  for (const f of [...COMPONENTS, ...LIB]) {
    for (const o of objects(f, ["label", "value"])) {
      const label = literal(o.props.get("label"));
      if (label === null) continue;
      found.push(label);
      assert.ok(words(label) <= 4, `${o.at}: tile label "${label}" is over 4 words`);
      assert.ok(!/:\s*$/.test(label), `${o.at}: tile label "${label}" ends with a colon`);
    }
  }
  assert.ok(found.length >= 15, `${found.length} tile labels found`);
  // StatTiles' own contract says so too
  assert.match(read(`${HUB}_components/charts/StatTiles.tsx`), /at most 4 words, no colon/);
});

test("units over a chart: a short label, never a sentence (.c-unit, the screener's spark header)", () => {
  const units = [];
  for (const f of COMPONENTS) for (const t of jsxTexts(f)) if (!t.hidden && t.classes.some((c) => /\bc-unit\b/.test(c))) units.push(t.text);
  for (const f of LIB) for (const [, u] of read(f).matchAll(/export const (?:MULTIPLES_UNIT|EMISSION_UNIT|EMISSION_UNIT_TAO|SPARK_LABEL|HALVING_LABEL) = "([^"]*)"/g)) units.push(u);
  assert.ok(units.length >= 5, `${units.length} units`);
  // one to three words, or (Dec 14, 2026, honest labels) what a chart shows and its measure after one comma:
  // "Price in TAO, % change", "Emission share, TAO and USD a day"; at most 7 words, no sentence punctuation
  for (const u of units) {
    const parts = u.split(",");
    assert.ok(words(u) >= 1 && words(u) <= 7 && parts.length <= 2 && !/[.!?;:]$/.test(u), `"${u}"`);
    if (parts.length === 1) assert.ok(words(u) <= 3, `"${u}"`);
  }
  assert.ok(units.includes("Price in TAO, % change") && units.includes("Emission share, TAO and USD a day"), units.join(" / "));
});

test("no triangles: changes are sign and colour only, in the sources and the CSS", () => {
  const left = [];
  for (const f of [...walk(HUB).filter((x) => /\.(tsx|css)$/.test(x)), ...LIB]) {
    read(f)
      .split("\n")
      .forEach((l, i) => {
        if (/[\u25B2\u25BC\u25B4\u25BE]|\.tri\b|className="tri"/.test(l)) left.push(`${f}:${i + 1}`);
      });
  }
  assert.deepEqual(left, []);
});

test("legend keys: one or two words each", () => {
  const bad = new Set();
  for (const f of COMPONENTS) {
    for (const o of objects(f, ["label", "shape"])) {
      const label = literal(o.props.get("label"));
      if (label !== null && words(label) > 2) bad.add(`${o.at}: "${label}"`);
    }
    for (const t of jsxTexts(f)) if (t.classes.some((c) => /\blegend\b/.test(c)) && words(t.text) > 2) bad.add(`"${t.text}" (${t.at.replace(/:\d+$/, "")})`);
  }
  assert.deepEqual([...bad], []);
});

test("stat tiles: never gold, real text, the delta chips in the long and short tokens", () => {
  const css = read(`${HUB}stat-tiles.css`);
  const code = css.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/gold|#F5C542|#D99A1E/i.test(code), "no gold in the tile CSS");
  const tsx = read(`${HUB}_components/charts/StatTiles.tsx`).replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/gold|#F5C542|#D99A1E|<img|dangerouslySetInnerHTML/i.test(tsx), "tiles are text, never gold");
  // the chip: green or red text on its side's tint, by direction or by side
  assert.match(code, /\.tile-d\.up, \.tile-d\.long \{ color: var\(--viz-long\); background: var\(--viz-long-wash\); \}/);
  assert.match(code, /\.tile-d\.down, \.tile-d\.short \{ color: var\(--viz-div-neg-3\); background: var\(--viz-short-wash\); \}/);
  // a value may take its side's or direction's colour
  assert.match(code, /\.tone-long \.tile-n, \.tone-up \.tile-n \{ color: var\(--viz-long\); \}/);
  assert.match(code, /\.tone-short \.tile-n, \.tone-down \.tile-n \{ color: var\(--viz-div-neg-3\); \}/);
  // the palette: the Terminal's own green and red, since the hub is its other side (Dec 31, 2026)
  const tokens = read(`${HUB}viz-tokens.css`);
  assert.match(tokens, /--viz-long: #30D158;/i);
  assert.match(tokens, /--viz-short: #FF4245;/i);
  // the value: bold, tabular, text colour, 26 px on a full desktop panel, 24 on a half panel, 20 on phones
  assert.match(code, /\.tile-v \{[^}]*font: 700 26px[^}]*tabular-nums[^}]*color: var\(--swarm-text\)/);
  assert.match(code, /@container \(max-width: 879px\) \{ \.tile-v \{ font-size: 24px; \} \}/);
  assert.match(code, /@container \(max-width: 439px\) \{[\s\S]*?\.tile-v \{ font-size: 20px/);
  assert.ok(!/@container \(max-width: (?:4[4-9]\d|[5-9]\d\d)px\) \{[^@]*\.tile-v \{ font-size: (?:1\d|2[0-3])px/.test(code), "no desktop-width panel gets a phone-size value");
  // missing data is the hub's muted n/a, never a dash
  assert.match(tsx, /<span className="tile-na">n\/a<\/span>/);
  assert.ok(read(`${HUB}HubPage.tsx`).includes('import "./stat-tiles.css"'), "page.tsx loads the tile CSS");
});

test("chart panel: tiles after the header, no question / answer / footnote, the figure labelled by the panel title", () => {
  const src = read(`${HUB}_components/charts/ChartPanel.tsx`);
  const type = /export type ChartPanelProps = \{([\s\S]*?)\n\};/.exec(src)[1];
  assert.match(type, /\btiles\?: ReactNode;/);
  for (const gone of ["question", "answer", "foot"]) assert.ok(!new RegExp(`\\b${gone}\\??:`).test(type), `ChartPanel still takes ${gone}`);
  // the figure: the tiles' row (tiles, then the controls) first, then the unit, the chart, the closed disclosures
  assert.match(src, /<figure className="c-body" aria-labelledby=\{`\$\{props\.id\}-t`\}>\s*\{props\.tiles \|\| props\.controls \? \(\s*<div className="c-top">\s*\{props\.tiles\}\s*\{props\.controls \? <div className="ctrls">/);
  const order = ['className="c-top"', 'className="c-bar"', "{props.children}", "<ChartMore"].map((x) => src.indexOf(x));
  assert.ok(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1])), `order ${order}`);
  const shell = read(`${HUB}_components/PanelShell.tsx`);
  assert.match(shell, /const titleId = `\$\{props\.id\}-t`;/);
  assert.match(shell, /<h3 className="p-title" id=\{titleId\}>/);
  // no panel passes the old props
  for (const f of COMPONENTS) {
    for (const [tag] of read(f).matchAll(/<ChartPanel\b[\s\S]*?>/g)) assert.ok(!/\b(?:question|answer|foot)=/.test(tag), `${f}: ChartPanel ${tag.slice(0, 60)}`);
  }
});

test("no panel of the hub explains itself, nor do Trending, Crypto and Portfolio (Jesus, Dec 30, 2026)", () => {
  // the info icons and the folds at the foot of those pages came off; the table view's icon stays. HowTo.tsx itself
  // serves the burns, gamma and Venice pages
  for (const f of [`${HUB}HubPage.tsx`, ...COMPONENTS]) assert.ok(!/<HowTo\b|\bhow=\{/.test(read(f)), f);
  for (const f of ["trending/_views/Trending.tsx", "crypto/_views/Crypto.tsx", "portfolio/_views/PortfolioView.tsx"]) {
    assert.ok(!/<details|How to read/.test(read(`app/(swarm)/swarm/${f}`)), f);
  }
});

test("info and table: native details whose summaries are labelled icon buttons in the header", () => {
  const how = read(`${HUB}_components/charts/HowTo.tsx`);
  const tv = read(`${HUB}_components/charts/TableView.tsx`);
  assert.match(how, /<details className="how">\s*<summary className="p-tool" aria-label="How to read this"[^>]*>\s*<InfoIcon \/>/);
  assert.match(tv, /<details className="tv">\s*<summary className="p-tool" aria-label=\{summary\}[^>]*>\s*<TableIcon \/>/);
  assert.match(tv, /summary = "Show as table"/);
  // the summaries hold no visible words (an icon only)
  for (const f of ["HowTo.tsx", "TableView.tsx"]) {
    const texts = jsxTexts(`${HUB}_components/charts/${f}`).filter((t) => t.tags.includes("summary"));
    assert.deepEqual(texts, [], `${f}: words in the summary`);
  }
  const icons = read(`${HUB}_components/charts/Icons.tsx`);
  assert.ok((icons.match(/aria-hidden="true"/g) || []).length >= 2 && /currentColor/.test(icons), "decorative inline SVG in currentColor");
  // placed against the panel, 32 px or more, a visible focus ring, the header's room kept free
  const css = read(`${HUB}hub.css`);
  assert.match(css, /\.panel \{ position: relative;/);
  assert.match(css, /\.p-tool \{\s*position: absolute;[^}]*width: 32px; height: 32px;/);
  assert.match(css, /\.p-tool:focus-visible \{ outline: 2px solid var\(--swarm-text\)/);
  assert.match(css, /\.panel:has\(\.p-body \.p-tool\) > \.p-head \{ padding-right: \d+px; \}/);
  // nothing under the plot while closed
  assert.match(css, /\.c-more \{ display: flex; flex-direction: column; \}/);
  assert.ok(!/details\.(?:tv|how) summary::before/.test(css), "no text-link chevrons left");
});

test("page and sections: the h1 only, title and time only, no Sources and method (Jesus, Dec 28, 2026: \"just huge bloat\")", () => {
  const page = read(`${HUB}HubPage.tsx`);
  // the search phrase alone (Dec 22, 2026: "Swarm data hub:" left it), its Updated stamp beside it, one h1
  // since Dec 31, 2026 it is for screen readers and search: the bar's switch, Trade or Analytics, says where one is
  assert.match(page, /<h1 className="sr-only">Bittensor Analytics<\/h1>\s*<div className="ab">\s*<PartSwitch \/>\s*<PartPanels \/>\s*\{updated\}\s*<\/div>/);
  assert.equal((page.match(/<h1\b/g) || []).length, 1, "one h1");
  assert.ok(!/intro-(?:wide|phone)/.test(page + read(`${HUB}hub.css`)), "no intro line");
  const section = read(`${HUB}_components/Section.tsx`);
  assert.ok(!/sec-line|lineOnPhones|definitions|<details|sec-n\b/.test(section), "a section head is its title and its updated time");
  assert.match(section, /<h2 className="sec-t" id=\{h\}>\s*\{props\.title\}\s*<\/h2>/);
  // the stamp is absolute; with `live` it moves to the live numbers' read time once they are newer (LiveClock.tsx)
  assert.match(section, /<p className="sec-upd">Updated \{live \? <LiveClock source=\{live\} at=\{at\} \/> : etClock\(at\)\}<\/p>/);
  assert.match(section, /<Updated at=\{props\.updated\} live=\{props\.live\} \/>/);
  assert.ok(!/sec-line/.test(read(`${HUB}hub.css`)));
  for (const f of COMPONENTS) for (const [tag] of read(f).matchAll(/<Section\b[^>]*>/g)) assert.ok(!/\b(?:line|lineOnPhones|definitions)=/.test(tag), `${f}: ${tag}`);
  // the footer: the disclaimer and the links, no list of definitions, and none kept in the code
  assert.match(page, /<Footer links=\{links\} \/>/);
  const foot = read(`${HUB}_components/Footer.tsx`);
  assert.ok(!/<details|<dl|method/i.test(foot));
  assert.ok(!existsSync(new URL("../lib/hub/definitions.ts", import.meta.url)));
  for (const f of [...LIB, ...walk(HUB)]) assert.ok(!/_DEFINITIONS\b|Sources and method/.test(read(f).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "")), f);
  // the disclaimer: the footer, nowhere else
  for (const f of [`${HUB}HubPage.tsx`, ...COMPONENTS]) {
    const text = read(f);
    const uses = /\bDISCLAIMER\b/.test(text) || /not financial advice/i.test(text);
    if (uses) assert.ok(/Footer\.tsx$/.test(f), `${f} shows the disclaimer`);
  }
});

test("the free pages from a member's page: in the menu at the side, in the bar at the foot of a phone's screen (Dec 28 and 30, 2026)", () => {
  const nav = read(`${HUB.replace(/hub\/$/, "")}_member/MemberNav.tsx`);
  for (const [key, name] of [["terminal", "Terminal"], ["portfolio", "Portfolio"], ["subnets", "Subnets"], ["trending", "Trending"], ["whales", "Whale Watch"], ["crypto", "Crypto"], ["affiliate", "Affiliate"], ["price", "TAO Price"], ["burns", "Burns"], ["gamma", "Gamma"], ["venice", "Venice"], ["tierlist", "Tier List"]]) {
    assert.ok(nav.includes(`{ key: "${key}", label: "${name}", `) && nav.includes(`href: links.${key} }`), name);
  }
  // each page once, under one name (Jesus, Dec 30, 2026, on Scores and Trade or Hold: one table)
  assert.ok(!/Scores|Trade or Hold/.test(nav));
  // the hub is the Terminal's other side, and from a page beside the Terminal it is one tap as well (Dec 31, 2026)
  assert.ok(nav.includes('{ key: "hub", label: "Analytics", href: links.hub }'));
  assert.ok(!/use client|popover/i.test(nav.replace(/\/\*[\s\S]*?\*\//g, "")), "plain links");
  const css = read(`${HUB}hub.css`).replace(/\/\*[\s\S]*?\*\//g, "");
  // the flame is a picture, not a gold one
  assert.ok(!/--swarm-gold|#F5C542/i.test(css.match(/--burns-flame:[^;]*;/)[0]), "no gold in the flame");
  // both hosts' links lead to the burns page
  const links = read("lib/hub/links.ts");
  assert.match(links, /burns: "\/burns"/);
  assert.match(links, /burns: "\/swarm\/burns"/);
});

test("the members' menu: at the side of every page from 1,024 px, the Terminal's own bar left as it is", () => {
  const SW = HUB.replace(/hub\/$/, "");
  const css = read(`${SW}_member/nav.css`).replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(css, /^\.mn \{ display: none; \}$/m, "a visitor, a phone and the Terminal have none");
  for (const rule of css.matchAll(/([^{}]*\.mn(?![\w-])[^{}]*)\{ display: flex;/g)) assert.match(rule[1], /html\[data-in\] :is\(\.gam:not\(\.tmv\), \.burns\) > \.pt-bar \.mn /);
  assert.match(css, /html\[data-in\]:not\(:has\(\.tmv\)\) \{ --side: 88px; \}/);
  assert.match(css, /@media \(min-width: 1280px\) \{\s*html\[data-in\]:not\(:has\(\.tmv\)\) \{ --side: 216px; \}/);
  assert.match(css, /html\[data-in\]:not\(:has\(\.tmv\)\) body:has\(\.pt-bar\) \{ padding-left: var\(--side\); \}/);
  assert.ok(!/gold|F5C542|gradient\(/i.test(css));
  // it is in the shared bars, and not where the Terminal gives its own row
  assert.match(read(`${SW}gamma/_components/GammaBarTop.tsx`), /\{tabs \? null : <MemberNav links=\{links\} here=\{here\} \/>\}/);
  assert.match(read(`${SW}burns/_components/BurnsBar.tsx`), /<MemberNav links=\{links\} here="burns" \/>\s*<\/header>/);
});

test("the bar at the foot of a phone's screen (Jesus, Dec 28, 2026: \"On mobile I should have tabs segmented and more easily accessed\")", () => {
  const SW = HUB.replace(/hub\/$/, "");
  const src = read(`${SW}_member/TabBar.tsx`);
  assert.ok(!/use client/.test(src), "plain links and a native popover, no script");
  // five places, Apple's own limit, the Terminal in the middle and filled in for everyone (Dec 30, 2026); the rest behind the
  // button at the top (the look only: proxy.ts opens the members' pages)
  assert.match(src, /\["out", \["price", "burns", "terminal", "gamma", "subnets"\]\],\s*\["in", \["portfolio", "subnets", "terminal", "trending", "whales"\]\],/);
  // Venice's burns are in both lists (Dec 28, 2026): the bar has its five
  assert.equal(src.split('className="tb-venice" href={links.venice}').length, 3);
  assert.match(src, /aria-current=\{k === here \? "page" : undefined\}/);
  assert.match(src, /export function MoreButton\(\) \{\s*return \(\["out", "in"\] as const\)\.map\(\(who\) => \(\s*<button key=\{who\} type="button" className=\{`tb-menu tb-menu-\$\{who\}`\} popoverTarget=\{`tb-\$\{who\}`\}>/);
  for (const f of [`${SW}burns/_components/BurnsBar.tsx`, `${SW}gamma/_components/GammaBarTop.tsx`]) assert.equal(read(f).split("<MoreButton />").length, 2, f);
  assert.match(src, /<form action=\{SIGN_OUT\} method="post">/, "no link signs anyone out");
  const css = read(`${SW}_member/tabbar.css`).replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(css, /html:not\(\[data-in\]\) \.tb-out, html\[data-in\] \.tb-in \{ display: grid; \}/);
  assert.match(css, /html\[data-in\] \.tb-menu-out, html:not\(\[data-in\]\) \.tb-menu-in \{ display: none; \}/);
  // the page ends above it, on phones with a home bar too, and from 1,024 px there is none
  assert.match(css, /html:has\(\.tb\) \{ --tabbar: calc\(57px \+ env\(safe-area-inset-bottom, 0px\)\); \}\s*html:has\(\.tb\) body \{ padding-bottom: var\(--tabbar\); \}/);
  assert.match(css, /^html \{ --tabbar: 0px; \}$/m);
  assert.ok(!/gold|F5C542/i.test(css));
  // on every page with the shared bar, once
  assert.doesNotMatch(read(`${HUB}HubPage.tsx`), /<TabBar /, "the hub is under the Terminal's bar, which has it");
  assert.match(read(`${SW}burns/_components/BurnsBar.tsx`), /<\/header>\s*<TabBar links=\{links\} here="burns" \/>/);
  assert.match(read(`${SW}gamma/_components/GammaBarTop.tsx`), /<\/header>\s*<TabBar links=\{links\} here=\{here\} \/>/);
});

test("Burns, Gamma, Venice, Subnets and Tier list side by side at the top of those pages (Dec 22, 24, 26 and 28, 2026), the open one marked", () => {
  const tabs = read(`${HUB}_components/PageTabs.tsx`);
  // Price first since Dec 28, 2026 (Jesus: "just have the page be a general Bittensor price watch")
  assert.match(tabs, /<nav className="pt" aria-label="Swarm pages">\s*<a className="pt-term" href=\{links\.terminal\} aria-current=\{here === "terminal" \? "page" : undefined\}>\s*Terminal\s*<\/a>\s*<a className="pt-price" href=\{links\.price\} aria-current=\{here === "price" \? "page" : undefined\}>\s*Price\s*<\/a>/);
  assert.match(tabs, /className="pt-burns" href=\{links\.burns\} aria-current=\{here === "burns" \? "page" : undefined\}>\s*Burns\s*<\/a>\s*<a className="pt-gamma" href=\{links\.gamma\} aria-current=\{here === "gamma" \? "page" : undefined\}>\s*Gamma\s*<\/a>\s*<a className="pt-venice" href=\{links\.venice\} aria-current=\{here === "venice" \? "page" : undefined\}>\s*Venice\s*<\/a>\s*<a className="pt-subs" href=\{links\.subnets\} aria-current=\{here === "subnets" \? "page" : undefined\}>\s*Subnets\s*<\/a>\s*<a className="pt-tiers" href=\{links\.tierlist\} aria-current=\{here === "tierlist" \? "page" : undefined\}>\s*Tier List\s*</);
  assert.ok(!/use client/.test(tabs), "plain links, no script");
  const SW = HUB.replace(/hub\/$/, "");
  assert.match(read(`${SW}burns/_components/BurnsBar.tsx`), /<header className="bb pt-bar">\s*<a [\s\S]*?<\/a>\s*<PageTabs links=\{links\} here="burns" \/>\s*<nav /);
  // a member's page on a phone: its name beside the mark, the big one kept for screen readers only (Dec 28, 2026)
  assert.match(read(`${SW}gamma/_components/GammaBarTop.tsx`), /\{now \? <span className="ga-name" aria-hidden="true">\{now\}<\/span> : null\}/);
  assert.match(read(`${SW}subnets/_views/SubnetsView.tsx`), /here="subnets" title="Subnets" \/>/);
  const bar = read(`${SW}_member/tabbar.css`);
  assert.match(bar, /\.ga-name, [^{]*\{ display: none; \}/);
  assert.match(bar, /html\[data-in\] \.gam:not\(\.mp\)/);
  const win = read(`${SW}_member/Window.tsx`);
  assert.match(win, /pointerType !== "mouse" && matchMedia\("\(max-width: 767px\)"\)/, "a finger pulls a window down to close it, on a phone only");
  assert.match(read(`${SW}gamma/_components/GammaBarTop.tsx`), /\{tabs \?\? <PageTabs links=\{links\} here=\{here\} \/>\}/);
  // only the Terminal has something else there: the members' pages, so that its tiles start higher (Dec 29, 2026)
  // and before them its own two sides, Trade and Analytics (Dec 31, 2026)
  assert.match(read(`${SW}terminal/_views/DeskView.tsx`), /<GammaBarTop links=\{links\} live here="terminal" tabs=\{<><DeskSwitch trade=\{links\.terminal\} analytics=\{links\.hub\} \/><MemberTabs links=\{links\} \/><\/>\} tools=\{<OnTrade><EditBar \/><\/OnTrade>\} \/>/);
  assert.match(read(`${SW}tierlist/page.tsx`), /<GammaBarTop links=\{links\} here="tierlist" \/>/);
  // the Terminal is what a subscription is for: filled in, first on every page, and never twice on one (Dec 30, 2026)
  const mem = read(`${SW}_member/MemberTabs.tsx`);
  assert.ok(!/label: "Terminal"/.test(mem));
  assert.equal(read(`${SW}_member/MemberNav.tsx`).split("links.terminal").length, 2);
  assert.match(read(`${SW}_member/nav.css`), /\.mem-nav \.mn-terminal \{ background: #F5F5F7; color: #0B0B0D; \}/);
  // the marks are the hub's, drawn once, and no gold
  const css = read(`${HUB}page-tabs.css`);
  assert.ok(!/data:image|gold|F5C542/i.test(css.replace(/\/\*[\s\S]*?\*\//g, "")));
  assert.match(read(`${HUB}hub.css`), /\.pt, \.pr, \.fp, \.tb, \.tb-sheet, \.mb-tabs, \.mn \{\s*--burns-flame:[^\n]*\n\s*--gamma-mark:[^\n]*\n\s*--venice-mark:[^\n]*\n\s*--tiers-mark:[^\n]*\n\s*--price-mark:[^\n]*\n\s*--subs-mark:/);
});

test("the panels' list is the row under the switch alone: no menu repeats it (Dec 29, 2026)", () => {
  assert.doesNotMatch(read(`${HUB.replace(/hub\/$/, "")}_member/MemberNav.tsx`), /PARTS|<details/);
  assert.doesNotMatch(read(`${HUB}hub.css`), /\.nav-(?:list|it|g|p|sub)\b|\.side-nav/);
});

test("a part that breaks stays in its own place: every chart, every window, every tile and panel (Jan 1, 2027)", () => {
  const SW = HUB.replace(/hub\/$/, "");
  const safe = read(`${SW}terminal/_components/Safe.tsx`);
  // another subnet, coin or wallet in the same place starts anew
  assert.match(safe, /if \(this\.state\.broken && was\.of !== this\.props\.of\) this\.setState\(\{ broken: false \}\);/);
  assert.match(read(`${SW}_member/Window.tsx`), /<Safe of=\{at\} note="mw-note">\{children\}<\/Safe>/);
  assert.match(read(`${SW}subnets/_components/CandleView.tsx`), /return <Safe of=\{props\.name\} box="cc cc-empty"><Chart \{\.\.\.props\} \/><\/Safe>;/);
  assert.match(read(`${SW}portfolio/_components/WorthNow.tsx`), /<Safe><WorthChart /);
  assert.match(read(`${SW}terminal/_components/Terminal.tsx`), /<Safe key=/);
  assert.match(read(`${HUB}_components/PanelShell.tsx`), /<Safe note="p-msg">/);
});
