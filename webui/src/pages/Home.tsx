import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Archive, Bot, Moon, Sun } from "lucide-react";
import { api } from "../lib/api.ts";
import { REPO_URL } from "../lib/links.ts";
import { useTheme } from "../lib/theme.ts";
import { isMobileInput } from "../lib/device.ts";
import { clearDraft, homeDraftKey, usePersistentDraft } from "../lib/drafts.ts";
import type {
  Attachment,
  Combo,
  CustomAgent,
  Mode,
  PinnedAgent,
  PromptContextSelection,
  SettingsResponse,
  TaskMode,
} from "../lib/types.ts";
import { AppSelect } from "../components/AppSelect.tsx";
import { GithubIcon } from "../components/GithubIcon.tsx";
import { HomeFeatures } from "../components/HomeFeatures.tsx";
import { PromptBox } from "../components/PromptBox.tsx";
import { VersionBadge } from "../components/VersionBadge.tsx";

interface Props {
  settings: SettingsResponse | null;
  sidebarOpen: boolean;
  onOpenSettings: () => void;
  refreshSessions: () => void;
  refreshSettings: () => void;
}

export function Home({ settings, sidebarOpen, onOpenSettings, refreshSessions, refreshSettings }: Props) {
  const navigate = useNavigate();
  const { theme, toggle: toggleTheme } = useTheme();
  const mobileInput = useRef(isMobileInput()).current;
  const draftKey = homeDraftKey(settings?.profileId);
  const [text, setText] = usePersistentDraft(draftKey);
  const [workspace, setWorkspace] = useState(settings?.settings.default_workspace ?? "");
  const [customAgents, setCustomAgents] = useState<CustomAgent[]>([]);
  const [combos, setCombos] = useState<Combo[]>([]);
  const [comboChoice, setComboChoice] = useState<string | null>(null);
  const [modes, setModes] = useState<Mode[]>([]);
  const [pins, setPins] = useState<PinnedAgent[]>([]);
  const [pinBusy, setPinBusy] = useState<string | null>(null);
  const [modeId, setModeId] = useState<string | null>(null);
  const [taskMode, setTaskMode] = useState<TaskMode>("default");
  const [permissionModeId, setPermissionModeId] = useState<string | null>(null);
  const [agent, setAgent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .customAgents()
      .then((res) => setCustomAgents(res.customAgents))
      .catch(() => {});
    api
      .failover()
      .then((res) => {
        setCombos(res.combos);
        setComboChoice(res.defaultCombo ?? null);
      })
      .catch(() => {});
    api
      .modes()
      .then((res) => setModes(res.modes))
      .catch(() => {});
    api
      .permissions()
      .then((res) => setPermissionModeId((current) => current ?? res.defaultId))
      .catch(() => {});
    api
      .pinnedAgents()
      .then((res) => setPins(res.pinned))
      .catch(() => {});
  }, []);

  const currentWorkspace = workspace || settings?.settings.default_workspace || "";
  // A mode is offered only while its materials exist (custom agent + its system prompt). The backend
  // computes `available` for built-in and user modes alike; Settings warns about the hidden ones.
  const visibleModes = modes.filter((mode) => mode.available !== false);
  const providerId = settings?.settings.default_provider ?? null;
  const modelId = settings?.settings.default_model ?? null;
  const provider = settings?.providers.find((p) => p.id === providerId) ?? null;
  const providerName = provider?.name ?? null;

  /** A pinned shortcut reopens that team's or CEO's newest chat instead of starting another one. */
  const openPinned = async (pin: PinnedAgent) => {
    const key = `${pin.kind}:${pin.id}`;
    setPinBusy(key);
    setError(null);
    try {
      const view =
        pin.kind === "ceo"
          ? await api.createCeoChat(pin.id, { reuse: true })
          : await api.createTeamChat(pin.id, { reuse: true });
      refreshSessions();
      navigate(`/chat/session=${view.session.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPinBusy(null);
    }
  };

  const submit = async (value: string, attachments: Attachment[], context: PromptContextSelection[] = []) => {
    if (!value && attachments.length === 0 && context.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const { session } = await api.createSession({
        workspace: currentWorkspace,
        providerId,
        modelId,
        comboId: comboChoice,
        taskMode,
        modeId,
        permissionMode: permissionModeId,
        customAgent: agent || null,
      });
      clearDraft(draftKey);
      refreshSessions();
      navigate(`/chat/session=${session.id}`, { state: { draft: value, attachments, context } });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const selectMode = (nextModeId: string | null) => {
    const previous = modes.find((mode) => mode.id === modeId) ?? null;
    const next = modes.find((mode) => mode.id === nextModeId) ?? null;
    setModeId(next?.id ?? null);
    if (next?.agentAvailable) setAgent(next.agent);
    else if (previous?.agent && previous.agent === agent) setAgent("");
    // A mode can pin the permission mode it needs; the picker shows it, so it is what the chat gets.
    if (next?.permissionModeId && next.permissionModeAvailable !== false) {
      setPermissionModeId(next.permissionModeId);
    }
  };

  const changeModel = async (nextProviderId: string, nextModelId: string) => {
    setError(null);
    try {
      await api.saveSettings({ default_provider: nextProviderId, default_model: nextModelId });
      refreshSettings();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="home">
      {!sidebarOpen && (
        <div className="home-brand">
          <span className="home-brand-name">Mythopus</span>
          <VersionBadge />
        </div>
      )}

      <div className="home-actions">
        <a
          className="home-action"
          href={REPO_URL}
          target="_blank"
          rel="noreferrer noopener"
          title="Mythopus on GitHub"
          aria-label="Open the Mythopus repository on GitHub"
        >
          <GithubIcon size={17} />
        </a>
        <button className="home-action" onClick={() => navigate("/archive")} title="Archive" aria-label="Archive">
          <Archive size={17} />
        </button>
        <button
          className="home-action"
          onClick={toggleTheme}
          title={theme === "dark" ? "Switch to the light theme" : "Switch to the dark theme"}
          aria-label={theme === "dark" ? "Switch to the light theme" : "Switch to the dark theme"}
        >
          {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
        </button>
      </div>

      <div className="home-stack">
        <div className="home-inner">
          <div className="hero">
            <h1>What should Mythopus do?</h1>
          </div>

          {customAgents.length > 0 && (
            <div className="home-agent-row">
              <span className="home-agent-label">
                <Bot size={14} /> Agent
              </span>
              <AppSelect
                className="home-agent-select"
                value={agent}
                onChange={(nextAgent) => {
                  setAgent(nextAgent);
                  const activeMode = modes.find((mode) => mode.id === modeId);
                  if (activeMode && activeMode.agent !== nextAgent) setModeId(null);
                }}
                options={[
                  { value: "", label: "Default agent" },
                  ...customAgents.map((item) => ({ value: item.name, label: item.name })),
                ]}
                ariaLabel="Choose the agent for this chat"
              />
            </div>
          )}

          <PromptBox
            value={text}
            onChange={setText}
            onSubmit={submit}
            busy={false}
            workspace={currentWorkspace}
            onWorkspaceChange={(path) => {
              setWorkspace(path);
              void api.setDefaultWorkspace(path).then(refreshSettings);
            }}
            providerId={providerId}
            providerName={providerName}
            provider={provider}
            modelId={modelId}
            onModelSelect={(nextProviderId, nextModelId) => void changeModel(nextProviderId, nextModelId)}
            combos={combos}
            comboId={comboChoice}
            onComboSelect={setComboChoice}
            taskMode={taskMode}
            onTaskModeChange={setTaskMode}
            permissionMode={permissionModeId}
            onPermissionModeChange={(modeId) => {
              setPermissionModeId(modeId);
              void api.setDefaultPermissionMode(modeId).catch(() => {});
            }}
            modes={visibleModes}
            modeId={modeId}
            onModeSelect={selectMode}
            pins={pins}
            onPinOpen={(pin) => void openPinned(pin)}
            pinBusyKey={pinBusy}
            onOpenSettings={onOpenSettings}
            uploadSession="unsorted"
            autoFocus
            onSettingsChanged={refreshSettings}
          />

          {error && <div className="error-box">{error}</div>}

          {(busy || !mobileInput) && (
            <div className="prompt-hint">{busy ? "Starting session…" : "Enter to send · Shift+Enter for a new line"}</div>
          )}
        </div>

        <HomeFeatures />
      </div>
    </div>
  );
}
