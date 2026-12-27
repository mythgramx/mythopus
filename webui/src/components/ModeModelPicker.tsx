import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";
import type { ModelInfo } from "../lib/types.ts";

/** One connected provider and the models it can serve. */
export interface ModeProviderGroup {
  id: string;
  name: string;
  isCustom: boolean;
  models: ModelInfo[];
}

export interface ModeModelValue {
  providerId: string;
  modelId: string;
}

interface ModeModelPickerProps {
  groups: ModeProviderGroup[];
  value: ModeModelValue | null;
  onChange: (value: ModeModelValue | null) => void;
  loading?: boolean;
}

interface Row {
  kind: "group" | "model" | "default";
  key: string;
  label: string;
  group?: ModeProviderGroup;
  model?: ModelInfo;
}

const PANEL_WIDTH = 380;

/** Searchable provider → model picker: only connected providers, grouped, one search field. */
export function ModeModelPicker({ groups, value, onChange, loading = false }: ModeModelPickerProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [style, setStyle] = useState<{ top: number; left: number; width: number } | null>(null);
  const adjusted = useRef(false);

  const label = useMemo(() => {
    if (!value) return "Chat's own model";
    const group = groups.find((entry) => entry.id === value.providerId);
    const model = group?.models.find((entry) => entry.id === value.modelId);
    return `${group?.name ?? value.providerId} · ${model?.name ?? value.modelId}`;
  }, [groups, value]);

  const rows = useMemo<Row[]>(() => {
    const q = query.trim().toLowerCase();
    const out: Row[] = [];
    if (!q) out.push({ kind: "default", key: "__default", label: "Chat's own model" });
    for (const group of groups) {
      const providerHit = !q || group.name.toLowerCase().includes(q) || group.id.toLowerCase().includes(q);
      const models = group.models.filter(
        (model) => providerHit || model.id.toLowerCase().includes(q) || model.name.toLowerCase().includes(q),
      );
      if (!models.length && q) continue;
      out.push({ kind: "group", key: `g:${group.id}`, label: group.name, group });
      for (const model of models) {
        out.push({ kind: "model", key: `${group.id}:${model.id}`, label: model.name, group, model });
      }
    }
    return out;
  }, [groups, query]);

  const selectable = rows.map((row, index) => (row.kind === "model" || row.kind === "default" ? index : -1));

  const openPanel = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const width = Math.min(PANEL_WIDTH, window.innerWidth - 24);
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      setStyle({ top: rect.bottom + 6, left, width });
    }
    setQuery("");
    setActive(selectable.find((index) => index >= 0) ?? 0);
    adjusted.current = false;
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !style || adjusted.current) return;
    adjusted.current = true;
    const height = panelRef.current?.offsetHeight ?? 0;
    const overflow = style.top + height - window.innerHeight + 12;
    if (overflow > 0) setStyle({ ...style, top: Math.max(12, style.top - height - 42 - overflow) });
  }, [open, style]);

  const pick = (row: Row) => {
    if (row.kind === "default") onChange(null);
    else if (row.kind === "model" && row.group && row.model) {
      onChange({ providerId: row.group.id, modelId: row.model.id });
    }
    setOpen(false);
  };

  const move = (direction: 1 | -1) => {
    if (!selectable.length) return;
    const order = selectable.filter((index) => index >= 0);
    const current = order.indexOf(active);
    const next = order[(current + direction + order.length) % order.length];
    setActive(next);
    document.querySelector<HTMLElement>(`[data-mode-model-row="${next}"]`)?.scrollIntoView({ block: "nearest" });
  };

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className="select-trigger mode-model-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openPanel())}
        title={label}
      >
        <span className="select-value">{loading ? "Loading models…" : label}</span>
        <ChevronDown size={14} className="select-caret" />
      </button>

      {open &&
        style &&
        createPortal(
          <div
            className="mode-model-panel"
            style={{ top: style.top, left: style.left, width: style.width }}
            ref={panelRef}
            role="listbox"
            aria-label="Model"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setOpen(false);
                triggerRef.current?.focus();
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                move(1);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                move(-1);
              } else if (event.key === "Enter") {
                event.preventDefault();
                const row = rows[active];
                if (row) pick(row);
              }
            }}
          >
            <div className="mode-model-search">
              <Search size={14} />
              <input
                ref={searchRef}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActive(0);
                }}
                placeholder="Search providers and models…"
                aria-label="Search providers and models"
              />
            </div>

            <div className="mode-model-list">
              {rows.map((row, index) => {
                if (row.kind === "group") {
                  const count = row.group?.models.length ?? 0;
                  return (
                    <div key={row.key} className="mode-model-group">
                      <span>{row.label}</span>
                      <span className="mode-model-count">
                        {row.group?.isCustom ? "custom" : "built-in"} · {count}
                      </span>
                    </div>
                  );
                }
                const selected =
                  row.kind === "default"
                    ? value === null
                    : value?.providerId === row.group?.id && value?.modelId === row.model?.id;
                return (
                  <button
                    type="button"
                    key={row.key}
                    data-mode-model-row={index}
                    className={`mode-model-item${active === index ? " active" : ""}${selected ? " selected" : ""}`}
                    onClick={() => pick(row)}
                    onPointerEnter={() => setActive(index)}
                    role="option"
                    aria-selected={selected}
                  >
                    <span className="mode-model-name">
                      {row.kind === "default" ? row.label : row.label}
                      {row.model && (
                        <span className="mode-model-id">
                          {row.model.id}
                          {row.model.contextWindow ? ` · ${Math.round(row.model.contextWindow / 1000)}k` : ""}
                        </span>
                      )}
                    </span>
                    {selected && <Check size={14} />}
                  </button>
                );
              })}

              {!rows.some((row) => row.kind !== "group") && (
                <p className="mode-model-empty">
                  {groups.length
                    ? "No provider or model matches that search."
                    : "No connected provider yet. Add an API key or a local server in Settings → Models."}
                </p>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
