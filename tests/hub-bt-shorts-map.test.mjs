// The shorts heatmap (Dec 17, 2026, Jesus: "instead of just shorting and longing u can have a heatmap instead of the
// amount of money being shorted and longed on subnets / biggest one is most shorted subnet, etc."): the Subnet shorts
// panel's treemap above its table (lib/hub/charts/shortsMap.ts, charts/ShortsHeatmap.tsx, ShortsPanel.tsx) and the
// open longs it can switch to (lib/hub/subnetFlows.ts headLongs, SubnetFlows.longs, in hub-bt-recent-v9's own read).
// Data: the shorts an independent read verified at block 9,731,928 (tests/hub-bt-shorts.test.mjs "VERIFY", copied here:
// a test file cannot import another without running it), the recorded node of bt-shorts-9732052.json.gz, the stake
// flow fixture bt-flows-tax-2026-12-17.json.gz (its head block 9,741,752 holds two open longs: SN28 2 TAO, SN116 12 TAO,
// Lending.LongLiftTotal as the archive node gave it), and the subnet heatmap's items of Dec 4, 2026
// (bt-heatmap-items-2026-12-04.json) for real 1D changes on those subnets.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { gunzipSync } from "node:zlib";
import ts from "typescript";
import { builderFromMetadata, createRpc } from "../lib/hub/chain.ts";
import { buildShorts, readShortsRaw } from "../lib/hub/shorts.ts";
import { shortsHow, shortsTiles, taoTile } from "../lib/hub/charts/shorts.ts";
import * as heatmap from "../lib/hub/charts/heatmap.ts";
import * as shortsMap from "../lib/hub/charts/shortsMap.ts";
import * as screener from "../lib/hub/bittensorScreener.ts";
import * as format from "../lib/hub/format.ts";
import * as model from "../lib/hub/viz/model.ts";
import * as bubbleView from "../lib/hub/charts/bubbleView.ts";
import { POOL_TAX_ITEM, VALUE_NETUID, buildFlows, headLongs, longsOf } from "../lib/hub/subnetFlows.ts";

const { OTHER_KEY, SUBNET_STEPS, heatStep, layoutHeatmap } = heatmap;
const { MAP_CAPTION, MAP_SIDES, MAP_STEPS, mapLabel, mapOrder, mapOtherWords, mapSides, mapTao, mapUnit, shortsMapAnswer, shortsMapHow, shortsMapItems, shortsMapTiles } = shortsMap;

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");
const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const HUB = "app/(swarm)/swarm/hub/";
const FILES = {
  map: "lib/hub/charts/shortsMap.ts",
  figure: `${HUB}_components/charts/ShortsHeatmap.tsx`,
  panel: `${HUB}_components/ShortsPanel.tsx`,
  section: `${HUB}_components/BittensorSection.tsx`,
  heat: `${HUB}_components/charts/Heatmap.tsx`,
  css: `${HUB}charts-bittensor.css`,
  flows: "lib/hub/subnetFlows.ts",
};
const DASHES = /[\u2013\u2014]/;
const RAO = 1e9;
const rao = (x) => Math.round(x * RAO);
/** The design widths the server draws (ChartFigure DESIGN.full) and the 440 px phone's plot (440 less 2 x 16 px). */
const WIDTHS = [1000, 760, 324, 408];

// ---------- the verified shorts at block 9,731,928 (tests/hub-bt-shorts.test.mjs, VERIFY)

