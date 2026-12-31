/**
 * Where joinswarm.ai itself opens for a member: the Portfolio, unless they chose the Terminal before adding a wallet. Kept in
 * a cookie of ours that says only that, since it is the server that sends them there (proxy.ts).
 */
export function homeIs(page: "terminal" | "portfolio"): void {
  document.cookie = `swarm_home=${page}; path=/; max-age=${page === "terminal" ? 31_536_000 : 0}; samesite=lax; secure`;
}
