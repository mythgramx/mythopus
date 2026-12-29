import { datadir } from "../datadir/index.ts";
import { newStoreId, readJson, writeJson } from "../util/store.ts";
import type { PermissionModeRecord, PermissionModeView, PermissionStore } from "./types.ts";
import { getTool } from "../tools/index.ts";

/**
 * Permission modes live in `.mythopus/permissions/permissions.json`, next to the other registries.
 * Two built-ins ship with the app and cannot be edited or deleted: `ask` (the default) gates the
 * shell and the file tools that read or write the disk, and `full` gates nothing.
 */

const STORE_VERSION = 1;
const BUILTIN_VERSION = 1;
const NAME_PATTERN = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;
const MAX_NAME = 60;
const MAX_DESCRIPTION = 300;

export const PERMISSION_GATED_TOOLS = [
  "shall_tool",
  "file_read",
  "file_write",
  "str_replace",
  "apply_patch",
] as const;

export const BUILTIN_PERMISSION_MODES: PermissionModeRecord[] = [
  {
    id: "ask",
    name: "Ask before running",
    description: "Shell commands and the file tools that read or write the disk wait for your approval.",
    tools: [...PERMISSION_GATED_TOOLS],
    builtin: true,
    createdAt: 0,
    updatedAt: 0,
  },
  {
    id: "full",
    name: "Full access",
    description: "The agent runs every tool without asking.",
    tools: [],
    builtin: true,
    createdAt: 0,
    updatedAt: 0,
  },
];

export const DEFAULT_PERMISSION_MODE_ID = "ask";

let cache: PermissionStore | null = null;
let writing: Promise<void> = Promise.resolve();

function emptyStore(): PermissionStore {
  const now = Date.now();
  return {
    version: STORE_VERSION,
    updatedAt: now,
    builtinCatalogVersion: BUILTIN_VERSION,
    modes: BUILTIN_PERMISSION_MODES.map((mode) => ({ ...mode, tools: [...mode.tools], createdAt: now, updatedAt: now })),
    grants: [],
  };
}

function normalizeTools(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const names = input.filter((value): value is string => typeof value === "string" && Boolean(value.trim()));
  const unique = [...new Set(names.map((name) => name.trim()))];
  return unique.filter((name) => Boolean(getTool(name))).sort();
}

function seedBuiltins(store: PermissionStore): boolean {
  let changed = false;
  const now = Date.now();
  for (const builtin of BUILTIN_PERMISSION_MODES) {
    const existing = store.modes.find((mode) => mode.id === builtin.id);
    if (existing) {
      // Tools and copy of a built-in are owned by the app, not the user.
      if (existing.builtin !== true) {
        existing.builtin = true;
        changed = true;
      }
      if (JSON.stringify(existing.tools) !== JSON.stringify(builtin.tools)) {
        existing.tools = [...builtin.tools];
        changed = true;
      }
      if (existing.name !== builtin.name || existing.description !== builtin.description) {
        existing.name = builtin.name;
        existing.description = builtin.description;
        changed = true;
      }
    } else {
      store.modes.push({ ...builtin, tools: [...builtin.tools], createdAt: now, updatedAt: now });
      changed = true;
    }
  }
  if (store.builtinCatalogVersion !== BUILTIN_VERSION) {
    store.builtinCatalogVersion = BUILTIN_VERSION;
    changed = true;
  }
  return changed;
}

async function save(store: PermissionStore): Promise<void> {
  store.updatedAt = Date.now();
  cache = store;
  const snapshot = JSON.parse(JSON.stringify(store)) as PermissionStore;
  writing = writing.then(() => writeJson(datadir.permissionsFile, snapshot)).catch(() => {});
  await writing;
}

export async function ensurePermissionStore(): Promise<void> {
  if (cache) return;
  const stored = await readJson<PermissionStore>(datadir.permissionsFile);
  const store: PermissionStore = stored ?? emptyStore();
  store.modes = Array.isArray(store.modes) ? store.modes : [];
  store.grants = Array.isArray(store.grants) ? store.grants.filter((tool): tool is string => typeof tool === "string") : [];
  if (seedBuiltins(store)) await save(store);
  else cache = store;
}

async function load(): Promise<PermissionStore> {
  await ensurePermissionStore();
  return cache!;
}

export function invalidatePermissionCache(): void {
  cache = null;
}

function toView(mode: PermissionModeRecord): PermissionModeView {
  return { ...mode, tools: [...mode.tools], toolCount: mode.tools.length };
}

