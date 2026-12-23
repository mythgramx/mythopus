import type { DragEvent, KeyboardEvent } from "react";
import {
  CalendarClock,
  GripVertical,
  ListChecks,
  MessageSquare,
  OctagonAlert,
  UserRound,
} from "lucide-react";
import type { KanbanCard as KanbanCardRecord } from "../lib/types.ts";
import { PRIORITY_LABEL, checklistProgress, dueState, formatDueDate } from "../lib/kanban.ts";

export type KanbanMove = "left" | "right" | "up" | "down";

interface KanbanCardProps {
  card: KanbanCardRecord;
  columnName: string;
  dragging: boolean;
  onOpen: () => void;
  onDragStart: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
  onKeyMove: (direction: KanbanMove) => void;
}

const KEY_DIRECTIONS: Record<string, KanbanMove> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

/**
 * One board card. The whole card is the drag handle and the open target; Alt + arrows move it for
 * keyboard and touch users, so dragging is never the only way to reorder.
 */
export function KanbanCard({ card, columnName, dragging, onOpen, onDragStart, onDragEnd, onKeyMove }: KanbanCardProps) {
  const progress = checklistProgress(card);
  const due = dueState(card.dueAt);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpen();
      return;
    }
    const direction = event.altKey ? KEY_DIRECTIONS[event.key] : undefined;
    if (direction) {
      event.preventDefault();
      onKeyMove(direction);
    }
  };

  const label = [
    card.title,
    `${PRIORITY_LABEL[card.priority]} priority`,
    `in ${columnName}`,
    card.blocked ? "blocked" : null,
    card.dueAt ? `due ${formatDueDate(card.dueAt)}` : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div
      className={`kb-card${dragging ? " dragging" : ""}${card.blocked ? " blocked" : ""}`}
      role="button"
      tabIndex={0}
      draggable
      aria-label={label}
      data-priority={card.priority}
      onClick={onOpen}
      onKeyDown={handleKeyDown}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      <span className="kb-card-rail" aria-hidden="true" />
      <div className="kb-card-head">
        <span className="kb-card-title">{card.title}</span>
        <GripVertical className="kb-card-grip" size={13} aria-hidden="true" />
      </div>

      {card.labels.length > 0 && (
        <div className="kb-card-labels">
          {card.labels.slice(0, 3).map((labelText) => (
            <span className="kb-label" key={labelText}>
              {labelText}
            </span>
          ))}
          {card.labels.length > 3 && <span className="kb-label more">+{card.labels.length - 3}</span>}
        </div>
      )}

      {(card.blocked ||
        card.dueAt ||
        progress.total > 0 ||
        card.assignee ||
        card.commentCount > 0 ||
        card.estimate != null) && (
        <div className="kb-card-meta">
          {card.blocked && (
            <span className="kb-meta blocked" title={card.blockedReason || "Blocked"}>
              <OctagonAlert size={12} aria-hidden="true" />
              Blocked
            </span>
          )}
          {progress.total > 0 && (
            <span className={`kb-meta${progress.done === progress.total ? " done" : ""}`}>
              <ListChecks size={12} aria-hidden="true" />
              {progress.done}/{progress.total}
            </span>
          )}
          {card.dueAt && (
            <span className={`kb-meta due ${due}`}>
              <CalendarClock size={12} aria-hidden="true" />
              {formatDueDate(card.dueAt)}
            </span>
          )}
          {card.assignee && (
            <span className="kb-meta assignee" title={`Assigned to ${card.assignee}`}>
              <UserRound size={12} aria-hidden="true" />
              {card.assignee}
            </span>
          )}
          {card.commentCount > 0 && (
            <span className="kb-meta">
              <MessageSquare size={12} aria-hidden="true" />
              {card.commentCount}
            </span>
          )}
          {card.estimate != null && (
            <span className="kb-meta estimate" title={`Estimate ${card.estimate}`}>
              {card.estimate}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
