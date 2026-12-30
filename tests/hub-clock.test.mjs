// What the site does by itself (vercel.json's crons, Dec 30, 2026, on Vercel Pro): the members' numbers made ready
// before anybody asks, and the teams' X posts on their way to Discord.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { register } from "node:module";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
process.env.KV_REST_API_URL = "https://store.test";
process.env.KV_REST_API_TOKEN = "t";
register("./hub-node-hooks.mjs", import.meta.url);

/** The minutes of the hour a cron's first field names. */
function minutes(field) {
  if (field === "*") return Array.from({ length: 60 }, (_, i) => i);
  const [, from, to, step] = field.match(/^(\d+)-(\d+)\/(\d+)$/).map(Number);
  return Array.from({ length: 60 }, (_, i) => i).filter((i) => i >= from && i <= to && (i - from) % step === 0);
}

test("vercel.json: every cron asks for a route that is there, which takes GET and nothing from who asks", () => {
  const { crons } = JSON.parse(read("vercel.json"));
  assert.deepEqual(crons.map((c) => c.path), ["/swarm/api/hub/news/tick", "/swarm/api/hub/whales/tick"]);
  for (const { path, schedule } of crons) {
    const file = `app/(swarm)${path}/route.ts`;
    assert.ok(existsSync(new URL(file, root)), file);
    const src = read(file);
    assert.match(src, /export async function GET\(\): Promise<Response>/, file);
    assert.match(src, /"Cache-Control": "no-store"/, file);
    assert.match(schedule, /^[\d*/-]+ \* \* \* \*$/);
    const turn = path.split("/hub/")[1];
    assert.ok(read("lib/hub/clock.ts").includes(`"${turn}": [`), `${turn}: overdue after a while, asked for by a visit`);
  }
});

test("the members' numbers come round just after every reading is past its time, so each round reads all of them again", () => {
  const { crons } = JSON.parse(read("vercel.json"));
  const at = minutes(crons[1].schedule.split(" ")[0]);
  const gaps = at.map((m, i) => (at[(i + 1) % at.length] - m + 60) % 60);
  assert.deepEqual([...new Set(gaps)], [12]);
  // a reading is stored up to a minute into the round before; the round every ten minutes would find it a little too new
  const src = read("lib/hub/sources.ts") + read("lib/hub/sources-subnets.ts");
  for (const key of ["hub-marks-v5", "hub-hl-tao-1d-v1", "hub-bittensor-v3", "hub-bt-recent-v9"]) {
    const secs = Number(src.match(new RegExp(`\\["${key}"\\],\\s*(?://[^\\n]*\\n\\s*)*\\{ revalidate: (\\d+)`))?.[1]);
    assert.equal(secs, 600, key);
    assert.ok(secs + 60 <= gaps[0] * 60, key);
  }
});

test("a turn is wound once in five minutes a server, says how long ago the last one was, and never throws", async () => {
  const kept = new Map();
  const asked = [];
  let down = false;
  const was = globalThis.fetch;
  const real = Date.now;
  let now = real();
  Date.now = () => now;
  globalThis.fetch = async (_, init) => {
    if (down) throw new Error("no store");
    return Response.json(JSON.parse(init.body).map((c) => {
      asked.push(c.map((x) => String(x)).join(" "));
      const before = kept.get(c[1]) ?? null;
      kept.set(c[1], String(c[2]));
      return { result: before };
    }));
  };
  const warn = console.warn;
  console.warn = () => {};
  try {
    const { windClock, keepTime } = await import("../lib/hub/clock.ts");
    assert.equal(await windClock("news/tick"), null, "the first one");
    now += 60_000;
    assert.equal(await windClock("news/tick"), null);
    assert.equal(asked.length, 1, "the store counts every command");
    assert.match(asked[0], /^SET smart:\w+:clock:news \d+ EX 900 GET$/);
    now += 260_000;
    assert.equal(await windClock("news/tick"), 320);
    down = true;
    assert.equal(await windClock("whales/tick"), null);
    // not the live site: nobody is asked for anything
    keepTime();
    assert.equal(globalThis.__hubStub.afters.length, 0);
  } finally {
    globalThis.fetch = was;
    Date.now = real;
    console.warn = warn;
  }
});
