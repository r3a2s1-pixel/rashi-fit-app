import assert from "node:assert/strict";
import { test } from "node:test";
import { heartMetrics } from "../components/heartMetrics.ts";

test("empty, malformed or out-of-session records show no heart data", () => {
  for (const samples of [null, {}, [], [null, [], [2], [0, "82"], [2, 75, 4]],
    [[-1, 75], [0.2, 72], [1, 0], [1, 301], [2, 60], [0, 103.4]]]) {
    assert.equal(heartMetrics(samples, 2000), null);
  }
  for (const ms of [Infinity, NaN, -1, 0, "1000"]) assert.equal(heartMetrics([[0, 150]], ms), null);
});

test("summaries average only measured seconds and break the path at missing samples", () => {
  const samples = [[9, 125], [3, 105], [2, 90], [2, 150], [5, 100], [10, 150]];
  const data = heartMetrics(samples, 10000);
  assert.equal(data.average, 105);
  assert.equal(data.peak, 125);
  assert.equal(data.peakAt, 9);
  assert.equal(data.min, 90);
  assert.equal(data.readings.size, 4);
  assert.equal(data.readings.get(6), undefined);
  assert.equal(data.path, "M2 40h0L3 25M5 30h0M9 5h0");
});

test("single readings and partial seconds retain a visible dot and a nonzero scale", () => {
  const data = heartMetrics([[0, 130]], 400);
  assert.equal(data.seconds, 1);
  assert.equal(data.average, 130);
  assert.ok(data.top > data.peak && data.bottom < data.min);
  assert.equal(data.path, "M0 10h0");
  assert.equal(heartMetrics([[3, 155], [4, 160]], 3001).peak, 155);
});

test("four hours preserve extrema, the first peak and every scrub position", () => {
  const samples = Array.from({length: 14400}, (_, t) => [t, 100 + t % 100]);
  const data = heartMetrics(samples, 14400000);
  assert.equal(data.readings.size, 14400);
  assert.equal(data.readings.get(14399), 199);
  assert.equal(data.peakAt, 99);
  assert.equal(data.average, 150);
  assert.equal(data.min, 100);
  assert.equal(data.peak, 199);
  assert.equal(data.path.split("M").length, 2);
});
