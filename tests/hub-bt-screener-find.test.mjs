// Subnet screener, Dec 16, 2026 (Jesus: "Subnet screener is a really long scroll to get to the bottom on mobile. We
// might need a way to condense it to the top performing on the metric they want to track and then a show more button
// for the rest? Maybe a little search bar if they wanna lookup a specific subnet"): the top 10 by the chosen sort at
// every width, "Show all", and a search by subnet number or name (lib/hub/bittensorScreener.ts parseFind, findMatch,
// findItems, findWords; app/(swarm)/swarm/hub/_components/ScreenerTable.tsx; hub.css). Fixture: the Subnet heatmap's
// 132 items of Dec 4, 2026 (real names: "404-GEN" SN17, "rec4ll" SN31, "Tag101" SN101, "Chutes" SN64, "Targon" SN4).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SCR_FIRST, findItems, findMatch, findWords, moreWords, parseFind, sortItems } from "../lib/hub/bittensorScreener.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const fx = JSON.parse(read("tests/fixtures/hub/bt-heatmap-items-2026-12-04.json"));
// in the screener's default order (market cap, high to low), as the table lists them
const rows = sortItems(fx.items, "marketCapTao", "desc");
const ids = (raw) => findItems(rows, raw).map((r) => r.netuid);

test("fold: the top 10 by the chosen sort first, then Show all; the button's words", () => {
  assert.equal(SCR_FIRST, 10);
  assert.equal(moreWords(false, 139), "Show all 139 subnets");
  assert.equal(moreWords(true, 139), "Show top 10");
  assert.equal(rows.length, 132);
  // a sort's top 10 are its first ten rows (1D, high to low, differs from market cap's)
  const d1 = sortItems(fx.items, "d1", "desc").slice(0, SCR_FIRST).map((r) => r.netuid);
  assert.equal(d1.length, 10);
  assert.notDeepEqual(d1, rows.slice(0, SCR_FIRST).map((r) => r.netuid));
});

test("search: a subnet number in any of its forms matches that netuid exactly", () => {
  for (const raw of ["64", "SN64", "sn64", "sn 64", "SN 64", "#64", "# 64", "  64  ", " Sn64\t"]) {
    const bare = /^\s*64\s*$/.test(raw);
    assert.deepEqual(parseFind(raw), { text: raw.trim().replace(/\s+/g, " ").toLowerCase(), netuid: 64, inName: bare }, JSON.stringify(raw));
    assert.deepEqual(ids(raw), [64], JSON.stringify(raw));
  }
  // by number, never by a longer number that contains it
  const pair = [{ netuid: 164, name: "Alpha" }, { netuid: 64, name: "Beta" }, { netuid: 6, name: "Gamma" }];
  assert.deepEqual(findItems(pair, "64").map((r) => r.netuid), [64]);
  assert.deepEqual(findItems(pair, "sn6").map((r) => r.netuid), [6]);
  assert.equal(findMatch({ netuid: 64, name: "Chutes" }, parseFind("SN 64")), true);
  assert.equal(findMatch({ netuid: 65, name: "Chutes" }, parseFind("SN 64")), false);
});

test("search: other text matches part of the name, case and outer spaces aside", () => {
  assert.deepEqual(ids("Chutes"), [64]);
  assert.deepEqual(ids("CHUTES"), [64]);
  assert.deepEqual(ids("  chutes "), [64]);
  assert.deepEqual(ids("chut"), [64], "part of a name");
  assert.deepEqual(ids("tar"), [4]);
  assert.deepEqual(ids("Data Universe"), [13]);
  assert.deepEqual(ids("data   universe"), [13], "spaces inside collapse to one");
  // several matches keep the table's order (market cap, high to low)
  const ai = ids("ai");
  assert.deepEqual([...ai].sort((a, b) => a - b), [32, 33, 45, 60, 83, 85, 102, 111, 115]);
  assert.deepEqual(ai, rows.filter((r) => ai.includes(r.netuid)).map((r) => r.netuid));
  assert.deepEqual(parseFind("Chutes"), { text: "chutes", netuid: null, inName: true });
});

test("search: a number also finds the names that contain it", () => {
  // "4": SN4 by its number, 404-GEN and rec4ll by their names, in the table's order
  assert.deepEqual([...ids("4")].sort((a, b) => a - b), [4, 17, 31]);
  // "404": no SN404, so 404-GEN alone; "101": Tag101 is SN101, listed once
  assert.deepEqual(ids("404"), [17]);
  assert.deepEqual(ids("101"), [101]);
  // "SN17", "sn 17" and "#17" name a number only: SN17 (404-GEN), never a name with "sn17" or "17" in it
  const named = [{ netuid: 17, name: "404-GEN" }, { netuid: 33, name: "SN33" }, { netuid: 3, name: "Model 17" }];
  for (const raw of ["SN17", "sn 17", "#17"]) assert.deepEqual(findItems(named, raw).map((r) => r.netuid), [17], raw);
  assert.deepEqual(findItems(named, "17").map((r) => r.netuid), [17, 3], "a bare number: the netuid and the names");
  // a name that is itself a subnet number ("SN33" was SN33's name on Dec 16): "sn3" is SN3, "sn" alone is text
  assert.deepEqual(findItems(named, "sn3").map((r) => r.netuid), [3]);
  assert.deepEqual(findItems(named, "SN").map((r) => r.netuid), [33]);
});

