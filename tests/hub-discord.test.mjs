// Bittensor announcements (Dec 15, 2026): the posts of Bittensor's #announce, read by the bot from #bittensor-feed in
// Jesus's server (lib/hub/discord.ts, lib/hub/sources-discord.ts), their text as a safe subset of Discord's markdown
// (lib/hub/discordText.ts, DiscordText.tsx), and the panel (Announcements.tsx). The fixtures are the channel as the bot
// read it on Dec 15, 2026: at 18:33 (a forward of const's Release 505 post, then two follow notices, its authors
// replaced and the post cut to an excerpt) and at 19:07 (the same, under the first real crosspost from the follow's
// webhook, "Shorting is now live", kept whole); the other messages here are built in the shapes Discord documents.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import {
  ANNOUNCE_CHANNEL,
  BT_GUILD,
  DISCORD_API,
  FEED_CHANNEL,
  MAX_POSTS,
  idsToLookUp,
  loadAnnouncements,
  postUrl,
  readFeed,
  readUserName,
  selectAnnouncements,
  snowflakeTime,
  toAnnouncement,
} from "../lib/hub/discord.ts";
import { blocksText, isGreeting, normalizeDashes, parseBlocks, parseInline, plainText, safeHref, splitPost } from "../lib/hub/discordText.ts";
import { ANNOUNCE_DEFINITIONS, bittensorDefinitions } from "../lib/hub/definitions.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const FEED = JSON.parse(read("tests/fixtures/discord/feed-2026-12-15.json"));
const FEED_1907 = JSON.parse(read("tests/fixtures/discord/feed-2026-12-15-1907.json"));
const SHORTS = "1582471435857825935";
const CONST_ID = "389189199514959893";
const CONST = { id: CONST_ID, username: "consttt", global_name: "consτ" };
const R505 = "1582195676295729284";
const TOKEN = "test-token-6f1d2c9e-not-a-real-one";
const names = { user: (id) => (id === CONST_ID ? "consτ" : null), channel: (id) => (id === "1095366402456027246" ? "general" : null) };

/** A snowflake for a UTC time (ms), with a sequence so two at the same ms differ. */
const flake = (ms, seq = 0) => ((BigInt(ms - 1_420_070_400_000) << BigInt(22)) + BigInt(seq)).toString();

/** A crosspost from the follow's webhook, as Discord delivers it (no reference type, IS_CROSSPOST). */
function crosspost(original, content, extra = {}) {
  return {
    type: 0,
    id: flake(snowflakeTime(original) + 2_000, 7),
    channel_id: FEED_CHANNEL,
    webhook_id: "1582461724911600000",
    author: { id: "1582461724911600000", username: "Bittensor #\u{1F4E3}・announce", bot: true },
    content,
    mentions: [],
    flags: 2,
    message_reference: { channel_id: ANNOUNCE_CHANNEL, guild_id: BT_GUILD, message_id: original },
    ...extra,
  };
}

// ---------- selection and dedupe

test("the Dec 15 read: only the forwarded Release 505 post, with its own time from its id; the follow notices never", () => {
  const posts = selectAnnouncements(FEED);
  assert.equal(posts.length, 1);
  const [p] = posts;
  assert.equal(p.id, R505);
  assert.equal(p.ts, Date.UTC(2026, 11, 15, 0, 40, 45, 3));
  assert.equal(snowflakeTime(R505), p.ts);
  assert.ok(p.text.startsWith("Hello @everyone\n\nRelease 505 goes live tomorrow, and with it a new era in Bittensor."));
  assert.ok(p.text.endsWith("Blue Skies,\n<@389189199514959893>"));
  assert.deepEqual(p.users, {}, "the snapshot names no one: the signature is looked up");
  // the follow notices (type 12) reference #announce too, with no webhook, and one may have empty content
  const notices = FEED.filter((m) => m.type === 12);
  assert.equal(notices.length, 2);
  for (const m of notices) assert.equal(m.message_reference.channel_id, ANNOUNCE_CHANNEL);
  assert.deepEqual(selectAnnouncements([...notices, { ...notices[0], content: "" }]), []);
});

test("the 19:07 read: the real crosspost (reference type 0, flags 6 with SUPPRESS_EMBEDS) over the Release 505 forward", () => {
  const [m] = FEED_1907;
  assert.equal(m.type, 0);
  assert.equal(m.message_reference.type, 0, "Discord sends the crosspost's reference with type 0, not without a type");
  assert.equal(m.flags, 6);
  assert.ok(m.webhook_id);
  const posts = selectAnnouncements(FEED_1907);
  assert.deepEqual(posts.map((p) => p.id), [SHORTS, R505]);
  assert.equal(posts[0].ts, snowflakeTime(SHORTS));
  assert.ok(posts[0].text.startsWith("Hello @everyone,\n\nShorting is now live on Bittensor mainnet. As of block 9729691"));
  // the shape Discord documents (no reference type) is the same post
  const untyped = { ...m.message_reference };
  delete untyped.type;
  assert.deepEqual(selectAnnouncements([{ ...m, message_reference: untyped }]).map((p) => p.id), [SHORTS]);
  // a reply (type 19) or a forward-typed reference from the webhook is not a crosspost
  assert.deepEqual(selectAnnouncements([{ ...m, type: 19 }]), []);
});

