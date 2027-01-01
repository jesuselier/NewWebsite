// The subnets at a glance (Dec 28, 2026; Jesus: "a more condensed version of the subnet pages so ppl can quickly glance and
// go to the underlying resources for each subnet"): the links, the lists members pick by, the warnings, and the code dates.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { agoDays, readFeed, repoOf } from "../lib/hub/codeFeed.ts";
import { FILTERS, FLAGS, flagsOf, LINK_KINDS, linkRow, rankIn, whaleSums } from "../lib/hub/glance.ts";
import { buildIdentities, discordUrl } from "../lib/hub/bittensorIdentity.ts";
import { CHANNELS } from "../lib/hub/subnetChannels.ts";
import { discordOf } from "../lib/hub/subnetDiscord.ts";
import { SCORE_PARTS } from "../lib/hub/holdScore.ts";
import { STORIES, storyLinks } from "../lib/hub/subnetPages.ts";
import { xUrl } from "../lib/hub/subnetX.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const A = "app/(swarm)/swarm/";
const NOW = Date.UTC(2026, 11, 28, 20);
const DAY = 86_400_000;

test("links stand in one order, each in its own place, and a gap where there is none", () => {
  assert.deepEqual([...LINK_KINDS], ["Website", "Code", "X", "Discord"]);
  assert.deepEqual(linkRow([{ label: "X", href: "https://x.com/a" }, { label: "Guide", href: "https://a.b" }, { label: "Website", href: "https://c.d" }]), ["https://c.d", "", "https://x.com/a", ""]);
});

test("a subnet's X account goes when the number changes hands", () => {
  const src = read("lib/hub/subnetX.ts");
  const rows = [...src.matchAll(/^ {2}(\d+): \[(\d+), "([A-Za-z0-9_]{1,15})", "(\d{5,20})"\],$/gm)];
  assert.ok(rows.length >= 110, String(rows.length));
  for (const i of [1, 3, 4]) assert.equal(new Set(rows.map((r) => r[i].toLowerCase())).size, rows.length, "each subnet, name and number once");
  assert.equal(rows.length, [...src.slice(0, src.indexOf("BITTENSOR_X")).matchAll(/^ {2}\d+: /gm)].length, "none without X's own number for it");
  for (const [, n, reg, handle] of rows) {
    assert.equal(xUrl(Number(n), Number(reg)), `https://x.com/${handle}`);
    assert.equal(xUrl(Number(n), Number(reg) + 1), null);
    // a team that renamed its account: the link goes to the name it has now
    assert.equal(xUrl(Number(n), Number(reg), { [handle.toLowerCase()]: "newname" }), "https://x.com/newname");
    // the same project as its story, and the same account where the story names one
    const s = STORIES[n];
    if (s) assert.equal(s.reg, Number(reg), `SN${n}`);
    if (s?.links.x) assert.equal(s.links.x.toLowerCase(), `https://x.com/${handle}`.toLowerCase());
  }
  assert.equal(xUrl(9999, 1), null);
});

test("Discord: an invitation or a channel, never a person's name", () => {
  assert.equal(discordUrl("https://discord.gg/abcDEF12"), "https://discord.gg/abcDEF12");
  assert.equal(discordUrl("discord.gg/abc"), "https://discord.gg/abc");
  assert.ok(discordUrl("https://discord.com/channels/799672011265015819/1161764867166961704"));
  assert.ok(discordUrl("https://discord.com/invite/bittensor"));
  assert.equal(discordUrl("https://discord.com/BJ7DkeUmFm"), "https://discord.gg/BJ7DkeUmFm");
  for (const page of ["download", "developers", "channels", "nitro"]) assert.equal(discordUrl(`https://discord.com/${page}`), null);
  for (const bad of ["", "someone", "someone#1234", "https://discord.com/users/1234", "https://discord.gg.evil.com/abc", "http://discord.gg/abc", "javascript:alert(1)", "https://example.com/discord.gg/abc"]) assert.equal(discordUrl(bad), null, bad);
  assert.equal(typeof buildIdentities, "function");
});

