import { copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { datadir } from "../datadir/index.ts";
import { BUILTIN_SKILLS, BUILTIN_SKILLS_CATALOG_VERSION, builtinSkill, builtinSkillsRoot } from "./builtins.ts";
import { Mutex } from "../util/async.ts";
import { createLogger } from "../util/logger.ts";

const log = createLogger("skills");
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_NAME = 70;
const MAX_DESCRIPTION = 300;
const REGISTRY_VERSION = 1;

export interface SkillRecord {
  name: string;
  description: string;
  /** Absolute path to the skill's SKILL.md. */
  path: string;
  /** True when Mythopus ships this skill as part of its built-in catalogue. */
  builtin?: boolean;
}

export interface SkillView extends SkillRecord {
  directory: string;
  skillFile: string;
  /** True when the skill lives outside .mythopus/skills (imported by path only). */
  external: boolean;
  builtin: boolean;
}

export interface SkillRegistry {
  version: number;
  updatedAt: number;
  skills: SkillRecord[];
  /** Catalogue version last seeded into this store; absent on stores from older releases. */
  builtinCatalogVersion?: number;
}

export interface SkillsStatus {
  skills: SkillView[];
  skillsDir: string;
  skillsFile: string;
  count: number;
  /** How many of `skills` came from the built-in catalogue. */
  builtinCount: number;
  /** How many built-in skills the catalogue defines. */
  builtinTotal: number;
  /** Built-in skill names that are not in the store (deleted by the user, or not seeded yet). */
  missingBuiltins: string[];
  catalogVersion: number;
  /** True when the store was seeded at the current catalogue version. */
  catalogCurrent: boolean;
  directoryExists: boolean;
  registryExists: boolean;
  registryValid: boolean;
  repaired: boolean;
}

const lock = new Mutex();
/** Catalogue version recorded in skills.json, refreshed by every registry read. */
let catalogVersion = 0;

function skillsDir(): string {
  return datadir.skills;
}

function skillsFile(): string {
  return datadir.skillsFile;
}

async function isFile(path: string): Promise<boolean> {
  const info = await stat(path).catch(() => null);
  return info?.isFile() ?? false;
}

async function isDirectory(path: string): Promise<boolean> {
  const info = await stat(path).catch(() => null);
  return info?.isDirectory() ?? false;
}

async function exists(path: string): Promise<boolean> {
  return Boolean(await stat(path).catch(() => null));
}

/** True when child is parent itself or lives inside it. */
function isInside(parent: string, child: string): boolean {
  const rel = relative(resolve(parent), resolve(child));
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

function validateName(name: string): string {
  const value = String(name ?? "").trim();
  if (!value) throw new Error("Skill name is required.");
  if (value.length > MAX_NAME) throw new Error(`Skill name must be ${MAX_NAME} characters or fewer.`);
  if (!NAME_PATTERN.test(value)) {
    throw new Error(
      "Skill name must use lowercase letters, numbers and single hyphens (for example: pdf-processing).",
    );
  }
  return value;
}

function validateDescription(description: string): string {
  const value = String(description ?? "").trim();
  if (!value) throw new Error("Skill description is required.");
  if (value.length > MAX_DESCRIPTION) {
    throw new Error(`Skill description must be ${MAX_DESCRIPTION} characters or fewer.`);
  }
  return value;
}

function frontmatter(content: string): string | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(content.replace(/^\uFEFF/, ""));
  return match?.[1] ?? null;
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    if (trimmed.startsWith('"')) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return trimmed.slice(1, -1);
      }
    }
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Read a YAML scalar that may continue over indented lines, including the `>` (folded) and `|`
 * (literal) block styles that most published skills use for long descriptions.
 */
function frontmatterScalar(block: string, key: string): string {
  const lines = block.split(/\r?\n/);
  const start = lines.findIndex((line) => new RegExp(`^${key}\\s*:`).test(line));
  if (start === -1) return "";
  const inline = lines[start].replace(new RegExp(`^${key}\\s*:`), "").trim();
  if (inline && !/^[>|][+-]?$/.test(inline)) return unquote(inline);
  if (!/^[>|][+-]?$/.test(inline)) return "";

  const folded = inline.startsWith(">");
  const collected: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === "") {
      collected.push("");
      continue;
    }
    if (!/^\s/.test(line)) break;
    collected.push(line.replace(/^\s+/, ""));
  }
  const text = folded ? collected.join(" ").replace(/\s+/g, " ") : collected.join("\n");
  return unquote(text.trim());
}