test("crossposts and forwards from #announce only, one per original post, newest first, five at most", () => {
  const t0 = Date.UTC(2026, 11, 1, 12, 0, 0);
  const ids = [0, 1, 2, 3, 4, 5].map((d) => flake(t0 + d * 86_400_000, d));
  const messages = [
    // newest first, as Discord answers
    crosspost(ids[5], "Six"),
    crosspost(ids[5], "Six"), // the follow was added twice: the same post twice
    { type: 0, id: flake(t0 + 5.5 * 86_400_000), channel_id: FEED_CHANNEL, author: { id: "1", username: "someone" }, content: "nice one", flags: 0 },
    crosspost(ids[4], "Five"),
    // a forward of a post that also came as a crosspost: the crosspost (it follows edits) is kept
    { ...FEED[0], id: flake(t0 + 4.2 * 86_400_000), message_reference: { ...FEED[0].message_reference, message_id: ids[3] }, message_snapshots: [{ message: { ...FEED[0].message_snapshots[0].message, content: "Four, as forwarded" } }] },
    crosspost(ids[3], "Four, as edited"),
    // a forward from another channel, a reply, a webhook post that is not a crosspost, and a crosspost of another server
    { ...FEED[0], id: flake(t0 + 3.5 * 86_400_000), message_reference: { type: 1, channel_id: "1095366402456027246", guild_id: "1095366402456027000", message_id: flake(t0) } },
    { type: 19, id: flake(t0 + 3.4 * 86_400_000), content: "reply", flags: 0, message_reference: { type: 0, channel_id: ANNOUNCE_CHANNEL, guild_id: BT_GUILD, message_id: ids[2] } },
    { ...crosspost(ids[2], "webhook, not a crosspost"), flags: 0 },
    { ...crosspost(ids[2], "other server"), message_reference: { channel_id: ANNOUNCE_CHANNEL, guild_id: "1095366402456027000", message_id: ids[2] } },
    crosspost(ids[2], "Three"),
    crosspost(ids[1], "Two"),
    crosspost(ids[0], "One"),
    // an empty crosspost (an image only) has no text to show
    crosspost(flake(t0 - 86_400_000), "   "),
  ];
  const posts = selectAnnouncements(messages);
  assert.equal(MAX_POSTS, 5);
  assert.deepEqual(posts.map((p) => p.text), ["Six", "Five", "Four, as edited", "Three", "Two"]);
  assert.deepEqual(posts.map((p) => p.id), [ids[5], ids[4], ids[3], ids[2], ids[1]]);
  // newest first by the original's time, whatever order the channel holds them in
  assert.deepEqual(selectAnnouncements([...messages].reverse()).map((p) => p.id), posts.map((p) => p.id));
  // not a list: the read is bad data (the cached read throws and keeps its last entry)
  assert.throws(() => selectAnnouncements({ message: "401: Unauthorized", code: 0 }), { name: "BadData" });
  assert.deepEqual(selectAnnouncements([null, 1, "x", {}, { message_reference: null }]), []);
});

// ---------- the view: headline, date, author, link, body

test("Release 505 as the panel shows it: the headline past the greeting, the UTC date, @consτ, the Discord link", () => {
  const [raw] = selectAnnouncements(FEED);
  assert.deepEqual(idsToLookUp([raw]), [CONST_ID]);
  const a = toAnnouncement(raw, { [CONST_ID]: "consτ" });
  assert.equal(a.headline, "Release 505 goes live tomorrow, and with it a new era in Bittensor.");
  assert.equal(a.when, "Dec 15, 2026, 00:40 UTC");
  assert.equal(a.day, "Dec 15, 2026");
  assert.equal(a.author, "@consτ");
  assert.equal(a.url, "https://discord.com/channels/799672011265015819/830075335084474390/1582195676295729284");
  assert.equal(a.url, postUrl(R505));
  // the body is the text after the headline: lending in bold, the signature named
  assert.deepEqual(a.body[0].c[1], { t: "b", c: [{ t: "text", v: "lending" }] });
  assert.ok(!blocksText(a.body).includes("Hello @everyone"), "the greeting is not repeated");
  assert.ok(!blocksText(a.body).includes("Release 505 goes live"), "nor the headline");
  assert.ok(blocksText(a.body).endsWith("Blue Skies, @consτ"));
  assert.equal(a.size, "l");
  // an unknown signature: "@someone" in the text, no author
  const b = toAnnouncement(raw, { [CONST_ID]: null });
  assert.equal(b.author, null);
  assert.ok(blocksText(b.body).endsWith("Blue Skies, @someone"));
});

