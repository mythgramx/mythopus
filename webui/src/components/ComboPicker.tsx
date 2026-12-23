import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Layers, Search } from "lucide-react";
import type { Combo } from "../lib/types.ts";

interface Props {
  combos: Combo[];
  comboId?: string | null;
  onSelect: (comboId: string | null) => void;
  onOpen?: () => void;
}

export function ComboPicker({ combos, comboId = null, onSelect, onOpen }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const active = comboId ? combos.find((combo) => combo.id === comboId) ?? null : null;
  const globalSelected = !active;
  const needle = query.trim().toLocaleLowerCase();
  const results = needle
    ? combos.filter((combo) => combo.name.toLocaleLowerCase().includes(needle))
    : combos;

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const close = (restoreFocus = false) => {
    setOpen(false);
    setQuery("");
    if (restoreFocus) requestAnimationFrame(() => button.current?.focus());
  };

  const choose = (id: string | null) => {
    onSelect(id);
    close(true);
  };

  if (combos.length === 0) return null;

  return (
    <div className="combo-select-wrap" ref={wrap}>
      <button
        ref={button}
        type="button"
        className="chip combo-chip"
        title="Provider combo for this chat"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Choose provider combo"
        onClick={(event) => {
          event.stopPropagation();
          const next = !open;
          setOpen(next);
          setQuery("");
          if (next) onOpen?.();
        }}
      >
        <Layers size={16} aria-hidden="true" />
        <span className="combo-chip-label">{active?.name ?? "Global fallbacks"}</span>
        <ChevronDown className="combo-chip-chevron" size={12} aria-hidden="true" />
      </button>

      {open && (
        <div
          className="combo-menu"
          role="dialog"
          aria-label="Choose a provider combo"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              close(true);
            }
          }}
        >
          <label className="combo-search">
            <Search size={14} aria-hidden="true" />
            <input
              ref={search}
              value={query}
              placeholder="Search combos…"
              aria-label="Search combos"
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && results[0]) {
                  event.preventDefault();
                  choose(results[0].id);
                }
              }}
            />
          </label>

          <div className="combo-menu-list" role="listbox" aria-label="Provider combos">
            {!needle && (
              <button
                type="button"
                role="option"
                aria-selected={globalSelected}
                className={`combo-option${globalSelected ? " selected" : ""}`}
                onClick={() => choose(null)}
              >
                <Layers className="combo-option-icon" size={14} aria-hidden="true" />
                <span>Global fallbacks</span>
                {globalSelected && <Check className="combo-option-check" size={14} aria-hidden="true" />}
              </button>
            )}

            {results.map((combo) => (
              <button
                type="button"
                role="option"
                aria-selected={combo.id === comboId}
                className={`combo-option${combo.id === comboId ? " selected" : ""}`}
                key={combo.id}
                onClick={() => choose(combo.id)}
              >
                <Layers className="combo-option-icon" size={14} aria-hidden="true" />
                <span>{combo.name}</span>
                {combo.id === comboId && <Check className="combo-option-check" size={14} aria-hidden="true" />}
              </button>
            ))}

            {needle && results.length === 0 && (
              <div className="combo-empty">No combos match “{query.trim()}”.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
