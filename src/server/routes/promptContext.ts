import { Router } from "express";
import { isAbsolute } from "node:path";
import { datadir } from "../../datadir/index.ts";
import { repo } from "../../db/repo.ts";
import { listPromptContext } from "../../promptcontext/index.ts";
import { searchWorkspaceFiles } from "../../promptcontext/files.ts";

export const promptContextRouter = Router();

/** Everything the `/` palette can attach to one message. */
promptContextRouter.get("/", async (_req, res, next) => {
  try {
    res.json(await listPromptContext());
  } catch (err) {
    next(err);
  }
});

/** Files the `@` palette can reference: text files inside the selected workspace. */
promptContextRouter.get("/files", async (req, res, next) => {
  try {
    const requested = typeof req.query.workspace === "string" ? req.query.workspace.trim() : "";
    const workspace =
      requested && isAbsolute(requested)
        ? requested
        : ((await repo.getSetting("default_workspace")) ?? datadir.defaultWorkspace);
    const query = typeof req.query.q === "string" ? req.query.q : "";
    const limit = Number.parseInt(String(req.query.limit ?? ""), 10);
    const cap = Number.isFinite(limit) ? Math.min(Math.max(limit, 1), 200) : 60;
    const files = await searchWorkspaceFiles(workspace, query, cap);
    res.json({ workspace, files, truncated: files.length >= cap });
  } catch (err) {
    next(err);
  }
});
