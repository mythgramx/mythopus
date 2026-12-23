import { Router } from "express";
import { publish } from "../../session/bus.ts";
import {
  archiveDone,
  boardLabels,
  commentOnCard,
  createBoard,
  createCard,
  deleteBoard,
  deleteCard,
  findBoard,
  getBoard,
  getCard,
  listBoards,
  listCardEvents,
  updateBoard,
  updateCard,
} from "../../kanban/store.ts";
import { KANBAN_TEMPLATES } from "../../kanban/types.ts";

export const kanbanRouter = Router();

function fail(res: import("express").Response, err: unknown) {
  res.status(400).json({ error: (err as Error).message });
}

function announce(boardId: string) {
  publish({ type: "kanban", id: boardId });
}

// ---- boards --------------------------------------------------------------

kanbanRouter.get("/", async (_req, res) => {
  const boards = await listBoards();
  res.json({ boards, count: boards.length, templates: KANBAN_TEMPLATES });
});

kanbanRouter.post("/", async (req, res) => {
  try {
    const view = await createBoard({
      name: req.body?.name,
      description: req.body?.description,
      template: req.body?.template,
      wipEnforced: req.body?.wipEnforced === true,
      columns: Array.isArray(req.body?.columns) ? req.body.columns : undefined,
    });
    announce(view.board.id);
    res.status(201).json(view);
  } catch (err) {
    fail(res, err);
  }
});

// ---- cards (declared before /:boardId so the literal segment wins) --------

kanbanRouter.get("/cards/:cardId", async (req, res) => {
  const card = await getCard(req.params.cardId);
  if (!card) return res.status(404).json({ error: "Card not found" });
  const board = await getBoard(card.boardId);
  res.json({ card, board, events: await listCardEvents(card.id) });
});

kanbanRouter.patch("/cards/:cardId", async (req, res) => {
  try {
    const result = await updateCard(req.params.cardId, {
      title: req.body?.title,
      description: req.body?.description,
      columnId: req.body?.columnId,
      position: req.body?.position,
      priority: req.body?.priority,
      labels: req.body?.labels,
      checklist: req.body?.checklist,
      checklistAdd: req.body?.checklistAdd,
      checklistToggle: req.body?.checklistToggle,
      checklistRemove: req.body?.checklistRemove,
      assignee: req.body?.assignee,
      dueAt: req.body?.dueAt,
      blocked: req.body?.blocked,
      blockedReason: req.body?.blockedReason,
      estimate: req.body?.estimate,
      archived: req.body?.archived,
      actor: "user",
    });
    announce(result.view.board.id);
    res.json(result);
  } catch (err) {
    fail(res, err);
  }
});

kanbanRouter.delete("/cards/:cardId", async (req, res) => {
  const result = await deleteCard(req.params.cardId);
  if (!result) return res.status(404).json({ error: "Card not found" });
  announce(result.boardId);
  res.json({ view: result.view });
});

kanbanRouter.post("/cards/:cardId/comments", async (req, res) => {
  try {
    const result = await commentOnCard(req.params.cardId, req.body?.text, "user");
    announce(result.view.board.id);
    res.status(201).json(result);
  } catch (err) {
    fail(res, err);
  }
});

// ---- one board -----------------------------------------------------------

kanbanRouter.get("/:boardId", async (req, res) => {
  const view = await getBoard(req.params.boardId);
  if (!view) return res.status(404).json({ error: "Board not found" });
  res.json({ ...view, labels: boardLabels(view.cards) });
});

kanbanRouter.patch("/:boardId", async (req, res) => {
  try {
    const view = await updateBoard(req.params.boardId, {
      name: req.body?.name,
      description: req.body?.description,
      wipEnforced: req.body?.wipEnforced,
      columns: Array.isArray(req.body?.columns) ? req.body.columns : undefined,
    });
    announce(view.board.id);
    res.json(view);
  } catch (err) {
    fail(res, err);
  }
});

kanbanRouter.delete("/:boardId", async (req, res) => {
  const removed = await deleteBoard(req.params.boardId);
  if (!removed) return res.status(404).json({ error: "Board not found" });
  announce(req.params.boardId);
  res.json({ ok: true });
});

kanbanRouter.post("/:boardId/cards", async (req, res) => {
  try {
    const board = await findBoard(req.params.boardId);
    if (!board) return res.status(404).json({ error: "Board not found" });
    const result = await createCard({
      boardId: board.id,
      columnId: req.body?.columnId,
      title: req.body?.title,
      description: req.body?.description,
      priority: req.body?.priority,
      labels: req.body?.labels,
      checklist: req.body?.checklist,
      assignee: req.body?.assignee,
      dueAt: req.body?.dueAt,
      blocked: req.body?.blocked === true,
      blockedReason: req.body?.blockedReason,
      estimate: req.body?.estimate,
      sessionId: req.body?.sessionId ?? null,
      actor: "user",
    });
    announce(board.id);
    res.status(201).json(result);
  } catch (err) {
    fail(res, err);
  }
});

kanbanRouter.post("/:boardId/archive-done", async (req, res) => {
  try {
    const result = await archiveDone(req.params.boardId);
    announce(req.params.boardId);
    res.json(result);
  } catch (err) {
    fail(res, err);
  }
});
