import { useEffect, useRef, useState } from "react";
import { api, formatBytes } from "../lib/api.ts";
import { isMobileInput } from "../lib/device.ts";
import {
  voiceErrorMessage,
  voiceRecognitionConstructor,
  voiceTranscript,
  type VoiceRecognition,
} from "../lib/speechRecognition.ts";
import type {
  Attachment,
  Combo,
  Mode,
  PinnedAgent,
  PromptContextItem,
  PromptContextSelection,
  TaskMode,
} from "../lib/types.ts";
import {
  ArrowUp,
  AudioLines,
  ChevronDown,
  Folder,
  FolderOpen,
  ListChecks,
  ListPlus,
  MessageCircle,
  Network,
  Paperclip,
  Square,
  X,
} from "lucide-react";
import { AppSelect } from "./AppSelect.tsx";
import { ComboPicker } from "./ComboPicker.tsx";
import { ModeIcon } from "./ModeIcon.tsx";
import { ModelPicker } from "./ModelPicker.tsx";
import { Logo } from "./Logo.tsx";
import { PermissionPicker } from "./PermissionPicker.tsx";
import { PromptApps } from "./PromptApps.tsx";
import { PromptContextChips, usePromptContextPalette } from "./PromptContext.tsx";
import { ProviderLogo, type ProviderLogoSource } from "./ProviderLogo.tsx";
import { StopPebble } from "./StopPebble.tsx";
import { WorkspacePicker } from "./WorkspacePicker.tsx";

interface Props {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (text: string, attachments: Attachment[], context?: PromptContextSelection[]) => void;
  busy?: boolean;
  onAbort?: () => void;
  workspace: string;
  onWorkspaceChange: (path: string) => void;
  providerId: string | null;
  providerName?: string | null;
  provider?: ProviderLogoSource | null;
  modelId: string | null;
  onModelSelect: (providerId: string, modelId: string) => void;
  combos?: Combo[];
  comboId?: string | null;
  onComboSelect?: (comboId: string | null) => void;
  taskMode?: TaskMode;
  onTaskModeChange?: (mode: TaskMode) => void;
  /** Permission mode: which tools wait for the user's approval before they run. */
  permissionMode?: string | null;
  onPermissionModeChange?: (modeId: string) => void;
  /** Tools already approved for this chat, so the picker can offer a reset. */
  permissionSessionGrants?: string[];
  onResetPermissions?: () => void;
  modes?: Mode[];
  modeId?: string | null;
  onModeSelect?: (modeId: string | null) => void;
  /** Pinned multi-agent teams and CEO agents, shown ahead of the modes in the same row. */
  pins?: PinnedAgent[];
  onPinOpen?: (pin: PinnedAgent) => void;
  /** Which pin is currently opening a chat, so its shortcut can show progress. */
  pinBusyKey?: string | null;
  /** Show the mode row under the box. Home does; a chat picks its mode when it is created. */
  modesRow?: boolean;
  /** Show the connect-apps band under the box. Home does; a chat keeps the plain input surface. */
  apps?: boolean;
  onOpenSettings: () => void;
  uploadSession: string;
  placeholder?: string;
  autoFocus?: boolean;
  /** Show the `/` palette. Off for team chats, which do not accept attached context. */
  contextPalette?: boolean;
  /** Reload the parent's settings after the model picker saves an LLM setting. */
  onSettingsChanged?: () => void;
  /** Attached context items, when the caller owns the state (the automation prompt box). */
  contextItems?: PromptContextItem[];
  onContextChange?: (items: PromptContextItem[]) => void;
}

