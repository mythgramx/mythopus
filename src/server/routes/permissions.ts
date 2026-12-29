import { Router } from "express";
import { ALL_TOOLS } from "../../tools/index.ts";
import { repo } from "../../db/repo.ts";
import {
  createPermissionMode,
  deletePermissionMode,
  listPermissionGrants,
  getPermissionMode,
  listPermissionModes,
  resolvePermissionMode,
  updatePermissionMode,
  ensurePermissionStore,
} from "../../permissions/store.ts";
import { resetPermissionGrant } from "../../permissions/gate.ts";

export const permissionsRouter = Router();

const DEFAULT_KEY = "default_permission_mode";

permissionsRouter.get("/", async (_req, res, next) => {
  try {
    await ensurePermissionStore();
    const stored = await repo.getSetting(DEFAULT_KEY);
    const fallback = await resolvePermissionMode(stored);
    const modes = await listPermissionModes();
    res.json({
      modes,
      defaultId: modes.some((mode) => mode.id === fallback.id) ? fallback.id : modes[0]?.id ?? "ask",
      grants: await listPermissionGrants(),
      tools: ALL_TOOLS.map((tool) => ({
        name: tool.name,
        description: tool.description,
        readOnly: Boolean(tool.readOnly),
      })).toSorted((a, b) => a.name.localeCompare(b.name)),
    });
  } catch (err) {
    next(err);
  }
});

permissionsRouter.post("/", async (req, res, next) => {
  try {
    const { name, description, tools } = req.body ?? {};
    const mode = await createPermissionMode({ name: String(name ?? ""), description, tools });
    res.status(201).json({ mode, modes: await listPermissionModes() });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

permissionsRouter.patch("/:id", async (req, res, next) => {
  try {
    const { name, description, tools } = req.body ?? {};
    const mode = await updatePermissionMode(req.params.id, { name, description, tools });
    res.json({ mode, modes: await listPermissionModes() });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

permissionsRouter.delete("/:id", async (req, res, next) => {
  try {
    const mode = await getPermissionMode(req.params.id);
    await deletePermissionMode(req.params.id);
    // A deleted mode must not stay the stored default for the next chat.
    if (mode && (await repo.getSetting(DEFAULT_KEY)) === mode.id) {
      await repo.exec("DELETE FROM settings WHERE key = ?", [DEFAULT_KEY]);
    }
    res.json({ ok: true, modes: await listPermissionModes() });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

/** The mode a new chat starts with. */
permissionsRouter.post("/default", async (req, res, next) => {
  try {
    const modeId = String(req.body?.modeId ?? "");
    const mode = await resolvePermissionMode(modeId);
    await repo.setSetting(DEFAULT_KEY, mode.id);
    res.json({ defaultId: mode.id });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

/** Clear "approve for all sessions" grants, for one tool or every tool. */
permissionsRouter.post("/grants/reset", async (req, res, next) => {
  try {
    const tool = typeof req.body?.tool === "string" && req.body.tool.trim() ? req.body.tool.trim() : undefined;
    await resetPermissionGrant(tool);
    res.json({ ok: true, grants: await listPermissionGrants() });
  } catch (err) {
    next(err);
  }
});
