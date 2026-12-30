import test from "node:test";
import assert from "node:assert/strict";
import { SOCIAL, hubLinks, withCampaign } from "../lib/hub/links.ts";

test("production and local builds link the clean joinswarm.ai paths", () => {
  const want = { join: "/swarm/api/join", terms: "/terms", privacy: "/privacy", refunds: "/refunds", home: "/", price: "/bittensor", hub: "/hub", burns: "/burns", gamma: "/gamma", venice: "/venice", smart: "/smart", tierlist: "/tierlist", subnets: "/subnets", whales: "/whales", terminal: "/terminal", trending: "/trending", portfolio: "/portfolio", crypto: "/crypto", affiliate: "/affiliate", welcome: "/welcome" };
  assert.deepEqual(hubLinks("production"), want);
  assert.deepEqual(hubLinks(undefined), want);
  assert.deepEqual(hubLinks("development"), want);
});

test("preview deployments link the pitch at /swarm and the legal files", () => {
  assert.deepEqual(hubLinks("preview"), {
    join: "/swarm/api/join",
    terms: "/swarm-site/terms.html",
    privacy: "/swarm-site/privacy.html",
    refunds: "/swarm-site/refunds.html",
    home: "/swarm/front",
    price: "/swarm/price",
    hub: "/swarm/hub",
    burns: "/swarm/burns",
    gamma: "/swarm/gamma",
    venice: "/swarm/venice",
    smart: "/swarm/smart",
    tierlist: "/swarm/tierlist",
    subnets: "/swarm/subnets",
    whales: "/swarm/whales",
    terminal: "/swarm/terminal",
    trending: "/swarm/trending", portfolio: "/swarm/portfolio", crypto: "/swarm/crypto", affiliate: "/swarm/affiliate", welcome: "/swarm/welcome",
  });
});

test("socials", () => {
  assert.equal(SOCIAL.youtube.href, "https://www.youtube.com/@jm_crypto");
  assert.equal(SOCIAL.x.href, "https://x.com/JesusMartinez");
});

test("the Join Swarm link carries the hub's campaign and affiliate parameters, and nothing else", () => {
  assert.equal(withCampaign("/join", ""), "/join");
  assert.equal(withCampaign("/join", "?ref=x&q=1"), "/join");
  assert.equal(
    withCampaign("/join", "?a=partner1&utm_source=youtube&utm_campaign=launch&ref=x&utm_id=7"),
    "/join?a=partner1&utm_source=youtube&utm_campaign=launch&utm_id=7",
  );
  assert.equal(withCampaign("/swarm", "?utm_source=x"), "/swarm?utm_source=x");
  // a hash, if a link ever has one, stays at the end
  assert.equal(withCampaign("/join#checkout", "?a=p"), "/join?a=p#checkout");
  // values are carried encoded; checkout.js decides what reaches Whop
  assert.equal(withCampaign("/join", "?utm_campaign=year%20end%20sale"), "/join?utm_campaign=year+end+sale");
  // applying it again (a second effect run) gives the same link
  const once = withCampaign("/join", "?a=p&utm_source=y");
  assert.equal(withCampaign(once, "?a=p&utm_source=y"), once);
  // odd keys are left behind; at most 20 parameters travel
  assert.equal(withCampaign("/join", `?utm_${"k".repeat(41)}=v&utm-x=1&UTM_Source=Y`), "/join?UTM_Source=Y");
  const many = Array.from({ length: 30 }, (_, i) => `utm_k${i}=${i}`).join("&");
  assert.equal(new URLSearchParams(withCampaign("/join", `?${many}`).split("?")[1]).size, 20);
});
