import { Router } from "express";
import { publish } from "../../session/bus.ts";
import { teamChatManager } from "../../teams/manager.ts";
import { builtinCeoNames } from "../../teams/builtins.ts";
import {
  createCeo,
  deleteCeo,
  getCeo,
  listCeos,
  missingBuiltinCeos,
  seedBuiltinTeams,
  setCeoPinned,
  updateCeo,
} from "../../teams/store.ts";

export const ceosRouter = Router();

function badRequest(res: import("express").Response, err: unknown) {
  res.status(400).json({ error: (err as Error).message });
}

ceosRouter.get("/", async (_req, res, next) => {
  try {
    const ceos = await listCeos();
    res.json({
      ceos,
      count: ceos.length,
      builtinNames: builtinCeoNames(),
      missingBuiltins: missingBuiltinCeos(ceos),
    });
  } catch (err) {
    next(err);
  }
});

ceosRouter.post("/builtin/restore", async (_req, res, next) => {
  try {
    const result = await seedBuiltinTeams(true);
    const ceos = await listCeos();
    res.json({ ...result, ceos, missingBuiltins: missingBuiltinCeos(ceos) });
  } catch (err) {
    next(err);
  }
});

ceosRouter.post("/", async (req, res) => {
  try {
    const { name, description, systemPrompt, logo, teamIds } = req.body ?? {};
    const ceo = await createCeo({ name, description, systemPrompt, logo: logo ?? null, teamIds });
    res.status(201).json({ ceo });
  } catch (err) {
    badRequest(res, err);
  }
});

ceosRouter.post("/:id/chats", async (req, res) => {
  try {
    const reuse = req.body?.reuse === true;
    const view = await teamChatManager.createCeoChat(req.params.id, { reuse });
    res.status(reuse ? 200 : 201).json(view);
  } catch (err) {
    badRequest(res, err);
  }
});

ceosRouter.patch("/:id/pin", async (req, res) => {
  try {
    const { pinned } = req.body ?? {};
    if (typeof pinned !== "boolean") throw new Error("Send { pinned: true } or { pinned: false }.");
    const ceo = await setCeoPinned(req.params.id, pinned);
    res.json({ ceo });
  } catch (err) {
    badRequest(res, err);
  }
});

ceosRouter.get("/:id", async (req, res, next) => {
  try {
    const ceo = await getCeo(req.params.id);
    if (!ceo) return res.status(404).json({ error: "CEO agent not found" });
    res.json({ ceo });
  } catch (err) {
    next(err);
  }
});

ceosRouter.patch("/:id", async (req, res) => {
  try {
    const { name, description, systemPrompt, logo, teamIds } = req.body ?? {};
    const ceo = await updateCeo(req.params.id, { name, description, systemPrompt, logo, teamIds });
    res.json({ ceo });
  } catch (err) {
    badRequest(res, err);
  }
});

ceosRouter.delete("/:id", async (req, res, next) => {
  try {
    const chatIds = await deleteCeo(req.params.id);
    for (const chatId of chatIds) await teamChatManager.dispose(chatId).catch(() => {});
    for (const chatId of chatIds) publish({ type: "session_deleted", sessionId: chatId });
    const { manager } = await import("../../session/manager.ts");
    void manager.broadcastList();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