export async function listPermissionModes(): Promise<PermissionModeView[]> {
  const store = await load();
  const order = new Map(BUILTIN_PERMISSION_MODES.map((mode, index) => [mode.id, index]));
  return [...store.modes]
    .sort((a, b) => {
      const ai = order.get(a.id) ?? 99;
      const bi = order.get(b.id) ?? 99;
      if (ai !== bi) return ai - bi;
      return a.createdAt - b.createdAt;
    })
    .map(toView);
}

export async function getPermissionMode(id: string | null | undefined): Promise<PermissionModeView | null> {
  if (!id) return null;
  const store = await load();
  const mode = store.modes.find((entry) => entry.id === id);
  return mode ? toView(mode) : null;
}

/** The mode a new chat starts with: the stored default, else the built-in `ask`. */
export async function resolvePermissionMode(id: string | null | undefined): Promise<PermissionModeView> {
  const mode = await getPermissionMode(id);
  if (mode) return mode;
  const fallback = await getPermissionMode(DEFAULT_PERMISSION_MODE_ID);
  return fallback ?? toView({ ...BUILTIN_PERMISSION_MODES[0], createdAt: 0, updatedAt: 0 });
}

function validateName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Permission mode name is required.");
  if (trimmed.length > MAX_NAME) throw new Error(`Permission mode name must be ${MAX_NAME} characters or fewer.`);
  if (!NAME_PATTERN.test(trimmed.toLowerCase().replace(/\s+/g, "-"))) {
    throw new Error("Permission mode name must use letters, numbers, spaces, dashes or underscores.");
  }
  return trimmed;
}

function validateDescription(description: string | undefined): string {
  const trimmed = (description ?? "").trim();
  if (trimmed.length > MAX_DESCRIPTION) {
    throw new Error(`Permission mode description must be ${MAX_DESCRIPTION} characters or fewer.`);
  }
  return trimmed;
}

export async function createPermissionMode(input: {
  name: string;
  description?: string;
  tools?: unknown;
}): Promise<PermissionModeView> {
  const store = await load();
  const name = validateName(input.name);
  const description = validateDescription(input.description);
  const duplicate = store.modes.some((mode) => mode.name.toLowerCase() === name.toLowerCase());
  if (duplicate) throw new Error(`A permission mode named “${name}” already exists.`);
  const now = Date.now();
  const record: PermissionModeRecord = {
    id: `pm_${newStoreId()}`,
    name,
    description,
    tools: normalizeTools(input.tools),
    createdAt: now,
    updatedAt: now,
  };
  store.modes.push(record);
  await save(store);
  return toView(record);
}

export async function updatePermissionMode(
  id: string,
  patch: { name?: string; description?: string; tools?: unknown },
): Promise<PermissionModeView> {
  const store = await load();
  const mode = store.modes.find((entry) => entry.id === id);
  if (!mode) throw new Error("Permission mode not found.");
  if (mode.builtin) throw new Error("Built-in permission modes cannot be edited. Create a custom mode instead.");
  if (patch.name !== undefined) {
    const name = validateName(patch.name);
    if (store.modes.some((entry) => entry.id !== id && entry.name.toLowerCase() === name.toLowerCase())) {
      throw new Error(`A permission mode named “${name}” already exists.`);
    }
    mode.name = name;
  }
  if (patch.description !== undefined) mode.description = validateDescription(patch.description);
  if (patch.tools !== undefined) mode.tools = normalizeTools(patch.tools);
  mode.updatedAt = Date.now();
  await save(store);
  return toView(mode);
}

export async function deletePermissionMode(id: string): Promise<void> {
  const store = await load();
  const mode = store.modes.find((entry) => entry.id === id);
  if (!mode) throw new Error("Permission mode not found.");
  if (mode.builtin) throw new Error("Built-in permission modes cannot be deleted.");
  store.modes = store.modes.filter((entry) => entry.id !== id);
  await save(store);
}

export async function listPermissionGrants(): Promise<string[]> {
  const store = await load();
  return [...store.grants].sort();
}

export async function hasPermissionGrant(tool: string): Promise<boolean> {
  const store = await load();
  return store.grants.includes(tool);
}

export async function addPermissionGrant(tool: string): Promise<void> {
  const store = await load();
  if (store.grants.includes(tool)) return;
  store.grants.push(tool);
  await save(store);
}

export async function removePermissionGrant(tool: string): Promise<void> {
  const store = await load();
  if (!store.grants.includes(tool)) return;
  store.grants = store.grants.filter((entry) => entry !== tool);
  await save(store);
}

export async function clearPermissionGrants(): Promise<void> {
  const store = await load();
  if (!store.grants.length) return;
  store.grants = [];
  await save(store);
}