test("a story's own links come first, then what the chain and the X list know", () => {
  const story = { ...STORIES[64], quiet: undefined };
  const chain = [{ label: "X", href: "https://x.com/chain" }, { label: "Discord", href: "https://discord.gg/x" }];
  const got = storyLinks({ ...story, links: { ...story.links, x: undefined } }, chain);
  assert.equal(got.find((l) => l.label === "X").href, "https://x.com/chain");
  assert.equal(got.find((l) => l.label === "Discord").href, "https://discord.gg/x");
  assert.equal(storyLinks({ ...story, links: { ...story.links, x: "https://x.com/own" } }, chain).find((l) => l.label === "X").href, "https://x.com/own");
  // the one that is kept quiet gives none
  assert.deepEqual(storyLinks(STORIES[136], chain), []);
});

test("one code project is read from a link, never a whole account", () => {
  assert.equal(repoOf("https://github.com/Datura-ai/lium-io"), "Datura-ai/lium-io");
  assert.equal(repoOf("https://github.com/a/b.git"), "a/b");
  assert.equal(repoOf("https://www.github.com/a/b/tree/main/docs"), "a/b");
  for (const x of [undefined, "", "https://github.com/onlyanaccount", "https://github.com/orgs/name/repositories", "https://gitlab.com/a/b", "https://github.com/a/..", "https://github.com.evil.com/a/b", "https://github.com/a/b\u0000c"]) assert.equal(repoOf(x), null, String(x));
});

test("a code feed's dates: the newest, how many in a week, and nothing made up", () => {
  const entry = (ms) => `<entry>\n<id>x</id><title>t</title><updated>${new Date(ms).toISOString()}</updated></entry>`;
  const feed = (...at) => `<feed><updated>2026-12-28T19:00:00Z</updated>${at.map(entry).join("")}</feed>`;
  assert.deepEqual(readFeed(feed(NOW - DAY, NOW - 3 * DAY, NOW - 9 * DAY), NOW), [Math.floor((NOW - DAY) / 1000), 2]);
  // the feed's own date is not a change
  assert.equal(readFeed(feed(), NOW), null);
  assert.equal(readFeed("<html>busy</html>", NOW), null);
  // a date in the future is a wrong clock, not work
  assert.equal(readFeed(feed(NOW + 40 * DAY), NOW), null);
  assert.equal(readFeed(feed(...Array.from({ length: 30 }, () => NOW - DAY)), NOW)[1], 20);
  const ago = (d) => agoDays((NOW - d * DAY) / 1000, NOW);
  assert.deepEqual([0.2, 1.5, 13, 14, 59, 61, 200].map(ago), ["Past day", "1 day ago", "13 days ago", "2 weeks ago", "8 weeks ago", "2 months ago", "6 months ago"]);
});

test("a week of whales: bought minus sold in TAO, and how many wallets on each side", () => {
  assert.equal(whaleSums(null, () => 1), null);
  const by = whaleSums([["a", 51, 1000, 0], ["b", 51, -400, 0], ["c", 64, -10, 0]], (n) => (n === 51 ? 0.05 : 1));
  assert.deepEqual(by.get(51), [30, 1, 1]);
  assert.deepEqual(by.get(64), [-10, 0, 1]);
});

