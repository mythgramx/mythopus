/**
 * Self-heal: scan the machine and this installation for conditions that break the app, repair
 * what can be repaired, and keep doing it while the app runs.
 *
 * The checks are deliberately conservative: they recreate missing directories and registries,
 * drop references to files that vanished, free disposable space when the disk is nearly full and
 * retire runs a crash left behind. Nothing that holds user content is deleted.
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, rename, rm, stat, statfs, writeFile } from "node:fs/promises";
import { arch, cpus, freemem, hostname, platform, release, tmpdir, totalmem } from "node:os";
import { dirname, join } from "node:path";
import { datadir, ensureDatadir } from "../datadir/index.ts";
import { db } from "../db/index.ts";
import { repo } from "../db/repo.ts";
import { publish } from "../session/bus.ts";
import { manager as sessionManager } from "../session/manager.ts";
import { pruneReplayCache, replayCacheSize } from "../session/replayCache.ts";
import { sseStats, STREAM_HEARTBEAT_MS, STREAM_PRIME_BYTES } from "../server/sse.ts";
import { clearStorage } from "../storage/index.ts";
import { ensureSkillsStore } from "../skills/index.ts";
import { ensureMemoryStore } from "../memory/index.ts";
import { ensureKnowledgeStore } from "../knowledge/index.ts";
import { ensureArtifactsStore } from "../artifacts/index.ts";
import { ensureSlidesStore } from "../slides/index.ts";
import { ensureDesignsStore } from "../designs/index.ts";
import { ensureSubAgentStore } from "../subagents/store.ts";
import { ensureCustomAgentStore } from "../customagents/store.ts";
import { ensureModeStore } from "../modes/store.ts";
import { ensurePermissionStore } from "../permissions/store.ts";
import { ensureInstructionStore } from "../instructions/index.ts";
import { ensureProfilesStore } from "../profiles/index.ts";
import { readJson, writeJson } from "../util/store.ts";
import { createLogger } from "../util/logger.ts";
import { env } from "../util/env.ts";

const log = createLogger("selfheal");

export type SelfHealMode = "boot" | "periodic" | "manual";
export type SelfHealSeverity = "ok" | "repaired" | "warn" | "error";

export interface SelfHealCheck {
  id: string;
  title: string;
  severity: SelfHealSeverity;
  detail: string;
  /** What the user or the app should do when the check could not repair itself. */
  action: string | null;
  durationMs: number;
}

export interface SelfHealEnvironment {
  platform: string;
  arch: string;
  release: string;
  hostname: string;
  node: string;
  nodeSupported: boolean;
  sqlite: string | null;
  driver: string | null;
  datadir: string;
  root: string;
  profile: string;
  cwd: string;
  tmpdir: string;
  port: number | null;
  host: string | null;
  pid: number;
  uptimeSeconds: number;
  cpus: number;
  memoryTotalBytes: number;
  memoryFreeBytes: number;
  diskFreeBytes: number | null;
  diskTotalBytes: number | null;
  container: boolean;
  proxy: string | null;
  shell: string | null;
  uiBundle: boolean;
}

export interface SelfHealReport {
  at: number;
  mode: SelfHealMode;
  durationMs: number;
  environment: SelfHealEnvironment;
  checks: SelfHealCheck[];
  counts: Record<SelfHealSeverity, number>;
  repaired: string[];
}

export interface SelfHealStatus {
  report: SelfHealReport | null;
  running: boolean;
  intervalMinutes: number;
  nextRunAt: number | null;
  startedAt: number | null;
}

export interface SelfHealOptions {
  port: number | null;
  host: string | null;
}

const DEFAULT_INTERVAL_MINUTES = 10;
/** An automatic scan waits this long for a quiet moment instead of competing with a live run. */
const BUSY_DEFER_MS = 60_000;
const LOW_DISK_WARN_BYTES = 400 * 1024 * 1024;
/** Below this, cache and log folders are cleared so writes keep working. */
const LOW_DISK_REPAIR_BYTES = 150 * 1024 * 1024;
const STALE_STAGING_MS = 7 * 24 * 60 * 60_000;
const STALE_TMP_MS = 24 * 60 * 60_000;
const REPORT_FILE = "selfheal.json";

