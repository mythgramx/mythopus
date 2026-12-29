import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bot,
  Cpu,
  ListChecks,
  Pencil,
  Pin,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { api } from "../lib/api.ts";
import { AppSelect } from "./AppSelect.tsx";
import { ModeModelPicker, type ModeProviderGroup } from "./ModeModelPicker.tsx";
import { ModeIcon } from "./ModeIcon.tsx";
import { ModeIconPicker } from "./ModeIconPicker.tsx";
import { AUTO_ICON_COLOR } from "../lib/modeIcon.ts";
import {
  BUILTIN_REASONING_EFFORTS,
  normalizeCustomReasoningEfforts,
  reasoningEffortLabel,
} from "../lib/reasoning.ts";
import { confirmAction } from "../lib/confirm.tsx";
import type { CustomAgent, Mode, PermissionMode, TaskMode } from "../lib/types.ts";

interface Draft {
  id: string | null;
  name: string;
  description: string;
  instructions: string;
  agent: string;
  icon: string;
  iconColor: string;
  /** Kept as text so a half-typed value never becomes 0. Empty means "follow Settings". */
  temperature: string;
  /** Empty means "follow Settings". */
  reasoningEffort: string;
  providerId: string;
  modelId: string;
  /** Empty means "keep the chat's task mode". */
  taskMode: string;
  /** Empty means "keep the chat's permission mode". */
  permissionModeId: string;
}

const EMPTY_DRAFT: Draft = {
  id: null,
  name: "",
  description: "",
  instructions: "",
  agent: "",
  icon: "",
  iconColor: AUTO_ICON_COLOR,
  temperature: "",
  reasoningEffort: "",
  providerId: "",
  modelId: "",
  taskMode: "",
  permissionModeId: "",
};

const TASK_MODE_OPTIONS = [
  { value: "", label: "Keep the chat's task mode" },
  { value: "default", label: "Default" },
  { value: "plan", label: "Plan first" },
  { value: "ask", label: "Ask" },
  { value: "swarm", label: "Swarm" },
];

/** A provider is "connected" when it is enabled and can authenticate (built-in key or local server). */
function isConnected(provider: { enabled: boolean; requiresKey: boolean; hasKey: boolean; local?: boolean }) {
  if (!provider.enabled) return false;
  if (provider.local) return true;
  return !provider.requiresKey || provider.hasKey;
}