test("the warnings are the score's own risks, the worst first", () => {
  const keys = SCORE_PARTS.map((p) => p.key);
  for (const f of FLAGS) assert.ok(f.key === "thin" || keys.includes(f.key), f.key);
  assert.deepEqual(flagsOf([{ key: "inflation", tone: "risk" }, { key: "removal", tone: "risk" }, { key: "pool", tone: "good" }, { key: "revenue", tone: "risk" }], false), [0, 6]);
  assert.deepEqual(flagsOf([{ key: "inflation", tone: "risk" }], true), [1, 6]);
  // a team that went silent on X (Jesus, Dec 28: "thats a red flag") stands right after the two that make a score red
  assert.deepEqual(FLAGS.slice(0, 3).map((f) => f.label), ["Removal risk", "Thin market", "Quiet on X"]);
  // a label a phone can hold
  for (const f of [...FLAGS, ...FILTERS]) assert.ok(f.label.split(" ").length <= 4, f.label);
});

test("each list holds what its line says, the strongest first", () => {
  const x = (o) => ({ n: 1, cap: 10_000, d7: 0, sig: { vol: 0, in1: 0, in7: 0, wh: [0, 0, 0], em: 1, fl: [], ...o.sig }, ...("cap" in o ? { cap: o.cap } : {}), ...("d7" in o ? { d7: o.d7 } : {}), ...(o.code ? { code: o.code } : {}) });
  const on = (o, key, stars = []) => rankIn(x(o), key, stars, NOW) !== null;
  assert.ok(on({}, "all"));
  assert.ok(on({}, "star", [1]) && !on({}, "star", [2]));
  assert.ok(on({ sig: { wh: [5, 2, 1] } }, "whales") && !on({ sig: { wh: [-5, 2, 1] } }, "whales") && !on({ sig: { wh: null } }, "whales"));
  assert.ok(on({ sig: { in7: 100 } }, "flow") && !on({ sig: { in7: 1 } }, "flow") && !on({ sig: { in7: -100 } }, "flow") && !on({ sig: { in7: null } }, "flow") && !on({ cap: null, sig: { in7: 100 } }, "flow"));
  // quiet: money in, the price within 5% either way
  assert.ok(on({ d7: 0.03, sig: { in7: 100 } }, "quiet") && !on({ d7: 0.08, sig: { in7: 100 } }, "quiet") && !on({ d7: -0.08, sig: { in7: 100 } }, "quiet") && !on({ d7: null, sig: { in7: 100 } }, "quiet"));
  assert.match(FILTERS.find((f) => f.key === "quiet").say, /less than 5% in 7 days/);
  assert.ok(on({ sig: { em: 1.5 } }, "emit") && !on({ sig: { em: 1.4 } }, "emit") && !on({ sig: { em: null } }, "emit"));
  assert.ok(on({ code: [(NOW - DAY) / 1000, 3] }, "code") && !on({ code: [(NOW - 30 * DAY) / 1000, 0] }, "code") && !on({}, "code"));
  assert.ok(on({ sig: { fl: [0] } }, "watch") && on({ sig: { fl: [1] } }, "watch") && on({ sig: { fl: [2, 3, 4] } }, "watch") && !on({ sig: { fl: [2, 3] } }, "watch"));
  assert.ok(rankIn(x({ sig: { in7: 500 } }), "flow", [], NOW) > rankIn(x({ sig: { in7: 100 } }), "flow", [], NOW));
});

