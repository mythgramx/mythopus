/** Shared formatting and lookup helpers for the kanban tools. */

import { findBoard, getBoard } from "../kanban/store.ts";
import type { KanbanBoard, KanbanBoardView, KanbanCard, KanbanColumn, KanbanPriority } from "../kanban/types.ts";

const PRIORITY_LABEL: Record<KanbanPriority, string> = {
  low: "low",
  medium: "medium",
  high: "high",
  urgent: "urgent",
};

/** `2026-01-04` in local time, matching how the board stores a due date. */
export function formatDue(dueAt: number | null): string {
  if (!dueAt) return "";
  const date = new Date(dueAt);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function checklistProgress(card: KanbanCard): string {
  if (!card.checklist.length) return "";
  return `${card.checklist.filter((item) => item.done).length}/${card.checklist.length}`;
}

/** One line per card: everything the agent needs to decide its next call, nothing it does not. */
export function cardLine(card: KanbanCard, column: KanbanColumn | undefined): string {
  const parts = [`${card.id}  ${card.title}`];
  const meta: string[] = [];
  meta.push(column ? `column=${column.name}` : `column=${card.columnId}`);
  meta.push(`priority=${PRIORITY_LABEL[card.priority]}`);
  if (card.labels.length) meta.push(`labels=${card.labels.join(", ")}`);
  if (card.assignee) meta.push(`assignee=${card.assignee}`);
  if (card.dueAt) meta.push(`due=${formatDue(card.dueAt)}`);
  const progress = checklistProgress(card);
  if (progress) meta.push(`checklist=${progress}`);
  if (card.estimate != null) meta.push(`estimate=${card.estimate}`);
  if (card.blocked) meta.push(`blocked=${card.blockedReason || "yes"}`);
  if (card.commentCount) meta.push(`comments=${card.commentCount}`);
  parts.push(`  ${meta.join(" · ")}`);
  if (card.description) {
    const description = card.description.replace(/\s+/g, " ").trim();
    parts.push(`  ${description.length > 220 ? `${description.slice(0, 220)}…` : description}`);
  }
  return parts.join("\n");
}

export function columnUsage(column: KanbanColumn, cards: KanbanCard[]): string {
  const count = cards.filter((card) => card.columnId === column.id).length;
  const limit = column.wipLimit == null ? "" : ` / ${column.wipLimit} WIP`;
  return `${count}${limit}`;
}

export function boardSummaryLine(board: KanbanBoard): string {
  return `${board.id}  ${board.name}${board.description ? ` — ${board.description}` : ""}`;
}

export interface BoardLookup {
  board?: KanbanBoard;
  view?: KanbanBoardView;
  error?: string;
}

/** Accept a board id or name; return the error text the model should read when neither resolves. */
export async function lookupBoard(idOrName: string): Promise<BoardLookup> {
  const board = await findBoard(idOrName);
  if (!board) {
    return {
      error: `No board found for “${idOrName}”. Call kanban_list_boards to see the board ids and names.`,
    };
  }
  const view = await getBoard(board.id);
  if (!view) return { error: `Board “${board.name}” could not be read.` };
  return { board, view };
}

/** Resolve a column by id, exact name or semantic kind, so the agent can say "done". */
export function resolveColumn(view: KanbanBoardView, value: string | undefined): KanbanColumn | undefined {
  const text = (value ?? "").trim();
  if (!text) return undefined;
  const byId = view.columns.find((column) => column.id === text);
  if (byId) return byId;
  const lower = text.toLowerCase();
  return (
    view.columns.find((column) => column.name.toLowerCase() === lower) ??
    view.columns.find((column) => column.kind === lower) ??
    view.columns.find((column) => column.name.toLowerCase().includes(lower))
  );
}

export function columnChoices(view: KanbanBoardView): string {
  return view.columns.map((column) => `${column.name} (${column.id}, ${column.kind})`).join("; ");
}

export function boardLink(boardId: string): string {
  return `/kanban?board=${boardId}`;
}
