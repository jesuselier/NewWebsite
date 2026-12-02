import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FNG_PAGE, FNG_URL, parseFng } from "../lib/hub/fng.ts";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/hub/fng.json", import.meta.url), "utf8"));

test("parses today, yesterday, a week ago and 30 days ago; asOf is the index's own day", () => {
  const { data, asOf } = parseFng(fixture);
  assert.deepEqual(data, { value: 12, label: "Extreme Fear", yesterday: 12, weekAgo: Number(fixture.data[7].value), monthAgo: 37 });
  assert.equal(new Date(asOf).toISOString(), "2026-12-02T00:00:00.000Z");
});

test("short history gives n/a, not a guess", () => {
  const { data } = parseFng({ data: fixture.data.slice(0, 2), metadata: { error: null } });
  assert.equal(data.yesterday, 12);
  assert.equal(data.weekAgo, null);
  assert.equal(data.monthAgo, null);
});

test("bad answers throw", () => {
  assert.throws(() => parseFng({ data: [], metadata: { error: null } }));
  assert.throws(() => parseFng({ data: [{ value: "140", value_classification: "Greed", timestamp: "1796169600" }] }));
  assert.throws(() => parseFng({ data: [{ value: "12", value_classification: "", timestamp: "1796169600" }] }));
  assert.throws(() => parseFng({ data: fixture.data, metadata: { error: "limit" } }));
  assert.throws(() => parseFng(null));
});

test("the label is plain words only", () => {
  const { data } = parseFng({ data: [{ value: "50", value_classification: "Neutral<script>", timestamp: "1796169600" }] });
  assert.equal(data.label, "Neutralscript");
});

test("source and attribution URLs", () => {
  assert.equal(FNG_URL, "https://api.alternative.me/fng/?limit=31");
  assert.equal(FNG_PAGE, "https://alternative.me/crypto/fear-and-greed-index/");
});
