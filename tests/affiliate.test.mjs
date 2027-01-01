// Affiliate (joinswarm.ai/affiliate, Dec 30, 2026; Jesus: "its 30% recurring revenue"): the member's own link, what it brings
// at the site's own price, and that nobody but a member is told a Whop username.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PEOPLE, REFER_PERCENT, earnedIn, priceCents, referLink, whopName } from "../lib/hub/affiliate.ts";
import { usernameOf } from "../lib/member/whop.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const A = "app/(swarm)/swarm/";

test("the link is the front page's with the member's Whop username, and Join takes it to Whop", async () => {
  // the front page since Jan 1, 2027 (Jesus: "I actually don't like the /join page at all. I think the main page joinswarm.ai is fine")
  assert.equal(referLink("https://www.joinswarm.ai/", "marcus_w"), "https://www.joinswarm.ai/?a=marcus_w");
  assert.match(read(`${A}affiliate/_views/Affiliate.tsx`), /<MyLink join=\{`\$\{SWARM_ORIGIN\}\/`\} \/>/);
  assert.equal(whopName(" @marcus.w-1 "), "marcus.w-1");
  for (const bad of ["", "  ", "@", "a b", "a/b", "a&b=c", "<b>", "x".repeat(65), null, undefined]) assert.equal(whopName(bad), null, String(bad));
  // every name the link takes reaches Whop: the page puts it on its Join buttons, and Join on Whop's address
  const { withCampaign } = await import("../lib/hub/links.ts");
  const { joinAt } = await import("../lib/hub/joinWhop.ts");
  for (const name of ["marcus_w", "marcus.w-1", "x".repeat(64)]) {
    const join = withCampaign("/swarm/api/join", new URL(referLink("https://www.joinswarm.ai/", name)).search);
    assert.equal(new URL(joinAt(0, new URL(join, "https://www.joinswarm.ai").search)).searchParams.get("a"), name);
  }
  assert.match(read(`${A}front/page.tsx`), /<a className="btn-gold cta-btn" href=\{links\.join\} data-join="">[\s\S]*<SubnetLife \/>/);
  assert.match(read(`${A}subnets/_components/SubnetLife.tsx`), /carryCampaign\(\);/);
});

test("what it brings: 30% of the price the site shows, with the 30% off and after it", () => {
  assert.equal(REFER_PERCENT, 30);
  assert.deepEqual([priceCents("sale"), priceCents("regular")], [6999, 9999]);
  assert.deepEqual(PEOPLE.map((n) => earnedIn("sale", n)), ["$21.00", "$104.99", "$209.97"]);
  assert.deepEqual(PEOPLE.map((n) => earnedIn("regular", n)), ["$30.00", "$149.99", "$299.97"]);
});

test("Whop is asked for one member's username, and an answer without one is no name", async () => {
  const asked = [];
  const whop = (status, body) => async (url, init) => (asked.push([url, init.headers.Authorization]), new Response(JSON.stringify(body), { status }));
  const quiet = async (f) => {
    const was = console.error;
    console.error = () => {};
    try {
      return await f();
    } finally {
      console.error = was;
    }
  };
  assert.equal(await usernameOf("user_a", "k", whop(200, { id: "user_a", username: "marcus", email: null })), "marcus");
  assert.deepEqual(asked, [["https://api.whop.com/api/v1/users/user_a", "Bearer k"]]);
  assert.equal(await usernameOf("user_a", "k", whop(200, { username: null })), null);
  assert.equal(await quiet(() => usernameOf("user_a", "k", whop(403, {}))), null);
  assert.equal(await quiet(() => usernameOf("user_a", "k", async () => { throw new Error("no answer"); })), null);
});

test("the route answers a signed-in member only, with their own name, and nothing on the way keeps it", () => {
  const route = read(`${A}api/member/link/route.ts`);
  assert.match(route, /const user = memberId\(request\);\n {2}if \(user === null\) return Response\.json\(\{ error: "members only" \}, \{ status: 403, headers: HEAD \}\);/);
  assert.match(route, /"private, no-store", "X-Robots-Tag": "noindex"/);
  assert.doesNotMatch(route, /searchParams|console\./);
  // the page is one file for every member: it holds no name
  assert.doesNotMatch(read(`${A}affiliate/_views/Affiliate.tsx`), /usernameOf|cookies\(|headers\(/);
});