// [netuid, owner, alpha, value, proceeds, collateral, lifted, openedAt, rateBps, endsFrom, endsBy, pnl]
const V928_SHORTS = [
  [28, "5CrWPqpG9WKHEj1un6Y85aBW3fDsD9qosaTZse3DFv7fXjYg", 1600, 31.048760554, 32.376818278, 105.476527567, 32.437264596, 9729849, 2611, 9780249, 9787199, 1.264210136],
  [95, "5GsoQqzdFFLu62rbhGzspF4psmShV6qyt6qHDPWB9oyWA96L", 1556.743791617, 19.951720817, 19.999951348, 62.149553359, 20.036643545, 9731388, 3870, 9781788, 9788399, 0.010021562],
  [77, "5FvWc8z9xqS9eKD9xDwAQ72CAWT9YKeDPd5YMdb8wcc74dL9", 2551, 10.428494769, 10.460540097, 34.032715325, 10.475983697, 9729764, 2808, 9780164, 9787199, 0.014220474],
  [77, "5GsoQqzdFFLu62rbhGzspF4psmShV6qyt6qHDPWB9oyWA96L", 2444.94869417, 9.994956749, 9.999986663, 31.059256182, 10.014341792, 9731367, 2808, 9781767, 9788399, -0.009932613],
  [35, "5HEc4ykvmvBSPJCf1G76XDYcoRrHoSdLYE19J6p9xuGdmcRd", 172.892885794, 4.927266897, 4.984511868, 17.510137511, 4.999996837, 9729955, 15239, 9780355, 9787199, 0.040078806],
  [66, "5FqZi2qGFt6Sw5TarqGhWxi5fkofxGWejVAez1AwC2facvqM", 1120.550438038, 2.872534997, 2.997084147, 10.5027, 3, 9731674, 2741, 9782074, 9788999, 0.121699672],
  [83, "5FBmoc2S8EYx4YfRd9or67qYLqGn9oHn4eXDeEU7R3Ctazxd", 210, 1.190295961, 1.191245783, 3.75, 1.192037328, 9730414, 3691, 9780814, 9787799, -0.00009577],
  [132, "5FBmoc2S8EYx4YfRd9or67qYLqGn9oHn4eXDeEU7R3Ctazxd", 179, 1.180836024, 1.187355563, 3.75, 1.192809932, 9730661, 17531, 9781061, 9787799, 0.000143371],
  [16, "5HBT4UHjgUuu5sHaXuW8kAFyhKUP43szcNQ7bSHBwiC1xeoZ", 481.006320339, 0.349149655, 0.298836203, 1.045926712, 0.29999964, 9731875, 14794, 9782275, 9788999, -0.05178109],
  [107, "5EcfbEyR24f65ineb6rAwED8mijTvUnEZeegKA4U4wE9UDtj", 13.036488548, 0.254801627, 0.254868587, 0.772784034, 0.255000374, 9730317, 5242, 9780717, 9787799, -0.000147212],
  [28, "5DceuTr7XPqw67PNHW9ewzzo2cZ7Cm8HgfjwUqEpd8Mh8QNg", 13.1, 0.254211727, 0.25200223, 0.7566, 0.252131896, 9731642, 2611, 9782042, 9788999, -0.002347765],
];
// [netuid, name, price, pool, counted, cap, room, baseRateBps, shorts, alpha, value]
const V928_SUBNETS = [
  [16, "bitads", 0.0007258733215715253, 95.452275826, 0.598835843, 0.954522758, 0.176082631, 14794, 1, 481.006320339, 0.349149655],
  [28, "SayGM", 0.019405475346462288, 23283.523926307, 65.370621596, 232.835239263, 82.903276072, 2611, 2, 1613.1, 31.302972281],
  [35, "TTedu", 0.028498956880900025, 1906.507845081, 10.000000496, 19.06507845, 4.487662353, 15239, 1, 172.892885794, 4.927266897],
  [66, "conjectures", 0.002563503524662105, 6256.975195941, 5.997084147, 62.569751959, 28.006271194, 2741, 1, 1120.550438038, 2.872534997],
  [77, "Liquidity", 0.004088002653473045, 10737.730637713, 40.967318522, 107.377306377, 32.876231611, 2808, 2, 4995.94869417, 20.423451518],
  [83, "CliqueAI", 0.005668076006579504, 7412.027533687, 2.384070385, 74.120275336, 35.512972748, 3691, 1, 210, 1.190295961],
  [95, "Actual", 0.012816316290934974, 15024.000570752, 40.073258566, 150.240005707, 54.537993634, 3870, 1, 1556.743791617, 19.951720817],
  [107, "Minos", 0.019545265295071612, 17980.336828824, 0.509995885, 179.803368288, 88.759095249, 5242, 1, 13.036488548, 0.254801627],
  [132, "kitani", 0.006596849301545987, 293.650048399, 2.386975255, 2.936500483, 0.272042192, 17531, 1, 179, 1.180836024],
];
const V928_NAMES = new Map(V928_SUBNETS.map(([n, name]) => [n, name]));
const V928_PARAMS = { coverBps: 40000, shareBps: 100, durationBlocks: 50400, minNotionalTao: 0.25, aprBps: 1800, rateCapBps: 20000, chargeBlocks: 1800 };

function v928() {
  return {
    block: 9731928,
    ts: Date.UTC(2026, 11, 16, 2, 17, 48),
    spec: 507,
    enabled: true,
    funding: "Lift",
    params: { ...V928_PARAMS },
    total: V928_SHORTS.length,
    quotedAll: true,
    shorts: V928_SHORTS.map(([netuid, owner, alpha, valueTao, proceedsTao, collateralTao, liftedTao, openedAt, rateBps, endsFrom, endsBy, pnlTao]) => ({
      netuid, owner, kind: "Lift", overdue: false, alpha, valueTao, proceedsTao, collateralTao, liftedTao, openedAt, rateBps, endsFrom, endsBy, pnlTao, quoteErr: false,
    })),
    subnets: V928_SUBNETS.map(([netuid, , price, poolTao, countedTao, capTao, roomTao, baseRateBps, shorts, alpha, valueTao]) => ({
      netuid, price, poolTao, countedTao, capTao, roomTao, baseRateBps, shorts, alpha, valueTao,
    })),
  };
}

/** The screener's items as the panel hands them on (screenerData.ts: netuid, d1, logo), from the subnet heatmap's own
 * fixture: real 1D changes (Dec 4, 2026). The fixture records whether a logo exists; a version string stands in. */
const HEAT_ITEMS = JSON.parse(read("tests/fixtures/hub/bt-heatmap-items-2026-12-04.json")).items;
const SUBNETS = HEAT_ITEMS.map((it) => ({ netuid: it.netuid, d1: it.d1, logo: it.logo ? "0a1b2c3d" : null }));
const d1Of = (n) => HEAT_ITEMS.find((it) => it.netuid === n).d1;

// ---------- the open longs at the stake flow fixture's head (block 9,741,752)