test("headlines: greetings skipped, markers dropped, a long first line cut after its first sentence, the rest opening the body", () => {
  for (const g of ["Hello @everyone", "gm", "GM Bittensor!", "Hey all \u{1F44B}", "@everyone", "Good morning, everyone", "<@&123456789012>", "hi there"]) assert.ok(isGreeting(g), g);
  for (const g of ["Release 505", "Hello everyone, today we ship lending", "gm, the halving is here"]) assert.ok(!isGreeting(g), g);
  assert.equal(splitPost("gm\n\n# **Subnet** news\nbody", names).headline, "Subnet news");
  assert.equal(splitPost("@everyone\n- first point\n- second", names).headline, "first point");
  const long = `Lending opens to every subnet pool this week. Caps start low and rise as the market matures. ${"x ".repeat(120)}`;
  const s = splitPost(`Hello @everyone\n${long}\nnext`, names);
  assert.equal(s.headline, "Lending opens to every subnet pool this week.");
  assert.ok(blocksText(s.body).startsWith("Caps start low and rise as the market matures. x x"), "the rest of the line opens the body");
  assert.ok(!blocksText(s.body).includes("Lending opens"), "the headline is not said twice");
  assert.ok(blocksText(s.body).endsWith("x next"));
  // the cut is made in the markdown, never inside bold, a link or code; a sentence ends after its closing markers
  const tail = "y ".repeat(110);
  const bold = splitPost(`gm\n**Shorting is now live on Bittensor mainnet.** As of block 9729691, anyone can open a short. ${tail}`);
  assert.equal(bold.headline, "Shorting is now live on Bittensor mainnet.");
  assert.ok(blocksText(bold.body).startsWith("As of block 9729691, anyone can open a short. y y"));
  const link = splitPost(`gm\nSee [the release notes. All of them](https://ok.example/a) for details on lending and shorting now. ${tail}`);
  assert.equal(link.headline, "See the release notes. All of them for details on lending and shorting now.");
  assert.ok(blocksText(link.body).startsWith("y y"));
  // "e.g." and "vs." do not end a sentence
  assert.equal(splitPost(`gm\nRelease 506 brings several things, e.g. lending, shorting and more. ${tail}`).headline, "Release 506 brings several things, e.g. lending, shorting and more.");
  assert.equal(splitPost(`gm\nRoot vs. alpha stake: the weights change with this release today. ${tail}`).headline, "Root vs. alpha stake: the weights change with this release today.");
  // no sentence ends within 200 characters: the first words and "...", and the body goes on from "..."
  const words = splitPost(`gm\nA long first line with no sentence end at all but plenty of words to read through ${"w ".repeat(100)}`);
  assert.ok(words.headline.startsWith("A long first line") && words.headline.endsWith("w...") && words.headline.length <= 200, words.headline);
  assert.ok(blocksText(words.body).startsWith("...w w") && !blocksText(words.body).includes("A long first line"));
  // a quoted first line: the rest stays in the quote
  const quoted = splitPost(`gm\n> Shorting is now live on Bittensor mainnet today. ${"q ".repeat(110)}\n> second`);
  assert.equal(quoted.headline, "Shorting is now live on Bittensor mainnet today.");
  assert.equal(quoted.body[0].t, "quote");
  assert.ok(blocksText(quoted.body).startsWith("q q") && blocksText(quoted.body).endsWith("q second"));
  // no clean place to cut (one bold run): the line stays whole under its first words
  const run = splitPost(`gm\n**${"bold ".repeat(60)}**`);
  assert.ok(run.headline.endsWith("...") && run.headline.length <= 200);
  assert.equal(blocksText(run.body), "bold ".repeat(60).trim());
  // only greetings: the first line is the headline
  assert.equal(splitPost("gm\n\ngm", names).headline, "gm");
  assert.equal(splitPost("one line", names).body.length, 0);
});

test("the 19:07 crosspost as the panel shows it: its first sentence, then the rest with nothing said twice, @consτ from the plain signature", () => {
  const [raw] = selectAnnouncements(FEED_1907);
  assert.deepEqual(idsToLookUp([raw]), [], "no mention to look up");
  const a = toAnnouncement(raw, {});
  assert.equal(a.headline, "Shorting is now live on Bittensor mainnet.");
  assert.equal(a.when, "Dec 15, 2026, 18:56 UTC");
  assert.equal(a.url, postUrl(SHORTS));
  const text = blocksText(a.body);
  assert.ok(text.startsWith("As of block 9729691, anyone can open a short on a subnet's alpha."), text.slice(0, 80));
  assert.ok(!text.includes("Shorting is now live"), "the headline is not repeated in the text");
  assert.ok(text.includes("`pip install -U bittensor`") || nodes(a.body).some((n) => n.t === "code" && n.v === "pip install -U bittensor"));
  assert.equal(nodes(a.body).filter((n) => n.t === "a").length, 5);
  assert.ok(text.endsWith("Best, @consτ [τ, τ]"));
  // signed in plain text under a sign-off line: the name as written; not after a line that is not a sign-off
  assert.equal(a.author, "@consτ");
  assert.equal(splitPost("News today\n\nWe ship it\n@consτ").author, null);
  assert.equal(splitPost("News today\n\nCheers,\n@everyone").author, null);
  assert.equal(a.size, "l");
});

// ---------- the markdown subset

/** Every node of these blocks, depth first. */
function nodes(blocks) {
  const out = [];
  const walk = (ns) => {
    for (const n of ns) {
      out.push(n);
      if (n.c) walk(n.c);
    }
  };
  for (const b of blocks) {
    out.push(b);
    if (b.t === "ul") b.items.forEach(walk);
    else if (b.c) walk(b.c);
  }
  return out;
}

