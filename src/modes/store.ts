import { mkdir, stat } from "node:fs/promises";
import { datadir } from "../datadir/index.ts";
import { TASK_MODES, type TaskMode } from "../agents/taskModes.ts";
import { getCustomAgent, listCustomAgents } from "../customagents/store.ts";
import { getProviderDef } from "../providers/registry.ts";
import { getModels, resolveProvider } from "../providers/service.ts";
import { Mutex } from "../util/async.ts";
import { newId } from "../util/ids.ts";
import { createLogger } from "../util/logger.ts";
import { readJson, writeJson } from "../util/store.ts";
import { safeIconColor, safeModeIcon, validateIconColor, validateModeIcon } from "./icon.ts";
import type { ModeRecord, ModeView } from "./types.ts";

const log = createLogger("modes");
const REGISTRY_VERSION = 1;
const MAX_NAME = 60;
const MAX_DESCRIPTION = 300;
const MAX_INSTRUCTIONS = 20_000;
const MAX_REASONING_EFFORT_CHARS = 64;

interface ModeRegistry {
  version: number;
  updatedAt: number;
  modes: ModeRecord[];
}

const lock = new Mutex();

function storeDir(): string {
  return datadir.modes;
}

function registryFile(): string {
  return datadir.modesFile;
}

function validateName(raw: unknown): string {
  const name = String(raw ?? "").trim();
  if (!name) throw new Error("Mode name is required.");
  if (name.length > MAX_NAME) throw new Error(`Mode name must be ${MAX_NAME} characters or fewer.`);
  return name;
}

function validateDescription(raw: unknown): string {
  const description = String(raw ?? "").trim();
  if (description.length > MAX_DESCRIPTION) {
    throw new Error(`Mode description must be ${MAX_DESCRIPTION} characters or fewer.`);
  }
  return description;
}

function validateInstructions(raw: unknown): string {
  const instructions = String(raw ?? "").trim();
  if (!instructions) throw new Error("Mode instructions are required.");
  if (instructions.length > MAX_INSTRUCTIONS) {
    throw new Error(`Mode instructions must be ${MAX_INSTRUCTIONS.toLocaleString()} characters or fewer.`);
  }
  return instructions;
}

/** null / "" clears the override so the mode follows Settings → Preferences. */
function validateTemperature(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const value = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isFinite(value) || value < 0 || value > 2) {
    throw new Error("Temperature must be a number between 0 and 2, or empty to follow Settings.");
  }
  return Math.round(value * 100) / 100;
}

/** Any single provider-specific token is accepted; empty means "follow Settings". */
function validateReasoningEffort(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") throw new Error("Reasoning effort must be a string.");
  const effort = raw.trim();
  if (!effort || effort === "default") return null;
  if (effort.length > MAX_REASONING_EFFORT_CHARS) {
    throw new Error(`A reasoning effort must be ${MAX_REASONING_EFFORT_CHARS} characters or fewer.`);
  }
  if (/\s/.test(effort)) throw new Error("A reasoning effort must be a single word without spaces.");
  return effort;
}

