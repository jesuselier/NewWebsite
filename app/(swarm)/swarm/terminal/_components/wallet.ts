"use client";

import { BURNS_HTTP, rpcBody } from "@/lib/hub/burnsLive";
import { accountKey, bytesOf, freeTao, owedAsk, owedTao, signedOf, stakesOf, walletAsks } from "@/lib/hub/myWallet";

/** What a wallet holds: TAO that is not staked, and its stakes by subnet (0: TAO). `signed`: how many times it has signed something. */
export type Held = { free: number; stakes: [n: number, tokens: number][]; signed: number };

/** Asked from the member's own browser, straight at Bittensor's public node: the address never comes to this site. */
export async function readWallet(address: string): Promise<Held> {
  const raw = bytesOf(address);
  if (!raw) throw new Error("wallet: not an address");
  const res = await fetch(BURNS_HTTP, { method: "POST", headers: { "content-type": "application/json" }, body: `[${walletAsks(raw).map(([m, p], i) => rpcBody(i, m, p)).join(",")}]`, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`wallet: HTTP ${res.status}`);
  const all = (await res.json()) as { id: number; result?: unknown; error?: unknown }[];
  const [acc, stakes] = [0, 1].map((i) => all.find((x) => x.id === i));
  if (!acc || !stakes || acc.error || stakes.error || typeof stakes.result !== "string") throw new Error("wallet: no answer");
  return { free: freeTao(acc.result ?? null), stakes: stakesOf(stakes.result), signed: signedOf(acc.result ?? null) };
}
/** The rewards of its TAO on Root that wait to be claimed, in TAO. */
export async function readOwed(address: string): Promise<number> {
  const res = await fetch(BURNS_HTTP, { method: "POST", headers: { "content-type": "application/json" }, body: rpcBody(0, ...owedAsk(bytesOf(address)!)), signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`wallet: HTTP ${res.status}`);
  return owedTao(((await res.json()) as { result?: unknown }).result);
}

/** Only how often each of a few wallets has signed and its TAO that is not staked: 200 bytes that change with every trade. Null: no answer for it. */
export async function readAccounts(addresses: readonly string[]): Promise<(Pick<Held, "free" | "signed"> | null)[]> {
  const res = await fetch(BURNS_HTTP, { method: "POST", headers: { "content-type": "application/json" }, body: `[${addresses.map((w, i) => rpcBody(i, "state_getStorage", [accountKey(bytesOf(w)!)])).join(",")}]`, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`wallet: HTTP ${res.status}`);
  const all = (await res.json()) as { id: number; result?: unknown; error?: unknown }[];
  return addresses.map((_, i) => {
    const a = all.find((x) => x.id === i);
    return !a || a.error ? null : { free: freeTao(a.result ?? null), signed: signedOf(a.result ?? null) };
  });
}

/** Any questions at once; undefined: the node would not answer that one. */
export async function askLight(calls: readonly (readonly [method: string, params: readonly unknown[]])[], ms = 8_000): Promise<unknown[]> {
  const res = await fetch(BURNS_HTTP, { method: "POST", headers: { "content-type": "application/json" }, body: `[${calls.map(([m, p], i) => rpcBody(i, m, [...p])).join(",")}]`, signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`wallet: HTTP ${res.status}`);
  const all = new Map(((await res.json()) as { id: number; result?: unknown; error?: unknown }[]).map((a) => [a.id, a]));
  return calls.map((_, i) => {
    const a = all.get(i);
    return !a || a.error ? undefined : (a.result ?? null);
  });
}