interface CheckContext {
  mode: SelfHealMode;
  options: SelfHealOptions;
  environment: SelfHealEnvironment;
}

interface CheckResult {
  severity: SelfHealSeverity;
  detail: string;
  action: string | null;
}

interface CheckDefinition {
  id: string;
  title: string;
  /** Boot-only checks verify state a crash leaves behind; they are unsafe while runs are live. */
  bootOnly?: boolean;
  run: (ctx: CheckContext) => Promise<CheckResult>;
}

function ok(detail: string): CheckResult {
  return { severity: "ok", detail, action: null };
}

function repaired(detail: string, action: string | null = null): CheckResult {
  return { severity: "repaired", detail, action };
}

function warn(detail: string, action: string | null = null): CheckResult {
  return { severity: "warn", detail, action };
}

function failed(detail: string, action: string | null = null): CheckResult {
  return { severity: "error", detail, action };
}

function nodeSupported(): boolean {
  const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);
  return major > 22 || (major === 22 && minor >= 5);
}

async function freeDiskBytes(path: string): Promise<{ free: number | null; total: number | null }> {
  try {
    const info = await statfs(path);
    return { free: Number(info.bavail) * Number(info.bsize), total: Number(info.blocks) * Number(info.bsize) };
  } catch {
    return { free: null, total: null };
  }
}

function proxyHint(): string | null {
  const explicit = env("PUBLIC_URL");
  if (explicit) return explicit;
  const https = process.env.HTTPS_PROXY ?? process.env.https_proxy;
  const http = process.env.HTTP_PROXY ?? process.env.http_proxy;
  return https ?? http ?? null;
}

function looksLikeContainer(): boolean {
  return existsSync("/.dockerenv") || existsSync("/run/.containerenv") || Boolean(process.env.KUBERNETES_SERVICE_HOST);
}

/** SQLite version and driver, when the database has finished opening. */
async function sqliteInfo(): Promise<{ version: string; driver: string } | null> {
  try {
    return await Promise.race([
      db.ready,
      new Promise<null>((resolve) => {
        const timer = setTimeout(() => resolve(null), 2000);
        timer.unref?.();
      }),
    ]);
  } catch {
    return null;
  }
}

async function environment(options: SelfHealOptions): Promise<SelfHealEnvironment> {
  const disk = await freeDiskBytes(datadir.basePath);
  const sqlite = await sqliteInfo();
  return {
    platform: platform(),
    arch: arch(),
    release: release(),
    hostname: hostname(),
    node: process.versions.node,
    nodeSupported: nodeSupported(),
    sqlite: sqlite?.version ?? null,
    driver: sqlite?.driver ?? null,
    datadir: datadir.path,
    root: datadir.root,
    profile: datadir.profileId,
    cwd: process.cwd(),
    tmpdir: tmpdir(),
    port: options.port,
    host: options.host,
    pid: process.pid,
    uptimeSeconds: Math.round(process.uptime()),
    cpus: cpus().length,
    memoryTotalBytes: totalmem(),
    memoryFreeBytes: freemem(),
    diskFreeBytes: disk.free,
    diskTotalBytes: disk.total,
    container: looksLikeContainer(),
    proxy: proxyHint(),
    shell: process.env.SHELL ?? process.env.ComSpec ?? null,
    uiBundle: existsSync(join(datadir.root, "webui", "dist", "index.html")),
  };
}