/** A provider+model pair is stored whole or not at all, and must still be usable. */
async function validateModelSettings(
  providerIdRaw: unknown,
  modelIdRaw: unknown,
): Promise<{ providerId: string | null; modelId: string | null }> {
  const providerId = typeof providerIdRaw === "string" ? providerIdRaw.trim() : "";
  const modelId = typeof modelIdRaw === "string" ? modelIdRaw.trim() : "";
  if (!providerId && !modelId) return { providerId: null, modelId: null };
  if (!providerId || !modelId) {
    throw new Error("Choose both a provider and a model, or leave both on the chat's own model.");
  }
  const provider = await resolveProvider(providerId).catch(() => null);
  if (!provider) {
    throw new Error(`Provider “${providerId}” was not found. Pick one of the connected providers.`);
  }
  if (getProviderDef(providerId)?.requiresKey && !provider.apiKey) {
    throw new Error(`Connect ${provider.name} first: add its API key in Settings → Models.`);
  }
  const models = await getModels(providerId).catch(() => []);
  const model = models.find((entry) => entry.id === modelId);
  if (!model) {
    throw new Error(`Model “${modelId}” was not found for ${provider.name}. Fetch its models in Settings → Models.`);
  }
  const missing = [
    model.contextWindow == null ? "context limit" : null,
    model.maxOutput == null ? "output limit" : null,
    model.vision == null ? "vision support" : null,
  ].filter(Boolean);
  if (missing.length) {
    throw new Error(
      `Model “${modelId}” is missing required metadata (${missing.join(", ")}). Fill it in under Settings → Models.`,
    );
  }
  return { providerId, modelId };
}

function validateModeTaskMode(raw: unknown): TaskMode | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw !== "string") throw new Error("Task mode must be one of default, plan, ask or swarm.");
  const mode = raw.trim().toLowerCase() as TaskMode;
  if (!TASK_MODES.some((entry) => entry.id === mode)) {
    throw new Error("Task mode must be one of default, plan, ask or swarm.");
  }
  return mode;
}

function storedModelPair(raw: Partial<ModeRecord>): { providerId: string | null; modelId: string | null } {
  const providerId = typeof raw.providerId === "string" && raw.providerId.trim() ? raw.providerId.trim() : null;
  const modelId = typeof raw.modelId === "string" && raw.modelId.trim() ? raw.modelId.trim() : null;
  return providerId && modelId ? { providerId, modelId } : { providerId: null, modelId: null };
}

function storedTaskMode(raw: unknown): TaskMode | null {
  if (typeof raw !== "string") return null;
  const mode = raw.trim().toLowerCase() as TaskMode;
  return TASK_MODES.some((entry) => entry.id === mode) ? mode : null;
}

function storedTemperature(raw: unknown): number | null {
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 0 && raw <= 2 ? raw : null;
}

function storedReasoningEffort(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const effort = raw.trim();
  return effort && effort !== "default" && effort.length <= MAX_REASONING_EFFORT_CHARS ? effort : null;
}

async function validateAgent(raw: unknown): Promise<string> {
  const agent = String(raw ?? "").trim();
  if (!agent) throw new Error("Choose the custom agent this mode should use.");
  await getCustomAgent(agent);
  return agent;
}

function normalizeRecord(value: unknown): ModeRecord | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<ModeRecord>;
  const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : newId("mode");
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  const instructions = typeof raw.instructions === "string" ? raw.instructions.trim() : "";
  const agent = typeof raw.agent === "string" ? raw.agent.trim() : "";
  if (!name || !instructions || !agent) return null;
  const now = Date.now();
  return {
    id,
    name: name.slice(0, MAX_NAME),
    description: typeof raw.description === "string" ? raw.description.trim().slice(0, MAX_DESCRIPTION) : "",
    instructions: instructions.slice(0, MAX_INSTRUCTIONS),
    agent,
    icon: safeModeIcon(raw.icon),
    iconColor: safeIconColor(raw.iconColor),
    temperature: storedTemperature(raw.temperature),
    reasoningEffort: storedReasoningEffort(raw.reasoningEffort),
    ...storedModelPair(raw),
    taskMode: storedTaskMode(raw.taskMode),
    pinned: raw.pinned === true,
    createdAt: typeof raw.createdAt === "number" ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : now,
  };
}