const TX = gz("bt-flows-tax-2026-12-17.json.gz");
const txAt = (block) => TX.blocks.find((b) => b.block === block);
const TX_HEAD = 9_741_752;
const TX_D1 = 9_734_452;

/** The fixture block as the reader's maps (tests/hub-bt-pool-burn.test.mjs maps), Lending.LongLiftTotal included. */
function maps(block, head = false) {
  const m = { SubnetTaoFlow: [], SubnetProtocolFlow: [], SubnetTAO: [] };
  const books = ["Lending.ShortLiftTotal", "Lending.ShortProceedsTotal", "Lending.SyntheticOutstanding", "Lending.LongLiftTotal"];
  for (const k of books) m[k] = [];
  for (const r of txAt(block).rows) {
    m.SubnetTaoFlow.push([r[0], BigInt(r[2])]);
    m.SubnetProtocolFlow.push([r[0], BigInt(r[3])]);
    m.SubnetTAO.push([r[0], BigInt(r[4])]);
    books.forEach((k, i) => m[k].push([r[0], BigInt(r[5 + i])]));
  }
  if (txAt(block).bps !== null) m[POOL_TAX_ITEM] = [[VALUE_NETUID, txAt(block).bps]];
  if (head) {
    m.NetworkRegisteredAt = txAt(block).rows.filter((r) => r[1] !== null).map((r) => [r[0], BigInt(r[1])]);
    for (const k of ["SubnetVolume", "RootProp", "FirstEmissionBlockNumber", "SubtokenEnabled", "NetworkRegistrationAllowed"]) m[k] = [];
  }
  return m;
}

/** A copy of `o` without the key `k`. */
const without = (o, k) => Object.fromEntries(Object.entries(o).filter(([key]) => key !== k));

function quiet(f) {
  const warn = console.warn;
  console.warn = () => {};
  try {
    return f();
  } finally {
    console.warn = warn;
  }
}

const rawFlows = () => ({ netuids: txAt(TX_HEAD).rows.map((r) => r[0]), head: maps(TX_HEAD, true), anchor: maps(TX_D1), week: null });
const LONGS = [
  [28, 2],
  [116, 12],
];

// ---------- the model's tiles

/** A laid out tile's rect, its fill's class and its text lines, by key. */
function drawn(m) {
  const out = new Map();
  for (const n of m.nodes) {
    if (n.t !== "g" || !n.k) continue;
    const rect = n.kids.find((k) => k.t === "rect" && /\bhm-t\b/.test(k.c));
    out.set(n.k, { area: rect.w * rect.h, fill: rect.c, texts: n.kids.filter((k) => k.t === "text").map((k) => k.s) });
  }
  return out;
}
const layout = (tiles, w, side = "shorts") => layoutHeatmap(tiles, w, { steps: MAP_STEPS, caption: MAP_CAPTION, merge: w < 600, otherWords: mapOtherWords(side), otherSized: true });

// ---------- 1. The area: the shorts' value by subnet, which adds up to the Shorted value tile

test("1 area: each subnet's tile is the TAO value of its open shorts, to the rao; all of them are the Shorted value tile", () => {
  const data = v928();
  const items = shortsMapItems(data, V928_NAMES, SUBNETS, null);
  // one item per shorted subnet, netuid ascending, with the chain's own per subnet value (the market view's valueTao)
  assert.deepEqual(items.map((it) => it.netuid), [16, 28, 35, 66, 77, 83, 95, 107, 132]);
  for (const s of data.subnets) {
    const it = items.find((x) => x.netuid === s.netuid);
    assert.equal(rao(it.shortTao), rao(s.valueTao), `SN${s.netuid} to the rao`);
    assert.equal(it.shorts, s.shorts, `SN${s.netuid} count`);
    assert.equal(it.longTao, 0);
  }
  // Liquidity SN77's two shorts and SayGM SN28's two, added up in whole rao
  assert.equal(rao(items.find((it) => it.netuid === 77).shortTao), 10_428_494_769 + 9_994_956_749);
  assert.equal(rao(items.find((it) => it.netuid === 28).shortTao), 31_048_760_554 + 254_211_727);
  // together: the panel's Shorted value tile, the same text and the same rao
  const total = items.reduce((a, it) => a + rao(it.shortTao), 0);
  assert.equal(total, data.shorts.reduce((a, s) => a + rao(s.valueTao), 0));
  const tile = shortsTiles(data, V928_NAMES).find((t) => t.label === "Shorted value");
  assert.equal(tile.value, "82.45");
  assert.equal(taoTile(total / RAO), tile.value);
  // and the tiles' sizes are those same sums, at every width the figure is drawn
  const tiles = shortsMapTiles(items, "shorts");
  assert.equal(rao(tiles.reduce((a, t) => a + t.size, 0)), total);
  // the subnet heatmap's own items carry the 1D change and the logo; without them (no screener) the tiles stay, uncoloured
  const bare = shortsMapItems(data, V928_NAMES, null, null);
  assert.deepEqual(bare.map((it) => [it.netuid, rao(it.shortTao)]), items.map((it) => [it.netuid, rao(it.shortTao)]));
  assert.ok(bare.every((it) => it.d1 === null && it.logo === null));
});