const JSON_REGISTRIES: { file: () => string; ensure: () => Promise<unknown>; label: string }[] = [
  { file: () => datadir.skillsFile, ensure: () => ensureSkillsStore(), label: "skills" },
  { file: () => datadir.memoryFile, ensure: () => ensureMemoryStore(), label: "memory" },
  { file: () => datadir.knowledgeFile, ensure: () => ensureKnowledgeStore(), label: "knowledge" },
  { file: () => datadir.artifactsFile, ensure: () => ensureArtifactsStore(), label: "artifacts" },
  { file: () => datadir.slidesFile, ensure: () => ensureSlidesStore(), label: "slides" },
  { file: () => datadir.designsFile, ensure: () => ensureDesignsStore(), label: "designs" },
  { file: () => datadir.subAgentsFile, ensure: () => ensureSubAgentStore(), label: "sub-agents" },
  { file: () => datadir.customAgentsFile, ensure: () => ensureCustomAgentStore(), label: "custom agents" },
  { file: () => datadir.modesFile, ensure: () => ensureModeStore(), label: "modes" },
  { file: () => datadir.permissionsFile, ensure: () => ensurePermissionStore(), label: "permissions" },
  { file: () => datadir.instructionsFile, ensure: () => ensureInstructionStore(), label: "custom instructions" },
  { file: () => join(datadir.basePath, "profiles.json"), ensure: () => ensureProfilesStore(), label: "profiles" },
];

/** Run tables that store a status; a crash leaves rows in `running` forever. */
const RUNNING_TABLES: { table: string; timeColumn: string; label: string }[] = [
  { table: "sub_agent_runs", timeColumn: "updated_at", label: "sub-agent" },
  { table: "context_runs", timeColumn: "updated_at", label: "context" },
  { table: "memory_runs", timeColumn: "updated_at", label: "memory" },
  { table: "acp_runs", timeColumn: "updated_at", label: "ACP" },
  { table: "team_agent_chats", timeColumn: "updated_at", label: "team" },
  { table: "schedule_runs", timeColumn: "started_at", label: "automation" },
];

/** Upload rows whose file is gone would open an error dialog forever. */
async function dropMissingUploads(): Promise<number> {
  const rows = await db
    .all<{ id: string; path: string }>("SELECT id, path FROM uploads")
    .catch(() => [] as { id: string; path: string }[]);
  let removed = 0;
  for (const row of rows) {
    if (existsSync(row.path)) continue;
    await db.exec("DELETE FROM uploads WHERE id = ?", [row.id]).catch(() => {});
    removed += 1;
  }
  return removed;
}

/** Attached-file registries point at real files; a deleted file must leave the panel. */
async function pruneAttachedFileRegistries(): Promise<number> {
  let dropped = 0;
  const dirs = await readdir(datadir.attachedFiles, { withFileTypes: true }).catch(() => []);
  for (const entry of dirs) {
    if (!entry.isDirectory()) continue;
    const file = join(datadir.attachedFiles, entry.name, "attachments.json");
    const registry = await readJson<{ files?: { id?: string; path?: string }[] }>(file).catch(() => null);
    if (!registry || !Array.isArray(registry.files)) continue;
    const kept = registry.files.filter((row) => row?.path && existsSync(row.path));
    const removed = registry.files.length - kept.length;
    if (!removed) continue;
    registry.files = kept;
    await writeJson(file, registry).catch(() => {});
    dropped += removed;
  }
  return dropped;
}

/** Staging folders a backup left behind, half-downloaded voices and crashed shell tty files. */
async function cleanStaleFiles(): Promise<string[]> {
  const removed: string[] = [];
  const now = Date.now();
  const parent = dirname(datadir.basePath);
  const prefix = `${datadir.basePath.split(/[\\/]/).pop() ?? ".mythopus"}.`;
  for (const entry of await readdir(parent, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory() || !entry.name.startsWith(prefix)) continue;
    if (!entry.name.includes(".restore-") && !entry.name.includes(".replaced-")) continue;
    const full = join(parent, entry.name);
    const info = await stat(full).catch(() => null);
    if (!info || now - info.mtimeMs < STALE_STAGING_MS) continue;
    await rm(full, { recursive: true, force: true }).catch(() => {});
    removed.push(entry.name);
  }

  const voices = join(datadir.path, "voice", "voices");
  for (const entry of await readdir(voices).catch(() => [])) {
    if (!entry.endsWith(".part")) continue;
    const full = join(voices, entry);
    const info = await stat(full).catch(() => null);
    if (!info || now - info.mtimeMs < STALE_TMP_MS) continue;
    await rm(full, { force: true }).catch(() => {});
    removed.push(entry);
  }

  for (const entry of await readdir(tmpdir()).catch(() => [])) {
    if (!entry.startsWith("mythopus-terminal-")) continue;
    const full = join(tmpdir(), entry);
    const info = await stat(full).catch(() => null);
    if (!info || now - info.mtimeMs < STALE_TMP_MS) continue;
    await rm(full, { force: true }).catch(() => {});
    removed.push(entry);
  }
  return removed;
}

