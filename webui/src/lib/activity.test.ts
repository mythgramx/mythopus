import test from "node:test";
import assert from "node:assert/strict";
import { activityLevel } from "./activity.ts";

test("activityLevel makes a busy day lighter than a quiet day", () => {
  assert.equal(activityLevel(0), 0);
  assert.equal(activityLevel(1), 1);
  assert.equal(activityLevel(2), 1);
  assert.equal(activityLevel(3), 2);
  assert.equal(activityLevel(4), 2);
  assert.equal(activityLevel(5), 3);
  assert.equal(activityLevel(9), 3);
  assert.equal(activityLevel(10), 4);
  assert.equal(activityLevel(50), 4);
});