test("markdown: bold, italic, underline, strike, code, nesting, escapes, bullets, headings, quotes, code blocks", () => {
  assert.deepEqual(parseInline("**b** *i* _i_ __u__ ~~s~~ `c`"), [
    { t: "b", c: [{ t: "text", v: "b" }] },
    { t: "text", v: " " },
    { t: "i", c: [{ t: "text", v: "i" }] },
    { t: "text", v: " " },
    { t: "i", c: [{ t: "text", v: "i" }] },
    { t: "text", v: " " },
    { t: "u", c: [{ t: "text", v: "u" }] },
    { t: "text", v: " " },
    { t: "s", c: [{ t: "text", v: "s" }] },
    { t: "text", v: " " },
    { t: "code", v: "c" },
  ]);
  // nested markers
  assert.deepEqual(parseInline("***bi***"), [{ t: "b", c: [{ t: "i", c: [{ t: "text", v: "bi" }] }] }]);
  assert.deepEqual(parseInline("**b *i* b**"), [{ t: "b", c: [{ t: "text", v: "b " }, { t: "i", c: [{ t: "text", v: "i" }] }, { t: "text", v: " b" }] }]);
  assert.deepEqual(parseInline("__u **b**__"), [{ t: "u", c: [{ t: "text", v: "u " }, { t: "b", c: [{ t: "text", v: "b" }] }] }]);
  assert.deepEqual(parseInline("*i **b** i*"), [{ t: "i", c: [{ t: "text", v: "i " }, { t: "b", c: [{ t: "text", v: "b" }] }, { t: "text", v: " i" }] }]);
  // unclosed or stray markers, snake_case, 2 * 3, escapes and code stay as written
  assert.deepEqual(parseInline("**open snake_case_name 2 * 3 \\*lit\\* `**raw**`"), [
    { t: "text", v: "**open snake_case_name 2 * 3 *lit* " },
    { t: "code", v: "**raw**" },
  ]);
  // spoilers show their text; markers nested past the depth limit are text, never a crash
  assert.deepEqual(parseInline("||hidden||"), [{ t: "text", v: "hidden" }]);
  const deep = `${"**_".repeat(40)}x${"_**".repeat(40)}`;
  assert.ok(plainText(parseInline(deep)).includes("x"));
  // blocks
  const b = parseBlocks("# Release notes\nLine one\nline two\n\n- first\n* second\n> quoted\n```\ncode **not bold**\n```\n-# small print");
  assert.deepEqual(b.map((x) => x.t), ["h", "p", "ul", "quote", "pre", "p"]);
  assert.deepEqual(b[1].c, [{ t: "text", v: "Line one\nline two" }]);
  assert.deepEqual(b[2].items, [[{ t: "text", v: "first" }], [{ t: "text", v: "second" }]]);
  assert.equal(b[4].v, "code **not bold**");
  assert.deepEqual(b[5].c, [{ t: "text", v: "small print" }]);
});