async function descriptionFromFile(skillFile: string, name: string): Promise<string> {
  const content = await readFile(skillFile, "utf8").catch(() => "");
  const block = frontmatter(content);
  if (block) {
    const value = frontmatterScalar(block, "description").replace(/\s+/g, " ").trim();
    if (value) return value.slice(0, MAX_DESCRIPTION);
  }
  const body = content.replace(/^\uFEFF/, "").replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "");
  const line = body
    .split(/\r?\n/)
    .map((value) => value.trim())
    .find((value) => value && !value.startsWith("#"));
  return (line ?? `Skill: ${name}`).slice(0, MAX_DESCRIPTION);
}

function parseRegistry(raw: string): SkillRecord[] {
  const parsed: unknown = JSON.parse(raw);
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { skills?: unknown }).skills)
      ? (parsed as { skills: unknown[] }).skills
      : [];
  const records = new Map<string, SkillRecord>();
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const name = String((entry as { name?: unknown }).name ?? "").trim();
    if (!NAME_PATTERN.test(name) || name.length > MAX_NAME) continue;
    const path = String((entry as { path?: unknown }).path ?? "").trim();
    if (!path) continue;
    const description = String((entry as { description?: unknown }).description ?? "").trim().slice(0, MAX_DESCRIPTION);
    const builtin = (entry as { builtin?: unknown }).builtin === true;
    records.set(name, builtin ? { name, description, path, builtin: true } : { name, description, path });
  }
  return [...records.values()];
}

async function resolveSkillFile(rawPath: string): Promise<string | null> {
  const absolute = isAbsolute(rawPath) ? resolve(rawPath) : resolve(skillsDir(), rawPath);
  const info = await stat(absolute).catch(() => null);
  if (!info) return null;
  if (info.isDirectory()) {
    const file = join(absolute, "SKILL.md");
    return (await isFile(file)) ? file : null;
  }
  return info.isFile() ? absolute : null;
}

function registryVersion(raw: string): number {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const value = Number((parsed as { builtinCatalogVersion?: unknown }).builtinCatalogVersion);
      return Number.isFinite(value) ? value : 0;
    }
  } catch {}
  return 0;
}

async function writeRegistryUnlocked(records: SkillRecord[]): Promise<void> {
  const registry: SkillRegistry = {
    version: REGISTRY_VERSION,
    updatedAt: Date.now(),
    skills: [...records].toSorted((a, b) => a.name.localeCompare(b.name)),
    builtinCatalogVersion: catalogVersion,
  };
  await mkdir(skillsDir(), { recursive: true });
  await writeFile(skillsFile(), `${JSON.stringify(registry, null, 2)}\n`, "utf8");
}

