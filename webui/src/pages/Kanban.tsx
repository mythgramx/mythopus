import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Archive,
  ArrowLeft,
  Check,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  SquareKanban,
  TriangleAlert,
  X,
} from "lucide-react";
import { api } from "../lib/api.ts";
import { confirmAction } from "../lib/confirm.tsx";
import { connectGlobal } from "../lib/ws.ts";
import { plural } from "../lib/plural.ts";
import { AppSelect } from "../components/AppSelect.tsx";
import { KanbanCard } from "../components/KanbanCard.tsx";
import { KanbanCardDialog } from "../components/KanbanCardDialog.tsx";
import { KanbanBoardDialog } from "../components/KanbanBoardDialog.tsx";
import {
  EMPTY_FILTERS,
  PRIORITY_OPTIONS,
  boardAssignees,
  boardLabels,
  filtersActive,
  matchesFilters,
  wipState,
} from "../lib/kanban.ts";
import type { KanbanFilters } from "../lib/kanban.ts";
import type {
  KanbanBoardSummary,
  KanbanBoardView,
  KanbanCard as KanbanCardRecord,
  KanbanPriority,
  KanbanTemplate,
} from "../lib/types.ts";

const ONLY_OPTIONS: { id: KanbanFilters["only"]; label: string }[] = [
  { id: "all", label: "All" },
  { id: "blocked", label: "Blocked" },
  { id: "overdue", label: "Overdue" },
  { id: "unassigned", label: "Unassigned" },
];