test("markdown: http(s) links only; scripts, raw HTML and javascript: links stay plain text", () => {
  const evil = [
    "<script>alert(1)</script>",
    '<img src=x onerror="alert(1)">',
    "<a href=\"javascript:alert(1)\">x</a>",
    "[click](javascript:alert(1))",
    "[click](javascript:alert`1`)",
    "[data](data:text/html;base64,PHNjcmlwdD4=)",
    "[rel](/relative/path)",
    "<javascript:alert(1)>",
    "javascript:alert(1)",
    "<https://ok.example/b> https://ok.example/c). [**bold link**](https://ok.example/d)",
    "[nested [x](https://a.example)](https://b.example)",
  ].join("\n");
  const blocks = parseBlocks(evil);
  const links = nodes(blocks).filter((n) => n.t === "a");
  for (const n of nodes(blocks)) assert.ok(["p", "h", "ul", "quote", "pre", "text", "b", "i", "u", "s", "code", "a"].includes(n.t), n.t);
  for (const a of links) assert.match(a.href, /^https:\/\/[a-z.]+\.example\//, a.href);
  // (a masked link inside another's text: the inner one, then the outer target as a bare link; never a link in a link)
  assert.deepEqual(links.map((a) => a.href), ["https://ok.example/b", "https://ok.example/c", "https://ok.example/d", "https://a.example/", "https://b.example/"]);
  for (const a of links) assert.ok(!nodes([{ t: "p", c: a.c }]).slice(1).some((n) => n.t === "a"), "no link in a link");
  assert.deepEqual(links[2].c, [{ t: "b", c: [{ t: "text", v: "bold link" }] }]);
  const text = blocksText(blocks);
  for (const s of ["<script>alert(1)</script>", "[click](javascript:alert(1))", "<javascript:alert(1)>", "[data](data:text/html;base64,PHNjcmlwdD4=)"]) assert.ok(text.includes(s), s);
  // a masked link Discord would not take (a space in its target) is text; a URL inside it is still a bare link
  assert.deepEqual(parseInline("[y](https://ok.example/e f)"), [
    { t: "text", v: "[y](" },
    { t: "a", href: "https://ok.example/e", c: [{ t: "text", v: "https://ok.example/e" }] },
    { t: "text", v: " f)" },
  ]);
  // a masked link whose text reads as a web address on another host shows where it really goes; its own host, as written
  assert.deepEqual(parseInline("[https://docs.bittensor.com](https://evil.example/x)"), [{ t: "a", href: "https://evil.example/x", c: [{ t: "text", v: "https://evil.example/x" }] }]);
  assert.deepEqual(parseInline("[www.bittensor.com/docs](https://evil.example/)")[0].c, [{ t: "text", v: "https://evil.example/" }]);
  assert.deepEqual(parseInline("[docs.bittensor.com](https://docs.bittensor.com/x)")[0].c, [{ t: "text", v: "docs.bittensor.com" }]);
  assert.deepEqual(parseInline("[Node.js](https://nodejs.org)")[0].c, [{ t: "text", v: "Node.js" }]);
  assert.deepEqual(parseInline("[lending spec](https://www.bittensor.com/docs/lending/SPEC-v2.3)")[0].c, [{ t: "text", v: "lending spec" }]);
  // bidi controls are left out, so text reads in the order it is stored
  assert.equal(plainText(parseInline("[\u202Emoc.elgoog](https://evil.example) a\u2066b\u2069")), "moc.elgoog ab");
  assert.equal(safeHref("javascript:alert(1)"), null);
  assert.equal(safeHref("JAVASCRIPT:alert(1)"), null);
  assert.equal(safeHref("https://ok.example/\u0000"), null);
  assert.equal(safeHref("HTTPS://OK.example/x"), "https://ok.example/x");
});

test("mentions: users by name or @someone, roles, channels, emoji, timestamps, @everyone as written", () => {
  const t = plainText(
    parseInline(
      "<@389189199514959893> <@!389189199514959893> <@123456789012345678> <@&876543210987654321> <#1095366402456027246> <#9999999999999> <:tao:1234567890123> <a:spin:1234567890123> <t:1765759245:F> <t:1765759245:d> <t:1765759245:R> </subnet info:1234567890123> @everyone @here",
      names,
    ),
  );
  assert.equal(t, "@consτ @consτ @someone @role #general #channel :tao: :spin: Dec 15, 2025, 00:40 UTC Dec 15, 2025 Dec 15, 2025, 00:40 UTC /subnet info @everyone @here");
  // a crosspost names its mentions itself (no lookup), and its channels
  const own = crosspost(R505, "Hi <@111111111111111111> in <#222222222222222222>", {
    mentions: [{ id: "111111111111111111", username: "u", global_name: "Unarita" }],
    mention_channels: [{ id: "222222222222222222", guild_id: BT_GUILD, type: 0, name: "dev-chat" }],
  });
  const [raw] = selectAnnouncements([own]);
  assert.deepEqual(idsToLookUp([raw]), []);
  assert.equal(toAnnouncement(raw, {}).headline, "Hi @Unarita in #dev-chat");
});

test("dashes: em between words a comma, en between digits 'to', any other a comma; none left, wording kept", () => {
  assert.equal(normalizeDashes("Lending—slowly at first"), "Lending, slowly at first");
  assert.equal(normalizeDashes("Lending — slowly"), "Lending, slowly");
  assert.equal(normalizeDashes("caps of 10–20%"), "caps of 10 to 20%");
  assert.equal(normalizeDashes("Dec 15 – 17"), "Dec 15 to 17");
  assert.equal(normalizeDashes("TAO – the token"), "TAO, the token");
  assert.equal(normalizeDashes("SN1–SN5"), "SN1, SN5");
  // at a line's start or end (an attribution, a trailing dash) it is left out; never a doubled comma
  assert.equal(normalizeDashes("— const\nwait —\nyes,— no (— aside) end—."), "const\nwait\nyes, no (aside) end.");
  // hyphens and minus signs are not touched
  assert.equal(normalizeDashes("net-negative −2%"), "net-negative −2%");
  // through the parser: text and code, never a link's target
  const blocks = parseBlocks("Release 505 — lending\n`a—b` [10–20](https://ok.example/a—b)");
  assert.ok(!/[–—]/.test(blocksText(blocks)));
  assert.equal(nodes(blocks).find((n) => n.t === "a").href, "https://ok.example/a%E2%80%94b");
  assert.equal(splitPost("gm\nRelease 505 — lending is here").headline, "Release 505, lending is here");
  // across bold, italic and links: a dash's neighbours are read in the whole line, so words are never glued together
  const p = splitPost("Hello @everyone\n\n**Subnet 64** — Chutes now routes inference for every validator.\n\nNew in this release — **dTAO v2**, see https://x.example/a — then more");
  assert.equal(p.headline, "Subnet 64, Chutes now routes inference for every validator.");
  assert.equal(blocksText(p.body), "New in this release, dTAO v2, see https://x.example/a, then more");
  assert.deepEqual(parseInline("**a**—*b*"), [{ t: "b", c: [{ t: "text", v: "a" }] }, { t: "text", v: ", " }, { t: "i", c: [{ t: "text", v: "b" }] }]);
  assert.deepEqual(parseInline("**Subnet 64 **— Chutes"), [{ t: "b", c: [{ t: "text", v: "Subnet 64" }] }, { t: "text", v: ", Chutes" }]);
  assert.equal(plainText(parseInline("**10**–**20**% and *TAO*—\nnext")), "10 to 20% and TAO next");
  assert.equal(plainText(parseInline("x **—** y")), "x, y");
  assert.deepEqual(parseInline("**—** x"), [{ t: "text", v: "x" }], "a dash alone in bold leaves no empty bold");
  // the other dash characters: figure dash, two- and three-em dashes, small em dash; a run of dashes is one
  assert.equal(normalizeDashes("a \u2012 b \u2E3A c \u2E3B d \uFE58 e, 10\u201220, a\u2014\u2014b"), "a, b, c, d, e, 10 to 20, a, b");
  // a web address shown as a link keeps its dash, percent-encoded: the same address, no dash character
  for (const src of ["Read https://en.wikipedia.org/wiki/1990–91_season now", "Read <https://en.wikipedia.org/wiki/1990–91_season> now"]) {
    const [, a] = parseInline(src);
    assert.equal(a.href, "https://en.wikipedia.org/wiki/1990%E2%80%9391_season");
    assert.deepEqual(a.c, [{ t: "text", v: "https://en.wikipedia.org/wiki/1990%E2%80%9391_season" }]);
  }
  assert.equal(splitPost("gm\nhttps://ok.example/a—b").headline, "https://ok.example/a%E2%80%94b");
  // an author's name too
  assert.equal(splitPost("x\n\nBlue Skies,\n<@389189199514959893>", { user: () => "const — dev", channel: () => null }).author, "@const, dev");
});

// ---------- the reads: token, failures

/** A fake fetch: records the calls, answers with `answer(url)`. */
function fakeFetch(answer) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init });
    return answer(url, init);
  };
  return { f, calls };
}
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => (typeof body === "string" ? JSON.parse(body) : body) });

