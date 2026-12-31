import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { datadir } from "../datadir/index.ts";
import { Mutex } from "../util/async.ts";
import { createLogger } from "../util/logger.ts";
import { readJson, writeJson } from "../util/store.ts";
import { BUILTIN_SUB_AGENTS, BUILTIN_SUB_AGENT_CATALOG_VERSION } from "./builtins.ts";
import type { SubAgentRecord, SubAgentView } from "./types.ts";

const log = createLogger("subagents");
const NAME_PATTERN = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;
const MAX_NAME = 70;
const MAX_DESCRIPTION = 300;
const REGISTRY_VERSION = 1;
const PROMPT_FILE = "system-prompt.md";

interface SubAgentRegistry {
  version: number;
  updatedAt: number;
  subAgents: SubAgentRecord[];
  /** Set the first time the built-in set is written. */
  builtinSeededAt?: number;
  /** Catalogue version the store was reconciled against; a mismatch triggers the migration on boot. */
  builtinCatalogVersion?: number;
}

const lock = new Mutex();

function storeDir(): string {
  return datadir.subAgents;
}

function registryFile(): string {
  return datadir.subAgentsFile;
}

function agentDir(name: string): string {
  return join(storeDir(), name);
}

function promptFile(name: string): string {
  return join(agentDir(name), PROMPT_FILE);
}

function validateName(raw: string): string {
  const name = String(raw ?? "").trim();
  if (!name) throw new Error("Sub-agent name is required.");
  if (name.length > MAX_NAME) throw new Error(`Sub-agent name must be ${MAX_NAME} characters or fewer.`);
  if (!NAME_PATTERN.test(name)) {
    throw new Error(
      "Sub-agent name must use lowercase letters, digits and single hyphens or underscores (for example: web-researcher).",
    );
  }
  return name;
}

function validateDescription(raw: string): string {
  const description = String(raw ?? "").trim();
  if (!description) throw new Error("Sub-agent description is required.");
  if (description.length > MAX_DESCRIPTION) {
    throw new Error(`Sub-agent description must be ${MAX_DESCRIPTION} characters or fewer.`);
  }
  return description;
}

function validatePrompt(raw: string): string {
  const prompt = String(raw ?? "").trim();
  if (!prompt) throw new Error("Sub-agent system prompt is required.");
  return prompt;
}

function sanitizeTools(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.map((value) => String(value ?? "").trim()).filter(Boolean))];
}

