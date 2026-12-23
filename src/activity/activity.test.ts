import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = await mkdtemp(join(tmpdir(), "mythopus-activity-"));
process.env.MYTHOPUS_ROOT = root;

const { ensureDatadir } = await import("../datadir/index.ts");
const { db } = await import("../db/index.ts");
const { repo } = await import("../db/repo.ts");
const { activityRange, buildActivity, dayKey, loadActivity } = await import("./index.ts");

ensureDatadir();
await db.init();

after(async () => {
  await db.close();
  await rm(root, { recursive: true, force: true });
});

test("the calendar starts on Sunday and fills every day through today", () => {
  const now = new Date(2026, 11, 23, 12);
  const range = activityRange(now);
  assert.equal(dayKey(range.start), "2025-12-21");
  assert.equal(dayKey(range.end), "2026-12-23");

  const activity = buildActivity(
    [
      { day: "2026-12-22", count: 5 },
      { day: "2026-12-23", count: 10 },
    ],
    now,
  );
  assert.equal(activity.days.length, 368);
  assert.equal(activity.total, 15);
  assert.equal(activity.max, 10);
  assert.equal(activity.activeDays, 2);
  assert.equal(activity.days.find((day) => day.date === "2026-12-22")?.count, 5);
  assert.equal(activity.days.find((day) => day.date === "2026-12-21")?.count, 0);
});

test("activity is grouped by local day from real session rows", async () => {
  const ids = ["activity_a", "activity_b", "activity_c", "activity_d", "activity_e"];
  for (const id of ids) {
    await repo.createSession({
      id,
      title: id,
      workspace: root,
      providerId: null,
      modelId: null,
      contextWindow: null,
    });
  }

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(12, 0, 0, 0);
  await db.exec("UPDATE sessions SET created_at = ? WHERE id IN (?, ?)", [
    yesterday.getTime(),
    ids[0],
    ids[1],
  ]);

  const activity = await loadActivity(new Date());
  assert.equal(activity.total, 5);
  assert.equal(activity.days.find((day) => day.date === dayKey(yesterday))?.count, 2);
  assert.equal(activity.days.find((day) => day.date === dayKey(new Date()))?.count, 3);
});
