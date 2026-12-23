import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, MessageSquare, Plus, Trash2, X } from "lucide-react";
import { api } from "../lib/api.ts";
import { confirmAction } from "../lib/confirm.tsx";
import { AppSelect } from "./AppSelect.tsx";
import { plural } from "../lib/plural.ts";
import {
  PRIORITY_OPTIONS,
  checklistProgress,
  timeAgo,
  toDateInput,
} from "../lib/kanban.ts";
import type {
  KanbanBoardView,
  KanbanCard,
  KanbanCardDraft,
  KanbanCardEvent,
  KanbanChecklistItem,
} from "../lib/types.ts";

interface KanbanCardDialogProps {
  board: KanbanBoardView;
  /** Existing card, or null to create a new one. */
  card: KanbanCard | null;
  defaultColumnId: string;
  onClose: () => void;
  onSaved: (view: KanbanBoardView) => void;
  onDeleted: (view: KanbanBoardView | null) => void;
  onError: (message: string) => void;
  onOpenChat?: (sessionId: string) => void;
}

function draftFrom(card: KanbanCard | null, columnId: string): KanbanCardDraft {
  return {
    title: card?.title ?? "",
    description: card?.description ?? "",
    columnId: card?.columnId ?? columnId,
    priority: card?.priority ?? "medium",
    labels: card?.labels ?? [],
    assignee: card?.assignee ?? "",
    dueAt: toDateInput(card?.dueAt ?? null),
    blocked: card?.blocked ?? false,
    blockedReason: card?.blockedReason ?? "",
    estimate: card?.estimate != null ? String(card.estimate) : "",
    checklist: card?.checklist ?? [],
  };
}

