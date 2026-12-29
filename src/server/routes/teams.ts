import { isAbsolute } from "node:path";
import { Router } from "express";
import { db } from "../../db/index.ts";
import { streamSession } from "../sse.ts";
import { publish } from "../../session/bus.ts";
import { teamChatManager } from "../../teams/manager.ts";
import { builtinTeamNames } from "../../teams/builtins.ts";
import {
  normalizeAvatarBackground,
  parseAvatarFile,
  renderAvatarSvg,
  TEAM_AVATAR_DEFAULT_STYLE,
  TEAM_AVATAR_STYLES,
} from "../../teams/avatars.ts";
import {
  createTeam,
  deleteTeam,
  findTeamAgentChat,
  getTeam,
  listPinnedAgents,
  listTeams,
  missingBuiltinTeams,
  resolveTeamAsset,
  saveTeamAsset,
  seedBuiltinTeams,
  setTeamEnabled,
  setTeamPinned,
  teamsDir,
  updateTeam,
} from "../../teams/store.ts";
import type { Attachment } from "../../session/events.ts";

export const teamsRouter = Router();

function badRequest(res: import("express").Response, err: unknown) {
  res.status(400).json({ error: (err as Error).message });
}

// ---- avatars -------------------------------------------------------------

/** The DiceBear catalogue the avatar picker renders (labels and groups included). */
teamsRouter.get("/avatars", (_req, res) => {
  res.json({
    styles: TEAM_AVATAR_STYLES,
    defaultStyle: TEAM_AVATAR_DEFAULT_STYLE,
    count: TEAM_AVATAR_STYLES.length,
  });
});

/**
 * Render one avatar. The style + seed pair is the identity, so the response is immutable: a browser
 * keeps it for a year and a card grid costs one request per distinct avatar, not per render.
 */
teamsRouter.get("/avatars/:style/:file", (req, res) => {
  const parsed = parseAvatarFile(req.params.style, req.params.file);
  if (!parsed) return res.status(404).json({ error: "Avatar not found" });
  const background = req.query.bg === undefined ? null : normalizeAvatarBackground(req.query.bg);
  if (req.query.bg !== undefined && !background) return res.status(404).json({ error: "Avatar not found" });
  res.set({
    "Content-Type": "image/svg+xml; charset=utf-8",
    "Cache-Control": "public, max-age=31536000, immutable",
    // The SVG is rendered from user-chosen values; deny scripts even if it is opened directly.
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
  });
  res.send(renderAvatarSvg(parsed.style, parsed.seed, background));
});

// ---- assets --------------------------------------------------------------

teamsRouter.post("/assets", async (req, res, next) => {
  try {
    res.status(201).json(await saveTeamAsset(req.body?.dataUrl));
  } catch (err) {
    badRequest(res, err);
  }
});

teamsRouter.get("/assets/:file", (req, res, next) => {
  const path = resolveTeamAsset(req.params.file);
  if (!path) return res.status(404).json({ error: "Logo not found" });
  res.sendFile(path, { dotfiles: "allow" }, (err) => {
    if (err && !res.headersSent) next(err);
  });
});

// ---- team chats ----------------------------------------------------------

teamsRouter.get("/chats/:chatId", async (req, res, next) => {
  try {
    const chat = await teamChatManager.getChat(req.params.chatId);
    if (!chat) return res.status(404).json({ error: "Multi-agent chat not found" });
    res.json(chat);
  } catch (err) {
    next(err);
  }
});

teamsRouter.patch("/chats/:chatId", async (req, res, next) => {
  try {
    const { workspace, providerId, modelId, contextWindow } = req.body ?? {};
    if (workspace !== undefined && (typeof workspace !== "string" || !isAbsolute(workspace))) {
      return res.status(400).json({ error: "workspace must be an absolute path" });
    }
    const view = await teamChatManager.applySettings(req.params.chatId, {
      workspace,
      providerId: typeof providerId === "string" ? providerId : undefined,
      modelId: typeof modelId === "string" ? modelId : undefined,
      contextWindow: typeof contextWindow === "number" ? contextWindow : undefined,
    });
    if (!view) return res.status(404).json({ error: "Multi-agent chat not found" });
    res.json(view);
  } catch (err) {
    badRequest(res, err);
  }
});

teamsRouter.get("/chats/:chatId/agents/:agentId", async (req, res, next) => {
  try {
    const snapshot = await teamChatManager.snapshot(req.params.chatId, req.params.agentId);
    if (!snapshot) return res.status(404).json({ error: "Agent conversation not found" });
    res.json(snapshot);
  } catch (err) {
    next(err);
  }
});

teamsRouter.get("/chats/:chatId/agents/:agentId/events", async (req, res, next) => {
  try {
    const row = await findTeamAgentChat(req.params.chatId, req.params.agentId);
    if (!row) return res.status(404).json({ error: "Agent conversation not found" });
    const chat = await teamChatManager.getOrLoad(row.id);
    if (!chat) return res.status(404).json({ error: "Agent conversation not found" });
    await streamSession(req, res, chat, (after) =>
      db.all<{ seq: number; type: string; data: string; ts: number }>(
        "SELECT seq, type, data, ts FROM team_agent_events WHERE chat_agent_id = ? AND seq > ? ORDER BY seq ASC LIMIT 50000",
        [chat.id, after],
      ),
    );
  } catch (err) {
    next(err);
  }
});

