// A wallet's worth, read by the visitor's own browser from the public node (Dec 28, 2026, the terminal's "My wallet"):
// the address never reaches this site. Two readings: the wallet's account (unstaked TAO) and its stakes
// (StakeInfoRuntimeApi.get_stake_info_for_coldkey), decoded by hand and checked against the metadata's own decoder in
// tests/hub-terminal.test.mjs. Pure.
import { blake2b } from "@noble/hashes/blake2.js";

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const PRE = new TextEncoder().encode("SS58PRE");

/** The 32 bytes of a Bittensor address, or null when it is not one (a typo fails its checksum). */
export function bytesOf(address: string): Uint8Array | null {
  const s = address.trim();
  if (!/^5[1-9A-HJ-NP-Za-km-z]{47}$/.test(s)) return null;
  // base 58 to bytes, by hand: 35 of them (42, the wallet's 32, two of checksum)
  const out = new Uint8Array(35);
  for (const c of s) {
    let carry = B58.indexOf(c);
    for (let i = 34; i >= 0; i--) {
      carry += out[i] * 58;
      out[i] = carry & 255;
      carry >>= 8;
    }
    if (carry) return null;
  }
  const sum = blake2b(new Uint8Array([...PRE, ...out.subarray(0, 33)]), { dkLen: 64 });
  return out[0] === 42 && sum[0] === out[33] && sum[1] === out[34] ? out.slice(1, 33) : null;
}

/** The address of a wallet's 32 bytes, given as hex. */
export function addressOf(raw: string): string {
  const body = Uint8Array.from([42, ...Array.from({ length: 32 }, (_, i) => parseInt(raw.slice(i * 2, i * 2 + 2), 16))]);
  const sum = blake2b(new Uint8Array([...PRE, ...body]), { dkLen: 64 });
  // bytes to base 58, by hand
  const digits = [0];
  for (const b of [...body, sum[0], sum[1]]) {
    let carry = b;
    for (let i = 0; i < digits.length; i++) {
      carry += digits[i] << 8;
      digits[i] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    for (; carry; carry = Math.floor(carry / 58)) digits.push(carry % 58);
  }
  return digits.reverse().map((d) => B58[d]).join("");
}

const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
/** System.Account's key for a wallet. */
export const accountKey = (raw: Uint8Array): string => `0x26aa394eea5630e07c48ae0c9558cef7b99d880ec681799c0cf30e8886371da9${hex(blake2b(raw, { dkLen: 16 }))}${hex(raw)}`;
/** The two questions, for one POST. */
export const walletAsks = (raw: Uint8Array): [method: string, params: unknown[]][] => [
  ["state_getStorage", [accountKey(raw)]],
  ["state_call", ["StakeInfoRuntimeApi_get_stake_info_for_coldkey", `0x${hex(raw)}`]],
];
/** What it would get for the rewards its TAO on Root has earned and it has not claimed: they wait in the validators' funds, worth so many rao now. */
export const owedAsk = (raw: Uint8Array): [method: string, params: unknown[]] => ["state_call", ["BetaBasketRuntimeApi_get_root_basket_owed", `0x${hex(raw)}`]];
export const owedTao = (raw: unknown): number => le(toBytes(raw), 0, 8) / 1e9;

function toBytes(h: unknown): Uint8Array {
  if (h === null || h === "0x") return new Uint8Array(0);
  if (typeof h !== "string" || !/^0x([0-9a-f]{2})*$/i.test(h)) throw new Error("wallet: not hex");
  return Uint8Array.from({ length: (h.length - 2) / 2 }, (_, i) => parseInt(h.slice(2 + i * 2, 4 + i * 2), 16));
}
function le(b: Uint8Array, at: number, n: number): number {
  if (at + n > b.length) throw new Error("wallet: cut short");
  let x = 0;
  for (let i = n - 1; i >= 0; i--) x = x * 256 + b[at + i];
  return x;
}

/** AccountInfo: nonce, consumers, providers, sufficients (u32 each), then free and reserved (u64). None: an empty account. */
export function freeTao(raw: unknown): number {
  const b = toBytes(raw);
  return b.length ? (le(b, 16, 8) + le(b, 24, 8)) / 1e9 : 0;
}

/** How many times the wallet has signed something: the same number at two moments means no trade between them. */
export function signedOf(raw: unknown): number {
  const b = toBytes(raw);
  return b.length ? le(b, 0, 4) : 0;
}

/**
 * Its stakes by subnet, in tokens (0: TAO), the biggest number of tokens first. StakeInfo: hotkey and coldkey (32 bytes
 * each), netuid, stake, locked, emission, tao_emission and drain (compact each), is_registered (a byte).
 */
export function stakesOf(raw: unknown): [netuid: number, tokens: number][] {
  const b = toBytes(raw);
  let at = 0;
  const compact = (): number => {
    const mode = le(b, at, 1) & 3;
    if (mode === 3) {
      const n = (b[at] >> 2) + 4;
      const x = le(b, at + 1, n);
      at += 1 + n;
      return x;
    }
    const n = 1 << mode;
    const x = Math.floor(le(b, at, n) / 4);
    at += n;
    return x;
  };
  const by = new Map<number, number>();
  const count = compact();
  for (let i = 0; i < count; i++) {
    at += 64;
    const n = compact();
    const stake = compact() / 1e9;
    for (let k = 0; k < 4; k++) compact();
    if (le(b, at, 1) > 1) throw new Error("wallet: not a stake");
    at += 1;
    if (stake > 0) by.set(n, (by.get(n) ?? 0) + stake);
  }
  if (at !== b.length) throw new Error("wallet: a layout this page doesn't know");
  return [...by].sort((x, y) => y[1] - x[1]);
}