test("search: no match, an empty field and the screen reader's count", () => {
  assert.deepEqual(ids("zzzz"), []);
  assert.deepEqual(ids("SN999"), []);
  assert.equal(parseFind(""), null);
  assert.equal(parseFind("   "), null);
  // no query: the very same rows (the fold applies, not a search)
  assert.equal(findItems(rows, ""), rows);
  assert.equal(findItems(rows, " \t "), rows);
  assert.equal(findWords(0), "No subnet matches");
  assert.equal(findWords(1), "1 subnet matches");
  assert.equal(findWords(12), "12 subnets match");
  for (const t of [findWords(0), findWords(1), findWords(12), moreWords(false, 139), moreWords(true, 139)]) {
    assert.ok(!/[\u2013\u2014]/.test(t), `no en or em dash: ${t}`);
  }
});

test("the table: the fold yields to a search, the field is labelled, typed search, no autocomplete, a live count", () => {
  const src = read("app/(swarm)/swarm/hub/_components/ScreenerTable.tsx");
  // the server and hydration render the field empty: the same markup on both
  assert.match(src, /const \[find, setFind\] = useState\(""\);/);
  assert.match(src, /const shown = useMemo\(\(\) => findItems\(sorted, find\), \[sorted, find\]\);/);
  assert.match(src, /const more = !searching && i >= SCR_FIRST \? "r-more" : "";/);
  assert.match(src, /\{!searching && items\.length > SCR_FIRST \? \(/);
  assert.match(src, /\{moreWords\(all, items\.length\)\}/);
  assert.match(src, /<label className="sr-only" htmlFor=\{findId\}>\s*Search subnets\s*<\/label>/);
  for (const attr of ['type="search"', 'enterKeyHint="search"', 'autoComplete="off"', "id={findId}"]) assert.ok(src.includes(attr), attr);
  assert.match(src, /<span className="sr-only" role="status">\s*\{searching \? findWords\(shown\.length\) : ""\}\s*<\/span>/);
  assert.match(src, /e\.key === "Escape" && find/);
  assert.match(src, /aria-label="Clear search"/);
  assert.match(src, /\{searching && shown\.length === 0 \? <div className="scr-none">\{findWords\(0\)\}<\/div> : null\}/);
  // an open detail follows its row: it is drawn inside the shown rows' loop only
  assert.match(src, /\{shown\.map\(\(r, i\) => \{[\s\S]*?\{open \? \([\s\S]*?<SubnetDetail/);
});

test("the field's CSS: hidden without JavaScript like the fold's button, 16 px text or more, its own line on phones", () => {
  const css = read("app/(swarm)/swarm/hub/hub.css");
  assert.ok(css.includes("html:not([data-js]) .more-btn { display: none; }"));
  assert.ok(css.includes("html:not([data-js]) .scr-find { display: none; }"));
  // every font size set on the input: 16 px or more, so iOS Safari never zooms in on focus
  const sizes = [...css.matchAll(/\.scr-find input \{([^}]*)\}/g)].flatMap(([, body]) =>
    [...body.matchAll(/font(?:-size)?:\s*([^;]+);/g)].map(([, v]) => Number((v.match(/(\d+(?:\.\d+)?)px/) || [])[1])),
  );
  assert.ok(sizes.length >= 1, "a font size is set");
  for (const s of sizes) assert.ok(s >= 16, `font-size ${s}px`);
  // under 1,024 px a full line after Sort by, the direction and the switch; from 1,024 px beside the switch, one line
  assert.match(css, /\.scr-find \{\s*position: relative; display: flex; align-items: center; flex: 1 1 100%; order: 1;/);
  assert.match(css, /@media \(min-width: 1024px\) \{\s*\.scr-find \{ flex: 0 0 220px; order: 0;/);
  assert.match(css, /html\[data-js\] \.scr-tools \{ position: absolute; z-index: 2; top: 9px; right: 56px; flex-wrap: nowrap;/);
  // a screener under 350 px (a 360 px phone): Sort by on one line, the search and the switch on the next (two lines)
  assert.match(css, /@container scr \(max-width: 349px\) \{\s*\.scr-sort \{ flex: 1 0 100%; \}\s*\.scr-find \{ flex: 1 1 0; \}\s*\.scr-unit \{ order: 2; \}\s*\}/);
  // the browser's own clear icon is hidden: one clear button
  assert.match(css, /\.scr-find input::-webkit-search-cancel-button/);
  // never the brand gold in the control
  const block = css.slice(css.indexOf("/* the search (Dec 16, 2026)"), css.indexOf(".scr-none {"));
  assert.ok(block.length > 500);
  assert.ok(!/F5C542|swarm-gold/i.test(block), "no gold");
});
