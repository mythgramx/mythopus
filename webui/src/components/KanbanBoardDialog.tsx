import { useEffect, useId, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { api } from "../lib/api.ts";
import { confirmAction } from "../lib/confirm.tsx";
import { AppSelect } from "./AppSelect.tsx";
import { COLUMN_KIND_OPTIONS } from "../lib/kanban.ts";
import type { KanbanBoardView, KanbanColumnDraft, KanbanColumnKind, KanbanTemplate } from "../lib/types.ts";

interface KanbanBoardDialogProps {
  /** Existing board, or null to create one. */
  board: KanbanBoardView | null;
  templates: KanbanTemplate[];
  onClose: () => void;
  onSaved: (view: KanbanBoardView) => void;
  onDeleted: () => void;
  onError: (message: string) => void;
}

interface ColumnDraft {
  key: string;
  id?: string;
  name: string;
  kind: KanbanColumnKind;
  wipLimit: string;
}

let keySeed = 0;
function nextKey(): string {
  keySeed += 1;
  return `col_${keySeed}`;
}

function columnsFrom(board: KanbanBoardView | null, template: KanbanTemplate | undefined): ColumnDraft[] {
  if (board) {
    return board.columns.map((column) => ({
      key: nextKey(),
      id: column.id,
      name: column.name,
      kind: column.kind,
      wipLimit: column.wipLimit == null ? "" : String(column.wipLimit),
    }));
  }
  return (template?.columns ?? []).map((column) => ({
    key: nextKey(),
    name: column.name,
    kind: column.kind,
    wipLimit: column.wipLimit == null ? "" : String(column.wipLimit),
  }));
}

/** Board settings: name, description, WIP enforcement and the column set. */
export function KanbanBoardDialog({
  board,
  templates,
  onClose,
  onSaved,
  onDeleted,
  onError,
}: KanbanBoardDialogProps) {
  const isNew = !board;
  const [name, setName] = useState(board?.board.name ?? "");
  const [description, setDescription] = useState(board?.board.description ?? "");
  const [template, setTemplate] = useState(templates[0]?.id ?? "software");
  const [wipEnforced, setWipEnforced] = useState(board?.board.wipEnforced ?? false);
  const [columns, setColumns] = useState<ColumnDraft[]>(() =>
    columnsFrom(board, templates.find((entry) => entry.id === (templates[0]?.id ?? "software"))),
  );
  const [saving, setSaving] = useState(false);
  const ids = useId();

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const chooseTemplate = (id: string) => {
    setTemplate(id);
    setColumns(columnsFrom(null, templates.find((entry) => entry.id === id)));
  };

  const updateColumn = (key: string, changes: Partial<ColumnDraft>) =>
    setColumns((current) => current.map((column) => (column.key === key ? { ...column, ...changes } : column)));

  const moveColumn = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= columns.length) return;
    setColumns((current) => {
      const next = [...current];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const save = async () => {
    if (!name.trim()) {
      onError("A board needs a name.");
      return;
    }
    if (!columns.length || columns.some((column) => !column.name.trim())) {
      onError("Every column needs a name.");
      return;
    }
    const payload: KanbanColumnDraft[] = columns.map((column) => ({
      id: column.id,
      name: column.name.trim(),
      kind: column.kind,
      wipLimit: column.wipLimit.trim() === "" ? null : Number(column.wipLimit),
    }));
    setSaving(true);
    try {
      const view = board
        ? await api.updateKanbanBoard(board.board.id, {
            name: name.trim(),
            description,
            wipEnforced,
            columns: payload,
          })
        : await api.createKanbanBoard({
            name: name.trim(),
            description,
            template,
            wipEnforced,
            columns: payload,
          });
      onSaved(view);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const removeBoard = async () => {
    if (!board) return;
    const confirmed = await confirmAction({
      title: "Delete this board?",
      message: `“${board.board.name}”, its ${board.stats.total} card(s) and their activity are deleted permanently.`,
      confirmLabel: "Delete board",
      danger: true,
    });
    if (!confirmed) return;
    setSaving(true);
    try {
      await api.deleteKanbanBoard(board.board.id);
      onDeleted();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const templateInfo = templates.find((entry) => entry.id === template);

  return (
    <div
      className="confirm-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="confirm-dialog kb-board-dialog" role="dialog" aria-modal="true" aria-labelledby={`${ids}-title`}>
        <header className="kb-dialog-head">
          <div className="kb-dialog-heading">
            <span className="kb-dialog-context">{isNew ? "New board" : "Board settings"}</span>
            <h2 id={`${ids}-title`}>{isNew ? "Start a board" : board.board.name}</h2>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>

        <div className="kb-board-dialog-body">
          <div className="field">
            <label htmlFor={`${ids}-name`}>Name</label>
            <input
              id={`${ids}-name`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="What this board tracks"
              maxLength={80}
            />
          </div>

          <div className="field">
            <label htmlFor={`${ids}-description`}>Description</label>
            <input
              id={`${ids}-description`}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="One line for the board header"
              maxLength={400}
            />
          </div>

          {isNew && (
            <div className="field">
              <label htmlFor={`${ids}-template`}>Template</label>
              <AppSelect
                id={`${ids}-template`}
                ariaLabel="Template"
                value={template}
                options={templates.map((entry) => ({ value: entry.id, label: entry.name }))}
                onChange={chooseTemplate}
              />
              {templateInfo && <p className="kb-hint">{templateInfo.description}</p>}
            </div>
          )}

          <div className="kb-switch-row">
            <div>
              <span>Enforce WIP limits</span>
              <p className="kb-hint">
                Off: an over-limit column is flagged. On: a move or a new card that would exceed the limit is rejected.
              </p>
            </div>
            <input
              type="checkbox"
              className="switch"
              role="switch"
              checked={wipEnforced}
              onChange={(event) => setWipEnforced(event.target.checked)}
              aria-label="Enforce WIP limits"
            />
          </div>

          <section className="kb-section">
            <div className="kb-section-head">
              <h3>Columns</h3>
              <span className="kb-section-count">{columns.length} of 12</span>
            </div>
            <ul className="kb-column-editor">
              {columns.map((column, index) => (
                <li key={column.key}>
                  <div className="kb-column-editor-main">
                    <input
                      value={column.name}
                      onChange={(event) => updateColumn(column.key, { name: event.target.value })}
                      aria-label={`Column ${index + 1} name`}
                      maxLength={40}
                      placeholder="Column name"
                    />
                    <AppSelect
                      ariaLabel={`Column ${index + 1} role`}
                      value={column.kind}
                      options={COLUMN_KIND_OPTIONS}
                      onChange={(value) => updateColumn(column.key, { kind: value as KanbanColumnKind })}
                      className="kb-kind-select"
                    />
                    <input
                      className="kb-wip-input"
                      value={column.wipLimit}
                      onChange={(event) => updateColumn(column.key, { wipLimit: event.target.value })}
                      inputMode="numeric"
                      aria-label={`Column ${index + 1} WIP limit`}
                      placeholder="WIP"
                    />
                  </div>
                  <div className="kb-column-editor-actions">
                    <button
                      className="icon-btn"
                      onClick={() => moveColumn(index, -1)}
                      disabled={index === 0}
                      aria-label={`Move ${column.name} left`}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      className="icon-btn"
                      onClick={() => moveColumn(index, 1)}
                      disabled={index === columns.length - 1}
                      aria-label={`Move ${column.name} right`}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      className="icon-btn"
                      onClick={() => setColumns((current) => current.filter((entry) => entry.key !== column.key))}
                      disabled={columns.length <= 1}
                      aria-label={`Remove ${column.name}`}
                    >
                      <X size={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="kb-editor-foot">
              <button
                className="btn"
                onClick={() =>
                  setColumns((current) => [...current, { key: nextKey(), name: "", kind: "todo", wipLimit: "" }])
                }
                disabled={columns.length >= 12}
              >
                <Plus size={14} /> Add column
              </button>
              {!isNew && (
                <p className="kb-hint">
                  Removing a column moves its cards to the first column. Renaming keeps them in place.
                </p>
              )}
            </div>
          </section>
        </div>

        <footer className="kb-dialog-foot">
          {!isNew && (
            <button className="btn danger kb-delete" onClick={() => void removeBoard()} disabled={saving}>
              <Trash2 size={14} /> Delete board
            </button>
          )}
          <span className="kb-dialog-hint" />
          <button className="btn" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => void save()} disabled={saving}>
            {isNew ? "Create board" : "Save board"}
          </button>
        </footer>
      </div>
    </div>
  );
}