export function PromptBox({
  value,
  onChange,
  onSubmit,
  busy,
  onAbort,
  workspace,
  onWorkspaceChange,
  providerId,
  providerName,
  provider,
  modelId,
  onModelSelect,
  combos = [],
  comboId = null,
  onComboSelect,
  taskMode = "default",
  onTaskModeChange,
  permissionMode = null,
  onPermissionModeChange,
  permissionSessionGrants,
  onResetPermissions,
  modes = [],
  modeId = null,
  onModeSelect,
  pins = [],
  onPinOpen,
  pinBusyKey = null,
  modesRow = true,
  apps = true,
  onOpenSettings,
  uploadSession,
  placeholder,
  autoFocus,
  contextPalette = true,
  contextItems,
  onContextChange,
  onSettingsChanged,
}: Props) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const workspaceWrap = useRef<HTMLDivElement>(null);
  const workspaceButton = useRef<HTMLButtonElement>(null);
  const voiceRecognition = useRef<VoiceRecognition | null>(null);
  const voiceBase = useRef<{ before: string; after: string } | null>(null);
  const mobileInput = useRef(isMobileInput()).current;
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [workspaceUp, setWorkspaceUp] = useState(false);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceSupported] = useState(() => Boolean(voiceRecognitionConstructor()));
  const [error, setError] = useState<string | null>(null);
  const palette = usePromptContextPalette({
    value,
    onChange,
    textareaRef: textarea,
    enabled: contextPalette,
    workspace,
    items: contextItems,
    onItemsChange: onContextChange,
  });
  const attachedContext = contextPalette ? palette.items : [];
  const workspaceName = (() => {
    const path = workspace.trim();
    if (!path) return "Select workspace";
    const trimmed = path.replace(/[\\/]+$/, "");
    if (!trimmed) return path;
    const parts = trimmed.split(/[\\/]/);
    return parts[parts.length - 1] || trimmed;
  })();

  useEffect(() => {
    if (autoFocus) textarea.current?.focus();
  }, [autoFocus]);

  useEffect(() => {
    return () => {
      voiceRecognition.current?.abort();
      voiceRecognition.current = null;
    };
  }, []);

  useEffect(() => {
    if (!pickerOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!workspaceWrap.current?.contains(event.target as Node)) setPickerOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPickerOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [pickerOpen]);

  useEffect(() => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [value]);

  useEffect(() => {
    if (!addMenuOpen) return;
    const close = () => setAddMenuOpen(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAddMenuOpen(false);
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [addMenuOpen]);

  const upload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      const res = await api.upload(uploadSession, Array.from(files));
      setAttachments((prev) => [...prev, ...res.attachments]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
      if (folderInput.current) folderInput.current.value = "";
    }
  };

  const hasContent = Boolean(value.trim() || attachments.length || attachedContext.length);
  const selectedMode = modes.find((mode) => mode.id === modeId) ?? null;
  // Default mode is the autonomous general-purpose agent, so its chip carries the app mark rather
  // than a generic glyph; the other modes keep the icons that name their contract.
  const taskModeIcon = () =>
    taskMode === "plan" ? (
      <ListChecks size={15} />
    ) : taskMode === "ask" ? (
      <MessageCircle size={15} />
    ) : taskMode === "swarm" ? (
      <Network size={15} />
    ) : (
      <Logo size={18} />
    );

  const submit = () => {
    if (!hasContent) return;
    if (listening) {
      voiceRecognition.current?.abort();
      voiceRecognition.current = null;
      voiceBase.current = null;
      setListening(false);
    }
    onSubmit(value.trim(), attachments, palette.selections);
    setAttachments([]);
    if (contextPalette) palette.clear();
  };

  const toggleVoiceTyping = () => {
    if (listening) {
      voiceRecognition.current?.stop();
      return;
    }
    const Recognition = voiceRecognitionConstructor();
    if (!Recognition) {
      setError("Voice typing is not supported in this browser.");
      return;
    }
    setError(null);
    const recognition = new Recognition();
    recognition.lang = navigator.language || "en-US";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    const element = textarea.current;
    const start = element?.selectionStart ?? value.length;
    const end = element?.selectionEnd ?? start;
    voiceBase.current = { before: value.slice(0, start), after: value.slice(end) };

    const finish = () => {
      if (voiceRecognition.current !== recognition) return;
      voiceRecognition.current = null;
      voiceBase.current = null;
      setListening(false);
    };
    recognition.onstart = () => {
      if (voiceRecognition.current !== recognition) return;
      setListening(true);
      textarea.current?.focus();
    };
    recognition.onresult = (event) => {
      if (voiceRecognition.current !== recognition) return;
      const base = voiceBase.current;
      if (!base) return;
      const { final, interim } = voiceTranscript(event);
      const sessionText = final && interim && !/\s$/.test(final) ? `${final} ${interim}` : `${final}${interim}`;
      const prefix = base.before && !/\s$/.test(base.before) && sessionText ? " " : "";
      onChange(`${base.before}${prefix}${sessionText}${base.after}`);
      const cursor = base.before.length + prefix.length + sessionText.length;
      requestAnimationFrame(() => {
        const current = textarea.current;
        if (!current) return;
        current.focus();
        current.setSelectionRange(cursor, cursor);
      });
    };
    recognition.onerror = (event) => {
      if (voiceRecognition.current !== recognition) return;
      const message = voiceErrorMessage(event.error);
      if (message) setError(message);
      finish();
    };
    recognition.onend = finish;

    voiceRecognition.current = recognition;
    setListening(true);
    try {
      recognition.start();
    } catch (err) {
      voiceRecognition.current = null;
      voiceBase.current = null;
      setListening(false);
      setError((err as Error).message || "Could not start voice typing.");
    }
  };

  const closePickers = () => {
    setPickerOpen(false);
    setModelPickerOpen(false);
    setAddMenuOpen(false);
  };

  return (
    <div className="prompt-wrap">
      <div className="prompt-workspace-wrap" ref={workspaceWrap}>
        <div className="prompt-workspace-row">
          <button
            ref={workspaceButton}
            type="button"
            className="prompt-workspace"
            title={workspace ? `Workspace: ${workspace}` : "Choose a workspace"}
            aria-label={workspace ? `Change workspace, current ${workspace}` : "Choose a workspace"}
            aria-haspopup="dialog"
            aria-expanded={pickerOpen}
            onClick={(e) => {
              e.stopPropagation();
              setAddMenuOpen(false);
              setModelPickerOpen(false);
              if (!pickerOpen) {
                const rect = workspaceButton.current?.getBoundingClientRect();
                if (rect) setWorkspaceUp(window.innerHeight - rect.bottom < rect.top);
              }
              setPickerOpen((open) => !open);
            }}
          >
            <FolderOpen size={20} aria-hidden="true" />
            <span className="prompt-workspace-name">{workspaceName}</span>
            <ChevronDown className="prompt-workspace-chevron" size={18} aria-hidden="true" />
          </button>
          {onPermissionModeChange && (
            <PermissionPicker
              value={permissionMode ?? null}
              onChange={onPermissionModeChange}
              sessionGrants={permissionSessionGrants}
              onResetSessionGrants={onResetPermissions}
            />
          )}
        </div>

        {pickerOpen && (
          <div className={`workspace-dropdown ${workspaceUp ? "drop-up" : "drop-down"}`}>
            <WorkspacePicker
              current={workspace}
              onPick={(path) => {
                onWorkspaceChange(path);
                setPickerOpen(false);
              }}
              onClose={() => setPickerOpen(false)}
            />
          </div>
        )}
      </div>

      <div
        className={apps ? "prompt" : "prompt prompt--solo"}
        onClick={(e) => {
          e.stopPropagation();
          if (!(e.target as HTMLElement).closest(".add-menu-wrap")) setAddMenuOpen(false);
        }}
      >
        <div className="prompt-card">
          {attachments.length > 0 && (
            <div className="attachments">
              {attachments.map((a) => (
                <span key={a.id} className="attachment" title={a.path}>
                  <Paperclip size={14} />
                  <span>{a.name}</span>
                  <span style={{ color: "var(--faint)" }}>{formatBytes(a.size)}</span>
                  <button onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))} title="Remove">
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="prompt-field" onClick={() => textarea.current?.focus()}>
            {contextPalette && <PromptContextChips items={attachedContext} onRemove={palette.remove} />}

            <textarea
              ref={textarea}
              value={value}
              placeholder={placeholder ?? "Give the agent a task…  Type / to attach context or @ to reference a file"}
              onChange={(e) => {
                onChange(e.target.value);
                palette.detect(e.target.value, e.target.selectionStart);
              }}
              onKeyDown={(e) => {
                if (palette.onKeyDown(e)) return;
                if (e.key === "Enter" && !e.shiftKey && !mobileInput) {
                  e.preventDefault();
                  submit();
                }
              }}
              onKeyUp={(e) => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") {
                  palette.detect(value, e.currentTarget.selectionStart);
                }
              }}
            />
          </div>

          {palette.menu}

          <div className="prompt-bar">
            <input ref={fileInput} type="file" hidden onChange={(e) => void upload(e.target.files)} />
            <input
              ref={folderInput}
              type="file"
              hidden
              multiple
              {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
              onChange={(e) => void upload(e.target.files)}
            />

            <div className="add-menu-wrap">
              <button
                className="icon-btn"
                title="Add files"
                aria-label="Add files"
                aria-haspopup="menu"
                aria-expanded={addMenuOpen}
                onClick={(e) => {
                  e.stopPropagation();
                  setAddMenuOpen((open) => !open);
                }}
                disabled={uploading}
              >
                <Paperclip size={19} />
              </button>
              {addMenuOpen && (
                <div className="add-menu" role="menu">
                  <button
                    role="menuitem"
                    onClick={() => {
                      setAddMenuOpen(false);
                      fileInput.current?.click();
                    }}
                  >
                    <Paperclip size={17} />
                    <span>Upload file</span>
                  </button>
                  <button
                    role="menuitem"
                    onClick={() => {
                      setAddMenuOpen(false);
                      folderInput.current?.click();
                    }}
                  >
                    <Folder size={17} />
                    <span>Upload folder</span>
                  </button>
                </div>
              )}
            </div>

            {onTaskModeChange && (
              <label className="chip task-mode-chip" title="How the agent should work on this request">
                {taskModeIcon()}
                <AppSelect
                  className="task-mode-trigger"
                  value={taskMode}
                  onChange={(value) => onTaskModeChange(value as TaskMode)}
                  options={[
                    { value: "default", label: "Default" },
                    { value: "plan", label: "Plan first" },
                    { value: "ask", label: "Ask" },
                    { value: "swarm", label: "Swarm" },
                  ]}
                  ariaLabel="Task mode"
                />
              </label>
            )}

            <button
              className="chip"
              onClick={(e) => {
                e.stopPropagation();
                setAddMenuOpen(false);
                setPickerOpen(false);
                setModelPickerOpen((open) => !open);
              }}
              title={provider ? `${provider.name} · ${modelId ?? "Select model"}` : "Change model"}
            >
              {provider && <ProviderLogo provider={provider} size={18} />}
              <span className="chip-label">{modelId ?? "Select model"}</span>
            </button>

            {combos.length > 0 && onComboSelect && (
              <ComboPicker
                combos={combos}
                comboId={comboId}
                onSelect={onComboSelect}
                onOpen={() => setAddMenuOpen(false)}
              />
            )}

            <div className="prompt-actions">
              {busy && hasContent && (
                <button
                  type="button"
                  className="queue-btn"
                  onClick={submit}
                  disabled={uploading}
                  title="Add to queue"
                  aria-label="Add to queue"
                >
                  <ListPlus size={15} />
                  <span>Add to queue</span>
                </button>
              )}
              {modeId && onModeSelect && (
                <button
                  type="button"
                  className="mode-badge"
                  onClick={(event) => {
                    event.stopPropagation();
                    onModeSelect(null);
                  }}
                  title={`${selectedMode?.description || selectedMode?.name || "Mode"} — click to remove`}
                  aria-label={`Remove ${selectedMode?.name ?? "mode"} mode`}
                >
                  <ModeIcon icon={selectedMode?.icon} color="var(--info-text)" size={13} />
                  <span>{selectedMode?.name ?? "Deleted mode"}</span>
                  <X className="mode-badge-x" size={11} />
                </button>
              )}
              <button
                type="button"
                className={`voice-btn${listening ? " listening" : ""}`}
                onClick={(event) => {
                  event.stopPropagation();
                  toggleVoiceTyping();
                }}
                disabled={!voiceSupported}
                title={
                  voiceSupported
                    ? listening
                      ? "Stop voice typing"
                      : "Voice typing"
                    : "Voice typing is not supported in this browser"
                }
                aria-label={listening ? "Stop voice typing" : "Start voice typing"}
                aria-pressed={listening}
              >
                <AudioLines size={17} />
              </button>
              {busy ? (
                <button
                  type="button"
                  className="send-btn stop"
                  onClick={() => onAbort?.()}
                  title="Stop agent"
                  aria-label="Stop agent"
                >
                  <StopPebble />
                  <Square className="stop-glyph" size={19} fill="currentColor" />
                </button>
              ) : (
                <button
                  type="button"
                  className="send-btn"
                  onClick={submit}
                  disabled={!hasContent}
                  title="Send message"
                  aria-label="Send message"
                >
                  <ArrowUp size={19} />
                </button>
              )}
            </div>
          </div>
        </div>

        {apps && <PromptApps />}
      </div>

      {modesRow && (pins.length > 0 || (modes.length > 0 && onModeSelect)) && (
        <div className="prompt-modes" role="group" aria-label={pins.length ? "Pinned agents and modes" : "Modes"}>
          {pins.map((pin) => {
            const key = `${pin.kind}:${pin.id}`;
            const opening = pinBusyKey === key;
            const blocked = !pin.enabled;
            return (
              <button
                key={key}
                type="button"
                className={`mode-chip pin-chip${opening ? " busy" : ""}`}
                onClick={() => onPinOpen?.(pin)}
                disabled={opening || blocked}
                title={
                  blocked
                    ? `${pin.name} is paused. Activate it on the Multi-agent page.`
                    : `Open the ${pin.name} chat`
                }
              >
                <span className="pin-chip-logo" aria-hidden="true">
                  {pin.logo ? (
                    <img src={pin.logo} alt="" width={22} height={22} loading="lazy" />
                  ) : (
                    <span className="pin-chip-initials">{pin.name.slice(0, 2).toUpperCase()}</span>
                  )}
                </span>
                <span className="mode-chip-name">{pin.name}</span>
              </button>
            );
          })}
          {pins.length > 0 && modes.length > 0 && onModeSelect && (
            <span className="prompt-modes-sep" aria-hidden="true" />
          )}
          {(onModeSelect ? modes : []).map((mode) => {
            const active = mode.id === modeId;
            return (
              <button
                key={mode.id}
                type="button"
                className={`mode-chip${active ? " active" : ""}${mode.pinned ? " pinned" : ""}`}
                onClick={() => onModeSelect?.(active ? null : mode.id)}
                title={mode.description || `Use ${mode.name}`}
                aria-pressed={active}
              >
                <ModeIcon className="mode-chip-icon" icon={mode.icon} color={mode.iconColor} size={22} />
                <span className="mode-chip-name">{mode.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {modelPickerOpen && (
        <div className="picker-overlay" onClick={closePickers}>
          <div className={`picker-shell${modelPickerOpen ? " wide" : ""}`} onClick={(e) => e.stopPropagation()}>
            <ModelPicker
              providerId={providerId}
              providerName={providerName}
              currentModelId={modelId}
              onPick={(nextProviderId, nextModelId) => {
                onModelSelect(nextProviderId, nextModelId);
                setModelPickerOpen(false);
              }}
              onClose={() => setModelPickerOpen(false)}
              onManage={() => {
                setModelPickerOpen(false);
                onOpenSettings();
              }}
              onSettingsChanged={onSettingsChanged}
            />
          </div>
        </div>
      )}

      {(error || uploading) && (
        <div className="hint" style={{ paddingTop: 6 }}>{uploading ? "Uploading…" : error}</div>
      )}
    </div>
  );
}