export function ModesSettings() {
  const navigate = useNavigate();
  const [modes, setModes] = useState<Mode[]>([]);
  const [agents, setAgents] = useState<CustomAgent[]>([]);
  const [permissionModes, setPermissionModes] = useState<PermissionMode[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [customEfforts, setCustomEfforts] = useState<string[]>([]);
  const [providerGroups, setProviderGroups] = useState<ModeProviderGroup[]>([]);
  const [providersLoading, setProvidersLoading] = useState(true);

  const load = () => {
    api
      .modes()
      .then((res) => setModes(res.modes))
      .catch((err) => setError((err as Error).message));
    api
      .customAgents()
      .then((res) => setAgents(res.customAgents))
      .catch(() => {});
    api
      .permissions()
      .then((res) => setPermissionModes(res.modes))
      .catch(() => {});
    api
      .settings()
      .then((res) => setCustomEfforts(normalizeCustomReasoningEfforts(res.settings.custom_reasoning_efforts)))
      .catch(() => {});
    setProvidersLoading(true);
    api
      .providers()
      .then(async (res) => {
        const connected = res.providers.filter(isConnected);
        const groups = await Promise.all(
          connected.map(async (provider) => ({
            id: provider.id,
            name: provider.name,
            isCustom: provider.isCustom,
            models: (await api.models(provider.id).catch(() => ({ models: [] }))).models,
          })),
        );
        setProviderGroups(groups);
      })
      .catch(() => setProviderGroups([]))
      .finally(() => setProvidersLoading(false));
  };

  useEffect(load, []);

  const openNew = () => {
    setError(null);
    setDraft({ ...EMPTY_DRAFT, agent: agents[0]?.name ?? "" });
  };

  const openEdit = (mode: Mode) => {
    setError(null);
    setDraft({
      id: mode.id,
      name: mode.name,
      description: mode.description,
      instructions: mode.instructions,
      agent: mode.agent,
      icon: mode.icon ?? "",
      iconColor: mode.iconColor || AUTO_ICON_COLOR,
      temperature: mode.temperature == null ? "" : String(mode.temperature),
      reasoningEffort: mode.reasoningEffort ?? "",
      providerId: mode.providerId ?? "",
      modelId: mode.modelId ?? "",
      taskMode: mode.taskMode ?? "",
      // A pinned permission mode that was deleted opens on "keep the chat's" instead of a dead id.
      permissionModeId:
        mode.permissionModeId && mode.permissionModeAvailable !== false ? mode.permissionModeId : "",
    });
  };

  const save = async () => {
    if (!draft) return;
    const tempText = draft.temperature.trim();
    const temperature = tempText === "" ? null : Number(tempText);
    if (temperature !== null && (!Number.isFinite(temperature) || temperature < 0 || temperature > 2)) {
      setError("Temperature must be a number between 0 and 2, or empty to follow Settings.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const body = {
        name: draft.name,
        description: draft.description,
        instructions: draft.instructions,
        agent: draft.agent,
        icon: draft.icon,
        iconColor: draft.iconColor,
        temperature,
        reasoningEffort: draft.reasoningEffort.trim() || null,
        providerId: draft.providerId || null,
        modelId: draft.modelId || null,
        taskMode: (draft.taskMode || null) as TaskMode | null,
        permissionModeId: draft.permissionModeId || null,
      };
      const res = draft.id ? await api.updateMode(draft.id, body) : await api.createMode(body);
      setModes(res.modes);
      setDraft(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const togglePin = async (mode: Mode) => {
    setError(null);
    try {
      const res = await api.updateMode(mode.id, { pinned: !mode.pinned });
      setModes(res.modes);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const remove = async (mode: Mode) => {
    const ok = await confirmAction({
      title: "Delete mode",
      message: `Delete the mode “${mode.name}”? Chats using it will fall back to their current agent.`,
      confirmLabel: "Delete mode",
      danger: true,
    });
    if (!ok) return;
    setError(null);
    try {
      const res = await api.deleteMode(mode.id);
      setModes(res.modes);
      if (draft?.id === mode.id) setDraft(null);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const noAgents = agents.length === 0;
  const unavailable = modes.filter((mode) => mode.available === false);

  return (
    <>
      <div className="page-section-head">
        <div>
          <h2>Modes</h2>
          <p>
            A mode is a reusable instruction set plus the custom agent that should run with it. Select a mode
            under the prompt box to activate both.
          </p>
        </div>
        <button className="btn primary" onClick={openNew} disabled={noAgents}>
          <Plus size={15} /> New mode
        </button>
      </div>

      {error && <div className="error-box">{error}</div>}

      {unavailable.length > 0 && (
        <section className="settings-card mode-missing-card" role="alert">
          <div className="settings-card-head">
            <div>
              <h3>
                <TriangleAlert size={15} />{" "}
                {unavailable.length === 1
                  ? "1 mode is unavailable"
                  : `${unavailable.length} modes are unavailable`}
              </h3>
              <p>
                A mode needs its custom agent and that agent's system prompt. These modes are missing at
                least one material, so they are not offered in the prompt box.
              </p>
            </div>
            <button className="btn" onClick={() => navigate("/custom-agents")}>
              Open Custom agents
            </button>
          </div>
          <div className="settings-card-body">
            <ul className="mode-missing-list">
              {unavailable.map((mode) => (
                <li key={mode.id}>
                  <strong>{mode.name}</strong>
                  <span>{mode.missingMaterials.join("; ")}</span>
                </li>
              ))}
            </ul>
            <p className="hint">
              Recreate the agent with its system prompt, or edit the mode to use an existing agent. An
              unavailable mode returns to the prompt box as soon as its materials are back.
            </p>
          </div>
        </section>
      )}

      {noAgents && (
        <section className="settings-card">
          <div className="settings-card-body mode-empty">
            <Bot size={20} />
            <div>
              <strong>Create a custom agent first</strong>
              <p className="hint">Every mode activates a custom agent, so there must be at least one to choose.</p>
            </div>
            <button className="btn" onClick={() => navigate("/custom-agents")}>
              Open Custom agents
            </button>
          </div>
        </section>
      )}

      {draft && (
        <section className="settings-card">
          <div className="settings-card-head">
            <div>
              <h3>{draft.id ? "Edit mode" : "New mode"}</h3>
              <p>The instructions are sent once when the mode becomes active, then the conversation continues.</p>
            </div>
            <button className="icon-btn" onClick={() => setDraft(null)} aria-label="Close mode editor">
              <X size={16} />
            </button>
          </div>
          <div className="settings-card-body mode-form">
            <label className="field">
              <span>Name</span>
              <input
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                placeholder="Code reviewer"
                maxLength={60}
                autoFocus
              />
            </label>
            <label className="field">
              <span>Description (optional)</span>
              <input
                value={draft.description}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                placeholder="Reviews changes for correctness and security"
                maxLength={300}
              />
            </label>
            <div className="field mode-icon-field">
              <span>Icon</span>
              <ModeIconPicker
                icon={draft.icon}
                color={draft.iconColor}
                onChange={(icon) => setDraft({ ...draft, icon })}
                onColorChange={(iconColor) => setDraft({ ...draft, iconColor })}
              />
            </div>
            <label className="field">
              <span>Agent</span>
              <AppSelect
                value={draft.agent}
                onChange={(value) => setDraft({ ...draft, agent: value })}
                options={[
                  { value: "", label: "Choose a custom agent" },
                  ...agents.map((agent) => ({ value: agent.name, label: agent.name })),
                ]}
                ariaLabel="Agent"
              />
            </label>
            <div className="field">
              <span>Model</span>
              <ModeModelPicker
                groups={providerGroups}
                loading={providersLoading}
                value={
                  draft.providerId && draft.modelId
                    ? { providerId: draft.providerId, modelId: draft.modelId }
                    : null
                }
                onChange={(next) =>
                  setDraft({
                    ...draft,
                    providerId: next?.providerId ?? "",
                    modelId: next?.modelId ?? "",
                  })
                }
              />
            </div>
            <div className="mode-form-row">
              <label className="field">
                <span>Temperature</span>
                <input
                  inputMode="decimal"
                  value={draft.temperature}
                  onChange={(event) => setDraft({ ...draft, temperature: event.target.value })}
                  placeholder="Provider default"
                  maxLength={5}
                />
              </label>
              <label className="field">
                <span>Reasoning effort</span>
                <AppSelect
                  value={draft.reasoningEffort}
                  onChange={(value) => setDraft({ ...draft, reasoningEffort: value })}
                  options={[
                    { value: "", label: "Default (follow Settings)" },
                    ...BUILTIN_REASONING_EFFORTS.filter((effort) => effort !== "default").map((effort) => ({
                      value: effort,
                      label: reasoningEffortLabel(effort),
                    })),
                    ...customEfforts.map((effort) => ({ value: effort, label: effort })),
                  ]}
                  ariaLabel="Reasoning effort"
                />
              </label>
            </div>
            <p className="hint mode-form-hint">
              The model, temperature and reasoning effort apply to a chat running this mode. Leave them empty to
              keep the chat's own model and the values from Settings → Preferences.
            </p>
            <label className="field">
              <span>Task mode</span>
              <AppSelect
                value={draft.taskMode}
                onChange={(value) => setDraft({ ...draft, taskMode: value })}
                options={TASK_MODE_OPTIONS}
                ariaLabel="Task mode"
              />
            </label>
            <label className="field">
              <span>Permission mode</span>
              <AppSelect
                value={draft.permissionModeId}
                onChange={(value) => setDraft({ ...draft, permissionModeId: value })}
                options={[
                  { value: "", label: "Keep the chat's permission mode" },
                  ...permissionModes.map((mode) => ({
                    value: mode.id,
                    label: mode.builtin ? `${mode.name} (built-in)` : mode.name,
                  })),
                ]}
                ariaLabel="Permission mode"
              />
            </label>
            <p className="hint mode-form-hint">
              Selecting this mode also switches the chat to its permission mode. A permission mode you pick
              in the chat afterwards still wins, and a removed permission mode falls back to Ask before
              running.
            </p>
            <label className="field">
              <span>Agent instructions</span>
              <textarea
                value={draft.instructions}
                onChange={(event) => setDraft({ ...draft, instructions: event.target.value })}
                placeholder="When this mode is active, start by reading the diff, then..."
                rows={8}
              />
            </label>
            <div className="settings-form-actions">
              <button className="btn" onClick={() => setDraft(null)}>
                Cancel
              </button>
              <button
                className="btn primary"
                onClick={() => void save()}
                disabled={saving || !draft.name.trim() || !draft.instructions.trim() || !draft.agent}
              >
                {saving ? "Saving…" : draft.id ? "Save changes" : "Create mode"}
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="settings-card">
        <div className="settings-card-head">
          <div>
            <h3>Your modes</h3>
            <p>
              {modes.length === 0
                ? "No modes yet."
                : `${modes.length} mode${modes.length === 1 ? "" : "s"}${
                    unavailable.length ? ` · ${unavailable.length} unavailable` : ""
                  }`}
            </p>
          </div>
          <Sparkles size={18} />
        </div>
        <div className="settings-card-body">
          {modes.length === 0 ? (
            <p className="hint">
              Create a mode to keep a set of instructions and a custom agent one click away in the prompt box.
            </p>
          ) : (
            <ul className="mode-settings-list">
              {modes.map((mode) => (
                <li key={mode.id} className="mode-settings-row">
                  <button
                    className={`mode-pin-btn${mode.pinned ? " active" : ""}`}
                    onClick={() => void togglePin(mode)}
                    title={mode.pinned ? "Unpin mode" : "Pin mode first"}
                    aria-label={mode.pinned ? `Unpin ${mode.name}` : `Pin ${mode.name} first`}
                    aria-pressed={mode.pinned}
                  >
                    <Pin size={14} fill={mode.pinned ? "currentColor" : "none"} />
                  </button>
                  <div className="mode-settings-main">
                    <div className="mode-settings-name">
                      <ModeIcon className="mode-settings-icon" icon={mode.icon} color={mode.iconColor} size={15} />
                      {mode.name}
                      {mode.builtin && <span className="badge">built-in</span>}
                      {mode.pinned && <span className="badge">pinned</span>}
                      {mode.available === false && (
                        <span className="badge danger">
                          <TriangleAlert size={11} /> unavailable
                        </span>
                      )}
                    </div>
                    {mode.description && <p>{mode.description}</p>}
                    <span className="mode-settings-agent">
                      <Bot size={12} /> {mode.agent}
                    </span>
                    {mode.available === false && (
                      <span className="mode-settings-missing">
                        <TriangleAlert size={12} /> {mode.missingMaterials.join(" · ")}
                      </span>
                    )}
                    {(mode.providerId || mode.temperature != null || mode.reasoningEffort) && (
                      <span className={`mode-settings-model${mode.modelAvailable ? "" : " warn"}`}>
                        <SlidersHorizontal size={12} />{" "}
                        {[
                          mode.providerId ? `${mode.providerId}/${mode.modelId}` : null,
                          mode.temperature != null ? `temp ${mode.temperature}` : null,
                          mode.reasoningEffort ? `effort ${mode.reasoningEffort}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    )}
                    {mode.taskMode && (
                      <span className="mode-settings-model">
                        <ListChecks size={12} /> task {mode.taskMode}
                      </span>
                    )}
                    {mode.permissionModeId && (
                      <span className={`mode-settings-model${mode.permissionModeAvailable ? "" : " warn"}`}>
                        <ShieldCheck size={12} /> permissions{" "}
                        {permissionModes.find((entry) => entry.id === mode.permissionModeId)?.name ??
                          (mode.permissionModeAvailable ? mode.permissionModeId : "removed")}
                      </span>
                    )}
                    {mode.providerId && !mode.modelAvailable && (
                      <span className="badge warn">
                        <Cpu size={11} /> model missing
                      </span>
                    )}
                    {mode.permissionModeId && !mode.permissionModeAvailable && (
                      <span className="badge warn">
                        <ShieldCheck size={11} /> permission mode missing
                      </span>
                    )}
                  </div>
                  <div className="mode-settings-actions">
                    <button className="icon-btn" onClick={() => openEdit(mode)} title="Edit mode" aria-label="Edit mode">
                      <Pencil size={15} />
                    </button>
                    <button className="icon-btn danger" onClick={() => void remove(mode)} title="Delete mode" aria-label="Delete mode">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}