/** Runs a crash left in `running`, verified only where this process can prove they are dead. */
async function retireZombieRuns(mode: SelfHealMode): Promise<number> {
  let retired = 0;
  const sessions = await db
    .all<{ id: string }>("SELECT id FROM sessions WHERE status = 'running'")
    .catch(() => [] as { id: string }[]);
  for (const row of sessions) {
    // A live run owns its row in this process; anything else is a leftover from a crash.
    if (sessionManager.live(row.id)) continue;
    await db
      .exec("UPDATE sessions SET status = 'interrupted', updated_at = ? WHERE id = ? AND status = 'running'", [
        Date.now(),
        row.id,
      ])
      .catch(() => {});
    retired += 1;
  }
  if (mode !== "boot") return retired;

  for (const target of RUNNING_TABLES) {
    const rows = await db
      .all<{ id: string }>(`SELECT id FROM ${target.table} WHERE status = 'running'`)
      .catch(() => [] as { id: string }[]);
    if (!rows.length) continue;
    await db
      .exec(`UPDATE ${target.table} SET status = 'interrupted', ${target.timeColumn} = ? WHERE status = 'running'`, [
        Date.now(),
      ])
      .catch(() => {});
    retired += rows.length;
    log.info(`marked ${rows.length} ${target.label} run(s) as interrupted`);
  }
  return retired;
}

