import { test } from "node:test";
import assert from "node:assert/strict";
import { workoutData } from "../data/workoutData.ts";
import { cuesA } from "../data/cuesA.ts";
import { cuesB } from "../data/cuesB.ts";
import { art } from "../data/art.ts";
import { illustration } from "../components/workout.ts";

const moves = workoutData.flatMap(day => [...day.warmups, ...day.stretches]);
const guide = { ...cuesA, ...cuesB };

test("each prescribed movement has a short cue, a reminder, muscles and reference links", () => {
  assert.deepEqual(Object.keys(guide).sort(), moves.map(x => x.id).sort());
  for (const { id } of moves) {
    const { cue, tip, muscles, sources } = guide[id];
    assert.ok(cue.length > 0 && cue.length <= 84, id);
    assert.ok(tip && muscles && sources.length, id);
    for (const src of sources) assert.equal(new URL(src).protocol, "https:");
  }
});

test("all exercise frames stay inside their source illustration", () => {
  for (const move of moves) {
    const { x, y, w, h, ratio } = art[illustration(move).id];
    assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && ratio > 0, move.id);
    assert.ok(x + w <= 1.00001 && y + h <= 1.00001, move.id);
  }
});