test("what stands out is worked out for members only; the free page carries the links", () => {
  const src = read("lib/hub/sources-subnet-pages.ts");
  const free = src.slice(src.search(/export (?:async function|const) getSubnetOverview/), src.indexOf("export async function getSubnetTable"));
  assert.doesNotMatch(free, /sig:|getScores|getWhaleView|score:/);
  assert.match(free, /links: linkRow\(links\)/);
  assert.match(read(`${A}subnets/page.tsx`), /getSubnetOverview\(/);
  assert.ok(free.length > 500, "the visitors' list is read");
  assert.doesNotMatch(read(`${A}subnets/page.tsx`), /getSubnetTable|NetTable|SubnetsView/);
  // GitHub is asked by the tick alone, after everything else it does, and never by a page
  const code = read("lib/hub/sources-code.ts");
  assert.equal([...code.matchAll(/await fetch\(/g)].length, 1);
  assert.match(read(`${A}api/hub/whales/tick/route.ts`), /codeTick\(repos, until\)/);
  assert.doesNotMatch(src, /codeTick/);
});

test("a row is one link, its own links lie over it, and every finger has 44 px", () => {
  const g = read(`${A}subnets/_components/NetTable.tsx`);
  const css = read(`${A}subnets/_components/subnets.css`);
  assert.match(css, /\.gl-go::after \{ content: ""; position: absolute; inset: 0; \}/);
  assert.match(css, /\.lk \{ position: relative; z-index: 1; display: grid; grid-template-columns: repeat\(4, 44px\); \}/);
  assert.match(css, /\.lk a \{[^}]*height: 44px/);
  // the members' table: the same, its star and its plus over the link
  const nets = read(`${A}subnets/_components/nets.css`);
  assert.match(nets, /\.nb-go::after \{ content: ""; position: absolute; inset: 0;/);
  assert.match(nets, /\.nb-p \{ position: relative; z-index: 1;[^}]*width: 44px; height: 44px;/);
  assert.match(nets, /\.nb-r > \.wh-star \{ position: relative; z-index: 1;/);
  // a new tab or a new window still opens the page
  assert.match(g, /e\.metaKey \|\| e\.ctrlKey \|\| e\.shiftKey/);
  assert.match(read(`${A}subnets/_components/LinkIcons.tsx`), /target="_blank" rel="noopener nofollow" aria-label=/);
});

test("a list is found the way it was left: the order, the choice and every row, in this tab only", () => {
  const back = read(`${A}_member/back.ts`);
  assert.match(back, /sessionStorage\.setItem/);
  assert.doesNotMatch(back, /localStorage|fetch\(/);
  // the server's page and the first paint are the same for everyone
  assert.match(back, /useSyncExternalStore\(listen, read, \(\) => start\)/);
  for (const [f, key] of [["subnets/_components/Glance.tsx", 'useBack("subnets-free", START, isSet)'], ["subnets/_components/NetTable.tsx", 'useBack<TableSet>(first === "score" ? "scores" : "subnets", START[first], isTableSet)']]) {
    assert.ok(read(`${A}${f}`).includes(key), f);
  }
});

test("a subnet's Discord: the team's own while it works, else its channel in Bittensor's (Jan 1, 2027)", () => {
  const list = { 5: "1368959417936252998", 9: "1162768567821930597" };
  const of = (n, since, own) => discordOf(n, since, own, list, ["gone1234"], 1_000);
  const channel = (id) => `https://discord.com/channels/799672011265015819/${id}`;
  assert.equal(of(5, 10, undefined), channel(list[5]));
  assert.equal(of(5, 10, "https://discord.gg/alive123"), "https://discord.gg/alive123");
  assert.equal(of(9, 10, "https://discord.gg/gone1234"), channel(list[9]));
  assert.equal(of(9, 10, "https://discord.com/invite/gone1234"), channel(list[9]));
  // the channel of the number's last subnet
  assert.equal(of(9, 10, channel("1349122541754515538")), channel(list[9]));
  assert.equal(of(9, 10, `${channel(list[9])}/1349122541754515538`), `${channel(list[9])}/1349122541754515538`);
  // a server of its own stays, and a subnet that came after the list was made has only what it names
  assert.equal(of(9, 10, "https://discord.com/channels/123456789012345678"), "https://discord.com/channels/123456789012345678");
  assert.equal(of(9, 1_001, undefined), undefined);
  assert.equal(of(9, 1_001, "https://discord.gg/gone1234"), undefined);
  assert.equal(of(7, 10, undefined), undefined);
  for (const [n, id] of Object.entries(CHANNELS)) assert.ok(Number(n) > 0 && /^\d{17,20}$/.test(id), n);
  assert.equal(new Set(Object.values(CHANNELS)).size, Object.keys(CHANNELS).length);
});