test("one channel read with the bot token in the Authorization header only; the token never in what comes back", async () => {
  const { f, calls } = fakeFetch(() => json(200, FEED));
  const posts = await readFeed(f, TOKEN);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${DISCORD_API}/channels/1569545710943076452/messages?limit=50`);
  assert.equal(calls[0].init.headers.authorization, `Bot ${TOKEN}`);
  assert.ok(!calls[0].url.includes(TOKEN));
  assert.ok(calls[0].init.signal instanceof AbortSignal);
  assert.ok(!JSON.stringify(posts).includes(TOKEN));
  const users = fakeFetch((url) => (url.endsWith(CONST_ID) ? json(200, CONST) : json(404, { message: "Unknown User", code: 10013 })));
  assert.equal(await readUserName(users.f, TOKEN, CONST_ID), "consτ");
  assert.equal(await readUserName(users.f, TOKEN, "123456789012345678"), null);
  assert.equal(users.calls[0].url, `${DISCORD_API}/users/${CONST_ID}`);
  assert.equal(await readUserName(users.f, TOKEN, "../../channels/1"), null, "only a snowflake is looked up");
  assert.equal(users.calls.length, 2);
  // the whole load: posts with the name looked up once, and nothing in them is the token
  const errors = [];
  const out = await loadAnnouncements({
    token: TOKEN,
    readFeed: () => readFeed(f, TOKEN),
    readUser: (id) => readUserName(users.f, TOKEN, id),
    onError: (m) => errors.push(m),
  });
  assert.equal(out.length, 1);
  assert.equal(out[0].author, "@consτ");
  assert.deepEqual(errors, []);
  assert.ok(!JSON.stringify(out).includes(TOKEN));
  assert.ok(!JSON.stringify(out).includes("DISCORD_BOT_TOKEN"));
});

test("no token: nothing is read and there are no posts; every failure of the read gives no posts, the token never logged", async () => {
  let reads = 0;
  const none = await loadAnnouncements({ token: undefined, readFeed: async () => (reads++, []), readUser: async () => null });
  assert.deepEqual(none, []);
  assert.deepEqual(await loadAnnouncements({ token: "", readFeed: async () => (reads++, []), readUser: async () => null }), []);
  assert.equal(reads, 0);
  await assert.rejects(readFeed(fakeFetch(() => json(200, FEED)).f, ""), /no bot token/);
  const failures = {
    401: () => json(401, { message: "401: Unauthorized", code: 0 }),
    403: () => json(403, { message: "Missing Access", code: 50001 }),
    429: () => json(429, { message: "You are being rate limited.", retry_after: 1.2, global: false }),
    500: () => json(500, "<html>"),
    502: () => json(502, {}),
    "bad JSON": () => json(200, "{not json"),
    "not a list": () => json(200, { messages: [] }),
    network: () => Promise.reject(new TypeError(`fetch failed for Bot ${TOKEN}`)),
  };
  for (const [what, answer] of Object.entries(failures)) {
    const { f, calls } = fakeFetch(answer);
    const errors = [];
    const out = await loadAnnouncements({ token: TOKEN, readFeed: () => readFeed(f, TOKEN), readUser: async () => "x", onError: (m) => errors.push(m) });
    assert.deepEqual(out, [], what);
    assert.equal(calls.length, 1, `${what}: one read, no retry`);
    assert.equal(errors.length, 1, what);
    assert.ok(!errors[0].includes(TOKEN), `${what}: ${errors[0]}`);
  }
  // a timeout: the read is aborted by its own signal
  // (a fetch that never answers; the test holds the event loop open, as a server does, while the read's own timer runs)
  const hang = (url, init) =>
    new Promise((_, reject) => {
      const hold = setTimeout(() => {}, 5_000);
      init.signal.addEventListener("abort", () => {
        clearTimeout(hold);
        reject(init.signal.reason);
      });
    });
  const t0 = Date.now();
  assert.deepEqual(await loadAnnouncements({ token: TOKEN, readFeed: () => readFeed(hang, TOKEN, 30), readUser: async () => null }), []);
  assert.ok(Date.now() - t0 < 2_000);
  // a failed name lookup: the post still shows, its signature "@someone" and no author
  const out = await loadAnnouncements({ token: TOKEN, readFeed: async () => selectAnnouncements(FEED), readUser: async () => { throw new Error("429"); }, onError: () => {} });
  assert.equal(out.length, 1);
  assert.equal(out[0].author, null);
  assert.ok(blocksText(out[0].body).endsWith("@someone"));
});

// ---------- the source files: data host, token, server only

const walk = (dir) => {
  const { readdirSync } = createRequire(import.meta.url)("node:fs");
  return readdirSync(new URL(dir, root), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => `${e.parentPath.slice(new URL(root).pathname.length)}/${e.name}`.replace(/\/+/g, "/"));
};

test("discord.com: a data host, named only in lib/hub/discord.ts; the token read only in the server-only loader", () => {
  const guards = read("tests/hub-guards.test.mjs");
  const hosts = guards.slice(guards.indexOf("const DATA_HOSTS"), guards.indexOf("const LINK_HOSTS"));
  assert.match(hosts, /"discord\.com",/);
  const files = [...walk("app/(swarm)/"), ...walk("lib/hub/")].filter((f) => /\.(tsx?|css|mjs)$/.test(f));
  assert.ok(files.length > 50);
  const naming = files.filter((f) => /https?:\/\/(?:[a-z0-9-]+\.)*discord\.com/i.test(read(f)));
  assert.deepEqual(naming, ["lib/hub/discord.ts"]);
  const token = files.filter((f) => /DISCORD_BOT_TOKEN/.test(read(f)));
  assert.deepEqual(token, ["lib/hub/sources-discord.ts"]);
  const loader = read("lib/hub/sources-discord.ts");
  assert.ok(loader.startsWith('import "server-only";'));
  assert.match(loader, /= cached\(\s*async \(\): Promise<\{ posts: RawPost\[\]; asOf: number \}>/);
  // 10 minutes since Dec 16, 2026 (60 s before): the page's revalidate, which an entry under it would lower
  assert.match(loader, /\["hub-discord-announce-v1"\],\s*(?:\/\/[^\n]*\n\s*)*\{ revalidate: 1800, tags: \["hub-discord"\] \}/);
  assert.match(loader, /\["hub-discord-user-v1"\],\s*\{ revalidate: 86_400, tags: \["hub-discord"\] \}/);
  assert.ok(!/no-store|NEXT_PUBLIC/.test(loader));
  // the token is never an argument of a cached function (the arguments are part of the cache key)
  assert.ok(!/(?:feedCached|userCached)\([^)]*token/i.test(loader));
  // no client file imports the reads or the loader; the panel components are server components
  for (const f of files.filter((x) => x.endsWith(".tsx"))) {
    const text = read(f);
    if (/^["']use client["']/.test(text)) assert.ok(!/lib\/hub\/(?:discord|sources-discord)/.test(text), f);
  }
  for (const f of ["Announcements.tsx", "DiscordText.tsx"]) {
    const text = read(`app/(swarm)/swarm/hub/_components/${f}`);
    assert.ok(!/^["']use client["']/.test(text), `${f} is a server component`);
    assert.ok(!/dangerouslySetInnerHTML|innerHTML/.test(text), `${f} sets no HTML`);
    assert.ok(!/gold|#F5C542|#D99A1E/i.test(text), `${f}: no gold`);
  }
  assert.ok(!/gold|#F5C542|#D99A1E/i.test(read("app/(swarm)/swarm/hub/announce.css").replace(/\/\*[\s\S]*?\*\//g, "")));
  const page = read("app/(swarm)/swarm/hub/HubPage.tsx");
  assert.match(page, /const announceRead = getAnnouncements\(\);/);
  assert.match(page, /items: bittensorDefinitions\(\{ announcements: announcements\.length > 0 \}\)/);
});

test("the footer line: first after the section's sources (its panel is the section's first, Dec 16, 2026), only with the panel, 244 characters at most, no dash", () => {
  const [d] = ANNOUNCE_DEFINITIONS;
  assert.equal(d.term, "Bittensor announcements");
  assert.ok(d.text.length <= 244 && !/[–—]/.test(d.text) && !/forever|locked in|for life|lifetime|coming soon/i.test(d.text), d.text);
  const off = bittensorDefinitions().map((x) => x.term);
  const on = bittensorDefinitions({ announcements: true }).map((x) => x.term);
  assert.ok(!off.includes(d.term));
  assert.equal(on.length, off.length + 1);
  assert.equal(on[on.indexOf("Live") + 1], d.term);
  assert.equal(on[on.indexOf(d.term) + 1], "TAO this month", "then TAO price's");
});

// ---------- the panel, rendered on the server

/** Announcements.tsx and DiscordText.tsx compiled with TypeScript and rendered with react-dom/server. */
function panel() {
  const require = createRequire(import.meta.url);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const load = (file, deps) => {
    const src = read(`app/(swarm)/swarm/hub/_components/${file}`);
    const { outputText } = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
    const mod = { exports: {} };
    const req = (s) => (s in deps ? deps[s] : require(s));
    new Function("require", "module", "exports", outputText)(req, mod, mod.exports);
    return mod.exports;
  };
  const DiscordText = load("DiscordText.tsx", {});
  const Announcements = load("Announcements.tsx", { "./DiscordText": DiscordText }).default;
  return (posts) => renderToStaticMarkup(React.createElement(Announcements, { posts }));
}

test("the panel: Release 505's date, author, headline, clamped text, native Show all and Open in Discord; absent without posts", () => {
  const render = panel();
  assert.equal(render([]), "", "no posts: nothing rendered, no empty shell");
  const [raw] = selectAnnouncements(FEED);
  const a = toAnnouncement(raw, { [CONST_ID]: "consτ" });
  const html = render([a]);
  assert.match(html, /^<section class="panel full an-p" id="announcements" aria-labelledby="announcements-t">/);
  assert.match(html, /<h3 class="p-title" id="announcements-t">Bittensor announcements<\/h3><p class="c-src an-src">Bittensor Discord, #announce<\/p>/);
  assert.match(html, /<time dateTime="2026-12-15T00:40:45.003Z">Dec 15, 2026, 00:40 UTC<\/time><span class="an-by">@consτ<\/span>/);
  // the headline is styled as one but is not a heading (Dec 16, 2026): the outline keeps to sections and panels
  assert.match(html, /<div class="an-hl" id="an-top-h">Release 505 goes live tomorrow, and with it a new era in Bittensor.<\/div>/);
  assert.ok(!/<h4 class="an-hl"/.test(html), "no h4 headline");
  assert.match(html, /<div class="an-text an-clamp"><p>With 505, we begin the process of rolling out <strong>lending<\/strong>\./);
  assert.match(html, /<\/div><div class="an-text an-full"><p>With 505, we begin the process of rolling out <strong>lending<\/strong>\./);
  assert.match(html, /<details class="an-all"><summary><span class="an-more">Show all<\/span><span class="an-less">Show less<\/span><\/summary><\/details>/);
  assert.match(html, /<a class="an-open" href="https:\/\/discord\.com\/channels\/799672011265015819\/830075335084474390\/1582195676295729284" target="_blank" rel="noopener noreferrer">Open in Discord<span class="sr-only"> \(opens in a new tab\)<\/span><\/a>/);
  assert.equal((html.match(/<p>Blue Skies,<br\/>@consτ<\/p>/g) || []).length, 2, "the preview and the whole text");
  assert.ok(!/an-earlier|Hello @everyone/.test(html), "one post: no Earlier list; the greeting left out");
  assert.ok(!/[–—]|n\/a|gold/i.test(html));
  // five posts: the newest in full, four rows that open in place; a hostile post renders as text
  const t0 = Date.UTC(2026, 11, 10, 9, 5);
  const more = [1, 2, 3, 4].map((k) =>
    toAnnouncement(selectAnnouncements([crosspost(flake(t0 - k * 86_400_000, k), `Post ${k} <script>alert(${k})</script>\n[x](javascript:alert(1)) [ok](https://ok.example/${k}) **b**`)])[0], {}),
  );
  const five = render([a, ...more]);
  assert.equal((five.match(/<details class="an-row">/g) || []).length, 4);
  assert.match(five, /<h4 class="an-eh" id="an-earlier-h">Earlier<\/h4><ul class="an-list" aria-labelledby="an-earlier-h"><li><details class="an-row"><summary><time class="an-day" dateTime="2026-12-09T09:05:00.000Z">Dec 9, 2026<\/time><span class="an-rh">Post 1 &lt;script&gt;alert\(1\)&lt;\/script&gt;<\/span><\/summary>/);
  assert.ok(!/<script|javascript:alert\(1\)"|href="javascript/i.test(five), "no script element, no javascript: href");
  assert.match(five, /<a href="https:\/\/ok\.example\/2" target="_blank" rel="noopener noreferrer nofollow ugc">ok<\/a>/);
  assert.ok(five.includes("[x](javascript:alert(1))"), "the javascript: link is shown as the text it was");
});

