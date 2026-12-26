import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_UI_SCALE, UI_SCALE_OPTIONS, normalizeUiScale } from "./uiScale.ts";

test("interface scale defaults below 100% and offers a reduced set", () => {
  assert.equal(DEFAULT_UI_SCALE, 0.9);
  assert.deepEqual(
    UI_SCALE_OPTIONS.map((option) => option.value),
    [0.8, 0.9, 1, 1.1],
  );
  assert.ok(UI_SCALE_OPTIONS.some((option) => option.value === DEFAULT_UI_SCALE));
});

test("interface scale accepts stored values and rejects unusable ones", () => {
  assert.equal(normalizeUiScale("0.8"), 0.8);
  assert.equal(normalizeUiScale(1.1), 1.1);
  assert.equal(normalizeUiScale("0.854"), 0.85);
  assert.equal(normalizeUiScale(0.69), DEFAULT_UI_SCALE);
  assert.equal(normalizeUiScale(1.26), DEFAULT_UI_SCALE);
  assert.equal(normalizeUiScale("nonsense"), DEFAULT_UI_SCALE);
  assert.equal(normalizeUiScale(undefined), DEFAULT_UI_SCALE);
});
