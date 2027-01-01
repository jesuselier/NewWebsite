// The Terminal's Signals tile (Dec 30, 2026; Jesus: "there should be a spot there where they can get alerts from my signals
// tab on discord automatically sent there once I publish them" / "it should publish bittensor feed too there").
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as S from "../lib/hub/signals.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const NOW = Date.UTC(2026, 11, 30, 12);
/** A Discord number made at a moment. */
const id = (ms, n = 0) => String(((BigInt(ms) - 1_420_070_400_000n) << 22n) + BigInt(n));
const HOUR = 3_600_000;
const post = (o) => ({ id: id(NOW - HOUR), type: 0, content: "", author: { username: "someone" }, ...o });
const PIC = "https://cdn.discordapp.com/attachments/1/2/chart.png?ex=1&is=2&hm=3";
const file = (o) => ({ id: id(NOW - HOUR, 7), url: PIC, content_type: "image/png", size: 90_000, width: 1200, height: 800, ...o });

test("everything posted in the channel shows, the newest on top, for a month", () => {
  const got = S.selectSignals([
    post({ id: id(NOW - 2 * HOUR), content: "**LONG** SN64\n<:up:900000000000000001> entry 0.05 <@900000000000000055>", mentions: [{ id: "900000000000000055", username: "ana" }] }),
    post({ id: id(NOW - HOUR), content: "Take profit", type: 19 }),
    post({ id: id(NOW - 31 * 24 * HOUR), content: "Old" }),
    post({ id: id(NOW - HOUR, 3), content: "joined", type: 7 }),
    post({ id: id(NOW - HOUR, 4), content: "  " }),
    7,
  ], NOW);
  assert.deepEqual(got.map((s) => s.at), [NOW - HOUR, NOW - 2 * HOUR]);
  assert.match(got[1].text, /^LONG SN64\n.*entry 0\.05 @ana$/, "its words without Discord's own marks");
  assert.throws(() => S.selectSignals({ message: "Missing Access" }, NOW), /not a list/);
  assert.equal(S.selectSignals(Array.from({ length: 99 }, (_, i) => post({ id: id(NOW - i * 1000), content: "x" })), NOW).length, S.MOST);
});

test("a bot's card is a signal too, a link's preview is not, and a forwarded post counts as one", () => {
  const card = S.signalOf(post({ embeds: [{ type: "rich", title: "BTC long", description: "Entry 61,000", fields: [{ name: "Stop", value: "59,500" }] }] }));
  assert.equal(card.text, "BTC long\nEntry 61,000\nStop: 59,500");
  assert.equal(S.signalOf(post({ content: "See this", embeds: [{ type: "article", title: "A page" }] })).text, "See this");
  assert.equal(S.signalOf(post({ message_reference: { type: 1 }, message_snapshots: [{ message: { content: "From another channel", attachments: [file()] } }] })).pics.length, 1);
});

test("a person's post in his channel is his, with his picture; a bot's keeps the bot's name (Jesus, Dec 30, 2026)", () => {
  const who = (o) => { const s = S.signalOf(post({ content: "x", ...o })); return [s.by, s.who]; };
  assert.deepEqual(who({}), ["Jesus Martinez", 0]);
  assert.deepEqual(who({ author: { username: "Trade Bot", bot: true } }), ["Trade Bot", undefined]);
  assert.deepEqual(who({ webhook_id: "900000000000000001", author: { username: "Alerts" } }), ["Alerts", undefined]);
  assert.deepEqual(S.signalsView({ at: 1, signals: [S.signalOf(post({ content: "x" }))], talks: [] }).signals.map((s) => s.who), [0], "a member's browser is told");
  assert.match(read("app/(swarm)/swarm/terminal/_components/Signals.tsx"), /const FACES = \[jesus, shizzy\];[\s\S]*s\.who !== undefined \? <Image unoptimized className="ts-him" src=\{FACES\[s\.who\]\}/);
  for (const f of ["jesus", "shizzy"]) assert.ok(readFileSync(new URL(`../app/(swarm)/swarm/terminal/_components/${f}.webp`, import.meta.url)).length < 6_000);
});

test("a new signal is lit for a while, for whoever comes a little later too, and its tab has a dot", () => {
  assert.deepEqual([0, 9 * 60_000, 10 * 60_000, HOUR].map((ms) => S.isFresh(NOW - ms, NOW)), [true, true, false, false]);
  const css = read("app/(swarm)/swarm/terminal/_components/terminal.css");
  assert.match(css, /\.ts li\[data-hot\] \{[^}]*background: color-mix\(in srgb, var\(--up\) 20%, transparent\); \}/);
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{ \.tm-tile:has\(\.ts li\[data-just\]\) \{ animation: ts-lit/);
  assert.match(read("app/(swarm)/swarm/terminal/_components/Terminal.tsx"), /t\.kind === "signals" && t\.id !== on && lit > seen \? <Lit at=\{lit\} \/> : null/, "and no more once the tab was open");
});

