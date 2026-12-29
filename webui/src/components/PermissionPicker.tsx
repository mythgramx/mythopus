import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Plus, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
import { api } from "../lib/api.ts";
import type { PermissionMode, PermissionTool } from "../lib/types.ts";
import { PermissionModeDialog } from "./PermissionModeDialog.tsx";
import { confirmAction } from "../lib/confirm.tsx";

interface Props {
  /** Selected mode id. */
  value: string | null;
  onChange: (modeId: string) => void;
  /** The chat's current "don't ask again" tools, when this picker drives a chat. */
  sessionGrants?: string[];
  onResetSessionGrants?: () => void;
  disabled?: boolean;
}

/**
 * Permission mode selector that sits next to the workspace picker. It owns the mode catalogue so
 * Home and a chat never fetch it twice, and it can create/edit/delete custom modes in place.
 */
export function PermissionPicker({ value, onChange, sessionGrants = [], onResetSessionGrants, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const [modes, setModes] = useState<PermissionMode[]>([]);
  const [tools, setTools] = useState<PermissionTool[]>([]);
  const [grants, setGrants] = useState<string[]>([]);
  const [editing, setEditing] = useState<PermissionMode | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  const load = async () => {
    try {
      const payload = await api.permissions();
      setModes(payload.modes);
      setTools(payload.tools);
      setGrants(payload.grants);
    } catch {
      // The picker stays on its last known list; the send path still works.
    }
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const active = modes.find((mode) => mode.id === value) ?? modes[0] ?? null;
  const label = active?.name ?? "Permissions";

  const pick = (mode: PermissionMode) => {
    onChange(mode.id);
    setOpen(false);
  };

  const remove = async (mode: PermissionMode) => {
    const ok = await confirmAction({
      title: `Delete “${mode.name}”?`,
      message: "Chats using this mode fall back to Ask before running.",
      confirmLabel: "Delete mode",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deletePermissionMode(mode.id);
      await load();
      if (value === mode.id) onChange("ask");
    } catch {
      // Deleting a built-in is rejected by the server; the list stays unchanged.
    }
  };

  return (
    <div className="permission-picker" ref={wrap}>
      <button
        type="button"
        className="permission-picker-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        title={`Permission mode: ${label}`}
        onClick={() => {
          setOpen((prev) => !prev);
          if (!open) void load();
        }}
      >
        <ShieldCheck size={17} aria-hidden="true" />
        <span className="permission-picker-name">{label}</span>
        <ChevronDown className="permission-picker-chevron" size={15} aria-hidden="true" />
      </button>

      {open && (
        <div className="permission-menu" role="listbox" aria-label="Permission mode">
          <div className="permission-menu-head">Permission mode</div>
          {modes.map((mode) => (
            <div key={mode.id} className={`permission-menu-row ${mode.id === active?.id ? "is-active" : ""}`}>
              <button type="button" className="permission-menu-pick" role="option" aria-selected={mode.id === active?.id} onClick={() => pick(mode)}>
                <span className="permission-menu-check">{mode.id === active?.id ? <Check size={14} /> : null}</span>
                <span className="permission-menu-text">
                  <span className="permission-menu-name">
                    {mode.name}
                    {mode.builtin ? <span className="permission-menu-badge">built-in</span> : null}
                  </span>
                  <span className="permission-menu-desc">
                    {mode.description || (mode.toolCount ? `${mode.toolCount} tools need approval` : "No tool needs approval")}
                  </span>
                </span>
              </button>
              {!mode.builtin && (
                <div className="permission-menu-side">
                  <button
                    type="button"
                    className="icon-btn tiny"
                    title={`Edit ${mode.name}`}
                    onClick={() => {
                      setEditing(mode);
                      setDialogOpen(true);
                      setOpen(false);
                    }}
                  >
                    Edit
                  </button>
                  <button type="button" className="icon-btn tiny danger" title={`Delete ${mode.name}`} onClick={() => void remove(mode)}>
                    <Trash2 size={13} />
                  </button>
                </div>
              )}
            </div>
          ))}

          <div className="permission-menu-foot">
            <button
              type="button"
              className="permission-menu-action"
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
                setOpen(false);
              }}
            >
              <Plus size={14} /> New permission mode
            </button>
            {sessionGrants.length > 0 && onResetSessionGrants && (
              <button type="button" className="permission-menu-action" onClick={onResetSessionGrants}>
                <RotateCcw size={14} /> Reset this chat ({sessionGrants.length})
              </button>
            )}
            {grants.length > 0 && (
              <button
                type="button"
                className="permission-menu-action"
                onClick={async () => {
                  await api.resetPermissionGrants().catch(() => {});
                  await load();
                }}
              >
                <RotateCcw size={14} /> Reset all sessions ({grants.length})
              </button>
            )}
          </div>
        </div>
      )}

      {dialogOpen && (
        <PermissionModeDialog
          mode={editing}
          tools={tools}
          onClose={() => setDialogOpen(false)}
          onSaved={async (mode) => {
            setDialogOpen(false);
            await load();
            onChange(mode.id);
          }}
        />
      )}
    </div>
  );
}