function isInside(parent: string, child: string): boolean {
  const rel = relative(resolve(parent), resolve(child));
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

async function isDirectory(path: string): Promise<boolean> {
  const info = await stat(path).catch(() => null);
  return info?.isDirectory() ?? false;
}

function toView(record: SubAgentRecord): SubAgentView {
  return {
    ...record,
    directory: agentDir(record.name),
    systemPromptFile: promptFile(record.name),
  };
}

async function readRegistry(): Promise<SubAgentRegistry> {
  const parsed = await readJson<SubAgentRegistry>(registryFile());
  if (!parsed || !Array.isArray(parsed.subAgents)) {
    return { version: REGISTRY_VERSION, updatedAt: Date.now(), subAgents: [] };
  }
  const subAgents: SubAgentRecord[] = [];
  for (const entry of parsed.subAgents) {
    if (!entry || typeof entry !== "object") continue;
    const name = String((entry as SubAgentRecord).name ?? "").trim();
    if (!NAME_PATTERN.test(name) || name.length > MAX_NAME) continue;
    subAgents.push({
      name,
      description: String((entry as SubAgentRecord).description ?? "").slice(0, MAX_DESCRIPTION),
      tools: sanitizeTools((entry as SubAgentRecord).tools),
      systemPromptPath: String((entry as SubAgentRecord).systemPromptPath ?? promptFile(name)),
      builtin: Boolean((entry as SubAgentRecord).builtin),
      builtinRevision: Number((entry as SubAgentRecord).builtinRevision) || undefined,
      builtinSyncedAt: Number((entry as SubAgentRecord).builtinSyncedAt) || undefined,
      createdAt: Number((entry as SubAgentRecord).createdAt) || Date.now(),
      updatedAt: Number((entry as SubAgentRecord).updatedAt) || Date.now(),
    });
  }
  return {
    version: parsed.version ?? REGISTRY_VERSION,
    updatedAt: parsed.updatedAt ?? Date.now(),
    subAgents,
    builtinSeededAt: Number(parsed.builtinSeededAt) || undefined,
    builtinCatalogVersion: Number(parsed.builtinCatalogVersion) || undefined,
  };
}

async function writeRegistry(registry: SubAgentRegistry): Promise<void> {
  await mkdir(storeDir(), { recursive: true });
  registry.version = REGISTRY_VERSION;
  registry.updatedAt = Date.now();
  await writeJson(registryFile(), registry);
}

async function ensureStoreUnlocked(): Promise<void> {
  await mkdir(storeDir(), { recursive: true });
  if (!(await stat(registryFile()).catch(() => null))) {
    await writeRegistry({ version: REGISTRY_VERSION, updatedAt: Date.now(), subAgents: [] });
  }
}

/**
 * `"all"` resolves through the tool registry at seed time. The import is dynamic because the registry
 * imports the agent tools, which import this store — a static import would be a cycle.
 */
async function builtinTools(tools: string[] | "all"): Promise<string[]> {
  if (tools !== "all") return sanitizeTools(tools);
  const { assignableToolNames } = await import("./tools.ts");
  return sanitizeTools(assignableToolNames());
}

/** Write every missing built-in sub-agent as an ordinary record. Existing names are never touched. */
async function writeBuiltinsUnlocked(registry: SubAgentRegistry): Promise<string[]> {
  const known = new Set(registry.subAgents.map((entry) => entry.name));
  const created: string[] = [];
  const now = Date.now();
  for (const builtin of BUILTIN_SUB_AGENTS) {
    if (known.has(builtin.name)) continue;
    const directory = agentDir(builtin.name);
    await mkdir(directory, { recursive: true });
    const file = promptFile(builtin.name);
    if (!(await stat(file).catch(() => null))) {
      await writeFile(file, builtin.prompt.endsWith("\n") ? builtin.prompt : `${builtin.prompt}\n`, "utf8");
    }
    registry.subAgents.push({
      name: builtin.name,
      description: builtin.description,
      tools: await builtinTools(builtin.tools),
      systemPromptPath: file,
      builtin: true,
      builtinRevision: BUILTIN_SUB_AGENT_CATALOG_VERSION,
      createdAt: now,
      updatedAt: now,
    });
    known.add(builtin.name);
    created.push(builtin.name);
  }
  return created;
}

/**
 * Bring an unedited built-in up to the catalogue's current prompt and description.
 *
 * A record counts as unedited while `updatedAt === createdAt`: the store's own catalogue writes never move
 * `updatedAt`, every user edit does. So a prompt someone made their own is never overwritten, and a built-in
 * that was edited once stays theirs even after a later catalogue bump. `builtinRevision` records which
 * catalogue version a record has already been synced to, so the rewrite happens once per version.
 */
async function refreshBuiltinPromptsUnlocked(registry: SubAgentRegistry): Promise<number> {
  const catalog = new Map(BUILTIN_SUB_AGENTS.map((entry) => [entry.name, entry]));
  let refreshed = 0;
  for (const entry of registry.subAgents) {
    if (!entry.builtin) continue;
    if (entry.builtinRevision === BUILTIN_SUB_AGENT_CATALOG_VERSION) continue;
    if (entry.updatedAt !== entry.createdAt) continue;
    const builtin = catalog.get(entry.name);
    if (!builtin) continue;
    const file = promptFile(entry.name);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, builtin.prompt.endsWith("\n") ? builtin.prompt : `${builtin.prompt}\n`, "utf8");
    entry.description = builtin.description;
    entry.systemPromptPath = file;
    entry.builtinRevision = BUILTIN_SUB_AGENT_CATALOG_VERSION;
    entry.builtinSyncedAt = Date.now();
    refreshed += 1;
  }
  return refreshed;
}

/** Give every stored built-in the full tool set the current catalogue ships. User agents are untouched. */
async function alignBuiltinToolsUnlocked(registry: SubAgentRegistry): Promise<number> {
  const full = await builtinTools("all");
  let aligned = 0;
  for (const entry of registry.subAgents) {
    if (!entry.builtin) continue;
    if (entry.tools.length === full.length && full.every((name) => entry.tools.includes(name))) continue;
    entry.tools = [...full];
    entry.updatedAt = Date.now();
    aligned += 1;
  }
  return aligned;
}

/** Drop built-ins that left the catalogue in a newer version. User-created agents are never touched. */
async function pruneStaleBuiltinsUnlocked(registry: SubAgentRegistry): Promise<string[]> {
  const catalog = new Set(BUILTIN_SUB_AGENTS.map((entry) => entry.name));
  const stale = registry.subAgents.filter((entry) => entry.builtin && !catalog.has(entry.name));
  if (!stale.length) return [];
  const staleNames = new Set(stale.map((entry) => entry.name));
  registry.subAgents = registry.subAgents.filter((entry) => !staleNames.has(entry.name));
  for (const name of staleNames) {
    const directory = agentDir(name);
    if (isInside(storeDir(), directory)) await rm(directory, { recursive: true, force: true });
  }
  log.info(`removed ${staleNames.size} built-in sub-agents that are no longer in the catalogue`);
  return [...staleNames];
}