test("a picture is asked for from our own route: its Discord address stays on the server, and nothing else is ever opened", () => {
  const s = S.signalOf(post({ attachments: [file(), file({ id: id(NOW, 1), url: "https://evil.example/attachments/1/2/a.png" }), file({ content_type: "image/svg+xml" }), file({ size: 9e9 }), file({ content_type: "video/mp4" })] }));
  assert.equal(s.pics.length, 1);
  const view = S.signalsView({ at: 1, signals: [s], talks: [] }, ["https://discord.com/channels/123456/654321"]);
  assert.deepEqual(view.signals[0].pics, [[s.pics[0].id, 1200, 800]]);
  assert.ok(!JSON.stringify(view).includes("discordapp"));
  for (const bad of ["http://cdn.discordapp.com/attachments/1", "https://cdn.discordapp.com:8443/attachments/1", "https://cdn.discordapp.com.evil.example/attachments/1", "https://a@cdn.discordapp.com/attachments/1", "https://cdn.discordapp.com/avatars/1", "file:///etc/passwd", ""]) assert.equal(S.isPic(bad), false, bad);
  const route = read("app/(swarm)/swarm/api/hub/signals/[id]/[pic]/route.ts");
  const server = read("lib/hub/sources-signals.ts");
  assert.match(server, /find\(\(p\) => p\.id === pic\)\?\.url;\n {2}if \(!url \|\| !isPic\(url\)\) return null;/, "only a picture of a post that is up");
  assert.match(server, /redirect: "error"/);
  assert.match(route, /X-Content-Type-Options": "nosniff"/);
});

test("members only, never on a free page, and the bot's token never leaves the server", () => {
  for (const f of ["signals/route.ts", "signals/[id]/[pic]/route.ts"]) {
    const route = read(`app/(swarm)/swarm/api/hub/${f}`);
    assert.match(route, /if \(!isMember\(request\)\) return Response\.json\(\{ error: "members only" \}, \{ status: 403, headers: HEAD \}\);\n/);
    assert.match(route, /"Cache-Control": "private, no-store", "X-Robots-Tag": "noindex"/);
  }
  assert.match(read("lib/hub/sources-signals.ts"), /^import "server-only";/);
  assert.ok(!/DISCORD_BOT_TOKEN|discord\.com\/api|discordapp/.test(read("app/(swarm)/swarm/terminal/_components/signals.ts") + read("app/(swarm)/swarm/terminal/_components/Signals.tsx")));
});

test("the channel is the one of the link; the channel is asked a little more often than a browser looks", () => {
  assert.equal(S.channelOf("https://discord.com/channels/1234567890/9876543210"), "9876543210");
  for (const bad of [null, "", "https://discord.com/channels/@me/9876543210", "https://discord.com/channels/1234567890/9876543210/5", "https://evil.example/channels/1234567890/9876543210"]) assert.equal(S.channelOf(bad), null);
  assert.equal(new Set(S.SIGNAL_LINKS.map(S.channelOf)).size, 2);
  assert.ok(S.SIGNAL_LINKS.every(S.channelOf));
  assert.ok(S.POLL_MS >= 20_000 && S.ASK_MS < S.POLL_MS && S.POLL_MS < 2 * S.ASK_MS);
});

test("Shizzy's channel: his name and picture whatever Discord calls him, a bot's keeps the bot's, each post a link to its own channel, and one that does not answer leaves both as they were", () => {
  const his = S.selectSignals([post({ id: id(NOW - 3 * HOUR), content: "First" }), post({ id: id(NOW - HOUR), content: "Third" })], NOW);
  const other = S.selectSignals([post({ id: id(NOW - 2 * HOUR), content: "Second", author: { username: "someone", global_name: "Some One" } })], NOW, 1);
  assert.deepEqual(other.map((s) => [s.by, s.who, s.ch]), [["Shizzy", 1, 1]]);
  const bot = S.signalOf(post({ content: "x", author: { username: "Trade Bot", bot: true } }), 1);
  assert.deepEqual([bot.by, bot.who, bot.ch], ["Trade Bot", undefined, 1]);
  assert.equal(S.TRADERS.length, S.SIGNAL_LINKS.length);
  const all = S.together([his, other], []);
  assert.deepEqual(all.map((s) => s.text), ["Third", "Second", "First"], "one list, the newest on top");
  const view = S.signalsView({ at: 1, signals: all, talks: [] }, ["https://discord.com/channels/123456/111111", "https://discord.com/channels/123456/222222"]);
  assert.deepEqual(view.signals.map((s) => s.url.split("/").slice(-2)), [["111111", all[0].id], ["222222", all[1].id], ["111111", all[2].id]]);
  assert.ok(view.signals.every((s) => !("ch" in s)));
  assert.deepEqual(S.together([null, []], all).map((s) => s.text), ["Third", "First"], "his stay up while Discord does not give his channel; the other's are gone when they were deleted");
  assert.deepEqual(S.together([his, null], all), all);
  const server = read("lib/hub/sources-signals.ts");
  assert.match(server, /Promise\.allSettled\(SIGNAL_LINKS\.map\(async \(link, ch\) =>/, "one channel's failure is its own");
  assert.match(read("app/(swarm)/swarm/terminal/_components/Signals.tsx"), /href=\{s\.url\}/);
});

test("a signal opens the chart of what it names, at the moment it was posted, and the trader's face stands there (Jesus, Dec 31, 2026)", () => {
  const at = (f) => read(`app/(swarm)/swarm/${f}`);
  const [tile, terminal, tiles, view, mark] = ["terminal/_components/Signals.tsx", "terminal/_components/Terminal.tsx", "terminal/_components/Tiles.tsx", "subnets/_components/CandleView.tsx", "subnets/_components/TradeMark.tsx"].map(at);
  assert.match(tile, /onGo=\{\(\) => onNet\(row\?\.n \?\? 0, s\.at\)\}/);
  // the frame it is on stays; the moment comes in sight where that frame can (frames.ts opensWith)
  assert.match(terminal, /setMoment\(at === undefined \? null : \{ n, ago: Date\.now\(\) - at \}\);\n\s*change\(lookAt\(layout, n\)\);/);
  assert.match(tiles, /ago: desk\.moment\?\.n === n \? desk\.moment\.ago : undefined/);
  // a bot's post has no face, and only what names this subnet stands on its chart
  assert.match(tiles, /signals\.filter\(\(s\) => s\.who !== undefined && desk\.named\.get\(s\.id\)\?\.includes\(n\)\)/);
  // who, when and their own words: nothing on what it made or lost since
  const card = tile.slice(tile.indexOf("export function SaidCard"));
  assert.match(card, /<b>\{s\.by\}<\/b><i>\{s\.text\}<\/i><time>\{etTime\(s\.at\)\}<\/time>/);
  assert.ok(!/Pct|gain|signed/.test(card));
  // and all of it: "signal text gets cut off a bit when you scroll over bubble"; lines are counted only where a card would be taller than its chart
  assert.match(card, /ref=\{fit\}/);
  assert.match(tile, /card\.offsetHeight <= plot\.clientHeight\) return;/);
  assert.match(at("subnets/_components/subnets.css"), /\.td-tip\[data-said\] i \{[^}]*-webkit-line-clamp: var\(--most, none\); line-clamp: var\(--most, none\);/);
  // each trader has a face of their own over a candle, over the member's own S; the chart knows no signals
  assert.match(view, /spots\(all\.filter\(\(m\) => m\.buy === buy\), least, \(m\) => m\.voice\)/);
  assert.ok(!/signals|jesus|shizzy/i.test((view + mark).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")));
  assert.match(mark, /className="td-face" data-mark=\{s\.id\}/);
});

test("what Bittensor announces is news and no signal, in whichever channel it arrives (Jesus, Jan 1, 2027)", () => {
  const [forward] = JSON.parse(read("tests/fixtures/discord/feed-2026-12-15.json"));
  const followed = { type: 0, id: forward.id, webhook_id: "1582461724911600000", author: { id: "1582461724911600000", username: "Bittensor", bot: true }, content: "Release 505 goes live tomorrow", flags: 2, message_reference: { ...forward.message_reference, type: 0 } };
  assert.deepEqual([S.signalOf(forward), S.signalOf(followed)], [null, null], "sent on by hand, or by following its channel");
  assert.equal(S.signalOf({ ...followed, message_reference: undefined }).by, "Bittensor", "another bot's post there still is one");
  const view = S.signalsView({ at: 1, signals: [], talks: [{ id: "1", at: 1, text: "x", url: "u" }] });
  assert.deepEqual(Object.keys(view), ["at", "signals"], "a browser's signals hold none");
});