/** Card inspector: content and checklist on the left, the card's fields and activity on the right. */
export function KanbanCardDialog({
  board,
  card,
  defaultColumnId,
  onClose,
  onSaved,
  onDeleted,
  onError,
  onOpenChat,
}: KanbanCardDialogProps) {
  const isNew = !card;
  const [draft, setDraft] = useState<KanbanCardDraft>(() => draftFrom(card, defaultColumnId));
  const [events, setEvents] = useState<KanbanCardEvent[]>([]);
  const [comment, setComment] = useState("");
  const [labelInput, setLabelInput] = useState("");
  const [checkInput, setCheckInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const ids = useId();

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!card) return;
    let alive = true;
    void api
      .kanbanCard(card.id)
      .then((result) => {
        if (alive) setEvents(result.events);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [card]);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const column = board.columns.find((entry) => entry.id === draft.columnId) ?? board.columns[0];
  const progress = useMemo(() => checklistProgress(draft), [draft]);
  const dirty = useMemo(() => {
    if (isNew) return draft.title.trim().length > 0;
    const original = draftFrom(card, card.columnId);
    return (Object.keys(original) as (keyof KanbanCardDraft)[]).some(
      (key) => JSON.stringify(original[key]) !== JSON.stringify(draft[key]),
    );
  }, [card, draft, isNew]);

  const patch = (changes: Partial<KanbanCardDraft>) => setDraft((current) => ({ ...current, ...changes }));

  const addLabel = () => {
    const value = labelInput.trim();
    if (!value) return;
    if (draft.labels.some((label) => label.toLowerCase() === value.toLowerCase())) {
      setLabelInput("");
      return;
    }
    if (draft.labels.length >= 8) {
      onError("A card can carry at most 8 labels.");
      return;
    }
    patch({ labels: [...draft.labels, value.slice(0, 24)] });
    setLabelInput("");
  };

  const addChecklistItem = () => {
    const value = checkInput.trim();
    if (!value) return;
    const item: KanbanChecklistItem = { id: `new_${Date.now()}_${draft.checklist.length}`, text: value, done: false };
    patch({ checklist: [...draft.checklist, item] });
    setCheckInput("");
  };

  const save = async () => {
    if (!draft.title.trim()) {
      onError("A card needs a title.");
      titleRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: draft.title.trim(),
        description: draft.description,
        columnId: draft.columnId,
        priority: draft.priority,
        labels: draft.labels,
        assignee: draft.assignee.trim(),
        dueAt: draft.dueAt || null,
        blocked: draft.blocked,
        blockedReason: draft.blocked ? draft.blockedReason : "",
        estimate: draft.estimate.trim() === "" ? null : Number(draft.estimate),
      };
      const result = card
        ? await api.updateKanbanCard(card.id, { ...payload, checklist: draft.checklist })
        : await api.createKanbanCard(board.board.id, {
            ...payload,
            checklist: draft.checklist.map((item) => item.text),
          });
      onSaved(result.view);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!card) return;
    const confirmed = await confirmAction({
      title: "Delete this card?",
      message: `“${card.title}” and its activity log are removed permanently. Archiving keeps the history.`,
      confirmLabel: "Delete card",
      danger: true,
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      const result = await api.deleteKanbanCard(card.id);
      onDeleted(result.view);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const postComment = async () => {
    if (!card || !comment.trim()) return;
    setBusy(true);
    try {
      const result = await api.commentKanbanCard(card.id, comment.trim());
      setEvents(result.events);
      setComment("");
      onSaved(result.view);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="confirm-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="confirm-dialog kb-card-dialog" role="dialog" aria-modal="true" aria-labelledby={`${ids}-title`}>
        <header className="kb-dialog-head">
          <div className="kb-dialog-heading">
            <span className="kb-dialog-context">
              {isNew ? `New card in ${column?.name ?? "the board"}` : `${board.board.name} · ${column?.name ?? "—"}`}
            </span>
            <input
              id={`${ids}-title`}
              ref={titleRef}
              className="kb-title-input"
              value={draft.title}
              onChange={(event) => patch({ title: event.target.value })}
              placeholder="Card title"
              aria-label="Card title"
              maxLength={200}
            />
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>

        <div className="kb-card-dialog-body">
          <div className="kb-card-main">
            <div className="field">
              <label htmlFor={`${ids}-description`}>Description</label>
              <textarea
                id={`${ids}-description`}
                value={draft.description}
                onChange={(event) => patch({ description: event.target.value })}
                placeholder="What has to happen, the acceptance criteria, file paths, links."
                rows={6}
              />
            </div>

            <section className="kb-section">
              <div className="kb-section-head">
                <h3>Checklist</h3>
                {progress.total > 0 && (
                  <span className="kb-section-count">
                    {progress.done}/{progress.total} done
                  </span>
                )}
              </div>
              {draft.checklist.length > 0 && (
                <ul className="kb-checklist">
                  {draft.checklist.map((item) => (
                    <li key={item.id} className={item.done ? "done" : undefined}>
                      <label className="kb-check">
                        <input
                          type="checkbox"
                          checked={item.done}
                          onChange={() =>
                            patch({
                              checklist: draft.checklist.map((entry) =>
                                entry.id === item.id ? { ...entry, done: !entry.done } : entry,
                              ),
                            })
                          }
                        />
                        <span>{item.text}</span>
                      </label>
                      <button
                        className="icon-btn kb-row-remove"
                        aria-label={`Remove ${item.text}`}
                        onClick={() => patch({ checklist: draft.checklist.filter((entry) => entry.id !== item.id) })}
                      >
                        <X size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="kb-inline-add">
                <input
                  value={checkInput}
                  onChange={(event) => setCheckInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addChecklistItem();
                    }
                  }}
                  placeholder="Add a step"
                  aria-label="Add a checklist step"
                />
                <button className="btn" onClick={addChecklistItem} disabled={!checkInput.trim()}>
                  <Plus size={14} /> Add
                </button>
              </div>
            </section>

            {!isNew && (
              <section className="kb-section">
                <div className="kb-section-head">
                  <h3>Activity</h3>
                  <span className="kb-section-count">
                    {events.length ? plural(events.length, "entry", "entries") : "no entries yet"}
                  </span>
                </div>
                <div className="kb-inline-add">
                  <input
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void postComment();
                      }
                    }}
                    placeholder="Add a comment"
                    aria-label="Add a comment"
                  />
                  <button className="btn" onClick={() => void postComment()} disabled={!comment.trim() || busy}>
                    <MessageSquare size={14} /> Comment
                  </button>
                </div>
                {events.length > 0 && (
                  <ol className="kb-activity">
                    {events.map((event) => (
                      <li key={event.id} className={`kb-activity-row ${event.kind}`}>
                        <span className="kb-activity-dot" aria-hidden="true" />
                        <div className="kb-activity-text">
                          <p>{event.text}</p>
                          <span className="kb-activity-meta">
                            {event.actor === "agent" ? "Agent" : "You"} · {timeAgo(event.createdAt)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            )}
          </div>

          <aside className="kb-card-side">
            <div className="field">
              <label htmlFor={`${ids}-column`}>Column</label>
              <AppSelect
                id={`${ids}-column`}
                ariaLabel="Column"
                value={draft.columnId}
                options={board.columns.map((entry) => ({ value: entry.id, label: entry.name }))}
                onChange={(value) => patch({ columnId: value })}
              />
            </div>

            <div className="field">
              <label htmlFor={`${ids}-priority`}>Priority</label>
              <AppSelect
                id={`${ids}-priority`}
                ariaLabel="Priority"
                value={draft.priority}
                options={PRIORITY_OPTIONS}
                onChange={(value) => patch({ priority: value as KanbanCardDraft["priority"] })}
              />
            </div>

            <div className="field">
              <label htmlFor={`${ids}-assignee`}>Assignee</label>
              <input
                id={`${ids}-assignee`}
                value={draft.assignee}
                onChange={(event) => patch({ assignee: event.target.value })}
                placeholder="agent, a sub-agent or your name"
                maxLength={60}
              />
            </div>

            <div className="field">
              <label htmlFor={`${ids}-due`}>Due date</label>
              <input
                id={`${ids}-due`}
                type="date"
                value={draft.dueAt}
                onChange={(event) => patch({ dueAt: event.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor={`${ids}-estimate`}>Estimate</label>
              <input
                id={`${ids}-estimate`}
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={draft.estimate}
                onChange={(event) => patch({ estimate: event.target.value })}
                placeholder="Points or hours"
              />
            </div>

            <div className="field">
              <label>Labels</label>
              {draft.labels.length > 0 && (
                <div className="kb-label-editor">
                  {draft.labels.map((label) => (
                    <span className="kb-label" key={label}>
                      {label}
                      <button
                        aria-label={`Remove label ${label}`}
                        onClick={() => patch({ labels: draft.labels.filter((entry) => entry !== label) })}
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="kb-inline-add">
                <input
                  value={labelInput}
                  onChange={(event) => setLabelInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addLabel();
                    }
                  }}
                  placeholder="Add a label"
                  aria-label="Add a label"
                  maxLength={24}
                />
                <button className="icon-btn" onClick={addLabel} disabled={!labelInput.trim()} aria-label="Add label">
                  <Plus size={14} />
                </button>
              </div>
            </div>

            <div className="kb-switch-row">
              <span>Blocked</span>
              <input
                type="checkbox"
                className="switch"
                role="switch"
                checked={draft.blocked}
                onChange={(event) => patch({ blocked: event.target.checked })}
                aria-label="Blocked"
              />
            </div>
            {draft.blocked && (
              <div className="field">
                <label htmlFor={`${ids}-blocked`}>Waiting on</label>
                <input
                  id={`${ids}-blocked`}
                  value={draft.blockedReason}
                  onChange={(event) => patch({ blockedReason: event.target.value })}
                  placeholder="What has to happen first"
                  maxLength={500}
                />
              </div>
            )}

            {card?.sessionId && onOpenChat && (
              <button className="btn kb-side-action" onClick={() => onOpenChat(card.sessionId!)}>
                Open the chat that created this card
              </button>
            )}

            {card && (
              <dl className="kb-facts">
                <div>
                  <dt>Created</dt>
                  <dd>{timeAgo(card.createdAt)}</dd>
                </div>
                <div>
                  <dt>Updated</dt>
                  <dd>{timeAgo(card.updatedAt)}</dd>
                </div>
                {card.startedAt && (
                  <div>
                    <dt>Started</dt>
                    <dd>{timeAgo(card.startedAt)}</dd>
                  </div>
                )}
                {card.completedAt && (
                  <div>
                    <dt>Completed</dt>
                    <dd>{timeAgo(card.completedAt)}</dd>
                  </div>
                )}
              </dl>
            )}
          </aside>
        </div>

        <footer className="kb-dialog-foot">
          {!isNew && (
            <button className="btn danger kb-delete" onClick={() => void remove()} disabled={busy || saving}>
              <Trash2 size={14} /> Delete
            </button>
          )}
          <span className="kb-dialog-hint">
            {isNew ? "The card is saved on the board you have open." : dirty ? "Unsaved changes" : "Up to date"}
          </span>
          <button className="btn" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => void save()} disabled={saving || !dirty}>
            <Check size={14} /> {isNew ? "Create card" : "Save changes"}
          </button>
        </footer>
      </div>
    </div>
  );
}