/** Create the store directory and registry on boot, reconciling folders on disk and seeding built-ins. */
export async function ensureSubAgentStore(): Promise<SubAgentView[]> {
  return lock.run(async () => {
    await ensureStoreUnlocked();
    const registry = await readRegistry();
    const known = new Set(registry.subAgents.map((entry) => entry.name));
    const entries = await readdir(storeDir(), { withFileTypes: true }).catch(() => []);
    let changed = false;
    for (const entry of entries) {
      if (!entry.isDirectory() || !NAME_PATTERN.test(entry.name) || known.has(entry.name)) continue;
      const file = promptFile(entry.name);
      if (!(await stat(file).catch(() => null))) continue;
      registry.subAgents.push({
        name: entry.name,
        description: "",
        tools: [],
        systemPromptPath: file,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      known.add(entry.name);
      changed = true;
    }
    // Seed once per catalogue version: afterwards a built-in the user deletes stays deleted.
    if (registry.builtinCatalogVersion !== BUILTIN_SUB_AGENT_CATALOG_VERSION) {
      const removed = await pruneStaleBuiltinsUnlocked(registry);
      const refreshed = await refreshBuiltinPromptsUnlocked(registry);
      const aligned = await alignBuiltinToolsUnlocked(registry);
      const created = await writeBuiltinsUnlocked(registry);
      registry.builtinSeededAt = registry.builtinSeededAt ?? Date.now();
      registry.builtinCatalogVersion = BUILTIN_SUB_AGENT_CATALOG_VERSION;
      changed = true;
      log.info(
        `seeded ${created.length} built-in sub-agents (catalogue v${BUILTIN_SUB_AGENT_CATALOG_VERSION})` +
          `${refreshed ? `, refreshed ${refreshed} prompts` : ""}` +
          `${aligned ? `, refreshed the tool set of ${aligned}` : ""}` +
          `${removed.length ? `, removed ${removed.length} stale` : ""}`,
      );
    }
    if (changed) await writeRegistry(registry);
    return registry.subAgents.sort((a, b) => a.name.localeCompare(b.name)).map(toView);
  });
}

/** Recreate the built-in sub-agents the user deleted, leaving every existing agent untouched. */
export async function restoreBuiltinSubAgents(): Promise<{
  restored: string[];
  removed: string[];
  subAgents: SubAgentView[];
}> {
  return lock.run(async () => {
    await ensureStoreUnlocked();
    const registry = await readRegistry();
    const removed = await pruneStaleBuiltinsUnlocked(registry);
    const refreshed = await refreshBuiltinPromptsUnlocked(registry);
    const aligned = await alignBuiltinToolsUnlocked(registry);
    const restored = await writeBuiltinsUnlocked(registry);
    registry.builtinSeededAt = registry.builtinSeededAt ?? Date.now();
    registry.builtinCatalogVersion = BUILTIN_SUB_AGENT_CATALOG_VERSION;
    await writeRegistry(registry);
    if (restored.length) log.info(`restored ${restored.length} built-in sub-agents`);
    if (refreshed) log.info(`refreshed ${refreshed} built-in sub-agent prompts`);
    if (aligned) log.info(`refreshed the tool set of ${aligned} built-in sub-agents`);
    return {
      restored,
      removed,
      subAgents: registry.subAgents.sort((a, b) => a.name.localeCompare(b.name)).map(toView),
    };
  });
}

/** Built-in sub-agents that are not in the store right now. */
export function missingBuiltinSubAgents(agents: SubAgentView[]): string[] {
  const present = new Set(agents.map((agent) => agent.name));
  return BUILTIN_SUB_AGENTS.map((agent) => agent.name).filter((name) => !present.has(name));
}

export async function listSubAgents(): Promise<SubAgentView[]> {
  return lock.run(async () => {
    await ensureStoreUnlocked();
    const registry = await readRegistry();
    return registry.subAgents.sort((a, b) => a.name.localeCompare(b.name)).map(toView);
  });
}

export async function getSubAgent(name: string): Promise<SubAgentView> {
  const wanted = validateName(name);
  const agents = await listSubAgents();
  const found = agents.find((agent) => agent.name === wanted);
  if (!found) throw new Error(`Sub-agent “${wanted}” was not found. Use list_sub_agents to see available agents.`);
  return found;
}

export async function readSubAgentPrompt(name: string): Promise<string> {
  const agent = await getSubAgent(name);
  try {
    return await readFile(agent.systemPromptFile, "utf8");
  } catch {
    throw new Error(`Could not read the system prompt for “${agent.name}” at ${agent.systemPromptFile}.`);
  }
}

export async function createSubAgent(input: {
  name: string;
  description: string;
  systemPrompt: string;
  tools?: string[];
}): Promise<SubAgentView> {
  return lock.run(async () => {
    const name = validateName(input.name);
    const description = validateDescription(input.description);
    const systemPrompt = validatePrompt(input.systemPrompt);
    const tools = sanitizeTools(input.tools);
    await ensureStoreUnlocked();
    const registry = await readRegistry();
    if (registry.subAgents.some((entry) => entry.name === name)) {
      throw new Error(`A sub-agent named “${name}” already exists. Choose another name or edit it on the Sub-agents page.`);
    }
    const directory = agentDir(name);
    await mkdir(directory, { recursive: true });
    const file = promptFile(name);
    await writeFile(file, systemPrompt.endsWith("\n") ? systemPrompt : `${systemPrompt}\n`, "utf8");
    const now = Date.now();
    const record: SubAgentRecord = {
      name,
      description,
      tools,
      systemPromptPath: file,
      createdAt: now,
      updatedAt: now,
    };
    registry.subAgents.push(record);
    await writeRegistry(registry);
    log.info(`created sub-agent ${name} (${tools.length} tools)`);
    return toView(record);
  });
}

export async function updateSubAgent(
  name: string,
  patch: { description?: string; systemPrompt?: string; tools?: string[]; newName?: string },
): Promise<SubAgentView> {
  return lock.run(async () => {
    const current = validateName(name);
    await ensureStoreUnlocked();
    const registry = await readRegistry();
    const index = registry.subAgents.findIndex((entry) => entry.name === current);
    if (index === -1) throw new Error(`Sub-agent “${current}” was not found.`);
    const existing = registry.subAgents[index];
    const nextName = patch.newName ? validateName(patch.newName) : current;
    if (nextName !== current && registry.subAgents.some((entry) => entry.name === nextName)) {
      throw new Error(`A sub-agent named “${nextName}” already exists.`);
    }
    const description = patch.description === undefined ? existing.description : validateDescription(patch.description);
    const tools = patch.tools === undefined ? existing.tools : sanitizeTools(patch.tools);
    const systemPrompt = patch.systemPrompt === undefined ? null : validatePrompt(patch.systemPrompt);

    let directory = agentDir(current);
    if (nextName !== current) {
      const target = agentDir(nextName);
      if (await isDirectory(target)) throw new Error(`Folder for “${nextName}” already exists.`);
      await rename(directory, target);
      directory = target;
    }

    const file = join(directory, PROMPT_FILE);
    if (systemPrompt !== null) {
      await writeFile(file, systemPrompt.endsWith("\n") ? systemPrompt : `${systemPrompt}\n`, "utf8");
    } else if (!(await stat(file).catch(() => null))) {
      await writeFile(file, `${existing.description}\n`, "utf8");
    }

    const record: SubAgentRecord = {
      ...existing,
      name: nextName,
      description,
      tools,
      systemPromptPath: file,
      updatedAt: Date.now(),
    };
    registry.subAgents[index] = record;
    await writeRegistry(registry);
    return toView(record);
  });
}

export async function deleteSubAgent(name: string): Promise<void> {
  return lock.run(async () => {
    const wanted = validateName(name);
    await ensureStoreUnlocked();
    const registry = await readRegistry();
    const index = registry.subAgents.findIndex((entry) => entry.name === wanted);
    if (index === -1) throw new Error(`Sub-agent “${wanted}” was not found.`);
    registry.subAgents.splice(index, 1);
    await writeRegistry(registry);
    const directory = agentDir(wanted);
    if (isInside(storeDir(), directory)) await rm(directory, { recursive: true, force: true });
  });
}

export function subAgentOutputPath(name: string, runId: string): string {
  return join(datadir.subAgentsOutput, validateName(name), `${runId}.md`);
}

export async function writeSubAgentOutput(input: {
  name: string;
  runId: string;
  task: string;
  output: string;
  error?: string | null;
}): Promise<string> {
  const file = subAgentOutputPath(input.name, input.runId);
  await mkdir(dirname(file), { recursive: true });
  const body = [
    `# Sub-agent: ${input.name}`,
    "",
    `- Run: ${input.runId}`,
    `- Finished: ${new Date().toISOString()}`,
    `- Status: ${input.error ? "error" : "done"}`,
    "",
    "## Task",
    "",
    input.task,
    "",
    "## Output",
    "",
    input.error ? `Error: ${input.error}` : input.output,
    "",
  ].join("\n");
  await writeFile(file, body, "utf8");
  return file;
}

export function subAgentsDir(): string {
  return storeDir();
}

export function subAgentsRegistryFile(): string {
  return registryFile();
}
