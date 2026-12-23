import type { KanbanCard, KanbanChecklistItem, KanbanColumnKind, KanbanPriority } from "./types.ts";

export const PRIORITY_OPTIONS: { value: KanbanPriority; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
];

export const PRIORITY_LABEL: Record<KanbanPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};

export const COLUMN_KIND_OPTIONS: { value: KanbanColumnKind; label: string }[] = [
  { value: "backlog", label: "Backlog" },
  { value: "todo", label: "To do" },
  { value: "doing", label: "In progress" },
  { value: "review", label: "Review" },
  { value: "done", label: "Done" },
];

export const COLUMN_KIND_LABEL: Record<KanbanColumnKind, string> = {
  backlog: "Backlog",
  todo: "To do",
  doing: "In progress",
  review: "Review",
  done: "Done",
};

/** `2026-03-04` in local time, the format a date input expects. */
export function toDateInput(value: number | null): string {
  if (!value) return "";
  const date = new Date(value);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function startOfDay(value: number): number {
  const date = new Date(value);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** “Today”, “Tomorrow”, “Yesterday”, “Mar 4”, or “Mar 4, 2027” for another year. */
export function formatDueDate(dueAt: number, now = Date.now()): string {
  const days = Math.round((startOfDay(dueAt) - startOfDay(now)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  const date = new Date(dueAt);
  const label = `${MONTHS[date.getMonth()]} ${date.getDate()}`;
  return date.getFullYear() === new Date(now).getFullYear() ? label : `${label}, ${date.getFullYear()}`;
}

export type DueState = "none" | "overdue" | "soon" | "later";

export function dueState(dueAt: number | null, now = Date.now()): DueState {
  if (!dueAt) return "none";
  if (startOfDay(dueAt) < startOfDay(now)) return "overdue";
  if (dueAt - now <= 2 * 86_400_000) return "soon";
  return "later";
}

/** Compact “time since” for activity rows: now, 4m, 3h, 2d, then a date. */
export function timeAgo(value: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - value) / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDueDate(value, now);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export type WipState = "none" | "ok" | "at" | "over";

export function wipState(count: number, limit: number | null): WipState {
  if (limit == null) return "none";
  if (count > limit) return "over";
  if (count === limit) return "at";
  return "ok";
}

export interface KanbanFilters {
  query: string;
  priority: KanbanPriority | "all";
  label: string | "all";
  assignee: string | "all";
  only: "all" | "blocked" | "overdue" | "unassigned";
}

export const EMPTY_FILTERS: KanbanFilters = {
  query: "",
  priority: "all",
  label: "all",
  assignee: "all",
  only: "all",
};

export function filtersActive(filters: KanbanFilters): boolean {
  return (
    filters.query.trim().length > 0 ||
    filters.priority !== "all" ||
    filters.label !== "all" ||
    filters.assignee !== "all" ||
    filters.only !== "all"
  );
}

export function matchesFilters(card: KanbanCard, filters: KanbanFilters, now = Date.now()): boolean {
  const query = filters.query.trim().toLowerCase();
  if (query) {
    const haystack = `${card.title} ${card.description} ${card.labels.join(" ")} ${card.assignee}`.toLowerCase();
    if (!haystack.includes(query)) return false;
  }
  if (filters.priority !== "all" && card.priority !== filters.priority) return false;
  if (filters.label !== "all" && !card.labels.some((label) => label.toLowerCase() === filters.label.toLowerCase())) {
    return false;
  }
  if (filters.assignee !== "all" && card.assignee !== filters.assignee) return false;
  if (filters.only === "blocked" && !card.blocked) return false;
  if (filters.only === "overdue" && dueState(card.dueAt, now) !== "overdue") return false;
  if (filters.only === "unassigned" && card.assignee) return false;
  return true;
}

export function checklistProgress(card: { checklist: KanbanChecklistItem[] }): { done: number; total: number } {
  return { done: card.checklist.filter((item) => item.done).length, total: card.checklist.length };
}

/** Assignees in use, sorted, for the filter menu. */
export function boardAssignees(cards: KanbanCard[]): string[] {
  return [...new Set(cards.map((card) => card.assignee).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

export function boardLabels(cards: KanbanCard[]): string[] {
  const seen = new Map<string, string>();
  for (const card of cards) {
    for (const label of card.labels) {
      const key = label.toLowerCase();
      if (!seen.has(key)) seen.set(key, label);
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}
