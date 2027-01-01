// Each subnet's place on Discord, for the pages whose team names none or one that no longer works (Jan 1, 2027: 90 had none, 7 were dead).
// node --experimental-strip-types scripts/refresh-discord-links.mjs <list.json> [site]
// list.json: Ditto's answer to /channels?category=subnet&limit=200. Writes lib/hub/subnetChannels.ts. About a minute: Discord is asked slowly.
import { readFileSync, writeFileSync } from "node:fs";
import { DEAD_INVITES } from "../lib/hub/subnetChannels.ts";
import { inviteCode } from "../lib/hub/subnetDiscord.ts";

const [list, site = "https://www.joinswarm.ai"] = process.argv.slice(2);
const rest = (ms) => new Promise((done) => setTimeout(done, ms));
const page = async (path) => {
  const r = await fetch(site + path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.text();
};
// the channels' names mix Greek and other letters in with ours
const LOOKS = { α: "a", ε: "e", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t" };
const plain = (s) => s.normalize("NFKD").toLowerCase().replace(/[αεικνορτ]/g, (c) => LOOKS[c]).replace(/[^a-z0-9]/g, "");

/** Another spelling there of the same name, looked at by hand. */
const SAME = { 13: "dataverse", 29: "hotfloat", 79: "mtrx" };

const { channels } = JSON.parse(readFileSync(list, "utf8"));
const told = new Map(channels.map((c) => [Number(c.netuid), [String(c.id), plain(c.name.split("\u30fb")[1] ?? "")]]));
const paths = [...new Set([...(await page("/subnets")).matchAll(/href="(\/subnets\/(\d+)-(?!vs-)[^"#?]+)"/g)].map((m) => m[1]))];
const block = JSON.parse(await page("/swarm/api/hub/live")).bt?.block;
if (!Number.isInteger(block)) throw new Error("no block");

const ours = [];
// those found dead before are on no page any more, and would come back
const codes = new Set(DEAD_INVITES);
const look = async (path) => {
  const n = Number(/\d+/.exec(path)[0]);
  const name = plain(path.split(/\/\d+-/)[1]);
  const [id, its] = told.get(n) ?? [];
  // one that waits for its team, or still has the last one's name, is not this subnet's
  if (id && its.length > 1 && (name.includes(its) || its.includes(name) || SAME[n] === its)) ours.push([n, id]);
  for (const [href] of (await page(path)).matchAll(/https:\/\/discord\.(?:gg|com\/invite)\/[\w-]+/g)) codes.add(inviteCode(href));
};
const left = [...paths];
await Promise.all(Array.from({ length: 6 }, async () => { while (left.length) await look(left.pop()); }));
const dead = [];
for (const code of codes) {
  const r = await fetch(`https://discord.com/api/v10/invites/${code}`);
  if (r.status === 404) dead.push(code);
  else if (!r.ok) throw new Error(`Discord: ${r.status}`);
  await rest(1_300);
}
ours.sort((a, b) => a[0] - b[0]);
writeFileSync(
  new URL("../lib/hub/subnetChannels.ts", import.meta.url),
  `// Made by scripts/refresh-discord-links.mjs: don't edit by hand.
/** The block of the reading: a subnet that took its number later has another channel. */
export const CHANNELS_AT = ${block};
/** Each subnet's channel in Bittensor's Discord, where it stands under the subnet's own name. */
export const CHANNELS: Readonly<Record<number, string>> = {
${ours.map(([n, id]) => `  ${n}: "${id}",`).join("\n")}
};
/** Invitations the teams still name on the chain that Discord no longer knows. */
export const DEAD_INVITES: readonly string[] = ${JSON.stringify(dead.sort())};
`,
);
console.log(`${ours.length} channels, ${dead.length} dead invitations, block ${block}`);