async function ensureStoreUnlocked(): Promise<void> {
  await mkdir(skillsDir(), { recursive: true });
  let raw: string | null = null;
  try {
    raw = await readFile(skillsFile(), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  if (raw === null) {
    // A brand-new store has never been seeded, so the catalogue version starts at 0.
    catalogVersion = 0;
    await writeRegistryUnlocked([]);
    return;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    const valid =
      Array.isArray(parsed) ||
      (parsed !== null && typeof parsed === "object" && Array.isArray((parsed as { skills?: unknown }).skills));
    if (!valid) throw new Error("registry shape is invalid");
  } catch {
    const backup = `${skillsFile()}.bak-${Date.now()}`;
    await rename(skillsFile(), backup).catch(() => {});
    log.warn(`skills.json was invalid; backed it up to ${backup} and recreated it`);
    catalogVersion = 0;
    await writeRegistryUnlocked([]);
  }
}

async function readRegistryUnlocked(): Promise<SkillRecord[]> {
  await ensureStoreUnlocked();
  const raw = await readFile(skillsFile(), "utf8");
  catalogVersion = registryVersion(raw);
  try {
    return parseRegistry(raw);
  } catch {
    return [];
  }
}

async function reconcileUnlocked(): Promise<SkillRecord[]> {
  const records = await readRegistryUnlocked();
  const byName = new Map<string, SkillRecord>();

  for (const record of records) {
    const skillFile = await resolveSkillFile(record.path);
    if (!skillFile) continue;
    const description = record.description || (await descriptionFromFile(skillFile, record.name));
    byName.set(record.name, { ...record, description, path: skillFile });
  }

  const entries = await readdir(skillsDir(), { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (!entry.isDirectory() || !NAME_PATTERN.test(entry.name) || entry.name.length > MAX_NAME) continue;
    const skillFile = join(skillsDir(), entry.name, "SKILL.md");
    if (!(await isFile(skillFile))) continue;
    const existing = byName.get(entry.name);
    if (existing) {
      existing.path = skillFile;
      if (!existing.description) existing.description = await descriptionFromFile(skillFile, entry.name);
      continue;
    }
    const adopted: SkillRecord = {
      name: entry.name,
      description: await descriptionFromFile(skillFile, entry.name),
      path: skillFile,
    };
    if (builtinSkill(entry.name)) adopted.builtin = true;
    byName.set(entry.name, adopted);
  }

  const next = [...byName.values()].toSorted((a, b) => a.name.localeCompare(b.name));
  if (JSON.stringify(records) !== JSON.stringify(next)) await writeRegistryUnlocked(next);
  return next;
}

function toView(record: SkillRecord): SkillView {
  const skillFile = resolve(record.path);
  const directory = dirname(skillFile);
  const external = !isInside(skillsDir(), directory) || resolve(directory) === resolve(skillsDir());
  return { ...record, path: skillFile, skillFile, directory, external, builtin: record.builtin === true };
}

async function copyTree(source: string, destination: string): Promise<void> {
  await mkdir(destination, { recursive: true });
  const entries = await readdir(source, { withFileTypes: true });
  for (const entry of entries) {
    const from = join(source, entry.name);
    const to = join(destination, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      await copyTree(from, to);
      continue;
    }
    if (entry.isFile()) await copyFile(from, to);
  }
}

/**
 * Copy one vendored skill into the store. Never overwrites an existing directory: when one is
 * already there, its SKILL.md is registered as-is so an edited built-in survives every boot.
 */
/** A YAML block marker (`>`, `|`, `>-`) stored as a description by an older parser. */
function isPlaceholderDescription(description: string | undefined): boolean {
  const value = (description ?? "").trim();
  return !value || /^[>|][+-]?$/.test(value);
}

async function copyBuiltinUnlocked(name: string): Promise<{ skillFile: string; description: string } | null> {
  const source = join(builtinSkillsRoot(), name);
  const destination = join(skillsDir(), name);
  const skillFile = join(destination, "SKILL.md");
  if (await exists(destination)) {
    if (!(await isFile(skillFile))) return null;
    return { skillFile, description: await descriptionFromFile(skillFile, name) };
  }
  if (!(await isDirectory(source)) || !(await isFile(join(source, "SKILL.md")))) return null;
  await copyTree(source, destination);
  if (!(await isFile(skillFile))) {
    await rm(destination, { recursive: true, force: true }).catch(() => {});
    return null;
  }
  return { skillFile, description: await descriptionFromFile(skillFile, name) };
}

/**
 * Seed the built-in catalogue into the store. Runs on boot and whenever the store is read at an
 * older catalogue version. A user-created skill that owns a built-in name is left alone, a
 * deleted built-in stays deleted until `restoreBuiltinSkills()`, and a built-in that left the
 * catalogue is pruned with its folder.
 */
async function seedBuiltinsUnlocked(options: { force?: boolean } = {}): Promise<number> {
  const records = await readRegistryUnlocked();
  if (!options.force && catalogVersion === BUILTIN_SKILLS_CATALOG_VERSION) return 0;
  const byName = new Map(records.map((record) => [record.name, record]));
  const catalogue = new Set(BUILTIN_SKILLS.map((skill) => skill.name));

  for (const record of records) {
    if (!record.builtin || catalogue.has(record.name)) continue;
    const directory = dirname(record.path);
    if (isInside(skillsDir(), directory) && resolve(directory) !== resolve(skillsDir())) {
      await rm(directory, { recursive: true, force: true }).catch(() => {});
    }
    byName.delete(record.name);
    log.info(`pruned built-in skill “${record.name}” (no longer in the catalogue)`);
  }

  let seeded = 0;
  for (const def of BUILTIN_SKILLS) {
    const existing = byName.get(def.name);
    if (existing && !existing.builtin) continue;
    const copied = await copyBuiltinUnlocked(def.name);
    if (!copied) {
      log.warn(`built-in skill “${def.name}” is missing from ${builtinSkillsRoot()}`);
      continue;
    }
    if (!existing) seeded += 1;
    byName.set(def.name, {
      name: def.name,
      description: isPlaceholderDescription(existing?.description) ? copied.description : `${existing?.description}`,
      path: copied.skillFile,
      builtin: true,
    });
  }

  catalogVersion = BUILTIN_SKILLS_CATALOG_VERSION;
  await writeRegistryUnlocked([...byName.values()]);
  if (seeded) log.info(`seeded ${seeded} built-in skills into ${skillsDir()}`);
  return seeded;
}

async function statusUnlocked(): Promise<SkillsStatus> {
  await seedBuiltinsUnlocked();
  const directoryExistsBefore = await isDirectory(skillsDir());
  const registryExistsBefore = await isFile(skillsFile());
  let registryValidBefore = false;
  if (registryExistsBefore) {
    try {
      JSON.parse(await readFile(skillsFile(), "utf8"));
      registryValidBefore = true;
    } catch {}
  }
  const records = await reconcileUnlocked();
  let registryValid = false;
  try {
    JSON.parse(await readFile(skillsFile(), "utf8"));
    registryValid = true;
  } catch {}
  const present = new Set(records.map((record) => record.name));
  return {
    skills: records.map(toView),
    skillsDir: skillsDir(),
    skillsFile: skillsFile(),
    count: records.length,
    builtinCount: records.filter((record) => record.builtin).length,
    builtinTotal: BUILTIN_SKILLS.length,
    missingBuiltins: BUILTIN_SKILLS.filter((skill) => !present.has(skill.name)).map((skill) => skill.name),
    catalogVersion,
    catalogCurrent: catalogVersion === BUILTIN_SKILLS_CATALOG_VERSION,
    directoryExists: await isDirectory(skillsDir()),
    registryExists: await isFile(skillsFile()),
    registryValid,
    repaired: !directoryExistsBefore || !registryExistsBefore || !registryValidBefore,
  };
}

/** Create .mythopus/skills and skills.json if missing, then reconcile disk with the registry. */
export async function ensureSkillsStore(): Promise<SkillView[]> {
  return lock.run(async () => {
    await seedBuiltinsUnlocked();
    const records = await reconcileUnlocked();
    return records.map(toView);
  });
}

export async function listSkills(): Promise<SkillView[]> {
  return lock.run(async () => {
    await seedBuiltinsUnlocked();
    const records = await reconcileUnlocked();
    return records.map(toView);
  });
}

/** Recreate the built-in skills the user deleted. Never overwrites a skill that exists. */
export async function restoreBuiltinSkills(): Promise<SkillsStatus> {
  return lock.run(async () => {
    const seeded = await seedBuiltinsUnlocked({ force: true });
    if (seeded) log.info(`restored ${seeded} built-in skills`);
    return statusUnlocked();
  });
}

export async function getSkillsStatus(): Promise<SkillsStatus> {
  return lock.run(statusUnlocked);
}

export async function repairSkillsStore(): Promise<SkillsStatus> {
  return lock.run(async () => {
    const status = await statusUnlocked();
    if (status.repaired) log.info("skills store repaired");
    return status;
  });
}

/** Copy a completed skill directory into .mythopus/skills/<name> and register it. */
export async function createSkillFromSource(input: {
  name: string;
  description: string;
  sourcePath: string;
}): Promise<SkillView> {
  return lock.run(async () => {
    const name = validateName(input.name);
    const description = validateDescription(input.description);
    const rawSource = String(input.sourcePath ?? "").trim();
    if (!isAbsolute(rawSource)) throw new Error("source_path must be an absolute path.");
    const source = resolve(rawSource);
    if (!(await isDirectory(source))) throw new Error(`source_path is not a directory: ${source}`);
    if (!(await isFile(join(source, "SKILL.md")))) {
      throw new Error(`source_path must contain a SKILL.md file: ${source}`);
    }
    await ensureStoreUnlocked();
    if (isInside(source, skillsDir()) || isInside(skillsDir(), source)) {
      throw new Error("source_path cannot be the Mythopus skills directory or contain it.");
    }
    const destination = join(skillsDir(), name);
    if (await exists(destination)) throw new Error(`A skill named “${name}” already exists.`);
    await copyTree(source, destination);
    try {
      const skillFile = join(destination, "SKILL.md");
      if (!(await isFile(skillFile))) throw new Error("The copied skill is missing SKILL.md.");
      const records = await readRegistryUnlocked();
      const next = records.filter((record) => record.name !== name).concat({ name, description, path: skillFile });
      await writeRegistryUnlocked(next);
      return toView({ name, description, path: skillFile });
    } catch (err) {
      await rm(destination, { recursive: true, force: true }).catch(() => {});
      throw err;
    }
  });
}

/** Create a skill from text typed in the UI. */
export async function createSkillFromContent(input: {
  name: string;
  description: string;
  content?: string;
}): Promise<SkillView> {
  return lock.run(async () => {
    const name = validateName(input.name);
    const description = validateDescription(input.description);
    await ensureStoreUnlocked();
    const destination = join(skillsDir(), name);
    if (await exists(destination)) throw new Error(`A skill named “${name}” already exists.`);
    await mkdir(destination, { recursive: true });
    try {
      const skillFile = join(destination, "SKILL.md");
      await writeFile(skillFile, input.content ?? "", "utf8");
      const records = await readRegistryUnlocked();
      const next = records.filter((record) => record.name !== name).concat({ name, description, path: skillFile });
      await writeRegistryUnlocked(next);
      return toView({ name, description, path: skillFile });
    } catch (err) {
      await rm(destination, { recursive: true, force: true }).catch(() => {});
      throw err;
    }
  });
}

export async function getSkill(name: string): Promise<{ skill: SkillView; content: string }> {
  return lock.run(async () => {
    const records = await reconcileUnlocked();
    const record = records.find((value) => value.name === name);
    if (!record) throw new Error(`Skill “${name}” was not found.`);
    const content = await readFile(record.path, "utf8");
    return { skill: toView(record), content };
  });
}

export async function updateSkill(
  name: string,
  patch: { description?: string; content?: string; newName?: string },
): Promise<SkillView> {
  return lock.run(async () => {
    const records = await reconcileUnlocked();
    const record = records.find((value) => value.name === name);
    if (!record) throw new Error(`Skill “${name}” was not found.`);

    const nextName = patch.newName === undefined ? name : validateName(patch.newName);
    const description = patch.description === undefined ? record.description : validateDescription(patch.description);
    let skillFile = record.path;

    if (nextName !== name) {
      if (!isInside(skillsDir(), dirname(record.path)) || resolve(dirname(record.path)) === resolve(skillsDir())) {
        throw new Error("Only skills inside the Mythopus skills directory can be renamed.");
      }
      const destination = join(skillsDir(), nextName);
      if (await exists(destination)) throw new Error(`A skill named “${nextName}” already exists.`);
      await rename(dirname(record.path), destination);
      skillFile = join(destination, "SKILL.md");
    }

    const editable = isInside(skillsDir(), dirname(skillFile)) && resolve(dirname(skillFile)) !== resolve(skillsDir());
    if (patch.content !== undefined) {
      if (!editable) throw new Error("External skills are read-only. Import the skill into Mythopus before editing it.");
      await writeFile(skillFile, patch.content, "utf8");
    }

    const updated: SkillRecord = { name: nextName, description, path: skillFile };
    if (record.builtin) updated.builtin = true;
    const next = records.filter((value) => value.name !== name && value.name !== nextName).concat(updated);
    await writeRegistryUnlocked(next);
    return toView(updated);
  });
}

export async function deleteSkill(name: string): Promise<{ deleted: boolean; external: boolean; skills: SkillView[] }> {
  return lock.run(async () => {
    const records = await reconcileUnlocked();
    const record = records.find((value) => value.name === name);
    if (!record) throw new Error(`Skill “${name}” was not found.`);
    const skillDirectory = dirname(record.path);
    const insideStore = isInside(skillsDir(), skillDirectory) && resolve(skillDirectory) !== resolve(skillsDir());
    if (insideStore) await rm(skillDirectory, { recursive: true, force: true });
    const next = records.filter((value) => value.name !== name);
    await writeRegistryUnlocked(next);
    return { deleted: insideStore, external: !insideStore, skills: next.map(toView) };
  });
}

/**
 * Import entries from a skills.json file. Paths outside .mythopus/skills are copied into the
 * store so every managed skill has a canonical directory; paths already in the store are kept.
 */
export async function importSkills(input: unknown): Promise<{
  imported: number;
  skipped: number;
  errors: string[];
  skills: SkillView[];
}> {
  return lock.run(async () => {
    await ensureStoreUnlocked();
    const records = await readRegistryUnlocked();
    const byName = new Map(records.map((record) => [record.name, record]));
    const list = Array.isArray(input)
      ? input
      : input && typeof input === "object" && Array.isArray((input as { skills?: unknown }).skills)
        ? (input as { skills: unknown[] }).skills
        : null;
    if (!list) throw new Error('Invalid skills.json: expected an array or an object with a "skills" array.');

    let imported = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (const [index, entry] of list.entries()) {
      try {
        if (!entry || typeof entry !== "object") throw new Error("entry is not an object");
        const name = validateName(String((entry as { name?: unknown }).name ?? ""));
        const rawPath = String(
          (entry as { path?: unknown; skillFile?: unknown; file?: unknown }).path ??
            (entry as { skillFile?: unknown }).skillFile ??
            (entry as { file?: unknown }).file ??
            "",
        ).trim();
        if (!rawPath) throw new Error("path is required");
        const resolved = await resolveSkillFile(rawPath);
        if (!resolved) throw new Error(`SKILL.md not found at ${rawPath}`);
        const sourceDirectory = dirname(resolved);
        if (resolve(sourceDirectory) === resolve(skillsDir())) {
          throw new Error("path must point to a skill directory containing SKILL.md, not the skills root");
        }
        const description =
          typeof (entry as { description?: unknown }).description === "string" &&
          String((entry as { description?: unknown }).description).trim()
            ? validateDescription(String((entry as { description?: unknown }).description))
            : await descriptionFromFile(resolved, name);

        const destination = join(skillsDir(), name);
        let skillFile = resolved;
        if (resolve(sourceDirectory) !== resolve(destination)) {
          if (await exists(destination)) {
            skipped += 1;
            continue;
          }
          if (isInside(sourceDirectory, skillsDir())) {
            throw new Error("source directory contains the Mythopus skills directory");
          }
          await copyTree(sourceDirectory, destination);
          skillFile = join(destination, "SKILL.md");
          if (!(await isFile(skillFile))) {
            await rm(destination, { recursive: true, force: true }).catch(() => {});
            throw new Error("the imported skill is missing SKILL.md");
          }
        }
        const previous = byName.get(name);
        byName.set(name, previous?.builtin ? { name, description, path: skillFile, builtin: true } : { name, description, path: skillFile });
        imported += 1;
      } catch (err) {
        errors.push(`#${index + 1}: ${(err as Error).message}`);
      }
    }

    const next = [...byName.values()].toSorted((a, b) => a.name.localeCompare(b.name));
    await writeRegistryUnlocked(next);
    return { imported, skipped, errors, skills: next.map(toView) };
  });
}

export async function getSkillsRegistry(): Promise<{
  registry: SkillRegistry;
  skillsDir: string;
  skillsFile: string;
  skills: SkillView[];
}> {
  return lock.run(async () => {
    const records = await reconcileUnlocked();
    const raw = await readFile(skillsFile(), "utf8");
    return {
      registry: JSON.parse(raw) as SkillRegistry,
      skillsDir: skillsDir(),
      skillsFile: skillsFile(),
      skills: records.map(toView),
    };
  });
}

