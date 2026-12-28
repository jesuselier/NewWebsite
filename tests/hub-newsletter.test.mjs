// The newsletter box on the subnet pages (Dec 28, 2026; Jesus: "It's mailchimp"): what is asked of Mailchimp, what a
// visitor may learn from the answer, and that the key stays on the server.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { mailOf, newsSettings, signUp } from "../lib/newsletter.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const KEY = `${"0123456789abcdef".repeat(2)}-us21`;
const S = newsSettings({ MAILCHIMP_API_KEY: ` ${KEY} `, MAILCHIMP_LIST_ID: "a1b2c3d4e5" });
const said = (status, body) => new Response(JSON.stringify(body), { status });
/** Mailchimp with these answers, in order; what it was asked. */
const chimp = (...answers) => {
  const calls = [];
  return { calls, ask: async (url, init) => (calls.push({ url, method: init.method, body: init.body && JSON.parse(init.body), init }), answers.shift()) };
};

test("the settings: both or none, and a key that cannot name another host", () => {
  assert.deepEqual(S, { key: KEY, list: "a1b2c3d4e5", dc: "us21" });
  assert.equal(newsSettings({}), null);
  assert.equal(newsSettings({ MAILCHIMP_API_KEY: KEY }), null);
  assert.equal(newsSettings({ MAILCHIMP_LIST_ID: "a1b2c3d4e5" }), null);
  for (const bad of ["abc", KEY.replace("-us21", ""), KEY.replace("us21", "evil.com/"), `${KEY}.evil.com`]) assert.equal(newsSettings({ MAILCHIMP_API_KEY: bad, MAILCHIMP_LIST_ID: "a1b2c3d4e5" }), null, bad);
  assert.equal(newsSettings({ MAILCHIMP_API_KEY: KEY, MAILCHIMP_LIST_ID: "../lists" }), null);
});

test("an email address: trimmed, small letters; anything else is turned away here", () => {
  assert.equal(mailOf("  Some.One+tao@Mail.Example.COM "), "some.one+tao@mail.example.com");
  for (const bad of [null, 7, "", "a", "a@b", "a@@b.com", "a b@c.com", "a@b.com, c@d.com", "a@b..com", "a@-b.com", "<a@b.com>", `${"x".repeat(65)}@b.com`, `a@${"b".repeat(300)}.com`, "a@b.com\nBcc: c@d.com"]) assert.equal(mailOf(bad), null, String(bad));
});

test("a sign-up asks Mailchimp to send its own confirmation mail, and nobody is on the list before they press it", async () => {
  const m = chimp(said(200, { status: "pending" }));
  assert.equal(await signUp(m.ask, S, "a@b.com"), "sent");
  assert.equal(m.calls.length, 1);
  const [c] = m.calls;
  assert.equal(c.url, "https://us21.api.mailchimp.com/3.0/lists/a1b2c3d4e5/members?skip_merge_validation=true");
  assert.deepEqual([c.method, c.body], ["POST", { email_address: "a@b.com", status: "pending", tags: ["joinswarm.ai"] }]);
  assert.deepEqual([c.init.redirect, c.init.cache], ["error", "no-store"]);
  assert.ok(!c.url.includes(KEY) && !JSON.stringify(c.body).includes(KEY));
});

test("somebody on the list already is left alone and hears what everyone hears; somebody who left is asked again", async () => {
  const exists = () => said(400, { title: "Member Exists", detail: "a@b.com is already a list member" });
  const id = createHash("md5").update("a@b.com").digest("hex");
  for (const status of ["subscribed", "pending", "cleaned"]) {
    const m = chimp(exists(), said(200, { status }));
    assert.equal(await signUp(m.ask, S, "a@b.com"), "sent");
    assert.deepEqual(m.calls.map((c) => c.method), ["POST", "GET"], status);
  }
  const back = chimp(exists(), said(200, { status: "unsubscribed" }), said(200, {}));
  assert.equal(await signUp(back.ask, S, "a@b.com"), "sent");
  assert.deepEqual([back.calls[2].method, back.calls[2].body], ["PATCH", { status: "pending" }]);
  assert.ok(back.calls[2].url.includes(`/members/${id}?`));
});

test("an address Mailchimp will not take is the visitor's to fix; a refused key is ours", async () => {
  assert.equal(await signUp(chimp(said(400, { title: "Invalid Resource" })).ask, S, "a@b.com"), "bad");
  for (const status of [401, 403, 404, 429, 500]) assert.equal(await signUp(chimp(said(status, {})).ask, S, "a@b.com"), "down", String(status));
});

test("the key stays on the server, the address is not logged, and the live site has no box without the settings", () => {
  const walk = (d) => readdirSync(new URL(d, root), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}${e.name}/`) : [`${d}${e.name}`]));
  const all = ["app/", "lib/"].flatMap(walk).filter((f) => /\.tsx?$/.test(f));
  assert.deepEqual(all.filter((f) => /mailchimp\.com|MAILCHIMP_/.test(read(f))), ["lib/newsletter.ts"]);
  const box = read("app/(swarm)/swarm/subnets/_components/Newsletter.tsx");
  assert.ok(!/lib\/newsletter/.test(box), "the browser never gets that file");
  const route = read("app/(swarm)/swarm/api/hub/newsletter/route.ts");
  for (const [line] of route.matchAll(/console\.\w+\(.*$/gm)) assert.ok(!/email|text|post/.test(line.replace(/\[newsletter\]/, "")), line);
  assert.match(route, /from !== null && from !== "same-origin"/);
  assert.match(read("app/(swarm)/swarm/subnets/_views/SubnetOne.tsx"), /process\.env\.VERCEL_ENV !== "production" \|\| newsSettings\(process\.env\) !== null/);
});
