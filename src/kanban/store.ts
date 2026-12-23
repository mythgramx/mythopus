/**
 * SQLite persistence for kanban boards.
 *
 * Ordering is the only subtle part: a card position is a 0-based index inside its column, and every
 * move rewrites the affected column(s) into a contiguous 0..n-1 sequence in one batch, so a drop
 * can never leave two cards sharing a position.
 */

import { db } from "../db/index.ts";
import { newId } from "../util/ids.ts";
import {
  KANBAN_BOARD_DESCRIPTION_MAX,
  KANBAN_BOARD_NAME_MAX,
  KANBAN_CARD_DESCRIPTION_MAX,
  KANBAN_CARD_TITLE_MAX,
  KANBAN_CHECKLIST_MAX,
  KANBAN_COLUMN_NAME_MAX,
  KANBAN_COLUMNS_MAX,
  KANBAN_COMMENT_MAX,
  KANBAN_LABELS_MAX,
  KANBAN_LABEL_MAX,
  findTemplate,
  normalizeColumnKind,
  normalizePriority,
  type KanbanBoard,
  type KanbanBoardSummary,
  type KanbanBoardView,
  type KanbanCard,
  type KanbanCardInput,
  type KanbanCardPatch,
  type KanbanChecklistItem,
  type KanbanColumn,
  type KanbanColumnInput,
  type KanbanEvent,
  type KanbanEventKind,
  type KanbanStats,
} from "./types.ts";

interface BoardRow {
  id: string;
  name: string;
  description: string;
  template: string;
  wip_enforced: number;
  created_at: number;
  updated_at: number;
}

interface ColumnRow {
  id: string;
  board_id: string;
  name: string;
  kind: string;
  position: number;
  wip_limit: number | null;
  created_at: number;
}

interface CardRow {
  id: string;
  board_id: string;
  column_id: string;
  position: number;
  title: string;
  description: string;
  priority: string;
  labels: string;
  checklist: string;
  assignee: string;
  due_at: number | null;
  blocked: number;
  blocked_reason: string;
  estimate: number | null;
  session_id: string | null;
  archived: number;
  created_at: number;
  updated_at: number;
  started_at: number | null;
  completed_at: number | null;
  comment_count?: number;
}