teamsRouter.post("/chats/:chatId/agents/:agentId/messages", async (req, res, next) => {
  try {
    const { text, attachments } = req.body ?? {};
    if (typeof text !== "string" || !text.trim()) return res.status(400).json({ error: "text is required" });
    const result = await teamChatManager.start(
      req.params.chatId,
      req.params.agentId,
      text,
      Array.isArray(attachments) ? (attachments as Attachment[]) : [],
    );
    res.json({ ok: true, ...result });
  } catch (err) {
    badRequest(res, err);
  }
});

teamsRouter.post("/chats/:chatId/agents/:agentId/continue", async (req, res) => {
  try {
    res.json(await teamChatManager.continue(req.params.chatId, req.params.agentId));
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

teamsRouter.post("/chats/:chatId/agents/:agentId/abort", async (req, res, next) => {
  try {
    res.json({ ok: await teamChatManager.abort(req.params.chatId, req.params.agentId) });
  } catch (err) {
    next(err);
  }
});

teamsRouter.post("/chats/:chatId/agents/:agentId/clear", async (req, res, next) => {
  try {
    res.json({ ok: await teamChatManager.clear(req.params.chatId, req.params.agentId) });
  } catch (err) {
    next(err);
  }
});

// ---- teams ---------------------------------------------------------------

teamsRouter.get("/", async (_req, res, next) => {
  try {
    const teams = await listTeams();
    res.json({
      teams,
      dir: teamsDir(),
      count: teams.length,
      builtinNames: builtinTeamNames(),
      missingBuiltins: missingBuiltinTeams(teams),
    });
  } catch (err) {
    next(err);
  }
});

teamsRouter.post("/builtin/restore", async (_req, res, next) => {
  try {
    const result = await seedBuiltinTeams(true);
    const teams = await listTeams();
    res.json({
      ...result,
      teams,
      missingBuiltins: missingBuiltinTeams(teams),
    });
  } catch (err) {
    next(err);
  }
});

teamsRouter.post("/", async (req, res) => {
  try {
    const { name, description, logo, enabled, agents } = req.body ?? {};
    const team = await createTeam({ name, description, logo: logo ?? null, enabled, agents });
    res.status(201).json({ team });
  } catch (err) {
    badRequest(res, err);
  }
});

teamsRouter.post("/:id/chats", async (req, res, next) => {
  try {
    const reuse = req.body?.reuse === true;
    const view = await teamChatManager.createChat(req.params.id, { reuse });
    res.status(reuse ? 200 : 201).json(view);
  } catch (err) {
    badRequest(res, err);
  }
});

/** Shortcuts shown under the Home prompt box: pinned teams, then pinned CEO agents. */
teamsRouter.get("/pinned", async (_req, res, next) => {
  try {
    const pinned = await listPinnedAgents();
    res.json({ pinned, count: pinned.length });
  } catch (err) {
    next(err);
  }
});

teamsRouter.patch("/:id/pin", async (req, res) => {
  try {
    const { pinned } = req.body ?? {};
    if (typeof pinned !== "boolean") throw new Error("Send { pinned: true } or { pinned: false }.");
    const team = await setTeamPinned(req.params.id, pinned);
    res.json({ team });
  } catch (err) {
    badRequest(res, err);
  }
});

teamsRouter.post("/:id/activate", async (req, res, next) => {
  try {
    res.json({ team: await setTeamEnabled(req.params.id, true) });
  } catch (err) {
    badRequest(res, err);
  }
});

teamsRouter.post("/:id/deactivate", async (req, res, next) => {
  try {
    res.json({ team: await setTeamEnabled(req.params.id, false) });
  } catch (err) {
    badRequest(res, err);
  }
});

teamsRouter.get("/:id", async (req, res, next) => {
  try {
    const team = await getTeam(req.params.id);
    if (!team) return res.status(404).json({ error: "Multi-agent team not found" });
    res.json({ team });
  } catch (err) {
    next(err);
  }
});

teamsRouter.patch("/:id", async (req, res) => {
  try {
    const { name, description, logo, enabled, agents } = req.body ?? {};
    const team = await updateTeam(req.params.id, { name, description, logo, enabled, agents });
    res.json({ team });
  } catch (err) {
    badRequest(res, err);
  }
});

teamsRouter.delete("/:id", async (req, res, next) => {
  try {
    const chatIds = await deleteTeam(req.params.id);
    for (const chatId of chatIds) await teamChatManager.dispose(chatId).catch(() => {});
    for (const chatId of chatIds) publish({ type: "session_deleted", sessionId: chatId });
    const { manager } = await import("../../session/manager.ts");
    void manager.broadcastList();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
