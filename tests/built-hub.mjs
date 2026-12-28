// Where `next build` wrote the hub (Dec 28, 2026: it is a Swarm member's page, under the secret part of its address, so
// it is built only where a member can sign in: with the Whop settings, or as a Vercel preview without them).
import { existsSync, readdirSync } from "node:fs";

const M = new URL("../.next/server/app/swarm/m/", import.meta.url);

/** The folder with the built hub's hub.html, hub.rsc, hub.meta and hub.segments/, or null without one. */
export function builtHub() {
  if (!existsSync(M)) return null;
  const pass = readdirSync(M).find((d) => existsSync(new URL(`${d}/hub.html`, M)));
  return pass ? new URL(`${pass}/`, M) : null;
}
export const NO_HUB = "no built member hub (.next/server/app/swarm/m/): VERCEL_ENV=preview npm run build first";
