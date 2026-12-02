import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const walk = (dir) =>
  readdirSync(new URL(dir, root), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(fileURLToPath(root), join(e.parentPath, e.name)));
const files = [...walk("app/(swarm)/"), ...walk("lib/hub/")].filter((f) => /\.(tsx?|css|mjs)$/.test(f));
const read = (f) => readFileSync(new URL(f, root), "utf8");

test("hub files exist to scan", () => {
  assert.ok(files.some((f) => f.endsWith("swarm/hub/page.tsx")));
  assert.ok(files.some((f) => f.endsWith("lib/hub/sources.ts")));
});

test("no en or em dash and no mention of the main site in any Swarm page source", () => {
  for (const f of files) {
    const text = read(f);
    assert.ok(!/[–—]/.test(text), `${f} has an en or em dash`);
    assert.ok(!/martinezaccess/i.test(text), `${f} mentions martinezaccess`);
  }
});

test("no data source the hub may not show, no public env vars, no request-time APIs in the hub", () => {
  for (const f of files) {
    const text = read(f);
    assert.ok(!/taostats|coingecko|defillama|coinglass|binance|bybit|tao\.app|taomarketcap/i.test(text), `${f} names an excluded source`);
    assert.ok(!/NEXT_PUBLIC_/.test(text), `${f} uses a NEXT_PUBLIC_ variable`);
    if (/swarm\/hub|lib\/hub/.test(f)) {
      assert.ok(!/\b(?:headers|cookies|connection|draftMode)\(\)|searchParams|cache:\s*["']no-store/.test(text), `${f} would make the hub dynamic`);
    }
  }
});

test("Whop links open in the same tab", () => {
  const cta = read("app/(swarm)/swarm/hub/_components/SaleCta.tsx");
  for (const [tag] of cta.matchAll(/<a\b[^>]*>/g)) assert.ok(!/target=/.test(tag), tag);
});

test("every stylesheet url() exists and every @font-face is the pitch's own", () => {
  const pitchFaces = new Set(read("public/swarm-site/fonts.css").split("\n").filter((l) => l.startsWith("@font-face")));
  for (const f of files.filter((x) => x.endsWith(".css"))) {
    const css = read(f);
    for (const [, url] of css.matchAll(/url\(([^)]+)\)/g)) {
      const u = url.replace(/^["']|["']$/g, "");
      if (u.startsWith("data:")) continue;
      assert.ok(u.startsWith("/") && existsSync(new URL(`public${u}`, root)), `${f}: ${u} is missing`);
    }
    for (const line of css.split("\n").filter((l) => l.startsWith("@font-face") && l.includes("/swarm-site/fonts/"))) {
      assert.ok(pitchFaces.has(line), `${f}: @font-face differs from public/swarm-site/fonts.css: ${line.slice(0, 80)}`);
    }
  }
});

test("the fetching module is server-only and is never imported by a client component", () => {
  assert.ok(read("lib/hub/sources.ts").startsWith('import "server-only";'));
  for (const f of files.filter((x) => x.endsWith(".tsx"))) {
    const text = read(f);
    if (/^["']use client["']/.test(text)) assert.ok(!/lib\/hub\/sources/.test(text), `${f} is a client component importing sources`);
  }
});

test("pure hub modules import nothing at run time (the tests load them with type stripping)", () => {
  for (const f of ["format", "freshness", "hyperliquid", "fng", "sale", "pixel", "links", "definitions", "types", "bittensor", "screener"]) {
    const text = read(`lib/hub/${f}.ts`);
    for (const [line] of text.matchAll(/^import\b.*$/gm)) assert.ok(/^import type\b/.test(line), `lib/hub/${f}.ts: ${line}`);
  }
});

test("the chain reader is reached only through the server-only sources module, and no client code imports it", () => {
  const chain = read("lib/hub/chain.ts");
  for (const [line] of chain.matchAll(/^import\b.*$/gm)) {
    assert.ok(/^import type\b/.test(line) || /from "@polkadot-api\/(substrate-bindings|metadata-builders)"/.test(line), `lib/hub/chain.ts: ${line}`);
  }
  for (const f of files.filter((x) => /\.(tsx?|mjs)$/.test(x) && !x.endsWith("lib/hub/sources.ts") && !x.endsWith("lib/hub/chain.ts"))) {
    assert.ok(!/from ["'](?:@\/lib\/hub|\.)\/chain["']/.test(read(f)), `${f} imports the chain reader`);
  }
  for (const f of files.filter((x) => x.endsWith(".tsx"))) {
    const text = read(f);
    if (/^["']use client["']/.test(text)) assert.ok(!/lib\/hub\/(bittensor|chain|hyperliquid)["']/.test(text), `${f}: a client component imports a data module`);
  }
});
