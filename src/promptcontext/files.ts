/**
 * Workspace file references for the `@` palette.
 *
 * Every regular file is listed (text or binary). A text file is inlined into the model input; a
 * binary file only contributes its path so the agent can open it with the right tool
 * (`read_image`, OCR, …) instead of receiving bytes it cannot read.
 */
import { readdir, stat } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import { isIgnoredDir } from "../util/fs.ts";
import { isInside } from "../util/store.ts";

export interface WorkspaceFileRef {
  name: string;
  path: string;
  /** Path relative to the workspace root, always with `/` separators. */
  relative: string;
  size: number;
}

const MAX_WALK_FILES = 8_000;
const DEFAULT_LIMIT = 60;
const MAX_LIMIT = 200;
const CACHE_TTL_MS = 4_000;

const fileCache = new Map<string, { at: number; files: WorkspaceFileRef[] }>();

function toPosix(path: string): string {
  return sep === "/" ? path : path.split(sep).join("/");
}

/** The workspace's files, cached briefly so typing in the `@` picker does not rewalk it. */
async function workspaceFiles(root: string): Promise<WorkspaceFileRef[]> {
  const cached = fileCache.get(root);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.files;
  const files: WorkspaceFileRef[] = [];
  const stack: string[] = [root];
  while (stack.length && files.length < MAX_WALK_FILES) {
    const dir = stack.pop()!;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    entries = entries.toSorted((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (isIgnoredDir(entry.name) || entry.name.startsWith(".")) continue;
        stack.push(full);
        continue;
      }
      if (!entry.isFile()) continue;
      const info = await stat(full).catch(() => null);
      if (!info) continue;
      files.push({
        name: entry.name,
        path: full,
        relative: toPosix(relative(root, full)),
        size: info.size,
      });
      if (files.length >= MAX_WALK_FILES) break;
    }
  }
  fileCache.set(root, { at: Date.now(), files });
  return files;
}

/** Rank a match: basename exact/prefix before path matches, so `@util` finds `util.ts` first. */
function score(file: WorkspaceFileRef, needle: string): number {
  const name = file.name.toLowerCase();
  const rel = file.relative.toLowerCase();
  if (name === needle) return 0;
  if (name.startsWith(needle)) return 1;
  if (name.includes(needle)) return 2;
  if (rel.startsWith(needle)) return 3;
  return 4;
}

/**
 * Search the workspace for text files matching a query. Returns an empty list when the
 * workspace is not an absolute, existing directory — the picker shows its own hint then.
 */
export async function searchWorkspaceFiles(
  workspace: string,
  query: string,
  limit = DEFAULT_LIMIT,
): Promise<WorkspaceFileRef[]> {
  const root = workspace.trim();
  if (!root || !isAbsolute(root)) return [];
  const info = await stat(root).catch(() => null);
  if (!info?.isDirectory()) return [];

  const needle = query.trim().toLowerCase().replace(/\\/g, "/");
  const files = await workspaceFiles(root);
  const matched: { file: WorkspaceFileRef; rank: number }[] = [];
  for (const file of files) {
    if (!needle) {
      matched.push({ file, rank: file.relative.split("/").length });
      continue;
    }
    if (!file.relative.toLowerCase().includes(needle)) continue;
    matched.push({ file, rank: score(file, needle) * 100 + file.relative.length });
  }

  const ordered = matched.toSorted((a, b) => a.rank - b.rank || a.file.relative.localeCompare(b.file.relative));
  const cap = Math.max(1, Math.min(limit, MAX_LIMIT));
  return ordered.slice(0, cap).map((entry) => entry.file);
}

/** True when a path may be referenced from this workspace (absolute and inside it). */
export function isWorkspaceFile(root: string, path: string): boolean {
  if (!root || !isAbsolute(root) || !isAbsolute(path)) return false;
  return isInside(root, path);
}