test("the clamped text: its links out of the Tab order (the whole text has them), and nothing can scroll the clamp", () => {
  const render = panel();
  const [shorts, r505] = selectAnnouncements(FEED_1907).map((r) => toAnnouncement(r, { [CONST_ID]: "consτ" }));
  const html = render([shorts, r505]);
  assert.match(html, /<span class="an-by">@consτ<\/span><\/div><div class="an-hl" id="an-top-h">Shorting is now live on Bittensor mainnet\.<\/div>/);
  const m = /<div class="an-text an-clamp">([\s\S]*?)<\/div><div class="an-text an-full">([\s\S]*?)<\/div>/.exec(html);
  assert.ok(m, "a clamped preview, then the whole text");
  const [, preview, full] = m;
  assert.ok(preview.startsWith("<p>As of block 9729691, anyone can open a short"), "the text starts after the headline");
  const links = (s) => s.match(/<a [^>]*>/g) || [];
  assert.equal(links(preview).length, 5);
  assert.equal(links(full).length, 5);
  for (const a of links(preview)) assert.match(a, /tabindex="-1"/i, a);
  for (const a of links(full)) assert.ok(!/tabindex/i.test(a), a);
  assert.equal(preview.replace(/ tabindex="-1"/gi, ""), full, "the same text twice");
  // the earlier rows keep their text inside their closed details (not focusable until opened)
  assert.match(html, /<details class="an-row"><summary><time class="an-day" dateTime="2026-12-15T00:40:45.003Z">Dec 15, 2026<\/time><span class="an-rh">Release 505 goes live tomorrow, and with it a new era in Bittensor\.<\/span><\/summary><div class="an-rb">/);
  // a short post has one copy and no clamp
  const short = toAnnouncement(selectAnnouncements([crosspost(R505, "gm\nShort news\nOne line more")])[0], {});
  assert.equal(short.size, "s");
  const one = render([short]);
  assert.ok(!/an-clamp|an-full|an-all/.test(one));
  assert.match(one, /<div class="an-text"><p>One line more<\/p><\/div>/);
  // the CSS: one copy shown at a time; overflow clip (not a scroll container), so focus or find in page cannot scroll it
  const css = read("app/(swarm)/swarm/hub/announce.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(css, /\.an-clamp \{[^}]*-webkit-line-clamp: 4;[^}]*overflow: clip; \}/);
  assert.ok(!/\.an-clamp \{[^}]*overflow: hidden/.test(css));
  assert.match(css, /\.an-full \{ display: none; \}/);
  assert.match(css, /\.an-top:has\(\.an-all\[open\]\) \.an-clamp \{ display: none; \}\s*\.an-top:has\(\.an-all\[open\]\) \.an-full \{ display: block; \}/);
  assert.match(css, /@supports not selector\(:has\(\*\)\) \{\s*\.an-clamp \{ display: none; \}\s*\.an-full \{ display: block; \}\s*\.an-all \{ display: none; \}/);
  assert.ok(!/[–—]/.test(html));
});
