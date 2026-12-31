import { mkdir, readFile, stat } from "node:fs/promises";
import { datadir } from "../datadir/index.ts";
import { TASK_MODES, type TaskMode } from "../agents/taskModes.ts";
import { getCustomAgent, listCustomAgents } from "../customagents/store.ts";
import { getProviderDef } from "../providers/registry.ts";
import { getModels, resolveProvider } from "../providers/service.ts";
import { getPermissionMode, listPermissionModes } from "../permissions/store.ts";
import { Mutex } from "../util/async.ts";
import { newId } from "../util/ids.ts";
import { createLogger } from "../util/logger.ts";
import { readJson, writeJson } from "../util/store.ts";
import { BUILTIN_MODES, BUILTIN_MODES_CATALOG_VERSION, type BuiltinMode } from "./builtins.ts";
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
  builtinSeededAt?: number;
  builtinCatalogVersion?: number;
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

/** A pinned permission mode must exist; empty means "keep the chat's own permission mode". */
async function validatePermissionModeId(raw: unknown): Promise<string | null> {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw !== "string") throw new Error("Permission mode must be a stored permission mode id.");
  const id = raw.trim();
  const mode = await getPermissionMode(id);
  if (!mode) {
    throw new Error(`Permission mode “${id}” was not found. Create it in Settings → Permissions first.`);
  }
  return mode.id;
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

