import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Moon, Sun, Trash2, X } from "lucide-react";
import { confirmAction } from "../lib/confirm.tsx";
import {
  customColorKeys,
  customColorLabel,
  customThemeById,
  defaultCustomColors,
  deleteCustomTheme,
  deriveCustomTokens,
  normalizeHex,
  readCurrentColors,
  saveCustomTheme,
} from "../lib/customTheme.ts";
import { THEME_PALETTES, type ResolvedTheme, type ThemeColors } from "../lib/theme.ts";

interface Props {
  editingId: string | null;
  seedMode: ResolvedTheme;
  onClose: () => void;
  onSaved: (id: string) => void;
}

const MODES: Array<{ id: ResolvedTheme; label: string; icon: typeof Sun }> = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
];

function initialDrafts(colors: ThemeColors): Record<keyof ThemeColors, string> {
  return { ...colors };
}

export function CustomThemeDialog({ editingId, seedMode, onClose, onSaved }: Props) {
  const editing = editingId ? customThemeById(editingId) : null;
  const initialMode = editing?.mode ?? seedMode;
  const initialColors = editing?.colors ?? readCurrentColors(initialMode);
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(editing?.name ?? `My ${initialMode} theme`);
  const [description, setDescription] = useState(editing?.description ?? `A custom ${initialMode} palette.`);
  const [mode, setMode] = useState<ResolvedTheme>(initialMode);
  const [colors, setColors] = useState<ThemeColors>(initialColors);
  const [drafts, setDrafts] = useState<Record<keyof ThemeColors, string>>(() => initialDrafts(initialColors));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      nameRef.current?.focus();
      nameRef.current?.select();
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy]);

  const previewTokens = useMemo(() => {
    try {
      return deriveCustomTokens(colors, mode);
    } catch {
      return deriveCustomTokens(defaultCustomColors(mode), mode);
    }
  }, [colors, mode]);

  const chooseMode = (next: ResolvedTheme) => {
    if (next === mode) return;
    setMode(next);
    const starter = defaultCustomColors(next);
    setColors(starter);
    setDrafts(initialDrafts(starter));
    setName((current) => (current === `My ${mode} theme` ? `My ${next} theme` : current));
    setDescription((current) => (current === `A custom ${mode} palette.` ? `A custom ${next} palette.` : current));
    setError(null);
  };

  const changeColor = (key: keyof ThemeColors, value: string) => {
    setDrafts((current) => ({ ...current, [key]: value }));
    const normalized = normalizeHex(value);
    if (normalized) {
      setColors((current) => ({ ...current, [key]: normalized }));
      setError(null);
    }
  };

  const settleColor = (key: keyof ThemeColors) => {
    const normalized = normalizeHex(drafts[key]);
    if (!normalized) {
      setError(`${customColorLabel(key)} needs a six-digit hex colour, for example #3366ff.`);
      setDrafts((current) => ({ ...current, [key]: colors[key] }));
      return;
    }
    setDrafts((current) => ({ ...current, [key]: normalized }));
    setColors((current) => ({ ...current, [key]: normalized }));
  };

  const save = () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setError("Give the custom theme a name.");
      return;
    }
    const next = {} as ThemeColors;
    for (const key of customColorKeys()) {
      const normalized = normalizeHex(drafts[key]);
      if (!normalized) {
        setError(`${customColorLabel(key)} needs a six-digit hex colour, for example #3366ff.`);
        return;
      }
      next[key] = normalized;
    }
    try {
      const record = saveCustomTheme({
        id: editingId ?? undefined,
        name: cleanName,
        description,
        mode,
        colors: next,
        reservedNames: THEME_PALETTES.map((palette) => palette.name),
      });
      onSaved(record.id);
    } catch (caught) {
      setError((caught as Error).message);
    }
  };

  const remove = async () => {
    if (!editingId) return;
    const confirmed = await confirmAction({
      title: "Delete custom theme?",
      message: `“${editing?.name ?? "This theme"}” will be removed from this browser. A built-in palette takes its place if it was active.`,
      confirmLabel: "Delete theme",
      danger: true,
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      deleteCustomTheme(editingId);
      onClose();
    } catch (caught) {
      setError((caught as Error).message);
      setBusy(false);
    }
  };

  const coreKeys = customColorKeys().slice(0, 4);
  const statusKeys = customColorKeys().slice(4);

  return (
    <div
      className="confirm-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        className="confirm-dialog custom-theme-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={editing ? "Edit custom theme" : "Create custom theme"}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="custom-theme-dialog-head">
          <div>
            <div className="confirm-title">{editing ? "Edit custom theme" : "Create custom theme"}</div>
            <p className="custom-theme-lead">
              Choose seven anchor colours. Surfaces, borders, status colours, code and terminal ANSI colours are derived
              from them and checked for contrast.
            </p>
          </div>
          <button className="icon-btn" onClick={onClose} title="Close" aria-label="Close" disabled={busy}>
            <X size={16} />
          </button>
        </div>

        <div className="custom-theme-layout">
          <div className="custom-theme-fields">
            <div className="field">
              <label htmlFor="custom-theme-name">Name</label>
              <input
                id="custom-theme-name"
                ref={nameRef}
                value={name}
                maxLength={40}
                placeholder="e.g. Harbour at dusk"
                onChange={(event) => setName(event.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="custom-theme-description">Description (optional)</label>
              <textarea
                id="custom-theme-description"
                value={description}
                maxLength={160}
                rows={2}
                placeholder="What this palette feels like"
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>

            <div className="custom-theme-mode">
              <span className="custom-theme-section-label">Mode</span>
              <div className="segmented" role="group" aria-label="Custom theme mode">
                {MODES.map((option) => {
                  const Icon = option.icon;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      className={mode === option.id ? "active" : ""}
                      aria-pressed={mode === option.id}
                      onClick={() => chooseMode(option.id)}
                    >
                      <Icon size={13} /> {option.label}
                    </button>
                  );
                })}
              </div>
              <span className="custom-theme-mode-hint">Switching mode loads that side's starter colours.</span>
            </div>

            <div>
              <span className="custom-theme-section-label">Core colours</span>
              <div className="custom-theme-color-grid">
                {coreKeys.map((key) => (
                  <ColorField
                    key={key}
                    field={key}
                    value={colors[key]}
                    draft={drafts[key]}
                    onChange={(value) => changeColor(key, value)}
                    onSettle={() => settleColor(key)}
                  />
                ))}
              </div>
            </div>

            <div>
              <span className="custom-theme-section-label">Status colours</span>
              <div className="custom-theme-color-grid">
                {statusKeys.map((key) => (
                  <ColorField
                    key={key}
                    field={key}
                    value={colors[key]}
                    draft={drafts[key]}
                    onChange={(value) => changeColor(key, value)}
                    onSettle={() => settleColor(key)}
                  />
                ))}
              </div>
            </div>

            {error && <div className="error-box">{error}</div>}
          </div>

          <aside className="custom-theme-preview" style={previewTokens as CSSProperties} aria-label="Custom theme preview">
            <div className="custom-theme-preview-top">
              <span className="custom-theme-preview-dot" />
              <span className="custom-theme-preview-dot" />
              <span className="custom-theme-preview-dot" />
            </div>
            <div className="custom-theme-preview-title">{name.trim() || "Untitled theme"}</div>
            <p className="custom-theme-preview-muted">A quiet surface, a clear accent, readable type.</p>
            <div className="custom-theme-preview-card">
              <strong>Surface card</strong>
              <span className="custom-theme-preview-muted">Derived border and muted text.</span>
              <div className="custom-theme-preview-actions">
                <span className="custom-theme-preview-button">Primary</span>
                <span className="custom-theme-preview-chip">Accent</span>
              </div>
            </div>
            <div className="custom-theme-preview-status">
              <span className="danger">Danger</span>
              <span className="warn">Warning</span>
              <span className="ok">Success</span>
            </div>
          </aside>
        </div>

        <div className="confirm-actions custom-theme-actions">
          {editingId && (
            <button className="btn danger custom-theme-delete" onClick={() => void remove()} disabled={busy}>
              <Trash2 size={14} /> Delete
            </button>
          )}
          <button className="btn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={busy}>
            {editing ? "Save theme" : "Create theme"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ColorField({
  field,
  value,
  draft,
  onChange,
  onSettle,
}: {
  field: keyof ThemeColors;
  value: string;
  draft: string;
  onChange: (value: string) => void;
  onSettle: () => void;
}) {
  const label = customColorLabel(field);
  return (
    <div className="field">
      <label htmlFor={`custom-theme-${field}`}>{label}</label>
      <div className="custom-theme-color-row">
        <label className="custom-theme-swatch" style={{ background: value }} title={`Choose ${label.toLowerCase()} colour`}>
          <input
            id={`custom-theme-${field}-picker`}
            type="color"
            value={value}
            aria-label={`${label} colour`}
            onChange={(event) => onChange(event.target.value)}
          />
        </label>
        <input
          id={`custom-theme-${field}`}
          className="custom-theme-hex"
          value={draft}
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => onChange(event.target.value)}
          onBlur={onSettle}
        />
      </div>
    </div>
  );
}
