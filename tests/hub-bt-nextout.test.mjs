// Deregistration watch's Next out tile (Jesus, Dec 15, 2026: "for next out in full you should put the subnets name &
// its subnet number after"): the name in full, then SN<n> as the muted unit; a subnet without a chain name (already
// named SN<n> by lib/hub/bittensor.ts) shows its number once. Read from source, as the other hub tests do.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const section = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/BittensorSection.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/(swarm)/swarm/hub/charts-bittensor.css", import.meta.url), "utf8");

test("Next out tile: the subnet's name then its number, never the number alone when a name exists", () => {
  assert.match(section, /label: tiles\.full \? "Next out" : "Next out if full", value: <NextOut netuid=\{tiles\.next\.netuid\} name=\{tiles\.next\.name\} \/>/);
  const fn = section.match(/function NextOut\([\s\S]*?\n\}\n/)?.[0] ?? "";
  assert.match(fn, /const sn = `SN\$\{netuid\}`;/);
  assert.match(fn, /if \(!name \|\| name === sn\) return <>\{sn\}<\/>;/);
  assert.match(fn, /\{name\} <span className="tile-u">\{sn\}<\/span>/);
});

test("Next out tile: a long name wraps inside its tile and the number stays whole", () => {
  assert.match(css, /\.bt-dereg \.dr-next \{ white-space: normal; overflow-wrap: anywhere; \}/);
  assert.match(css, /\.bt-dereg \.dr-next \.tile-u \{ white-space: nowrap; \}/);
});