interface EventRow {
  id: string;
  board_id: string;
  card_id: string;
  kind: string;
  actor: string;
  text: string;
  created_at: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function parseJson<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function boardFromRow(row: BoardRow): KanbanBoard {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    template: row.template,
    wipEnforced: row.wip_enforced === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function columnFromRow(row: ColumnRow): KanbanColumn {
  return {
    id: row.id,
    boardId: row.board_id,
    name: row.name,
    kind: normalizeColumnKind(row.kind),
    position: row.position,
    wipLimit: row.wip_limit ?? null,
  };
}

function cardFromRow(row: CardRow): KanbanCard {
  return {
    id: row.id,
    boardId: row.board_id,
    columnId: row.column_id,
    position: row.position,
    title: row.title,
    description: row.description ?? "",
    priority: normalizePriority(row.priority),
    labels: parseJson<string[]>(row.labels, []).filter((label) => typeof label === "string"),
    checklist: parseJson<KanbanChecklistItem[]>(row.checklist, []).filter((item) => item && typeof item.text === "string"),
    assignee: row.assignee ?? "",
    dueAt: row.due_at ?? null,
    blocked: row.blocked === 1,
    blockedReason: row.blocked_reason ?? "",
    estimate: row.estimate ?? null,
    sessionId: row.session_id ?? null,
    archived: row.archived === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    startedAt: row.started_at ?? null,
    completedAt: row.completed_at ?? null,
    commentCount: row.comment_count ?? 0,
  };
}

function eventFromRow(row: EventRow): KanbanEvent {
  return {
    id: row.id,
    boardId: row.board_id,
    cardId: row.card_id,
    kind: row.kind as KanbanEventKind,
    actor: row.actor,
    text: row.text,
    createdAt: row.created_at,
  };
}

// ---- validation ----------------------------------------------------------

function requireText(value: unknown, field: string, max: number): string {
  const text = String(value ?? "").trim();
  if (!text) throw new Error(`${field} is required.`);
  if (text.length > max) throw new Error(`${field} must be at most ${max} characters.`);
  return text;
}

function optionalText(value: unknown, field: string, max: number): string | undefined {
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  if (text.length > max) throw new Error(`${field} must be at most ${max} characters.`);
  return text;
}

function normalizeWip(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const limit = Math.round(Number(value));
  if (!Number.isFinite(limit)) throw new Error("A WIP limit must be a number.");
  if (limit < 1 || limit > 99) throw new Error("A WIP limit must be between 1 and 99.");
  return limit;
}

/** Trim, drop empties, dedupe case-insensitively and cap the list. */
export function normalizeLabels(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  if (value === null) return [];
  if (!Array.isArray(value)) throw new Error("labels must be a list of strings.");
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value) {
    const label = String(raw ?? "").trim().replace(/\s+/g, " ");
    if (!label) continue;
    if (label.length > KANBAN_LABEL_MAX) throw new Error(`A label must be at most ${KANBAN_LABEL_MAX} characters.`);
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  if (out.length > KANBAN_LABELS_MAX) throw new Error(`A card can carry at most ${KANBAN_LABELS_MAX} labels.`);
  return out;
}

function normalizeChecklistTexts(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error("checklist must be a list of strings.");
  return value
    .map((item) => String(item ?? "").trim())
    .filter(Boolean)
    .slice(0, KANBAN_CHECKLIST_MAX);
}

/** Keep only well-formed checklist items, so a hand-written request cannot store garbage. */
function normalizeChecklistItems(value: unknown): KanbanChecklistItem[] {
  if (!Array.isArray(value)) return [];
  const out: KanbanChecklistItem[] = [];
  for (const item of value.slice(0, KANBAN_CHECKLIST_MAX)) {
    if (!item || typeof item !== "object") continue;
    const record = item as { id?: unknown; text?: unknown; done?: unknown };
    const text = String(record.text ?? "").trim();
    if (!text) continue;
    out.push({
      id: typeof record.id === "string" && record.id ? record.id : newId("chk"),
      text: text.slice(0, 300),
      done: record.done === true,
    });
  }
  return out;
}

function normalizeEstimate(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const estimate = Number(value);
  if (!Number.isFinite(estimate) || estimate < 0 || estimate > 100) {
    throw new Error("An estimate must be a number between 0 and 100.");
  }
  return Math.round(estimate * 10) / 10;
}

function normalizeDueAt(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? Math.round(value) : null;
  const text = String(value).trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (dateOnly) {
    // A due date is a calendar day, so anchor it at local midnight and render it back the same way.
    const [, year, month, day] = dateOnly;
    return new Date(Number(year), Number(month) - 1, Number(day)).getTime();
  }
  const parsed = Date.parse(text);
  if (Number.isNaN(parsed)) throw new Error(`Could not read the due date “${text}”. Use YYYY-MM-DD.`);
  return parsed;
}

// ---- ordering ------------------------------------------------------------

async function columnCards(columnId: string): Promise<{ id: string; position: number }[]> {
  return db.all<{ id: string; position: number }>(
    "SELECT id, position FROM kanban_cards WHERE column_id = ? AND archived = 0 ORDER BY position, created_at",
    [columnId],
  );
}

/** Write 0..n-1 positions for one column in a single transaction. */
async function renumberColumn(columnId: string, orderedIds: string[]): Promise<void> {
  if (!orderedIds.length) return;
  const now = Date.now();
  await db.execMany(
    orderedIds.map((id, index) => ({
      sql: "UPDATE kanban_cards SET position = ?, updated_at = ? WHERE id = ?",
      params: [index, now, id],
    })),
  );
}

async function touchBoard(boardId: string): Promise<void> {
  await db.exec("UPDATE kanban_boards SET updated_at = ? WHERE id = ?", [Date.now(), boardId]);
}

async function addEvent(
  boardId: string,
  cardId: string,
  kind: KanbanEventKind,
  actor: string,
  text: string,
): Promise<void> {
  await db.exec(
    "INSERT INTO kanban_card_events (id, board_id, card_id, kind, actor, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [newId("evt"), boardId, cardId, kind, actor || "agent", text.slice(0, 2_000), Date.now()],
  );
}

// ---- reads ---------------------------------------------------------------

async function boardRow(id: string): Promise<BoardRow | undefined> {
  return db.get<BoardRow>("SELECT * FROM kanban_boards WHERE id = ?", [id]);
}

async function boardColumns(boardId: string): Promise<KanbanColumn[]> {
  const rows = await db.all<ColumnRow>(
    "SELECT * FROM kanban_columns WHERE board_id = ? ORDER BY position, created_at",
    [boardId],
  );
  return rows.map(columnFromRow);
}

async function boardCards(boardId: string): Promise<KanbanCard[]> {
  const rows = await db.all<CardRow>(
    `SELECT c.*, (
       SELECT COUNT(*) FROM kanban_card_events e WHERE e.card_id = c.id AND e.kind = 'commented'
     ) AS comment_count
     FROM kanban_cards c
     WHERE c.board_id = ? AND c.archived = 0
     ORDER BY c.column_id, c.position, c.created_at`,
    [boardId],
  );
  return rows.map(cardFromRow);
}

function computeStats(columns: KanbanColumn[], cards: KanbanCard[]): KanbanStats {
  const kinds = new Map(columns.map((column) => [column.id, column.kind]));
  const now = Date.now();
  let inProgress = 0;
  let done7d = 0;
  let blocked = 0;
  let overdue = 0;
  let cycleSum = 0;
  let cycleCount = 0;
  for (const card of cards) {
    const kind = kinds.get(card.columnId);
    if (kind === "doing") inProgress += 1;
    if (card.blocked) blocked += 1;
    if (kind === "done") {
      if (card.completedAt && now - card.completedAt <= 7 * DAY_MS) done7d += 1;
    } else if (card.dueAt && card.dueAt < now) {
      overdue += 1;
    }
    if (kind === "done" && card.startedAt && card.completedAt && card.completedAt >= card.startedAt) {
      cycleSum += card.completedAt - card.startedAt;
      cycleCount += 1;
    }
  }
  return {
    total: cards.length,
    inProgress,
    done7d,
    blocked,
    overdue,
    avgCycleHours: cycleCount ? Math.round((cycleSum / cycleCount / 3_600_000) * 10) / 10 : null,
  };
}

export async function listBoards(): Promise<KanbanBoardSummary[]> {
  const rows = await db.all<BoardRow & { card_count: number; done_count: number; blocked_count: number }>(
    `SELECT b.*,
       (SELECT COUNT(*) FROM kanban_cards c WHERE c.board_id = b.id AND c.archived = 0) AS card_count,
       (SELECT COUNT(*) FROM kanban_cards c JOIN kanban_columns col ON col.id = c.column_id
          WHERE c.board_id = b.id AND c.archived = 0 AND col.kind = 'done') AS done_count,
       (SELECT COUNT(*) FROM kanban_cards c WHERE c.board_id = b.id AND c.archived = 0 AND c.blocked = 1) AS blocked_count
     FROM kanban_boards b
     ORDER BY b.updated_at DESC`,
  );
  return rows.map((row) => ({
    ...boardFromRow(row),
    cardCount: row.card_count ?? 0,
    doneCount: row.done_count ?? 0,
    blockedCount: row.blocked_count ?? 0,
  }));
}

export async function getBoard(id: string): Promise<KanbanBoardView | null> {
  const row = await boardRow(id);
  if (!row) return null;
  const columns = await boardColumns(id);
  const cards = await boardCards(id);
  return { board: boardFromRow(row), columns, cards, stats: computeStats(columns, cards) };
}

/** Resolve a board by id or, case-insensitively, by name — the agent rarely knows ids. */
export async function findBoard(idOrName: string): Promise<KanbanBoard | null> {
  const value = idOrName.trim();
  if (!value) return null;
  const byId = await boardRow(value);
  if (byId) return boardFromRow(byId);
  const byName = await db.get<BoardRow>(
    "SELECT * FROM kanban_boards WHERE lower(name) = lower(?) ORDER BY created_at LIMIT 1",
    [value],
  );
  return byName ? boardFromRow(byName) : null;
}

export async function listCardEvents(cardId: string, limit = 100): Promise<KanbanEvent[]> {
  const rows = await db.all<EventRow>(
    "SELECT * FROM kanban_card_events WHERE card_id = ? ORDER BY created_at DESC, id DESC LIMIT ?",
    [cardId, Math.min(Math.max(limit, 1), 500)],
  );
  return rows.map(eventFromRow);
}

export async function getCard(cardId: string): Promise<KanbanCard | null> {
  const row = await db.get<CardRow>(
    `SELECT c.*, (
       SELECT COUNT(*) FROM kanban_card_events e WHERE e.card_id = c.id AND e.kind = 'commented'
     ) AS comment_count
     FROM kanban_cards c WHERE c.id = ?`,
    [cardId],
  );
  return row ? cardFromRow(row) : null;
}

// ---- boards --------------------------------------------------------------

export interface CreateBoardInput {
  name: string;
  description?: string;
  template?: string;
  wipEnforced?: boolean;
  columns?: KanbanColumnInput[];
}

export async function createBoard(input: CreateBoardInput): Promise<KanbanBoardView> {
  const name = requireText(input.name, "Board name", KANBAN_BOARD_NAME_MAX);
  const description = optionalText(input.description, "Description", KANBAN_BOARD_DESCRIPTION_MAX) ?? "";
  const template = findTemplate(input.template);
  const columns: KanbanColumnInput[] = input.columns?.length
    ? input.columns
    : template.columns.map((column) => ({ name: column.name, kind: column.kind, wipLimit: column.wipLimit }));
  if (columns.length > KANBAN_COLUMNS_MAX) throw new Error(`A board can have at most ${KANBAN_COLUMNS_MAX} columns.`);

  const id = newId("board");
  const now = Date.now();
  await db.exec(
    "INSERT INTO kanban_boards (id, name, description, template, wip_enforced, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [id, name, description, template.id, input.wipEnforced ? 1 : 0, now, now],
  );
  const statements = columns.map((column, index) => ({
    sql: "INSERT INTO kanban_columns (id, board_id, name, kind, position, wip_limit, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    params: [
      newId("col"),
      id,
      requireText(column.name, "Column name", KANBAN_COLUMN_NAME_MAX),
      normalizeColumnKind(column.kind),
      index,
      normalizeWip(column.wipLimit),
      now,
    ],
  }));
  await db.execMany(statements);
  const view = await getBoard(id);
  if (!view) throw new Error("Could not read the board after creating it.");
  return view;
}

export interface UpdateBoardInput {
  name?: string;
  description?: string;
  wipEnforced?: boolean;
  columns?: KanbanColumnInput[];
}

export async function updateBoard(id: string, patch: UpdateBoardInput): Promise<KanbanBoardView> {
  const row = await boardRow(id);
  if (!row) throw new Error(`No board found with id “${id}”.`);
  const name = patch.name === undefined ? row.name : requireText(patch.name, "Board name", KANBAN_BOARD_NAME_MAX);
  const description =
    patch.description === undefined
      ? row.description
      : (optionalText(patch.description, "Description", KANBAN_BOARD_DESCRIPTION_MAX) ?? "");
  const wipEnforced = patch.wipEnforced === undefined ? row.wip_enforced === 1 : patch.wipEnforced;

  await db.exec("UPDATE kanban_boards SET name = ?, description = ?, wip_enforced = ?, updated_at = ? WHERE id = ?", [
    name,
    description,
    wipEnforced ? 1 : 0,
    Date.now(),
    id,
  ]);

  if (patch.columns) {
    const inputs = patch.columns;
    if (!inputs.length) throw new Error("A board needs at least one column.");
    if (inputs.length > KANBAN_COLUMNS_MAX) throw new Error(`A board can have at most ${KANBAN_COLUMNS_MAX} columns.`);
    const existing = await boardColumns(id);
    const existingIds = new Set(existing.map((column) => column.id));
    const kept = new Set<string>();
    const now = Date.now();
    const statements: { sql: string; params?: unknown[] }[] = [];
    const orderedIds: string[] = [];

    inputs.forEach((input, index) => {
      const columnName = requireText(input.name, "Column name", KANBAN_COLUMN_NAME_MAX);
      const kind = normalizeColumnKind(input.kind);
      const wip = normalizeWip(input.wipLimit);
      if (input.id && existingIds.has(input.id) && !kept.has(input.id)) {
        kept.add(input.id);
        orderedIds.push(input.id);
        statements.push({
          sql: "UPDATE kanban_columns SET name = ?, kind = ?, position = ?, wip_limit = ? WHERE id = ?",
          params: [columnName, kind, index, wip, input.id],
        });
        return;
      }
      const columnId = newId("col");
      orderedIds.push(columnId);
      statements.push({
        sql: "INSERT INTO kanban_columns (id, board_id, name, kind, position, wip_limit, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        params: [columnId, id, columnName, kind, index, wip, now],
      });
    });

    const removed = existing.filter((column) => !kept.has(column.id));
    if (removed.length) {
      // Cards never disappear with their column: they land at the end of the first surviving column.
      const target = orderedIds[0];
      const targetCards = await columnCards(target);
      let next = targetCards.length;
      for (const column of removed) {
        const cards = await columnCards(column.id);
        for (const card of cards) {
          statements.push({
            sql: "UPDATE kanban_cards SET column_id = ?, position = ?, updated_at = ? WHERE id = ?",
            params: [target, next, now, card.id],
          });
          next += 1;
        }
        statements.push({ sql: "DELETE FROM kanban_columns WHERE id = ?", params: [column.id] });
      }
    }
    await db.execMany(statements);
  }

  const view = await getBoard(id);
  if (!view) throw new Error(`No board found with id “${id}”.`);
  return view;
}

export async function deleteBoard(id: string): Promise<boolean> {
  const row = await boardRow(id);
  if (!row) return false;
  await db.execMany([
    { sql: "DELETE FROM kanban_card_events WHERE board_id = ?", params: [id] },
    { sql: "DELETE FROM kanban_cards WHERE board_id = ?", params: [id] },
    { sql: "DELETE FROM kanban_columns WHERE board_id = ?", params: [id] },
    { sql: "DELETE FROM kanban_boards WHERE id = ?", params: [id] },
  ]);
  return true;
}

// ---- cards ---------------------------------------------------------------

async function resolveColumn(boardId: string, columnId?: string): Promise<KanbanColumn> {
  const columns = await boardColumns(boardId);
  if (!columns.length) throw new Error("This board has no columns.");
  if (!columnId) return columns[0];
  const column = columns.find((entry) => entry.id === columnId);
  if (!column) throw new Error(`Column “${columnId}” does not belong to this board.`);
  return column;
}

function toChecklist(items: string[]): KanbanChecklistItem[] {
  return items.map((text) => ({ id: newId("chk"), text, done: false }));
}

export async function createCard(input: KanbanCardInput): Promise<{ card: KanbanCard; view: KanbanBoardView }> {
  const board = await boardRow(input.boardId);
  if (!board) throw new Error(`No board found with id “${input.boardId}”.`);
  const title = requireText(input.title, "Card title", KANBAN_CARD_TITLE_MAX);
  const description = optionalText(input.description, "Description", KANBAN_CARD_DESCRIPTION_MAX) ?? "";
  const column = await resolveColumn(input.boardId, input.columnId);
  const siblings = await columnCards(column.id);
  if (board.wip_enforced === 1 && column.wipLimit != null && siblings.length >= column.wipLimit) {
    throw new Error(
      `${column.name} is at its WIP limit of ${column.wipLimit}. Move or finish a card there first.`,
    );
  }
  const id = newId("card");
  const now = Date.now();
  const done = column.kind === "done";
  const doing = column.kind === "doing";
  await db.exec(
    `INSERT INTO kanban_cards (
       id, board_id, column_id, position, title, description, priority, labels, checklist, assignee,
       due_at, blocked, blocked_reason, estimate, session_id, archived, created_at, updated_at,
       started_at, completed_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
    [
      id,
      input.boardId,
      column.id,
      siblings.length,
      title,
      description,
      normalizePriority(input.priority),
      JSON.stringify(normalizeLabels(input.labels) ?? []),
      JSON.stringify(toChecklist(normalizeChecklistTexts(input.checklist))),
      (input.assignee ?? "").trim().slice(0, 60),
      normalizeDueAt(input.dueAt),
      input.blocked ? 1 : 0,
      input.blocked ? (input.blockedReason ?? "").slice(0, 500) : "",
      normalizeEstimate(input.estimate),
      input.sessionId ?? null,
      now,
      now,
      doing || done ? now : null,
      done ? now : null,
    ],
  );
  await addEvent(input.boardId, id, "created", input.actor ?? "agent", `Created in ${column.name}`);
  await touchBoard(input.boardId);
  const card = await getCard(id);
  const view = await getBoard(input.boardId);
  if (!card || !view) throw new Error("Could not read the card after creating it.");
  return { card, view };
}

export interface UpdateCardResult {
  card: KanbanCard;
  view: KanbanBoardView;
}

export async function updateCard(cardId: string, patch: KanbanCardPatch): Promise<UpdateCardResult> {
  const row = await db.get<CardRow>("SELECT * FROM kanban_cards WHERE id = ?", [cardId]);
  if (!row) throw new Error(`No card found with id “${cardId}”.`);
  const board = await boardRow(row.board_id);
  if (!board) throw new Error("This card belongs to a board that no longer exists.");
  const actor = patch.actor ?? "agent";
  const now = Date.now();

  const columns = await boardColumns(row.board_id);
  const currentColumn = columns.find((column) => column.id === row.column_id);
  const targetColumn =
    patch.columnId && patch.columnId !== row.column_id
      ? columns.find((column) => column.id === patch.columnId)
      : currentColumn;
  if (!targetColumn) throw new Error(`Column “${patch.columnId}” does not belong to this board.`);

  const moving = targetColumn.id !== row.column_id;
  const targetSiblings = await columnCards(targetColumn.id);
  const movingIds = targetSiblings.map((card) => card.id).filter((id) => id !== cardId);
  const wanted = patch.position === undefined ? movingIds.length : Math.max(0, Math.round(patch.position));
  const index = Math.min(wanted, movingIds.length);

  if (moving && board.wip_enforced === 1 && targetColumn.wipLimit != null) {
    const occupied = movingIds.length;
    if (occupied >= targetColumn.wipLimit) {
      throw new Error(
        `${targetColumn.name} is at its WIP limit of ${targetColumn.wipLimit}. Move or finish a card there first.`,
      );
    }
  }

  const title = patch.title === undefined ? row.title : requireText(patch.title, "Card title", KANBAN_CARD_TITLE_MAX);
  const description =
    patch.description === undefined
      ? row.description
      : (optionalText(patch.description, "Description", KANBAN_CARD_DESCRIPTION_MAX) ?? "");
  const labels = normalizeLabels(patch.labels) ?? parseJson<string[]>(row.labels, []);
  const priority = patch.priority === undefined ? normalizePriority(row.priority) : normalizePriority(patch.priority);
  const assignee = patch.assignee === undefined ? row.assignee : patch.assignee.trim().slice(0, 60);
  const dueAt = patch.dueAt === undefined ? (row.due_at ?? null) : normalizeDueAt(patch.dueAt);
  const estimate = patch.estimate === undefined ? (row.estimate ?? null) : normalizeEstimate(patch.estimate);
  const archived = patch.archived === undefined ? row.archived === 1 : patch.archived;
  const blocked = patch.blocked === undefined ? row.blocked === 1 : patch.blocked;
  const blockedReason =
    patch.blocked === false
      ? ""
      : patch.blockedReason === undefined
        ? row.blocked_reason
        : blocked
          ? String(patch.blockedReason).slice(0, 500)
          : "";

  // Checklist: a full replacement wins, otherwise apply the add/toggle/remove edits in order.
  let checklist = patch.checklist ? normalizeChecklistItems(patch.checklist) : parseJson<KanbanChecklistItem[]>(row.checklist, []);
  if (patch.checklistAdd?.length) {
    const additions = normalizeChecklistTexts(patch.checklistAdd).map((text) => ({ id: newId("chk"), text, done: false }));
    checklist = [...checklist, ...additions].slice(0, KANBAN_CHECKLIST_MAX);
  }
  if (patch.checklistToggle?.length) {
    const toggles = new Set(patch.checklistToggle);
    checklist = checklist.map((item) => (toggles.has(item.id) ? { ...item, done: !item.done } : item));
  }
  if (patch.checklistRemove?.length) {
    const removals = new Set(patch.checklistRemove);
    checklist = checklist.filter((item) => !removals.has(item.id));
  }

  const doneColumn = targetColumn.kind === "done";
  const doingColumn = targetColumn.kind === "doing";
  let startedAt = row.started_at ?? null;
  let completedAt = row.completed_at ?? null;
  if (moving) {
    if ((doingColumn || doneColumn) && !startedAt) startedAt = now;
    if (doneColumn) completedAt = now;
    else completedAt = null;
  }

  const statements: { sql: string; params?: unknown[] }[] = [
    {
      sql: `UPDATE kanban_cards SET title = ?, description = ?, priority = ?, labels = ?, checklist = ?,
              assignee = ?, due_at = ?, blocked = ?, blocked_reason = ?, estimate = ?, archived = ?,
              column_id = ?, updated_at = ?, started_at = ?, completed_at = ? WHERE id = ?`,
      params: [
        title,
        description,
        priority,
        JSON.stringify(labels),
        JSON.stringify(checklist),
        assignee,
        dueAt,
        blocked ? 1 : 0,
        blockedReason,
        estimate,
        archived ? 1 : 0,
        targetColumn.id,
        now,
        startedAt,
        completedAt,
        cardId,
      ],
    },
  ];
  const nextOrder = [...movingIds];
  nextOrder.splice(index, 0, cardId);
  nextOrder.forEach((id, position) => {
    statements.push({ sql: "UPDATE kanban_cards SET position = ? WHERE id = ?", params: [position, id] });
  });
  if (moving) {
    const sourceSiblings = (await columnCards(row.column_id)).map((card) => card.id).filter((id) => id !== cardId);
    sourceSiblings.forEach((id, position) => {
      statements.push({ sql: "UPDATE kanban_cards SET position = ? WHERE id = ?", params: [position, id] });
    });
  }
  await db.execMany(statements);

  if (moving) {
    await addEvent(row.board_id, cardId, "moved", actor, `Moved from ${currentColumn?.name ?? "—"} to ${targetColumn.name}`);
    if (doneColumn && !row.completed_at) await addEvent(row.board_id, cardId, "completed", actor, "Completed");
    if (!doneColumn && row.completed_at) await addEvent(row.board_id, cardId, "reopened", actor, "Reopened");
  }
  if (blocked !== (row.blocked === 1)) {
    await addEvent(
      row.board_id,
      cardId,
      blocked ? "blocked" : "unblocked",
      actor,
      blocked ? (blockedReason ? `Blocked: ${blockedReason}` : "Blocked") : "Unblocked",
    );
  }
  if (archived && row.archived !== 1) {
    await addEvent(row.board_id, cardId, "updated", actor, "Archived");
  }
  const changedFields = [
    patch.title !== undefined && title !== row.title ? "title" : null,
    patch.description !== undefined && description !== row.description ? "description" : null,
    patch.priority !== undefined && priority !== normalizePriority(row.priority) ? "priority" : null,
    patch.labels !== undefined ? "labels" : null,
    patch.assignee !== undefined && assignee !== row.assignee ? "assignee" : null,
    patch.dueAt !== undefined ? "due date" : null,
    patch.estimate !== undefined ? "estimate" : null,
    patch.checklist !== undefined || patch.checklistAdd?.length || patch.checklistToggle?.length || patch.checklistRemove?.length
      ? "checklist"
      : null,
  ].filter((entry): entry is string => Boolean(entry));
  if (changedFields.length && !moving) {
    await addEvent(row.board_id, cardId, "updated", actor, `Updated ${changedFields.join(", ")}`);
  }
  await touchBoard(row.board_id);

  const card = await getCard(cardId);
  const view = await getBoard(row.board_id);
  if (!card || !view) throw new Error("Could not read the card after updating it.");
  return { card, view };
}

export async function deleteCard(cardId: string): Promise<{ boardId: string; view: KanbanBoardView } | null> {
  const row = await db.get<CardRow>("SELECT * FROM kanban_cards WHERE id = ?", [cardId]);
  if (!row) return null;
  await db.execMany([
    { sql: "DELETE FROM kanban_card_events WHERE card_id = ?", params: [cardId] },
    { sql: "DELETE FROM kanban_cards WHERE id = ?", params: [cardId] },
  ]);
  const remaining = await columnCards(row.column_id);
  await renumberColumn(
    row.column_id,
    remaining.map((card) => card.id),
  );
  await touchBoard(row.board_id);
  const view = await getBoard(row.board_id);
  if (!view) return null;
  return { boardId: row.board_id, view };
}

export async function commentOnCard(
  cardId: string,
  text: string,
  actor = "agent",
): Promise<{ view: KanbanBoardView; events: KanbanEvent[] }> {
  const row = await db.get<CardRow>("SELECT * FROM kanban_cards WHERE id = ?", [cardId]);
  if (!row) throw new Error(`No card found with id “${cardId}”.`);
  const comment = requireText(text, "Comment", KANBAN_COMMENT_MAX);
  await addEvent(row.board_id, cardId, "commented", actor, comment);
  await touchBoard(row.board_id);
  const view = await getBoard(row.board_id);
  if (!view) throw new Error("Could not read the board.");
  return { view, events: await listCardEvents(cardId) };
}

/** Archive every card sitting in a "done" column, so a finished board can be reset. */
export async function archiveDone(boardId: string): Promise<{ archived: number; view: KanbanBoardView }> {
  const columns = await boardColumns(boardId);
  const doneIds = columns.filter((column) => column.kind === "done").map((column) => column.id);
  if (!doneIds.length) {
    const current = await getBoard(boardId);
    if (!current) throw new Error(`No board found with id “${boardId}”.`);
    return { archived: 0, view: current };
  }
  const placeholders = doneIds.map(() => "?").join(", ");
  const rows = await db.all<{ id: string }>(
    `SELECT id FROM kanban_cards WHERE board_id = ? AND archived = 0 AND column_id IN (${placeholders})`,
    [boardId, ...doneIds],
  );
  if (rows.length) {
    const now = Date.now();
    await db.execMany(
      rows.map((row) => ({
        sql: "UPDATE kanban_cards SET archived = 1, updated_at = ? WHERE id = ?",
        params: [now, row.id],
      })),
    );
    await touchBoard(boardId);
  }
  const view = await getBoard(boardId);
  if (!view) throw new Error(`No board found with id “${boardId}”.`);
  return { archived: rows.length, view };
}

/** All labels in use on a board, for the filter menu. */
export function boardLabels(cards: KanbanCard[]): string[] {
  const seen = new Map<string, string>();
  for (const card of cards) {
    for (const label of card.labels) {
      const key = label.toLowerCase();
      if (!seen.has(key)) seen.set(key, label);
    }
  }
  return [...seen.values()].toSorted((a, b) => a.localeCompare(b));
}
