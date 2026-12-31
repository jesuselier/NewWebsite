// The subnets a signal names (lib/hub/named.ts, Dec 31, 2026): a wrong one would put a trader's picture on a chart they
// never spoke of, so everyday words count only where they can be nothing else. The posts here are made up for the test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { namer } from "../lib/hub/named.ts";

const NETS = [[1, "Apex"], [2, "DaniLabs"], [4, "Targon"], [8, "Vanta"], [9, "IOTA"], [12, "Horde"], [13, "Data Universe"], [14, "Cacheon"], [17, "404-GEN"], [18, "Zeus"], [24, "ms.computer"], [25, "UR"], [29, "ho\u03c4floa\u03c4"], [33, "SN33"], [47, "Fuse"], [51, "Lium"], [60, "Bitsec.ai"], [62, "Ridges"], [64, "Chutes"], [77, "Liquidity"], [95, "Actual"], [111, "Claims"], [114, "bitts.io"], [116, "Carbon"], [121, "sundae_bar"], [124, "Swarm"], [135, "Layer 1"]].map(([n, name]) => ({ n, name }));
const of = namer(NETS);

test("a number, a cashtag or a name of its own, in the order they are named, each once", () => {
  for (const [text, want] of [
    ["SN64 looks ready", [64]],
    ["sn 64, SN#51 and SN-4", [64, 51, 4]],
    ["Entry on subnet 64 here", [64]],
    ["netuid 8", [8]],
    ["$CHUTES long\nEntry 0.081\nStop 0.074", [64]],
    ["Chutes and Lium again, Chutes first", [64, 51]],
    ["still in chutes, targon next", [64, 4]],
    ["CHUTES (SN64)", [64]],
    ["Lium\u2019s chart is the cleanest", [51]],
    ["$DATAUNIVERSE and 404-GEN", [13, 17]],
    ["404 gen, bitts.io, Bitsec and Sundae Bar", [17, 114, 60, 121]],
    ["ms.computer is up", [24]],
    ["Hotfloat and ho\u03c4floa\u03c4", [29]],
    ["sn33 now", [33]],
  ]) assert.deepEqual(of(text), want, text);
});

test("an everyday word is a subnet only where it can be nothing else", () => {
  for (const text of ["The apex of the move", "Apex predators only", "Carbon copy of last week", "watch the horde of buyers", "FUSE LIT EVERYWHERE", "zeus", "A data universe of its own"]) assert.deepEqual(of(text), [], text);
  for (const [text, want] of [["Long Zeus here", [18]], ["LONG ZEUS", [18]], ["I still like Fuse a lot", [47]], ["$APEX", [1]], ["Carbon\nEntry 0.02", [116]], ["the Horde subnet", [12]], ["subnet Apex", [1]], ["bought some Data Universe", [13]]]) assert.deepEqual(of(text), want, text);
});

test("the words of the trade, and Swarm itself, are never a subnet without its number", () => {
  for (const text of ["Welcome to Swarm", "a Swarm call for members", "$SWARM", "Liquidity is thin", "subnet liquidity", "Actual: 3.2%\nForecast: 3.1%", "Jobless Claims", "Claims", "UR early", "the best Layer 1", "bought IOTA"]) assert.deepEqual(of(text), [], text);
  assert.deepEqual(of("SN124 and SN77"), [124, 77]);
});

test("numbers that are something else, subnets that are not there, handles and addresses", () => {
  for (const text of ["subnet 10 days old", "each subnet 5% up", "subnet 64.5", "SN200", "SN0", "subnets 10 to go", "@chutes_ai", "@Lium", "https://chutes.ai/app", "x.com/targon", "a 64 day low", "BTC 64k, ETH 3.2k", "", "Good morning"]) assert.deepEqual(of(text), [], text);
});

test("TAO's own chart: a post on TAO or Bittensor that names no subnet, and never an amount in TAO", () => {
  for (const text of ["$TAO reclaimed 300", "TAO looks strong", "Bittensor halving soon", "tao over 0.5 fib"]) assert.deepEqual(of(text), [0], text);
  for (const text of ["bought 0.05 TAO of it", "500k TAO", "12 $TAO", "@bittensor_", "a taoist"]) assert.deepEqual(of(text), [], text);
  assert.deepEqual(of("TAO is up, Chutes more"), [64]);
});

test("a long post is read in no time", () => {
  const long = "Watching Chutes and the market here, stop under 0.08 TAO. ".repeat(70);
  const t = performance.now();
  for (let i = 0; i < 60; i++) of(long);
  assert.ok(performance.now() - t < 1_500);
});