test("1b area from the recorded node: the hub's own read at block 9,732,052 sums to its Shorted value tile", async () => {
  const FX = gz("bt-shorts-9732052.json.gz");
  const B507 = builderFromMetadata(FX.metadata);
  const answers = new Map(FX.entries.map(([m, p, r]) => [`${m} ${JSON.stringify(p)}`, r]));
  const post = async (url, body) => {
    const calls = JSON.parse(body);
    return { status: 200, text: JSON.stringify(calls.map((c) => ({ jsonrpc: "2.0", id: c.id, result: answers.get(`${c.method} ${JSON.stringify(c.params)}`) }))) };
  };
  const rpc = createRpc({ urls: [FX.node], post, gapMs: 0, deadline: Date.now() + 60_000 });
  const data = buildShorts(await readShortsRaw(rpc, async () => B507));
  assert.equal(data.shorts.length, 10);
  const items = shortsMapItems(data, new Map(), SUBNETS, null);
  assert.equal(items.length, 9, "10 shorts on 9 subnets");
  const total = items.reduce((a, it) => a + rao(it.shortTao), 0);
  assert.equal(total, data.shorts.reduce((a, s) => a + rao(s.valueTao), 0));
  assert.equal(taoTile(total / RAO), shortsTiles(data, new Map()).find((t) => t.label === "Shorted value").value);
  assert.equal(items.reduce((a, it) => a + it.shorts, 0), data.shorts.length);
});

// ---------- 2. The largest tile is the most shorted subnet

test("2 order: the tiles run largest first, and the largest drawn tile is the most shorted subnet at every width", () => {
  const items = shortsMapItems(v928(), V928_NAMES, SUBNETS, null);
  const tiles = shortsMapTiles(items, "shorts");
  assert.deepEqual(tiles.map((t) => t.key), ["sn28", "sn77", "sn95", "sn35", "sn66", "sn83", "sn132", "sn16", "sn107"]);
  assert.deepEqual(mapOrder(items, "shorts")[0].netuid, 28);
  for (const w of WIDTHS) {
    const m = layout(tiles, w);
    const d = drawn(m);
    const big = [...d.entries()].sort((a, b) => b[1].area - a[1].area)[0][0];
    assert.equal(big, "sn28", `at ${w} px`);
    // area follows the value: every pair of own tiles in value order is in area order
    const own = tiles.filter((t) => d.has(t.key));
    for (let i = 1; i < own.length; i++) assert.ok(d.get(own[i - 1].key).area >= d.get(own[i].key).area * 0.97, `${own[i - 1].key} >= ${own[i].key} at ${w}`);
    // the keyboard and the hits follow the same order
    assert.deepEqual(m.keys.filter((k) => k !== OTHER_KEY), own.map((t) => t.key));
  }
  // the svg's summary names it
  assert.match(shortsMapAnswer(items, "shorts"), /the most shorted is SayGM SN28 at 31\.30 TAO;/);
  assert.equal(mapLabel(items, "shorts"), "Shorts by subnet, 9 subnets.");
});

// ---------- 3. Labels

test("3 labels: a tile shows its SN number, its name where it fits, and the TAO it is sized by; the tooltip all of them", () => {
  const items = shortsMapItems(v928(), V928_NAMES, SUBNETS, null);
  const tiles = shortsMapTiles(items, "shorts");
  const t28 = tiles[0];
  assert.equal(t28.label, "SN28");
  assert.equal(t28.name, "SayGM");
  assert.equal(t28.text, "31.3 τ");
  assert.equal(t28.text, mapTao(31.302972281));
  assert.deepEqual(t28.tip, {
    value: "SN28",
    name: "SayGM",
    rows: [
      { a: "Shorted", b: "31.30 τ" },
      { a: "Shorts", b: "2" },
      { a: "1D", b: format.signedPct(d1Of(28), 2) },
    ],
  });
  // the desktop design: the largest tile shows all three lines
  const d = drawn(layout(tiles, 1000));
  assert.deepEqual(d.get("sn28").texts, ["SN28", "SayGM", "31.3 τ"]);
  assert.deepEqual(d.get("sn77").texts, ["SN77", "Liquidity", "20.4 τ"]);
  // small tiles drop text, as the subnet heatmap's do; a tile never shows a change line or "n/a" in place of its TAO
  for (const w of WIDTHS) {
    for (const [k, x] of drawn(layout(tiles, w))) {
      if (k === OTHER_KEY) continue;
      const t = tiles.find((y) => y.key === k);
      assert.ok(x.texts.length <= 3);
      if (x.texts.length) assert.equal(x.texts[0], t.label, `${k} at ${w}: its number first`);
      if (x.texts.length === 3) assert.equal(x.texts[2], t.text);
      assert.ok(!x.texts.includes("n/a"));
    }
  }
  // a name the chain does not have: the number alone, the TAO under it
  const nameless = shortsMapTiles(shortsMapItems(v928(), new Map(), SUBNETS, null), "shorts");
  assert.equal(nameless[0].name, undefined);
  assert.equal(nameless[0].tip.name, undefined);
  // a sub cent value reads as the table does, never 0
  assert.equal(mapTao(0.004), "<0.01 τ");
  assert.equal(tiles.find((t) => t.key === "sn107").text, "0.25 τ");
});