export function KanbanPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const boardId = params.get("board");

  const [boards, setBoards] = useState<KanbanBoardSummary[]>([]);
  const [templates, setTemplates] = useState<KanbanTemplate[]>([]);
  const [view, setView] = useState<KanbanBoardView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filters, setFilters] = useState<KanbanFilters>(EMPTY_FILTERS);
  const [dragCard, setDragCard] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ columnId: string; index: number } | null>(null);
  const [cardDialog, setCardDialog] = useState<{ cardId: string | null; columnId: string } | null>(null);
  const [boardDialog, setBoardDialog] = useState<{ mode: "create" | "edit" } | null>(null);
  const [quickAdd, setQuickAdd] = useState<{ columnId: string; text: string } | null>(null);
  const [live, setLive] = useState("");
  const dragRef = useRef<string | null>(null);
  const boardRef = useRef<string | null>(boardId);

  dragRef.current = dragCard;
  boardRef.current = boardId;

  const refreshBoards = useCallback(async () => {
    try {
      const data = await api.kanban();
      setBoards(data.boards);
      setTemplates(data.templates);
    } catch {
      // The board itself already reported the failure; a stale switcher is harmless.
    }
  }, []);

  const loadBoard = useCallback(async (id: string) => {
    const next = await api.kanbanBoard(id);
    setView(next);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const data = await api.kanban();
        setBoards(data.boards);
        setTemplates(data.templates);
        if (!boardId && data.boards.length) {
          setParams({ board: data.boards[0].id }, { replace: true });
        }
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    })();
    // Runs once: the board id comes from the URL, and the effect below follows it.
  }, []);

  useEffect(() => {
    if (!boardId) {
      setView(null);
      return;
    }
    let alive = true;
    void loadBoard(boardId).catch((err) => {
      if (alive) setError((err as Error).message);
    });
    return () => {
      alive = false;
    };
  }, [boardId, loadBoard]);

  // The agent writes to the board through its own tools; the open page follows along.
  useEffect(
    () =>
      connectGlobal((event) => {
        if (event.type !== "kanban" || dragRef.current) return;
        const id = boardRef.current;
        if (!id || (event.id && event.id !== id)) return;
        void loadBoard(id).catch(() => undefined);
        void refreshBoards();
      }),
    [loadBoard, refreshBoards],
  );

  const applyView = (next: KanbanBoardView) => {
    setView(next);
    void refreshBoards();
  };

  const columns = view?.columns ?? [];
  const cards = view?.cards ?? [];
  const labelChoices = useMemo(() => view?.labels ?? boardLabels(cards), [view, cards]);
  const assigneeChoices = useMemo(() => boardAssignees(cards), [cards]);
  const visibleCards = useMemo(
    () => cards.filter((card) => matchesFilters(card, filters)),
    [cards, filters],
  );
  const filtered = filtersActive(filters);

  const columnCards = (columnId: string, source: KanbanCardRecord[] = cards) =>
    source.filter((card) => card.columnId === columnId);

  const translateIndex = (columnId: string, visibleIndex: number): number => {
    const full = columnCards(columnId);
    const visible = full.filter((card) => matchesFilters(card, filters));
    if (visibleIndex >= visible.length) return full.length;
    const anchor = visible[visibleIndex];
    return full.findIndex((card) => card.id === anchor.id);
  };

  const moveCard = async (cardId: string, columnId: string, index: number) => {
    if (!view) return;
    const column = view.columns.find((entry) => entry.id === columnId);
    const card = view.cards.find((entry) => entry.id === cardId);
    if (!column || !card) return;
    if (card.columnId === columnId) {
      const full = columnCards(columnId);
      const from = full.findIndex((entry) => entry.id === cardId);
      if (from !== -1 && from < index) index -= 1;
    }
    setView((current) => {
      if (!current) return current;
      const others = current.cards.filter((entry) => entry.id !== cardId);
      const target = others.filter((entry) => entry.columnId === columnId);
      target.splice(Math.min(index, target.length), 0, { ...card, columnId });
      const rest = others.filter((entry) => entry.columnId !== columnId);
      return {
        ...current,
        cards: [
          ...target.map((entry, position) => ({ ...entry, position })),
          ...rest,
        ],
      };
    });
    try {
      const result = await api.updateKanbanCard(cardId, { columnId, position: index });
      applyView(result.view);
      setLive(`Moved “${card.title}” to ${column.name}.`);
    } catch (err) {
      setError((err as Error).message);
      if (boardId) void loadBoard(boardId).catch(() => undefined);
    }
  };

  const keyboardMove = (card: KanbanCardRecord, direction: "left" | "right" | "up" | "down") => {
    if (!view) return;
    const index = view.columns.findIndex((column) => column.id === card.columnId);
    if (index < 0) return;
    if (direction === "left" || direction === "right") {
      const target = view.columns[index + (direction === "left" ? -1 : 1)];
      if (!target) return;
      void moveCard(card.id, target.id, columnCards(target.id).length);
      return;
    }
    const full = columnCards(card.columnId);
    const position = full.findIndex((entry) => entry.id === card.id);
    const next = position + (direction === "up" ? -1 : 1);
    if (next < 0 || next >= full.length) return;
    void moveCard(card.id, card.columnId, next);
  };

  const addCard = async (columnId: string, title: string) => {
    if (!view) return;
    try {
      const result = await api.createKanbanCard(view.board.id, { columnId, title });
      applyView(result.view);
      setLive(`Added “${title}”.`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const archiveDone = async () => {
    if (!view) return;
    const done = view.columns.filter((column) => column.kind === "done");
    const count = view.cards.filter((card) => done.some((column) => column.id === card.columnId)).length;
    if (!count) {
      setNotice("There is nothing in a done column to archive.");
      return;
    }
    const confirmed = await confirmAction({
      title: "Archive the done cards?",
      message: `${plural(count, "card")} leave the board. They are archived, not deleted, and their activity stays in the database.`,
      confirmLabel: "Archive cards",
    });
    if (!confirmed) return;
    try {
      const result = await api.archiveKanbanDone(view.board.id);
      applyView(result.view);
      setNotice(`Archived ${plural(result.archived, "card")}.`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const currentBoard = boards.find((board) => board.id === boardId) ?? view?.board ?? null;
  const dialogCard = cardDialog?.cardId ? cards.find((card) => card.id === cardDialog.cardId) ?? null : null;
  const stats = view?.stats;

  if (loading) {
    return (
      <div className="page">
        <header className="page-topbar">
          <button className="page-back" onClick={() => navigate(-1)} title="Back">
            <ArrowLeft size={17} />
            <span>Back</span>
          </button>
          <div className="page-heading">
            <h1>Board</h1>
            <p>Loading the boards…</p>
          </div>
        </header>
        <main className="page-body kb-body">
          <div className="kb-skeleton" aria-label="Loading the board">
            {Array.from({ length: 4 }).map((_, index) => (
              <div className="kb-skeleton-column" key={index}>
                <span />
                <span />
                <span />
              </div>
            ))}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="page">
      <header className="page-topbar">
        <button className="page-back" onClick={() => navigate(-1)} title="Back">
          <ArrowLeft size={17} />
          <span>Back</span>
        </button>
        <div className="page-heading">
          <h1>{currentBoard?.name ?? "Board"}</h1>
          <p>{currentBoard?.description || "Track work in columns. The agent can add, move and comment on cards."}</p>
        </div>
        <div className="page-topbar-actions">
          <button className="btn" onClick={() => setBoardDialog({ mode: "create" })}>
            <Plus size={15} /> New board
          </button>
          <button
            className="btn primary"
            disabled={!view}
            onClick={() => view && setCardDialog({ cardId: null, columnId: view.columns[0]?.id ?? "" })}
          >
            <Plus size={15} /> New card
          </button>
        </div>
      </header>

      <main className="page-body kb-body">
        {error && (
          <div className="kb-banner alert" role="alert">
            <TriangleAlert size={14} />
            <span>{error}</span>
            <button className="icon-btn" onClick={() => setError(null)} aria-label="Dismiss error">
              <X size={14} />
            </button>
          </div>
        )}
        {notice && (
          <div className="kb-banner">
            <Check size={14} />
            <span>{notice}</span>
            <button className="icon-btn" onClick={() => setNotice(null)} aria-label="Dismiss message">
              <X size={14} />
            </button>
          </div>
        )}

        {!boards.length && !view ? (
          <div className="kb-empty">
            <div className="kb-empty-mark" aria-hidden="true">
              <SquareKanban size={20} />
            </div>
            <h2>No boards yet</h2>
            <p>
              A board holds the work the agent and you share: cards move left to right, and the agent can create,
              move and comment on them with its kanban tools.
            </p>
            <button className="btn primary" onClick={() => setBoardDialog({ mode: "create" })}>
              <Plus size={15} /> Create the first board
            </button>
          </div>
        ) : (
          <>
            <div className="kb-toolbar">
              <AppSelect
                className="kb-board-switch"
                ariaLabel="Board"
                value={boardId ?? ""}
                options={boards.map((board) => ({
                  value: board.id,
                  label: `${board.name} · ${board.cardCount}`,
                }))}
                onChange={(value) => setParams({ board: value })}
                placeholder="Choose a board"
              />
              <div className="search kb-search">
                <Search size={15} />
                <input
                  value={filters.query}
                  onChange={(event) => setFilters({ ...filters, query: event.target.value })}
                  placeholder="Search cards"
                  aria-label="Search cards"
                />
              </div>
              <AppSelect
                ariaLabel="Priority filter"
                value={filters.priority}
                options={[{ value: "all", label: "Any priority" }, ...PRIORITY_OPTIONS]}
                onChange={(value) => setFilters({ ...filters, priority: value as KanbanPriority | "all" })}
              />
              <AppSelect
                ariaLabel="Label filter"
                value={filters.label}
                options={[{ value: "all", label: "Any label" }, ...labelChoices.map((label) => ({ value: label, label }))]}
                onChange={(value) => setFilters({ ...filters, label: value })}
              />
              <AppSelect
                ariaLabel="Assignee filter"
                value={filters.assignee}
                options={[
                  { value: "all", label: "Anyone" },
                  ...assigneeChoices.map((name) => ({ value: name, label: name })),
                ]}
                onChange={(value) => setFilters({ ...filters, assignee: value })}
              />
              <div className="segmented" role="group" aria-label="Show only">
                {ONLY_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    aria-pressed={filters.only === option.id}
                    className={`segmented-item${filters.only === option.id ? " active" : ""}`}
                    onClick={() => setFilters({ ...filters, only: option.id })}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              {filtered && (
                <button className="btn kb-clear" onClick={() => setFilters(EMPTY_FILTERS)}>
                  Clear
                </button>
              )}
              <div className="kb-toolbar-end">
                <button className="icon-btn" onClick={() => void archiveDone()} title="Archive the done cards">
                  <Archive size={16} />
                </button>
                <button
                  className="icon-btn"
                  onClick={() => setBoardDialog({ mode: "edit" })}
                  title="Board settings"
                  aria-label="Board settings"
                >
                  <Settings2 size={16} />
                </button>
                <button
                  className="icon-btn"
                  onClick={() => boardId && void loadBoard(boardId).catch((err) => setError((err as Error).message))}
                  title="Refresh"
                  aria-label="Refresh"
                >
                  <RefreshCw size={16} />
                </button>
              </div>
            </div>

            {stats && (
              <div className="kb-stats">
                <span className="kb-stat">
                  <span>Cards</span>
                  <strong>{stats.total}</strong>
                </span>
                <span className="kb-stat">
                  <span>In progress</span>
                  <strong>{stats.inProgress}</strong>
                </span>
                <span className="kb-stat">
                  <span>Done this week</span>
                  <strong>{stats.done7d}</strong>
                </span>
                <span className="kb-stat">
                  <span>Blocked</span>
                  <strong>{stats.blocked}</strong>
                </span>
                <span className="kb-stat">
                  <span>Overdue</span>
                  <strong className={stats.overdue ? "warn" : undefined}>{stats.overdue}</strong>
                </span>
                <span className="kb-stat">
                  <span>Avg cycle</span>
                  <strong>{stats.avgCycleHours == null ? "—" : `${stats.avgCycleHours}h`}</strong>
                </span>
                {filtered && (
                  <span className="kb-filter-note">
                    Showing {visibleCards.length} of {stats.total}
                  </span>
                )}
              </div>
            )}

            <div className="kb-scroller">
              {columns.map((column) => {
                const all = columnCards(column.id);
                const visible = visibleCards.filter((card) => card.columnId === column.id);
                const wip = wipState(all.length, column.wipLimit);
                const percent =
                  column.wipLimit == null ? 0 : Math.min(100, Math.round((all.length / column.wipLimit) * 100));
                return (
                  <section
                    className={`kb-column${dropTarget?.columnId === column.id ? " over" : ""}`}
                    key={column.id}
                    aria-label={`${column.name}, ${plural(all.length, "card")}`}
                    onDragOver={(event) => {
                      event.preventDefault();
                      if (!dragCard) return;
                      const list = event.currentTarget.querySelector(".kb-column-list");
                      const cardEls = list ? Array.from(list.querySelectorAll<HTMLElement>(".kb-card")) : [];
                      let index = cardEls.length;
                      for (let position = 0; position < cardEls.length; position += 1) {
                        const rect = cardEls[position].getBoundingClientRect();
                        if (event.clientY < rect.top + rect.height / 2) {
                          index = position;
                          break;
                        }
                      }
                      setDropTarget({ columnId: column.id, index });
                    }}
                    onDragLeave={(event) => {
                      if (event.currentTarget.contains(event.relatedTarget as Node)) return;
                      setDropTarget((current) => (current?.columnId === column.id ? null : current));
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      const cardId = dragCard ?? event.dataTransfer.getData("text/plain");
                      const index = dropTarget?.columnId === column.id ? dropTarget.index : all.length;
                      setDragCard(null);
                      setDropTarget(null);
                      if (cardId) void moveCard(cardId, column.id, translateIndex(column.id, index));
                    }}
                  >
                    <header className="kb-column-head">
                      <div className="kb-column-title">
                        <span className="kb-column-name">{column.name}</span>
                        <span className={`kb-column-count ${wip}`}>
                          {all.length}
                          {column.wipLimit != null ? `/${column.wipLimit}` : ""}
                        </span>
                      </div>
                      <div className="kb-column-actions">
                        <button
                          className="icon-btn"
                          onClick={() => setQuickAdd({ columnId: column.id, text: "" })}
                          aria-label={`Add a card to ${column.name}`}
                        >
                          <Plus size={15} />
                        </button>
                      </div>
                      {column.wipLimit != null && (
                        <span className={`kb-wip-meter ${wip}`} aria-hidden="true">
                          <i style={{ width: `${percent}%` }} />
                        </span>
                      )}
                    </header>

                    <div className="kb-column-list">
                      {visible.map((card, index) => (
                        <div className="kb-slot" key={card.id}>
                          {dropTarget?.columnId === column.id && dropTarget.index === index && <div className="kb-drop-line" />}
                          <KanbanCard
                            card={card}
                            columnName={column.name}
                            dragging={dragCard === card.id}
                            onOpen={() => setCardDialog({ cardId: card.id, columnId: column.id })}
                            onDragStart={(event) => {
                              event.dataTransfer.setData("text/plain", card.id);
                              event.dataTransfer.effectAllowed = "move";
                              setDragCard(card.id);
                            }}
                            onDragEnd={() => {
                              setDragCard(null);
                              setDropTarget(null);
                            }}
                            onKeyMove={(direction) => keyboardMove(card, direction)}
                          />
                        </div>
                      ))}
                      {dropTarget?.columnId === column.id && dropTarget.index >= visible.length && (
                        <div className="kb-drop-line" />
                      )}
                      {!visible.length && (
                        <p className="kb-column-empty">
                          {filtered ? "No card matches the filters." : "Nothing here yet."}
                        </p>
                      )}
                    </div>

                    <div className="kb-column-foot">
                      {quickAdd?.columnId === column.id ? (
                        <div className="kb-quick-add">
                          <textarea
                            autoFocus
                            rows={2}
                            value={quickAdd.text}
                            onChange={(event) => setQuickAdd({ columnId: column.id, text: event.target.value })}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" && !event.shiftKey) {
                                event.preventDefault();
                                const title = quickAdd.text.trim();
                                if (title) void addCard(column.id, title);
                                setQuickAdd(null);
                              }
                              if (event.key === "Escape") setQuickAdd(null);
                            }}
                            placeholder="Card title, then Enter"
                            aria-label={`New card in ${column.name}`}
                          />
                          <div className="kb-quick-add-actions">
                            <button
                              className="btn primary sm"
                              disabled={!quickAdd.text.trim()}
                              onClick={() => {
                                const title = quickAdd.text.trim();
                                if (title) void addCard(column.id, title);
                                setQuickAdd(null);
                              }}
                            >
                              Add card
                            </button>
                            <button className="btn sm" onClick={() => setQuickAdd(null)}>
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button className="kb-add-card" onClick={() => setQuickAdd({ columnId: column.id, text: "" })}>
                          <Plus size={14} /> Add card
                        </button>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          </>
        )}

        <p className="kb-live" role="status" aria-live="polite">
          {live}
        </p>
      </main>

      {cardDialog && view && (!cardDialog.cardId || dialogCard) && (
        <KanbanCardDialog
          board={view}
          card={dialogCard}
          defaultColumnId={cardDialog.columnId}
          onClose={() => setCardDialog(null)}
          onSaved={(next) => {
            applyView(next);
            setCardDialog(null);
            setNotice(cardDialog.cardId ? "Card saved." : "Card added to the board.");
          }}
          onDeleted={(next) => {
            if (next) applyView(next);
            setCardDialog(null);
            setNotice("Card deleted.");
          }}
          onError={(message) => setError(message)}
          onOpenChat={(sessionId) => navigate(`/chat/session=${sessionId}`)}
        />
      )}

      {boardDialog && (
        <KanbanBoardDialog
          board={boardDialog.mode === "edit" ? view : null}
          templates={templates}
          onClose={() => setBoardDialog(null)}
          onSaved={(next) => {
            applyView(next);
            setBoardDialog(null);
            setParams({ board: next.board.id }, { replace: true });
            setNotice("Board saved.");
          }}
          onDeleted={() => {
            setBoardDialog(null);
            setView(null);
            void refreshBoards();
            const remaining = boards.filter((board) => board.id !== boardId);
            if (remaining.length) setParams({ board: remaining[0].id }, { replace: true });
            else setParams({}, { replace: true });
            setNotice("Board deleted.");
          }}
          onError={(message) => setError(message)}
        />
      )}
    </div>
  );
}
