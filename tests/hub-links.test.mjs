import test from "node:test";
import assert from "node:assert/strict";
import { SOCIAL, hubLinks } from "../lib/hub/links.ts";

test("production and local builds link the clean joinswarm.ai paths", () => {
  const want = { join: "/join", terms: "/terms", privacy: "/privacy", refunds: "/refunds" };
  assert.deepEqual(hubLinks("production"), want);
  assert.deepEqual(hubLinks(undefined), want);
  assert.deepEqual(hubLinks("development"), want);
});

test("preview deployments link the pitch at /swarm and the legal files", () => {
  assert.deepEqual(hubLinks("preview"), {
    join: "/swarm",
    terms: "/swarm-site/terms.html",
    privacy: "/swarm-site/privacy.html",
    refunds: "/swarm-site/refunds.html",
  });
});

test("socials", () => {
  assert.equal(SOCIAL.youtube.href, "https://www.youtube.com/@jm_crypto");
  assert.equal(SOCIAL.x.href, "https://x.com/JesusMartinez");
});