const CHECKS: CheckDefinition[] = [
  {
    id: "runtime",
    title: "Runtime and platform",
    async run({ environment: info }) {
      if (!info.nodeSupported) {
        return failed(
          `Node ${info.node} is older than the 22.5 required by node:sqlite.`,
          "Install Node 22.5 or newer (nvm, or the installer from nodejs.org) and start Mythopus again.",
        );
      }
      const driver = info.driver ? `SQLite ${info.sqlite ?? "?"} via ${info.driver}` : "SQLite driver not open yet";
      return ok(`${info.platform} ${info.arch} · Node ${info.node} · ${driver}`);
    },
  },
  {
    id: "directories",
    title: "Data directories",
    async run() {
      const required = [
        datadir.path,
        datadir.db,
        datadir.uploads,
        datadir.cache,
        datadir.logs,
        datadir.memory,
        datadir.skills,
        datadir.artifacts,
        datadir.attachedFiles,
        datadir.todos,
        datadir.modes,
        datadir.permissions,
        join(datadir.basePath, "profile-assets"),
      ];
      const missing = required.filter((path) => !existsSync(path));
      if (missing.length) {
        ensureDatadir();
        for (const path of missing) await mkdir(path, { recursive: true }).catch(() => {});
        const still = missing.filter((path) => !existsSync(path));
        if (still.length) {
          return failed(
            `Could not create ${still.length} data folder(s): ${still.join(", ")}`,
            "Check that the folder is writable by this user, or point MYTHOPUS_ROOT at a writable folder.",
          );
        }
        return repaired(`Recreated ${missing.length} missing data folder(s).`);
      }
      // A read-only mount looks fine until the first save, so prove a write works.
      const probe = join(datadir.logs, `.selfheal-${process.pid}.tmp`);
      try {
        await writeFile(probe, "ok", "utf8");
        await rm(probe, { force: true });
      } catch (err) {
        return failed(
          `The data folder is not writable: ${(err as Error).message}`,
          "Fix the folder permissions or point MYTHOPUS_ROOT at a writable folder.",
        );
      }
      return ok("Every data folder exists and is writable.");
    },
  },
  {
    id: "database",
    title: "Database integrity",
    async run() {
      try {
        const rows = await db.all<{ quick_check?: string }>("PRAGMA quick_check");
        const value = String(rows[0]?.quick_check ?? "ok").toLowerCase();
        if (value === "ok") return ok(`Database is healthy (${datadir.databaseFile}).`);
        const deep = await db.all<Record<string, string>>("PRAGMA integrity_check").catch(() => []);
        const detail = Object.values(deep[0] ?? {}).join("; ") || value;
        return failed(
          `SQLite reported a problem: ${detail}`,
          "Restore a backup from Settings → Backup; the current file is left in place.",
        );
      } catch (err) {
        return failed(
          `Could not read the database: ${(err as Error).message}`,
          "Check free disk space and file permissions on the database file.",
        );
      }
    },
  },
  {
    id: "zombie-runs",
    title: "Interrupted runs",
    async run({ mode }) {
      const retired = await retireZombieRuns(mode);
      return retired
        ? repaired(`Marked ${retired} run(s) left by a restart as interrupted.`)
        : ok("No runs were left behind by a restart.");
    },
  },
  {
    id: "uploads",
    title: "Uploaded files",
    async run() {
      const dropped = await dropMissingUploads();
      const attached = await pruneAttachedFileRegistries();
      if (dropped || attached) {
        return repaired(
          `Removed ${dropped + attached} reference(s) to files that no longer exist ` +
            `(${dropped} upload row(s), ${attached} attached file(s)).`,
        );
      }
      return ok("Every uploaded and attached file is present.");
    },
  },
  {
    id: "registries",
    title: "Store registries",
    async run() {
      const rebuilt: string[] = [];
      for (const registry of JSON_REGISTRIES) {
        const file = registry.file();
        if (!existsSync(file)) {
          await registry.ensure().catch(() => {});
          continue;
        }
        try {
          JSON.parse(await readFile(file, "utf8"));
        } catch {
          const backup = `${file}.corrupt-${Date.now()}`;
          await rename(file, backup).catch(() => {});
          await registry.ensure().catch(() => {});
          rebuilt.push(registry.label);
          log.warn(`${registry.label} registry was corrupt; backed up to ${backup} and recreated`);
        }
      }
      return rebuilt.length
        ? repaired(`Rebuilt ${rebuilt.join(", ")}. The previous files are kept as .corrupt-<timestamp>.`)
        : ok(`${JSON_REGISTRIES.length} store registries parse correctly.`);
    },
  },
  {
    id: "stale-files",
    title: "Leftover staging and temp files",
    async run() {
      const removed = await cleanStaleFiles();
      return removed.length
        ? repaired(`Removed ${removed.length} stale file(s): ${removed.slice(0, 6).join(", ")}`)
        : ok("No stale staging or temp files.");
    },
  },
  {
    id: "disk",
    title: "Disk space",
    async run({ environment: info }) {
      const free = info.diskFreeBytes;
      if (free === null) return ok("Disk usage is not reported on this platform.");
      const megabytes = Math.round(free / (1024 * 1024));
      if (free >= LOW_DISK_WARN_BYTES) return ok(`${megabytes} MB free.`);
      if (free < LOW_DISK_REPAIR_BYTES) {
        const freed: string[] = [];
        for (const category of ["cache", "logs", "voice-audio"]) {
          const result = await clearStorage(category).catch(() => null);
          if (result?.freedBytes) freed.push(`${category} (${Math.round(result.freedBytes / (1024 * 1024))} MB)`);
        }
        if (freed.length) {
          return repaired(
            `Only ${megabytes} MB free. Cleared ${freed.join(", ")}.`,
            "Free more space; chats and settings are kept.",
          );
        }
        return failed(
          `Only ${megabytes} MB free and nothing left to clear safely.`,
          "Free disk space now: writes will fail when the disk is completely full.",
        );
      }
      return warn(
        `${megabytes} MB free; Mythopus clears its cache automatically under ` +
          `${Math.round(LOW_DISK_REPAIR_BYTES / (1024 * 1024))} MB.`,
      );
    },
  },
  {
    id: "streaming",
    title: "Live streaming",
    async run({ environment: info }) {
      pruneReplayCache();
      const proxy = info.proxy ? ` · proxy ${info.proxy}` : "";
      return ok(
        `SSE with a ${Math.round(STREAM_HEARTBEAT_MS / 1000)}s heartbeat, ${STREAM_PRIME_BYTES} B prime, ` +
          `${sseStats.active} open stream(s), polling fallback ready${proxy}. ` +
          `Replay cache: ${replayCacheSize()} stream(s).`,
      );
    },
  },
  {
    id: "server",
    title: "Server and UI",
    async run({ options, environment: info }) {
      if (options.port === null) return warn("The server port is not known yet.");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      timer.unref?.();
      try {
        const res = await fetch(`http://127.0.0.1:${options.port}/api/health`, { signal: controller.signal });
        if (!res.ok) {
          return warn(
            `The API answered ${res.status} on port ${options.port}.`,
            "Check the server log for the reason.",
          );
        }
      } catch {
        return warn(
          `The API is not reachable on 127.0.0.1:${options.port} from this process.`,
          "Check a firewall or container network policy, and that the port you opened is PORT.",
        );
      } finally {
        clearTimeout(timer);
      }
      if (!info.uiBundle) {
        return ok(
          `API listening on ${options.host ?? "0.0.0.0"}:${options.port}. No webui/dist build: run the Vite dev ` +
            "server or `npm run build` to serve the UI from the backend.",
        );
      }
      return ok(`API and UI bundle are served on ${options.host ?? "0.0.0.0"}:${options.port}.`);
    },
  },
];