async function readRegistry(): Promise<ModeRegistry> {
  const parsed = await readJson<ModeRegistry>(registryFile());
  if (!parsed || !Array.isArray(parsed.modes)) {
    return { version: REGISTRY_VERSION, updatedAt: Date.now(), modes: [] };
  }
  const modes: ModeRecord[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  let pinnedSeen = false;
  for (const entry of parsed.modes) {
    const record = normalizeRecord(entry);
    if (!record) continue;
    const nameKey = record.name.toLowerCase();
    if (ids.has(record.id) || names.has(nameKey)) continue;
    if (record.pinned && pinnedSeen) record.pinned = false;
    if (record.pinned) pinnedSeen = true;
    ids.add(record.id);
    names.add(nameKey);
    modes.push(record);
  }
  return {
    version: parsed.version ?? REGISTRY_VERSION,
    updatedAt: parsed.updatedAt ?? Date.now(),
    modes,
  };
}

async function writeRegistry(registry: ModeRegistry): Promise<void> {
  await mkdir(storeDir(), { recursive: true });
  registry.version = REGISTRY_VERSION;
  registry.updatedAt = Date.now();
  await writeJson(registryFile(), registry);
}

async function ensureStoreUnlocked(): Promise<void> {
  await mkdir(storeDir(), { recursive: true });
  if (!(await stat(registryFile()).catch(() => null))) {
    await writeRegistry({ version: REGISTRY_VERSION, updatedAt: Date.now(), modes: [] });
  }
}

function sortModes(modes: ModeRecord[]): ModeRecord[] {
  return modes.toSorted((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return a.createdAt - b.createdAt;
  });
}

async function toViews(modes: ModeRecord[]): Promise<ModeView[]> {
  const agents = new Set((await listCustomAgents()).map((agent) => agent.name));
  const modelCache = new Map<string, Set<string>>();
  const views: ModeView[] = [];
  for (const mode of sortModes(modes)) {
    let modelAvailable = true;
    if (mode.providerId && mode.modelId) {
      let ids = modelCache.get(mode.providerId);
      if (!ids) {
        ids = new Set((await getModels(mode.providerId).catch(() => [])).map((model) => model.id));
        modelCache.set(mode.providerId, ids);
      }
      modelAvailable = ids.has(mode.modelId);
    }
    views.push({ ...mode, agentAvailable: agents.has(mode.agent), modelAvailable });
  }
  return views;
}

export function modesDir(): string {
  return storeDir();
}

export function modesRegistryFile(): string {
  return registryFile();
}

/** Create the modes folder and registry on boot. */
export async function ensureModeStore(): Promise<ModeView[]> {
  return lock.run(async () => {
    await ensureStoreUnlocked();
    const registry = await readRegistry();
    return toViews(registry.modes);
  });
}

export async function listModes(): Promise<ModeView[]> {
  return lock.run(async () => {
    await ensureStoreUnlocked();
    const registry = await readRegistry();
    return toViews(registry.modes);
  });
}

export async function getMode(id: string): Promise<ModeView | null> {
  const wanted = String(id ?? "").trim();
  if (!wanted) return null;
  const modes = await listModes();
  return modes.find((mode) => mode.id === wanted) ?? null;
}

export async function createMode(input: {
  name: string;
  description?: string;
  instructions: string;
  agent: string;
  icon?: string;
  iconColor?: string;
  temperature?: number | string | null;
  reasoningEffort?: string | null;
  providerId?: string | null;
  modelId?: string | null;
  taskMode?: TaskMode | null;
  pinned?: boolean;
}): Promise<ModeView> {
  return lock.run(async () => {
    const name = validateName(input.name);
    const description = validateDescription(input.description);
    const instructions = validateInstructions(input.instructions);
    const agent = await validateAgent(input.agent);
    const icon = validateModeIcon(input.icon);
    const iconColor = validateIconColor(input.iconColor);
    const temperature = validateTemperature(input.temperature);
    const reasoningEffort = validateReasoningEffort(input.reasoningEffort);
    const { providerId, modelId } = await validateModelSettings(input.providerId, input.modelId);
    const taskMode = validateModeTaskMode(input.taskMode);
    await ensureStoreUnlocked();
    const registry = await readRegistry();
    if (registry.modes.some((mode) => mode.name.toLowerCase() === name.toLowerCase())) {
      throw new Error(`A mode named “${name}” already exists. Choose another name or edit it.`);
    }
    const now = Date.now();
    const record: ModeRecord = {
      id: newId("mode"),
      name,
      description,
      instructions,
      agent,
      icon,
      iconColor,
      temperature,
      reasoningEffort,
      providerId,
      modelId,
      taskMode,
      pinned: input.pinned === true,
      createdAt: now,
      updatedAt: now,
    };
    if (record.pinned) for (const mode of registry.modes) mode.pinned = false;
    registry.modes.push(record);
    await writeRegistry(registry);
    log.info(`created mode ${name} for agent ${agent}`);
    return (await toViews(registry.modes)).find((mode) => mode.id === record.id)!;
  });
}

export async function updateMode(
  id: string,
  patch: {
    name?: string;
    description?: string;
    instructions?: string;
    agent?: string;
    icon?: string;
    iconColor?: string;
    temperature?: number | string | null;
    reasoningEffort?: string | null;
    providerId?: string | null;
    modelId?: string | null;
    taskMode?: TaskMode | null;
    pinned?: boolean;
  },
): Promise<ModeView> {
  return lock.run(async () => {
    await ensureStoreUnlocked();
    const registry = await readRegistry();
    const index = registry.modes.findIndex((mode) => mode.id === id);
    if (index === -1) throw new Error("Mode not found.");
    const existing = registry.modes[index];
    const name = patch.name === undefined ? existing.name : validateName(patch.name);
    if (
      name.toLowerCase() !== existing.name.toLowerCase() &&
      registry.modes.some((mode) => mode.id !== id && mode.name.toLowerCase() === name.toLowerCase())
    ) {
      throw new Error(`A mode named “${name}” already exists.`);
    }
    const description =
      patch.description === undefined ? existing.description : validateDescription(patch.description);
    const instructions =
      patch.instructions === undefined ? existing.instructions : validateInstructions(patch.instructions);
    const agent = patch.agent === undefined ? existing.agent : await validateAgent(patch.agent);
    const icon = patch.icon === undefined ? existing.icon : validateModeIcon(patch.icon);
    const iconColor = patch.iconColor === undefined ? existing.iconColor : validateIconColor(patch.iconColor);
    const temperature =
      patch.temperature === undefined ? existing.temperature : validateTemperature(patch.temperature);
    const reasoningEffort =
      patch.reasoningEffort === undefined
        ? existing.reasoningEffort
        : validateReasoningEffort(patch.reasoningEffort);
    const model =
      patch.providerId === undefined && patch.modelId === undefined
        ? { providerId: existing.providerId, modelId: existing.modelId }
        : await validateModelSettings(patch.providerId, patch.modelId);
    const taskMode = patch.taskMode === undefined ? existing.taskMode : validateModeTaskMode(patch.taskMode);
    const pinned = patch.pinned === undefined ? existing.pinned : patch.pinned;
    if (pinned) for (const mode of registry.modes) if (mode.id !== id) mode.pinned = false;
    registry.modes[index] = {
      ...existing,
      name,
      description,
      instructions,
      agent,
      icon,
      iconColor,
      temperature,
      reasoningEffort,
      providerId: model.providerId,
      modelId: model.modelId,
      taskMode,
      pinned,
      updatedAt: Date.now(),
    };
    await writeRegistry(registry);
    return (await toViews(registry.modes)).find((mode) => mode.id === id)!;
  });
}

export async function deleteMode(id: string): Promise<void> {
  return lock.run(async () => {
    await ensureStoreUnlocked();
    const registry = await readRegistry();
    const next = registry.modes.filter((mode) => mode.id !== id);
    if (next.length === registry.modes.length) throw new Error("Mode not found.");
    registry.modes = next;
    await writeRegistry(registry);
  });
}
