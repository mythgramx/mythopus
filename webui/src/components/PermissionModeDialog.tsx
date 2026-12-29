import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api.ts";
import type { PermissionMode, PermissionTool } from "../lib/types.ts";

interface Props {
  /** Mode being edited, or null to create one. Built-ins are read-only. */
  mode: PermissionMode | null;
  tools: PermissionTool[];
  onClose: () => void;
  onSaved: (mode: PermissionMode) => void;
}

/** Create or edit a custom permission mode: a name, an optional description and the gated tools. */
export function PermissionModeDialog({ mode, tools, onClose, onSaved }: Props) {
  const [name, setName] = useState(mode?.name ?? "");
  const [description, setDescription] = useState(mode?.description ?? "");
  const [selected, setSelected] = useState<Set<string>>(new Set(mode?.tools ?? ["shall_tool"]));
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return tools;
    return tools.filter((tool) => tool.name.toLowerCase().includes(needle) || tool.description.toLowerCase().includes(needle));
  }, [query, tools]);

  const toggle = (tool: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(tool)) next.delete(tool);
      else next.add(tool);
      return next;
    });
  };

  const save = async () => {
    if (!name.trim()) {
      setError("Enter a name for this permission mode.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const body = { name: name.trim(), description: description.trim(), tools: [...selected] };
      const result = mode ? await api.updatePermissionMode(mode.id, body) : await api.createPermissionMode(body);
      onSaved(result.mode);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="confirm-overlay" role="presentation" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="permission-dialog" role="dialog" aria-modal="true" aria-label={mode ? "Edit permission mode" : "New permission mode"}>
        <div className="permission-dialog-head">
          <h2>{mode ? "Edit permission mode" : "New permission mode"}</h2>
          <p className="hint">Pick the tools that must wait for your approval before the agent runs them.</p>
        </div>

        <label className="field">
          <span>Name</span>
          <input
            autoFocus
            value={name}
            maxLength={60}
            placeholder="e.g. Read-only research"
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <label className="field">
          <span>Description (optional)</span>
          <input
            value={description}
            maxLength={300}
            placeholder="What this mode protects"
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>

        <div className="permission-tool-head">
          <span>Tools that need approval</span>
          <span className="permission-tool-count">{selected.size} selected</span>
        </div>
        <input
          className="permission-tool-search"
          value={query}
          placeholder="Search tools…"
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="permission-tool-list">
          {filtered.map((tool) => (
            <label key={tool.name} className="permission-tool-row">
              <input type="checkbox" checked={selected.has(tool.name)} onChange={() => toggle(tool.name)} />
              <span className="permission-tool-name">{tool.name}</span>
              <span className="permission-tool-desc">{tool.description}</span>
            </label>
          ))}
          {!filtered.length && <div className="empty-state compact">No tool matches “{query}”.</div>}
        </div>

        {error && <div className="permission-dialog-error" role="alert">{error}</div>}

        <div className="permission-dialog-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn primary" disabled={saving} onClick={() => void save()}>
            {saving ? "Saving…" : mode ? "Save changes" : "Create mode"}
          </button>
        </div>
      </div>
    </div>
  );
}