/** Stored as-is: the permission mode may have been deleted, and `toViews` reports that. */
function storedPermissionModeId(raw: unknown): string | null {
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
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
    permissionModeId: storedPermissionModeId(raw.permissionModeId),
    pinned: raw.pinned === true,
    ...(raw.builtin === true ? { builtin: true } : {}),
    ...(typeof raw.builtinInstructionsRevision === "number"
      ? { builtinInstructionsRevision: raw.builtinInstructionsRevision }
      : {}),
    ...(typeof raw.builtinSyncedAt === "number" ? { builtinSyncedAt: raw.builtinSyncedAt } : {}),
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
    builtinSeededAt: typeof parsed.builtinSeededAt === "number" ? parsed.builtinSeededAt : undefined,
    builtinCatalogVersion:
      typeof parsed.builtinCatalogVersion === "number" ? parsed.builtinCatalogVersion : undefined,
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

/** A catalogue entry as an ordinary record. The agent is not validated: a built-in must survive its
 *  agent being deleted so the UI can explain what is missing (see `toViews`). */
function builtinRecord(builtin: BuiltinMode, now: number): ModeRecord {
  return {
    id: newId("mode"),
    name: builtin.name,
    description: builtin.description,
    instructions: builtin.instructions,
    agent: builtin.agent,
    icon: safeModeIcon(builtin.icon),
    iconColor: safeIconColor(builtin.iconColor),
    temperature: null,
    reasoningEffort: null,
    providerId: null,
    modelId: null,
    taskMode: null,
    permissionModeId: null,
    pinned: false,
    builtin: true,
    builtinInstructionsRevision: BUILTIN_MODES_CATALOG_VERSION,
    builtinSyncedAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

/** Drop built-in modes that left the catalogue. User-created modes are never touched. */
function pruneStaleBuiltinModesUnlocked(registry: ModeRegistry): number {
  const catalog = new Set(BUILTIN_MODES.map((mode) => mode.name.toLowerCase()));
  const stale = registry.modes.filter((mode) => mode.builtin && !catalog.has(mode.name.toLowerCase()));
  if (!stale.length) return 0;
  const ids = new Set(stale.map((mode) => mode.id));
  registry.modes = registry.modes.filter((mode) => !ids.has(mode.id));
  return ids.size;
}

/**
 * Refresh the catalogue text (instructions + description) of built-in modes the user never edited, so an
 * improved contract reaches an existing install without overwriting an edit. `updatedAt` is the user-edit
 * signal everywhere else in the store, so the seeder records its own writes in `builtinSyncedAt` and only
 * rewrites a record whose `updatedAt` has not moved past it — a record the user touched, even by one
 * character, keeps its text for good.
 */
function alignBuiltinInstructionsUnlocked(registry: ModeRegistry): number {
  const catalogue = new Map(BUILTIN_MODES.map((mode) => [mode.name.toLowerCase(), mode]));
  const now = Date.now();
  let changed = 0;
  for (const mode of registry.modes) {
    if (!mode.builtin) continue;
    const builtin = catalogue.get(mode.name.toLowerCase());
    if (!builtin) continue;
    if (mode.builtinInstructionsRevision === BUILTIN_MODES_CATALOG_VERSION) continue;
    // Legacy records predate `builtinSyncedAt`, so fall back to the untouched check the colour pass uses:
    // an untouched record has `updatedAt === createdAt`, and any later timestamp means a user edit.
    const syncedAt =
      mode.builtinSyncedAt ?? (mode.updatedAt === mode.createdAt ? mode.updatedAt : Number.POSITIVE_INFINITY);
    if (mode.updatedAt > syncedAt) continue;
    if (mode.instructions === builtin.instructions && mode.description === builtin.description) {
      mode.builtinInstructionsRevision = BUILTIN_MODES_CATALOG_VERSION;
      mode.builtinSyncedAt = now;
      continue;
    }
    mode.description = builtin.description;
    mode.instructions = builtin.instructions;
    mode.builtinInstructionsRevision = BUILTIN_MODES_CATALOG_VERSION;
    // Deliberately not `updatedAt`: the record is still "never touched by the user", which is what the
    // colour pass and the settings badge rely on.
    mode.builtinSyncedAt = now;
    changed++;
  }
  return changed;
}

/**
 * Fill the catalogue colour into built-in modes the user never edited (`updatedAt === createdAt`), so an
 * upgrade paints the existing records without overwriting a colour a user picked or cleared.
 */
function alignBuiltinColorsUnlocked(registry: ModeRegistry): number {
  const catalogue = new Map(BUILTIN_MODES.map((mode) => [mode.name.toLowerCase(), mode]));
  let changed = 0;
  for (const mode of registry.modes) {
    if (!mode.builtin || mode.iconColor) continue;
    if (mode.updatedAt !== mode.createdAt) continue;
    const builtin = catalogue.get(mode.name.toLowerCase());
    const color = safeIconColor(builtin?.iconColor);
    if (!color) continue;
    mode.iconColor = color;
    mode.updatedAt = Date.now();
    changed++;
  }
  return changed;
}

/** Add every catalogue mode that is missing. A name that already exists — built-in or user-created —
 *  is never replaced, so an edit survives and a user mode can never be duplicated by seeding. */
function seedBuiltinModesUnlocked(registry: ModeRegistry): string[] {
  const known = new Set(registry.modes.map((mode) => mode.name.toLowerCase()));
  const created: string[] = [];
  const now = Date.now();
  for (const builtin of BUILTIN_MODES) {
    if (known.has(builtin.name.toLowerCase())) continue;
    registry.modes.push(builtinRecord(builtin, now));
    known.add(builtin.name.toLowerCase());
    created.push(builtin.name);
  }
  return created;
}

function sortModes(modes: ModeRecord[]): ModeRecord[] {
  return modes.toSorted((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return a.createdAt - b.createdAt;
  });
}

/** How a mode's materials currently stand: the custom agent record and its system-prompt file. */
interface ModeMaterials {
  agentAvailable: boolean;
  promptAvailable: boolean;
  missing: string[];
}

async function readMaterials(
  mode: ModeRecord,
  agents: Map<string, { name: string; systemPromptFile: string }>,
): Promise<ModeMaterials> {
  const agent = agents.get(mode.agent);
  if (!agent) {
    return {
      agentAvailable: false,
      promptAvailable: false,
      missing: [`custom agent “${mode.agent}” no longer exists`],
    };
  }
  const prompt = await readFile(agent.systemPromptFile, "utf8").catch(() => null);
  if (prompt === null) {
    return {
      agentAvailable: true,
      promptAvailable: false,
      missing: [`system prompt of “${agent.name}” is missing (${agent.systemPromptFile})`],
    };
  }
  if (!prompt.trim()) {
    return {
      agentAvailable: true,
      promptAvailable: false,
      missing: [`system prompt of “${agent.name}” is empty`],
    };
  }
  return { agentAvailable: true, promptAvailable: true, missing: [] };
}

/**
 * Mode views with live material checks. Availability is global: it is computed for built-in and
 * user-created modes alike, so a mode whose agent or prompt disappeared is hidden everywhere and
 * flagged in Settings instead of silently activating nothing.
 */
async function toViews(modes: ModeRecord[]): Promise<ModeView[]> {
  const agents = new Map((await listCustomAgents()).map((agent) => [agent.name, agent]));
  const permissionIds = new Set((await listPermissionModes()).map((mode) => mode.id));
  const materialCache = new Map<string, ModeMaterials>();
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
    let materials = materialCache.get(mode.agent);
    if (!materials) {
      materials = await readMaterials(mode, agents);
      materialCache.set(mode.agent, materials);
    }
    views.push({
      ...mode,
      builtin: mode.builtin === true,
      agentAvailable: materials.agentAvailable,
      promptAvailable: materials.promptAvailable,
      modelAvailable,
      permissionModeAvailable: !mode.permissionModeId || permissionIds.has(mode.permissionModeId),
      available: materials.agentAvailable && materials.promptAvailable,
      missingMaterials: materials.missing,
    });
  }
  return views;
}

export function modesDir(): string {
  return storeDir();
}

export function modesRegistryFile(): string {
  return registryFile();
}

/** Create the modes folder and registry on boot, then seed the built-in catalogue once per version. */
export async function ensureModeStore(): Promise<ModeView[]> {
  return lock.run(async () => {
    await ensureStoreUnlocked();
    const registry = await readRegistry();
    if (registry.builtinCatalogVersion !== BUILTIN_MODES_CATALOG_VERSION) {
      const removed = pruneStaleBuiltinModesUnlocked(registry);
      const created = seedBuiltinModesUnlocked(registry);
      // Text before colour: the colour pass bumps `updatedAt` on a record it paints, which would look
      // like a user edit to the instruction pass.
      const rewritten = alignBuiltinInstructionsUnlocked(registry);
      const recolored = alignBuiltinColorsUnlocked(registry);
      registry.builtinSeededAt ??= Date.now();
      registry.builtinCatalogVersion = BUILTIN_MODES_CATALOG_VERSION;
      await writeRegistry(registry);
      log.info(
        `seeded ${created.length} built-in modes (catalogue v${BUILTIN_MODES_CATALOG_VERSION})` +
          `${removed ? `, removed ${removed} stale` : ""}` +
          `${rewritten ? `, refreshed ${rewritten} instructions` : ""}` +
          `${recolored ? `, coloured ${recolored}` : ""}`,
      );
    }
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
  permissionModeId?: string | null;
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
    const permissionModeId = await validatePermissionModeId(input.permissionModeId);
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
      permissionModeId,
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
    permissionModeId?: string | null;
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
    const permissionModeId =
      patch.permissionModeId === undefined
        ? existing.permissionModeId
        : await validatePermissionModeId(patch.permissionModeId);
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
      permissionModeId,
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