// ---------- 4. Colour and legend

test("4 colour: the subnet heatmap's 1D change on its own 1D scale, the legend captioned 1D change", () => {
  assert.equal(MAP_STEPS, SUBNET_STEPS["1d"]);
  assert.equal(MAP_CAPTION, "1D change");
  const items = shortsMapItems(v928(), V928_NAMES, SUBNETS, null);
  const tiles = shortsMapTiles(items, "shorts");
  for (const w of WIDTHS) {
    const m = layout(tiles, w);
    const d = drawn(m);
    for (const t of tiles) {
      assert.equal(t.change, d1Of(Number(t.key.slice(2))), `${t.key} is the subnet heatmap's 1D`);
      if (!d.has(t.key)) continue;
      const step = heatStep(t.change, SUBNET_STEPS["1d"]);
      assert.equal(d.get(t.key).fill, `hm-t hm-s${step}`, `${t.key} at ${w}`);
    }
    // the legend: its caption and the scale's seven swatches and edges, as the subnet heatmap's 1D legend
    const texts = m.nodes.filter((n) => n.t === "text").map((n) => n.s);
    assert.ok(texts.includes("1D change"), `caption at ${w}`);
    const swatches = m.nodes.filter((n) => n.t === "rect" && /\bhm-k\b/.test(n.c));
    assert.equal(swatches.length, 7);
    for (const l of heatmap.heatLegend(SUBNET_STEPS["1d"])) assert.ok(texts.includes(l.s), `${l.s} at ${w}`);
    // the same legend the Subnet heatmap draws in its 1D window
    const sub = layoutHeatmap(tiles, w, { steps: SUBNET_STEPS["1d"], caption: "1D change" });
    const legend = (x) => x.nodes.filter((n) => (n.t === "rect" && /\bhm-k\b/.test(n.c)) || (n.t === "text" && (n.c === "t-tick" || n.c === "t-cap")));
    assert.deepEqual(legend(m), legend(sub));
  }
  // the panel's How says what the colour is, with the scale's own edges
  const how = shortsMapHow(items, null);
  const colour = how.find((h) => h.term === "Colour");
  assert.match(colour.text, /^The subnet's 1D price change as the Subnet heatmap shows it/);
  assert.ok(colour.text.includes(heatmap.edgeWords(SUBNET_STEPS["1d"])));
  // gold is never a chart colour: the figure uses the heatmap's own fills
  const css = read(FILES.css);
  const block = css.slice(css.indexOf("/* the shorts heatmap (Dec 17, 2026"), css.indexOf("/* the box's right edge fades"));
  assert.ok(block.length > 200);
  assert.ok(!/F5C542|swarm-gold/i.test(block));
});

// ---------- 5. Longs: the switch only while a long is open

test("5 longs: the open longs at the archive head, from the same cached read; a switch only when both sides have tiles", () => {
  // the head's Lending.LongLiftTotal: SN28 2 TAO and SN116 12 TAO at block 9,741,752 (root and zero left out)
  const raw = rawFlows();
  assert.deepEqual(headLongs(raw.head, raw.netuids), LONGS);
  const flows = quiet(() => buildFlows(raw, TX_HEAD, { block: TX_D1, ts: txAt(TX_D1).ts }, null));
  assert.deepEqual(flows.longs, LONGS);
  assert.deepEqual(longsOf(flows), { block: TX_HEAD, rows: LONGS });
  // an entry written before the field (hub-bt-recent-v9 is not re-keyed): no Longs view until it is read again
  const old = without(flows, "longs");
  assert.equal(longsOf(old), null);
  assert.equal(longsOf(null), null);
  // a runtime without the item: none read, so none offered; one with no long open: an empty list
  const noItem = without(raw.head, "Lending.LongLiftTotal");
  assert.equal(headLongs(noItem, raw.netuids), null);
  assert.equal(quiet(() => buildFlows({ ...raw, head: noItem }, TX_HEAD, null, null)).longs, undefined);
  const before = maps(9_737_500, true);
  assert.deepEqual(headLongs(before, raw.netuids), []);
  // root's lift (if any) is never a subnet's long
  const rooted = { ...raw.head, "Lending.LongLiftTotal": [...raw.head["Lending.LongLiftTotal"], [0, 5_000_000_000n]] };
  assert.deepEqual(headLongs(rooted, raw.netuids), LONGS);
  // a value that is not an amount skips its netuid (a log line), never the entry: the rest of the longs and the flows stay
  const bad = { ...raw.head, "Lending.LongLiftTotal": [[28, "x"], ...raw.head["Lending.LongLiftTotal"].filter(([n]) => n !== 28)] };
  assert.deepEqual(quiet(() => headLongs(bad, raw.netuids)), LONGS.filter(([n]) => n !== 28));
  const kept = quiet(() => buildFlows({ ...raw, head: bad }, TX_HEAD, { block: TX_D1, ts: txAt(TX_D1).ts }, null));
  assert.deepEqual(kept.longs, LONGS.filter(([n]) => n !== 28));
  assert.deepEqual(kept.sums, flows.sums);

  // with longs: both sides, Shorts first; SN116 has no short, so it is a Longs tile only
  const items = shortsMapItems(v928(), V928_NAMES, SUBNETS, LONGS);
  assert.deepEqual(mapSides(items), ["shorts", "longs"]);
  assert.deepEqual(MAP_SIDES.map((s) => s.label), ["Shorts", "Longs"]);
  assert.deepEqual(shortsMapTiles(items, "shorts").map((t) => t.key), shortsMapTiles(shortsMapItems(v928(), V928_NAMES, SUBNETS, null), "shorts").map((t) => t.key));
  const longTiles = shortsMapTiles(items, "longs");
  assert.deepEqual(longTiles.map((t) => [t.key, t.size, t.text]), [
    ["sn116", 12, "12.0 τ"],
    ["sn28", 2, "2.00 τ"],
  ]);
  assert.deepEqual(longTiles[0].tip.rows[0], { a: "Longs lifted", b: "12.00 τ" });
  assert.ok(!longTiles[0].tip.rows.some((r) => r.a === "Shorts"), "no shorts count on a Longs tile");
  assert.equal(mapLabel(items, "longs"), "Longs by subnet, 2 subnets.");
  assert.match(shortsMapAnswer(items, "longs"), /the most longed is SN116 at 12\.00 TAO;/);
  assert.equal(mapUnit("shorts"), "Area: shorted value");
  assert.equal(mapUnit("longs"), "Area: TAO lifted");
  const d = drawn(layout(longTiles, 1000, "longs"));
  assert.ok(d.get("sn116").area > d.get("sn28").area * 5);
  // the How names the longs' block and sum only when they are offered
  const how = shortsMapHow(items, { block: TX_HEAD });
  assert.equal(how.find((h) => h.term === "Longs").text.includes("block 9,741,752"), true);
  assert.match(how.find((h) => h.term === "Longs").text, /2 subnets, 14\.00 τ in all\.$/);
  // none open (an empty list, or none read): Shorts alone, and no Longs in the How
  for (const none of [[], null]) {
    const only = shortsMapItems(v928(), V928_NAMES, SUBNETS, none);
    assert.deepEqual(mapSides(only), ["shorts"]);
    assert.ok(!shortsMapHow(only, none ? { block: TX_HEAD } : null).some((h) => h.term === "Longs"));
  }
  // no shorts and no longs: no heatmap at all (the panel's "No open shorts" line alone)
  assert.deepEqual(mapSides(shortsMapItems({ shorts: [] }, new Map(), SUBNETS, [])), []);
  // longs and no shorts: Longs alone has tiles, but the panel draws the shorts heatmap only while a short is open
  assert.deepEqual(mapSides(shortsMapItems({ shorts: [] }, new Map(), SUBNETS, LONGS)), ["longs"]);
  assert.match(read(FILES.panel), /const mapOn = mapSides\(mapItems\)\.includes\("shorts"\);/);
  // a root row in the longs is never a tile (headLongs drops root first; the items drop it again)
  const rootLong = shortsMapItems(v928(), V928_NAMES, SUBNETS, [[0, 5], [66, 3]]);
  assert.ok(!rootLong.some((it) => it.netuid === 0));
  assert.deepEqual(shortsMapTiles(rootLong, "longs").map((t) => [t.key, t.size]), [["sn66", 3]]);
});

// ---------- 6. The How text

test("6 How: what the area, the colour, the longs and the phones' Other tile are, in the hub's words", () => {
  const items = shortsMapItems(v928(), V928_NAMES, SUBNETS, LONGS);
  const how = shortsMapHow(items, { block: TX_HEAD });
  assert.deepEqual(how.map((h) => h.term), ["Heatmap", "Colour", "Longs", "Phones"]);
  // the panel's own How stays first, the heatmap's after it
  const panel = read(FILES.panel);
  assert.match(panel, /<HowTo items=\{\[\.\.\.shortsHow\(data\), \.\.\.\(mapOn \? shortsMapHow\(mapItems, longs\) : \[\]\)\]\} \/>/);
  const terms = new Set(shortsHow(v928()).map((h) => h.term));
  for (const h of how) assert.ok(!terms.has(h.term), `${h.term} is a new term`);
  const words = [...how.map((h) => `${h.term} ${h.text}`), shortsMapAnswer(items, "shorts"), shortsMapAnswer(items, "longs"), mapLabel(items, "shorts"), mapUnit("shorts"), mapUnit("longs"), ...MAP_SIDES.map((s) => s.label)];
  for (const w of words) {
    assert.ok(!DASHES.test(w), `no dash: ${w}`);
    assert.ok(!/\bn\/a\b/i.test(w), `no n/a: ${w}`);
    assert.ok(!/locked in|forever|for life|lifetime|coming soon/i.test(w), w);
    assert.ok(!/every \d+|\d+ ?(s|sec|seconds|min|minutes)\b|each minute|hourly/i.test(w), `no cadence: ${w}`);
  }
  // the source files say none of those either
  for (const f of [FILES.map, FILES.figure]) {
    const src = read(f);
    assert.ok(!DASHES.test(src), `${f}: no dash`);
    assert.ok(!/locked in|forever|for life|lifetime|coming soon/i.test(src), f);
  }
  assert.ok(!DASHES.test(read(FILES.css).slice(read(FILES.css).indexOf("/* the shorts heatmap (Dec 17, 2026"))));
});

// ---------- 7. The panel: data it already reads, no new cache entry, the table under it

test("7 panel: the heatmap above the table, from the shorts read and the screener's items; no new read or cache entry", () => {
  const panel = read(FILES.panel);
  assert.ok(!/"use client"/.test(panel), "a server component");
  assert.match(panel, /^import ShortsHeatmap from "\.\/charts\/ShortsHeatmap";$/m);
  // the heatmap comes first, the table and its wallet click-through after it, unchanged
  const at = (s) => panel.indexOf(s);
  assert.ok(at("<ShortsHeatmap items={mapItems} />") > 0);
  assert.ok(at("<ShortsHeatmap items={mapItems} />") < at("<ShortsTable"));
  assert.ok(at("<ShortsTable") < at("<Limits l="));
  // the reads: the shorts entry and the screener's items (React's cache, the Subnet heatmap's own computation)
  assert.match(panel, /rows \? screenerData\(rows, histAsOf\) : Promise\.resolve\(null\)/);
  assert.match(panel, /const longs = scr && scr\.recent \? longsOf\(scr\.recent\.data\.flows\) : null;/);
  assert.ok(!/unstable_cache|cached\(|fetch\(|no-store|headers\(\)|cookies\(\)|connection\(\)|draftMode\(\)|searchParams/.test(panel));
  const section = read(FILES.section);
  assert.match(section, /<ShortsPanel d=\{d\} rows=\{rows\} histAsOf=\{histAsOf\} renderedAt=\{renderedAt\} \/>/);
  // the longs ride in the same entry and read (FLOW_HEAD_ITEMS already holds Lending.LongLiftTotal)
  const flows = read(FILES.flows);
  assert.match(flows, /export const LENDING_ITEMS = \["Lending\.SyntheticOutstanding", "Lending\.LongLiftTotal"\] as const;/);
  assert.match(flows, /const longs = headLongs\(raw\.head, raw\.netuids\);/);
  const sources = read("lib/hub/sources-subnets.ts");
  assert.match(sources, /"hub-bt-recent-v9"/);
  assert.ok(!/"hub-bt-recent-v10"/.test(sources), "the recent entry is not re-keyed");
  assert.match(sources, /"hub-bt-shorts-v2"/);
});

// ---------- 8. Without JavaScript: the server's figure

/** ShortsHeatmap.tsx compiled with TypeScript and rendered with react-dom/server, with the real Heatmap.tsx (HeatFigure),
 * ChartFigure, ChartSvg, Seg and lib modules; what the figure never touches on the server is stubbed. */
function render(items) {
  const require = createRequire(import.meta.url);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const libs = {
    "@/lib/hub/bittensorScreener": screener,
    "@/lib/hub/charts/heatmap": heatmap,
    "@/lib/hub/charts/shortsMap": shortsMap,
    "@/lib/hub/charts/bubbleView": bubbleView,
    "@/lib/hub/format": format,
    "@/lib/hub/viz/model": model,
  };
  const load = (file, deps) => {
    const src = read(`${HUB}_components/${file}`);
    const { outputText } = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
    const mod = { exports: {} };
    const req = (s) => (s in deps ? deps[s] : s in libs ? libs[s] : s.startsWith("@/") || s.startsWith(".") ? {} : require(s));
    new Function("require", "module", "exports", outputText)(req, mod, mod.exports);
    return mod.exports;
  };
  const width = load("charts/useChartWidth.ts", {});
  const figure = load("charts/ChartFigure.tsx", { "./ChartSvg": load("charts/ChartSvg.tsx", {}), "./ChartTip": load("charts/ChartTip.tsx", {}), "./useChartWidth": width });
  const seg = load("charts/Seg.tsx", {});
  const heat = load("charts/Heatmap.tsx", { "./ChartFigure": figure, "./Seg": seg, "./useChartWidth": width });
  const Map_ = load("charts/ShortsHeatmap.tsx", { "./Heatmap": heat, "./Seg": seg }).default;
  return renderToStaticMarkup(React.createElement(Map_, { items }));
}

test("8 no JavaScript: the server draws the figure at the three design widths, its labels and legend, Shorts chosen", () => {
  const items = shortsMapItems(v928(), V928_NAMES, SUBNETS, null);
  const html = render(items);
  assert.match(html, /^<div class="hm sh-hm"><div class="sh-hm-bar"><p class="c-unit">Area: shorted value<\/p><\/div><div class="hm-fig">/);
  // three svg variants, one per design width, each with every subnet's tile and the legend
  const svgs = html.match(/<svg[\s\S]*?<\/svg>/g);
  assert.equal(svgs.length, 3);
  for (const [i, svg] of svgs.entries()) {
    assert.ok(svg.includes(">SN28<"), `SN28 in variant ${i + 1}`);
    assert.ok(svg.includes(">1D change<"), `legend in variant ${i + 1}`);
    assert.ok(svg.includes("hm-k hm-s0"));
  }
  assert.ok(svgs[0].includes(">SayGM<") && svgs[0].includes(">31.3 τ<"));
  assert.match(html, /class="[^"]*\bcv-1\b/);
  assert.match(html, /class="[^"]*\bcv-3\b/);
  // the summary and the accessible name are in the markup
  assert.ok(html.includes("the most shorted is SayGM SN28 at 31.30 TAO"));
  // the svg's title (the accessible name with its count joins once the figure is interactive, as on every chart)
  assert.ok(html.includes(">Shorts by subnet<"));
  // no switch with no long open (nothing to switch to)
  assert.ok(!html.includes('class="seg'));
  assert.ok(!html.includes(">Longs<"));
  // with longs: the switch, Shorts chosen (the section hides the other option without JavaScript)
  const both = render(shortsMapItems(v928(), V928_NAMES, SUBNETS, LONGS));
  assert.match(both, /<div class="sh-hm-bar"><p class="c-unit">Area: shorted value<\/p><div class="seg"[^>]*role="radiogroup"[^>]*aria-label="Heatmap of"/);
  assert.match(both, /<button[^>]*aria-checked="true"[^>]*>Shorts<\/button>/);
  assert.match(both, /<button[^>]*aria-checked="false"[^>]*>Longs<\/button>/);
  assert.ok(!/>SN116</.test(both.slice(both.indexOf("<svg"))), "the Longs tiles wait for the switch");
  const hubCss = read(`${HUB}hub.css`) + read(`${HUB}charts-bittensor.css`) + read(`${HUB}charts-heatmap.css`);
  assert.match(hubCss, /html:not\(\[data-js\]\) #bittensor \.seg button\[aria-checked="false"\] \{ display: none; \}/);
});

test("8b the figure's own rules: a client island on the server's props, the subnet heatmap's figure, the CSS that fits a phone", () => {
  const src = read(FILES.figure);
  assert.match(src, /^"use client";$/m);
  assert.match(src, /import \{ HeatFigure, PHONE_W, openTable, type Mark \} from "\.\/Heatmap";/);
  assert.match(src, /\{sides\.length > 1 \? <Seg label="Heatmap of" options=\{MAP_SIDES\} value=\{side\} onChange=\{setPicked\} \/> : null\}/);
  assert.match(src, /useState<MapSide>\("shorts"\)/);
  // the phones' Other tile opens the table view in Shorts (that table lists the shorted subnets)
  assert.match(src, /if \(key === OTHER_KEY && side === "shorts"\) openTable\(wrap\.current\);/);
  const heat = read(FILES.heat);
  for (const x of ["export type Mark", "export const PHONE_W = 600;", "export function HeatFigure(", "export function openTable("]) assert.ok(heat.includes(x), x);
  const css = read(FILES.css);
  assert.match(css, /\.sh-hm \{ min-width: 0; margin-top: 16px; \}/);
  assert.match(css, /\.sh-hm-bar \{ display: flex; flex-wrap: wrap;/);
  assert.match(css, /\.bt-shorts \.c-body:has\(details\.tv\[open\]\) \.sh-hm \{ display: none; \}/);
  // a 440 px phone's plot (408 px) merges what it cannot show into Other, and every tile stays inside the plot
  const items = shortsMapItems(v928(), V928_NAMES, SUBNETS, LONGS);
  // the Other tile shows its subnets' TAO added up, as each tile shows its own (HeatOptions.otherSized); its tooltip
  // that sum and their value weighted 1D change
  // sizes set for the layout alone (60 subnets falling off fast, so a phone merges the tail): not chain data
  const many = { shorts: Array.from({ length: 60 }, (_, i) => ({ netuid: i + 1, valueTao: 100 / (i + 1) ** 2 })) };
  const small = shortsMapItems(many, new Map(), SUBNETS, null);
  const ph = layout(shortsMapTiles(small, "shorts"), 408);
  assert.ok(ph.other && ph.other.count > 0, "some tiles merge on a phone");
  const kept = new Set(ph.keys);
  const mergedSum = shortsMapTiles(small, "shorts").filter((t) => !kept.has(t.key)).reduce((a, t) => a + t.size, 0);
  const otherTexts = drawn(ph).get(OTHER_KEY).texts;
  assert.equal(otherTexts.at(-1), mapTao(mergedSum));
  assert.ok(otherTexts[0].startsWith("Other"));
  const otherTip = ph.hits.find((h) => h.key === OTHER_KEY).tip;
  assert.deepEqual(otherTip.rows.map((r) => r.a), ["Shorted", "1D, value weighted"]);
  assert.equal(otherTip.rows[0].b, mapTao(mergedSum));
  // the other heatmaps keep their change line (the option is off by default)
  const plain = layoutHeatmap(shortsMapTiles(small, "shorts"), 408, { steps: MAP_STEPS, caption: MAP_CAPTION, merge: true, otherWords: mapOtherWords("shorts") });
  assert.notEqual(drawn(plain).get(OTHER_KEY).texts.at(-1), mapTao(mergedSum));
  for (const side of ["shorts", "longs"]) {
    for (const w of [408, 324]) {
      const m = layout(shortsMapTiles(items, side), w, side);
      assert.equal(m.w, w);
      for (const h of m.hits) assert.ok(h.x >= 0 && h.x + h.w <= w + 0.05, `${side} ${h.key} inside ${w}`);
    }
  }
});
