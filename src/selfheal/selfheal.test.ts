import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

const root = await mkdtemp(join(tmpdir(), "mythopus-selfheal-"));
process.env.MYTHOPUS_ROOT = root;
delete process.env.MYTHOPUS_PROFILE;
process.env.MYTHOPUS_SELFHEAL_INTERVAL_MINUTES = "0";

const selfheal = await import("./index.ts");
const { datadir, ensureDatadir } = await import("../datadir/index.ts");
const { db } = await import("../db/index.ts");
const { ensureSkillsStore } = await import("../skills/index.ts");

after(async () => {
  selfheal.selfHealManager.stop();
  await db.close().catch(() => {});
  await rm(root, { recursive: true, force: true });
});

ensureDatadir();
await db.init();
await ensureSkillsStore();

function check(report: { checks: { id: string; severity: string; detail: string }[] }, id: string) {
  const found = report.checks.find((entry) => entry.id === id);
  assert.ok(found, `the report should contain the ${id} check`);
  return found;
}

test("a boot scan describes this machine and reports no errors", async () => {
  const report = await selfheal.selfHealManager.run("boot");
  assert.equal(report.mode, "boot");
  assert.ok(report.environment.platform.length > 0);
  assert.ok(report.environment.node.length > 0);
  assert.equal(report.environment.datadir, datadir.path);
  assert.equal(report.environment.nodeSupported, true);
  assert.equal(report.counts.error, 0, JSON.stringify(report.checks.filter((c) => c.severity === "error")));
  assert.equal(check(report, "streaming").severity, "ok");
  assert.match(check(report, "streaming").detail, /heartbeat/);
  assert.match(check(report, "directories").detail, /writable/i);
  // The report survives the process, so a bug report can attach it.
  const saved = JSON.parse(await readFile(join(datadir.logs, "selfheal.json"), "utf8"));
  assert.equal(saved.checks.length, report.checks.length);
  assert.equal(saved.environment.node, process.versions.node);
});

test("an automatic scan waits for a live run instead of competing with it", async () => {
  const now = Date.now();
  await db.exec(
    "INSERT INTO sessions (id, title, workspace, status, created_at, updated_at) VALUES (?, ?, ?, 'running', ?, ?)",
    ["busy-session-000000000000000001", "Busy chat", datadir.root, now, now],
  );
  const before = selfheal.selfHealManager.status().nextRunAt;
  const deferred = await selfheal.selfHealManager.automatic();
  assert.equal(deferred, null, "a scan must not start while a chat is running");
  const status = selfheal.selfHealManager.status();
  assert.ok(status.nextRunAt && status.nextRunAt > Date.now() + 55_000, "the scan is retried soon");
  assert.notEqual(status.nextRunAt, before);

  // The manual scan is the user's explicit request, so it runs even while a chat is live.
  const manual = await selfheal.selfHealManager.run("manual");
  assert.equal(manual.mode, "manual");

  await db.exec("UPDATE sessions SET status = 'idle' WHERE id = ?", ["busy-session-000000000000000001"]);
  const report = await selfheal.selfHealManager.automatic();
  assert.equal(report?.mode, "periodic", "a quiet moment lets the automatic scan through");
});

test("missing data folders are recreated", async () => {
  await rm(datadir.todos, { recursive: true, force: true });
  await rm(datadir.attachedFiles, { recursive: true, force: true });
  assert.equal(existsSync(datadir.todos), false);
  const report = await selfheal.selfHealManager.run("manual");
  assert.equal(check(report, "directories").severity, "repaired");
  assert.equal(existsSync(datadir.todos), true);
  assert.equal(existsSync(datadir.attachedFiles), true);
});

test("a corrupt store registry is backed up and rebuilt", async () => {
  await writeFile(datadir.skillsFile, "{ this is not json", "utf8");
  const report = await selfheal.selfHealManager.run("manual");
  assert.equal(check(report, "registries").severity, "repaired");
  // The broken file is kept next to the fresh one and the registry parses again.
  const backups = (await readdir(join(datadir.skills))).filter((name) => name.includes(".corrupt-"));
  assert.ok(backups.length >= 1, "the corrupt registry is kept as a backup");
  const repairedRegistry = JSON.parse(await readFile(datadir.skillsFile, "utf8"));
  assert.ok(Array.isArray(repairedRegistry.skills));
});

test("upload rows for deleted files are dropped", async () => {
  const missing = join(root, "uploads", "gone.txt");
  await db.exec(
    "INSERT INTO uploads (id, session_id, path, name, size, mime, created_at) VALUES (?,?,?,?,?,?,?)",
    ["upload-gone", "session-x", missing, "gone.txt", 12, "text/plain", Date.now()],
  );
  const report = await selfheal.selfHealManager.run("manual");
  assert.equal(check(report, "uploads").severity, "repaired");
  const rows = await db.all<{ id: string }>("SELECT id FROM uploads WHERE id = ?", ["upload-gone"]);
  assert.equal(rows.length, 0);
});

test("a session left running by a crash is marked interrupted", async () => {
  await db.exec(
    "INSERT INTO sessions (id, workspace, status, created_at, updated_at) VALUES (?,?,?,?,?)",
    ["zombie-session", root, "running", Date.now(), Date.now()],
  );
  const report = await selfheal.selfHealManager.run("manual");
  assert.equal(check(report, "zombie-runs").severity, "repaired");
  const rows = await db.all<{ status: string }>("SELECT status FROM sessions WHERE id = ?", ["zombie-session"]);
  assert.equal(rows[0]?.status, "interrupted");
});

test("stale staging folders are removed and fresh ones kept", async () => {
  const base = datadir.basePath.split(/[\\/]/).pop() ?? ".mythopus";
  const stale = join(root, `${base}.replaced-1`);
  const fresh = join(root, `${base}.restore-now`);
  await mkdir(stale, { recursive: true });
  await utimes(stale, new Date(0), new Date(0));
  await mkdir(fresh, { recursive: true });

  const report = await selfheal.selfHealManager.run("manual");
  assert.equal(check(report, "stale-files").severity, "repaired");
  assert.equal(existsSync(stale), false, "a week-old staging folder is removed");
  assert.equal(existsSync(fresh), true, "a fresh staging folder is left alone");
});

test("a second scan is clean once the repairs are done", async () => {
  const report = await selfheal.selfHealManager.run("manual");
  assert.equal(report.counts.repaired, 0, JSON.stringify(report.repaired));
  assert.equal(report.counts.error, 0);
  assert.equal(check(report, "registries").severity, "ok");
  assert.equal(check(report, "uploads").severity, "ok");
  assert.equal(check(report, "zombie-runs").severity, "ok");
  assert.equal(check(report, "stale-files").severity, "ok");
});

test("the status endpoint view carries the last report and the scan cadence", async () => {
  await selfheal.selfHealManager.refreshInterval();
  const status = selfheal.selfHealManager.status();
  assert.ok(status.report);
  assert.equal(status.intervalMinutes, 0); // disabled through MYTHOPUS_SELFHEAL_INTERVAL_MINUTES
  assert.equal(status.running, false);
  assert.equal(status.nextRunAt, null);
});
