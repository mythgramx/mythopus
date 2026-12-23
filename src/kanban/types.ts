/** Kanban board records, view shapes and the board templates the UI and the agent share. */

export type KanbanPriority = "low" | "medium" | "high" | "urgent";

export const KANBAN_PRIORITIES: KanbanPriority[] = ["low", "medium", "high", "urgent"];

export function normalizePriority(value: unknown): KanbanPriority {
  return value === "low" || value === "high" || value === "urgent" ? value : "medium";
}

/** Semantic column role, so tools can reason about "the doing column" without matching names. */
export type KanbanColumnKind = "backlog" | "todo" | "doing" | "review" | "done";

export const KANBAN_COLUMN_KINDS: KanbanColumnKind[] = ["backlog", "todo", "doing", "review", "done"];

export function normalizeColumnKind(value: unknown): KanbanColumnKind {
  return value === "backlog" || value === "doing" || value === "review" || value === "done" ? value : "todo";
}

export interface KanbanBoard {
  id: string;
  name: string;
  description: string;
  template: string;
  /** When true a move that would exceed a column's WIP limit is rejected instead of only flagged. */
  wipEnforced: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface KanbanColumn {
  id: string;
  boardId: string;
  name: string;
  kind: KanbanColumnKind;
  position: number;
  wipLimit: number | null;
}

export interface KanbanChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface KanbanCard {
  id: string;
  boardId: string;
  columnId: string;
  position: number;
  title: string;
  description: string;
  priority: KanbanPriority;
  labels: string[];
  checklist: KanbanChecklistItem[];
  assignee: string;
  dueAt: number | null;
  blocked: boolean;
  blockedReason: string;
  estimate: number | null;
  /** Chat that created the card, so the UI can open it. */
  sessionId: string | null;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
  startedAt: number | null;
  completedAt: number | null;
  /** Number of comments in the activity log, computed on read. */
  commentCount: number;
}

export type KanbanEventKind =
  | "created"
  | "moved"
  | "updated"
  | "commented"
  | "blocked"
  | "unblocked"
  | "completed"
  | "reopened";

export interface KanbanEvent {
  id: string;
  boardId: string;
  cardId: string;
  kind: KanbanEventKind;
  actor: string;
  text: string;
  createdAt: number;
}

export interface KanbanStats {
  total: number;
  inProgress: number;
  done7d: number;
  blocked: number;
  overdue: number;
  /** Mean hours from the first "doing" move to completion, over recent completed cards. */
  avgCycleHours: number | null;
}

export interface KanbanBoardView {
  board: KanbanBoard;
  columns: KanbanColumn[];
  cards: KanbanCard[];
  stats: KanbanStats;
}

export interface KanbanBoardSummary extends KanbanBoard {
  cardCount: number;
  doneCount: number;
  blockedCount: number;
}

export interface KanbanColumnInput {
  /** Existing column id; omitted columns are created. */
  id?: string;
  name: string;
  kind?: KanbanColumnKind;
  wipLimit?: number | null;
}

export interface KanbanCardInput {
  boardId: string;
  columnId?: string;
  title: string;
  description?: string;
  priority?: KanbanPriority;
  labels?: string[];
  checklist?: string[];
  assignee?: string;
  /** Epoch milliseconds, or a `YYYY-MM-DD` calendar day. */
  dueAt?: number | string | null;
  blocked?: boolean;
  blockedReason?: string;
  estimate?: number | null;
  sessionId?: string | null;
  actor?: string;
}

export interface KanbanCardPatch {
  title?: string;
  description?: string;
  columnId?: string;
  position?: number;
  priority?: KanbanPriority;
  labels?: string[];
  checklist?: KanbanChecklistItem[];
  checklistAdd?: string[];
  checklistToggle?: string[];
  checklistRemove?: string[];
  assignee?: string;
  /** Epoch milliseconds, a `YYYY-MM-DD` calendar day, or an empty string to clear it. */
  dueAt?: number | string | null;
  blocked?: boolean;
  blockedReason?: string;
  estimate?: number | null;
  archived?: boolean;
  actor?: string;
}

export interface KanbanTemplate {
  id: string;
  name: string;
  description: string;
  columns: { name: string; kind: KanbanColumnKind; wipLimit: number | null }[];
}

/** Starter boards. A template only seeds columns; it never writes cards. */
export const KANBAN_TEMPLATES: KanbanTemplate[] = [
  {
    id: "software",
    name: "Software",
    description: "Backlog through review, with a WIP limit on the working column.",
    columns: [
      { name: "Backlog", kind: "backlog", wipLimit: null },
      { name: "Ready", kind: "todo", wipLimit: null },
      { name: "In progress", kind: "doing", wipLimit: 3 },
      { name: "Review", kind: "review", wipLimit: 4 },
      { name: "Done", kind: "done", wipLimit: null },
    ],
  },
  {
    id: "content",
    name: "Content",
    description: "Ideas to published, with drafting and editing as separate stages.",
    columns: [
      { name: "Ideas", kind: "backlog", wipLimit: null },
      { name: "Drafting", kind: "todo", wipLimit: null },
      { name: "Writing", kind: "doing", wipLimit: 2 },
      { name: "Editing", kind: "review", wipLimit: 3 },
      { name: "Published", kind: "done", wipLimit: null },
    ],
  },
  {
    id: "research",
    name: "Research",
    description: "Questions, sources, investigation and findings.",
    columns: [
      { name: "Questions", kind: "backlog", wipLimit: null },
      { name: "Sources", kind: "todo", wipLimit: null },
      { name: "Investigating", kind: "doing", wipLimit: 3 },
      { name: "Findings", kind: "review", wipLimit: null },
      { name: "Answered", kind: "done", wipLimit: null },
    ],
  },
  {
    id: "blank",
    name: "Blank",
    description: "Three columns to rename as you like.",
    columns: [
      { name: "To do", kind: "todo", wipLimit: null },
      { name: "Doing", kind: "doing", wipLimit: null },
      { name: "Done", kind: "done", wipLimit: null },
    ],
  },
];

export function findTemplate(id: string | undefined | null): KanbanTemplate {
  return KANBAN_TEMPLATES.find((template) => template.id === id) ?? KANBAN_TEMPLATES[0];
}

export const KANBAN_BOARD_NAME_MAX = 80;
export const KANBAN_BOARD_DESCRIPTION_MAX = 400;
export const KANBAN_COLUMN_NAME_MAX = 40;
export const KANBAN_CARD_TITLE_MAX = 200;
export const KANBAN_CARD_DESCRIPTION_MAX = 20_000;
export const KANBAN_LABEL_MAX = 24;
export const KANBAN_LABELS_MAX = 8;
export const KANBAN_COMMENT_MAX = 4_000;
export const KANBAN_COLUMNS_MAX = 12;
export const KANBAN_CHECKLIST_MAX = 40;
