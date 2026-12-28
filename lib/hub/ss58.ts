import { createHash } from "node:crypto";

// A wallet's 32 bytes (one character a byte) and the address people know, both ways (ss58, prefix 42). For the server and
// the scripts.
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE = BigInt(58);
const ZERO = BigInt(0);

export function addressFrom(raw: string): string {
  const body = Buffer.concat([Buffer.from([42]), Buffer.from(raw, "latin1")]);
  const sum = createHash("blake2b512").update("SS58PRE").update(body).digest().subarray(0, 2);
  let x = BigInt(`0x${Buffer.concat([body, sum]).toString("hex")}`);
  let out = "";
  while (x > ZERO) {
    out = B58[Number(x % BASE)] + out;
    x /= BASE;
  }
  return out;
}

export function rawFrom(address: string): string {
  let x = ZERO;
  for (const c of address) x = x * BASE + BigInt(Math.max(0, B58.indexOf(c)));
  return Buffer.from(x.toString(16).padStart(70, "0").slice(2, 66), "hex").toString("latin1");
}