class SelfHealManager {
  private options: SelfHealOptions = { port: null, host: null };
  private timer: NodeJS.Timeout | null = null;
  private intervalMinutes = DEFAULT_INTERVAL_MINUTES;
  private nextRunAt: number | null = null;
  private startedAt: number | null = null;
  private inFlight: Promise<SelfHealReport> | null = null;
  private last: SelfHealReport | null = null;

  get report(): SelfHealReport | null {
    return this.last;
  }

  status(): SelfHealStatus {
    return {
      report: this.last,
      running: Boolean(this.inFlight),
      intervalMinutes: this.intervalMinutes,
      nextRunAt: this.nextRunAt,
      startedAt: this.startedAt,
    };
  }

  async start(options: SelfHealOptions): Promise<void> {
    this.options = options;
    this.startedAt = Date.now();
    await this.loadInterval();
    // A boot scan repairs anything a crash left behind before the first client connects.
    void this.run("boot");
    this.schedule();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.nextRunAt = null;
  }

  async refreshInterval(): Promise<void> {
    await this.loadInterval();
    this.schedule();
  }

  private async loadInterval(): Promise<void> {
    const raw = env("SELFHEAL_INTERVAL_MINUTES") ?? (await repo.getSetting("selfheal_interval_minutes"));
    // An unset or empty row must fall back to the default, not to Number("") === 0 (disabled).
    const text = raw === null || raw === undefined || String(raw).trim() === "" ? null : String(raw).trim();
    const parsed = text === null ? Number.NaN : Number(text);
    // 0 disables the periodic scan; boot and manual runs still work.
    this.intervalMinutes =
      Number.isFinite(parsed) && parsed >= 0 ? Math.min(1440, Math.round(parsed)) : DEFAULT_INTERVAL_MINUTES;
  }

  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.intervalMinutes <= 0) {
      this.nextRunAt = null;
      return;
    }
    this.wait(this.intervalMinutes * 60_000, () => void this.automatic());
  }

  private wait(delay: number, run: () => void): void {
    if (this.timer) clearTimeout(this.timer);
    this.nextRunAt = Date.now() + delay;
    this.timer = setTimeout(run, delay);
    this.timer.unref?.();
  }

  /**
   * One automatic scan. It never competes with a live run: a scan reads the whole database, every
   * store registry and every upload, and the SQLite reader is synchronous, so a long run would make
   * the agent's own stream stutter. A nearly full disk is the one case that pre-empts it, because
   * running out of space aborts the run anyway.
   */
  async automatic(): Promise<SelfHealReport | null> {
    if ((await this.runActive()) && !(await this.diskCritical())) {
      this.wait(BUSY_DEFER_MS, () => void this.automatic());
      return null;
    }
    try {
      return await this.run("periodic");
    } finally {
      this.schedule();
    }
  }

  /** True while any chat, team, sub-agent, context, memory, ACP or automation run is active. */
  private async runActive(): Promise<boolean> {
    const counts = RUNNING_TABLES.map((target) => `(SELECT count(*) FROM ${target.table} WHERE status = 'running')`);
    const sql = `SELECT (SELECT count(*) FROM sessions WHERE status = 'running') + ${counts.join(" + ")} AS busy`;
    const rows = await db.all<{ busy: number }>(sql).catch(() => [{ busy: 0 }]);
    return Number(rows[0]?.busy ?? 0) > 0;
  }

  private async diskCritical(): Promise<boolean> {
    const disk = await freeDiskBytes(datadir.basePath);
    return disk.free !== null && disk.free < LOW_DISK_REPAIR_BYTES;
  }

  /** Run every check now. Concurrent callers share one scan. */
  run(mode: SelfHealMode = "manual"): Promise<SelfHealReport> {
    if (this.inFlight) return this.inFlight;
    const scan = this.execute(mode).finally(() => {
      this.inFlight = null;
    });
    this.inFlight = scan;
    return scan;
  }

  private async execute(mode: SelfHealMode): Promise<SelfHealReport> {
    const startedAt = Date.now();
    const info = await environment(this.options);
    const context: CheckContext = { mode, options: this.options, environment: info };
    const checks: SelfHealCheck[] = [];

    for (const definition of CHECKS) {
      if (definition.bootOnly && mode !== "boot") continue;
      const checkStart = Date.now();
      try {
        const result = await definition.run(context);
        checks.push({ id: definition.id, title: definition.title, durationMs: Date.now() - checkStart, ...result });
      } catch (err) {
        checks.push({
          id: definition.id,
          title: definition.title,
          severity: "error",
          detail: (err as Error).message,
          action: null,
          durationMs: Date.now() - checkStart,
        });
      }
    }

    const counts: Record<SelfHealSeverity, number> = { ok: 0, repaired: 0, warn: 0, error: 0 };
    for (const check of checks) counts[check.severity] += 1;
    const report: SelfHealReport = {
      at: startedAt,
      mode,
      durationMs: Date.now() - startedAt,
      environment: info,
      checks,
      counts,
      repaired: checks.filter((check) => check.severity === "repaired").map((check) => check.id),
    };
    this.last = report;
    await this.persist(report);
    if (counts.repaired || counts.error) {
      log.info(
        `self-heal (${mode}): ${counts.repaired} repaired, ${counts.warn} warning(s), ` +
          `${counts.error} error(s) in ${report.durationMs} ms`,
      );
    }
    publish({
      type: "selfheal",
      status: counts.error ? "error" : counts.warn ? "warn" : "ok",
      repaired: counts.repaired,
      errors: counts.error,
    });
    return report;
  }

  private async persist(report: SelfHealReport): Promise<void> {
    try {
      await mkdir(datadir.logs, { recursive: true });
      await writeFile(join(datadir.logs, REPORT_FILE), `${JSON.stringify(report, null, 2)}\n`, "utf8");
    } catch (err) {
      log.debug(`could not write the self-heal report: ${(err as Error).message}`);
    }
  }
}

export const selfHealManager = new SelfHealManager();
