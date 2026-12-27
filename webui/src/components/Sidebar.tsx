import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { Profile, SessionSummary, SettingsResponse } from "../lib/types.ts";
import { api } from "../lib/api.ts";
import { plural } from "../lib/plural.ts";
import { useProfileRestart } from "../lib/useProfileRestart.tsx";
import { useResizable, SIDEBAR_WIDTH_DEFAULTS, SIDEBAR_WIDTH_KEYS } from "../lib/useResizable.ts";
import { ChatMenu } from "./ChatMenu.tsx";
import { ProfileDialog } from "./ProfileDialog.tsx";
import { ProfileMenu } from "./ProfileMenu.tsx";
import { Bot, Boxes, CalendarClock, ChevronRight, Ellipsis, MessageSquare, MessagesSquare, Palette, PanelLeft, Pin, Plug, Plus, Presentation, Settings, SquareKanban, UserRound, Users, X } from "lucide-react";
import { McpIcon } from "./McpIcon.tsx";
import { NavIcon } from "../lib/navIcons.tsx";
import { Logo } from "./Logo.tsx";

interface Props {
  sessions: SessionSummary[];
  settings: SettingsResponse | null;
  profiles: Profile[];
  activeProfile: Profile | null;
  refreshProfiles: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNewChat: () => void;
  onOpenSettings: () => void;
  refreshSessions: () => void;
  refreshSettings: () => void;
}

interface NavItem {
  path: string;
  label: string;
  icon: (size: number) => ReactNode;
  onClick: () => void;
}

interface NavCategory {
  key: string;
  label: string;
  icon: (size: number) => ReactNode;
  items: NavItem[];
}

function timeAgo(ts: number): string {
  const seconds = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (seconds < 60) return "now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

export function Sidebar({ sessions, settings, profiles, activeProfile, refreshProfiles, open, onOpenChange, onNewChat, onOpenSettings, refreshSessions, refreshSettings }: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const setOpen = onOpenChange;
  const { restart, overlay } = useProfileRestart();
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<SessionSummary | null>(null);
  const [chatMenu, setChatMenu] = useState<{ session: SessionSummary; top: number; left: number } | null>(null);
  // Every category starts collapsed; clicking a category header (or its rail icon) opens one.
  const [openCategory, setOpenCategory] = useState<string | null>(null);
  const [, setNow] = useState(Date.now());
  const { width: railWidth, custom: railCustom, resizing, handleProps: resizeHandleProps } = useResizable({
    storageKey: SIDEBAR_WIDTH_KEYS.global,
    defaultWidth: SIDEBAR_WIDTH_DEFAULTS.global,
    minWidth: 220,
    maxWidth: 520,
    edge: "left",
    label: "Resize sidebar",
  });

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !chatMenu) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, chatMenu]);

  useEffect(() => {
    if (!open) setChatMenu(null);
  }, [open]);

  const activeId = location.pathname.startsWith("/chat/session=")
    ? location.pathname.slice("/chat/session=".length).split("/")[0]
    : null;

  const pinnedIds = settings?.settings.pinned_sessions ?? [];
  const activeSessions = sessions.filter((session) => !session.archived);
  const orderedSessions = [...activeSessions].sort((a, b) => {
    const ap = pinnedIds.includes(a.id) ? 1 : 0;
    const bp = pinnedIds.includes(b.id) ? 1 : 0;
    if (ap !== bp) return bp - ap;
    return b.updatedAt - a.updatedAt;
  });

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(todayStart.getDate() - 1);
  const pinnedSessions = orderedSessions.filter((session) => pinnedIds.includes(session.id));
  const recentSessions = orderedSessions.filter((session) => !pinnedIds.includes(session.id));
  const groups = [
    { key: "pinned", label: "Pinned", sessions: pinnedSessions },
    {
      key: "today",
      label: "Today",
      sessions: recentSessions.filter((session) => session.updatedAt >= todayStart.getTime()),
    },
    {
      key: "yesterday",
      label: "Yesterday",
      sessions: recentSessions.filter(
        (session) => session.updatedAt >= yesterdayStart.getTime() && session.updatedAt < todayStart.getTime(),
      ),
    },
    {
      key: "older",
      label: "Older",
      sessions: recentSessions.filter((session) => session.updatedAt < yesterdayStart.getTime()),
    },
  ].filter((group) => group.sessions.length > 0);

  const togglePin = async (session: SessionSummary) => {
    const next = pinnedIds.includes(session.id)
      ? pinnedIds.filter((id) => id !== session.id)
      : [...pinnedIds, session.id];
    await api.saveSettings({ pinned_sessions: next });
    refreshSettings();
  };

  const rename = async (id: string, title: string) => {
    await api.rename(id, title);
    refreshSessions();
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const id = pendingDelete.id;
    setPendingDelete(null);
    await api.remove(id);
    if (pinnedIds.includes(id)) {
      await api.saveSettings({ pinned_sessions: pinnedIds.filter((x) => x !== id) }).catch(() => {});
      refreshSettings();
    }
    refreshSessions();
    if (activeId === id) navigate("/");
  };

  const onRailClick = (event: MouseEvent<HTMLElement>) => {
    if (open) return;
    if ((event.target as HTMLElement).closest("button")) return;
    setOpen(true);
  };

  const goHome = () => {
    setOpen(false);
    setChatMenu(null);
    onNewChat();
  };

  const selectSession = (session: SessionSummary) => {
    setOpen(false);
    setChatMenu(null);
    navigate(`/chat/session=${session.id}`);
  };

  const openSettings = () => {
    setOpen(false);
    setChatMenu(null);
    onOpenSettings();
  };

  const switchProfile = (profile: Profile) => {
    setOpen(false);
    setChatMenu(null);
    void restart(profile).catch(() => {});
  };

  const openMemory = () => {
    setOpen(false);
    setChatMenu(null);
    navigate("/memory");
  };

  const openKnowledge = () => {
    setOpen(false);
    setChatMenu(null);
    navigate("/knowledge");
  };

  const openSkills = () => {
    setOpen(false);
    setChatMenu(null);
    navigate("/skills");
  };

  const openSubAgents = () => {
    setOpen(false);
    setChatMenu(null);
    navigate("/sub-agents");
  };

  const openCustomAgents = () => {
    setOpen(false);
    setChatMenu(null);
    navigate("/custom-agents");
  };

  const openMultiAgent = () => {
    setOpen(false);
    setChatMenu(null);
    navigate("/multi-agent");
  };

  const openKanban = () => {
    setOpen(false);
    setChatMenu(null);
    navigate("/kanban");
  };

  const openAutomations = () => {
    setOpen(false);
    setChatMenu(null);
    navigate("/automations");
  };

  const openArtifacts = () => {
    setOpen(false);
    setChatMenu(null);
    navigate("/artifacts");
  };

  const openSlides = () => {
    setOpen(false);
    setChatMenu(null);
    navigate("/slides");
  };

  const openDesigns = () => {
    setOpen(false);
    setChatMenu(null);
    navigate("/designs");
  };

  const openChannels = () => {
    setOpen(false);
    setChatMenu(null);
    navigate("/channels");
  };

  const openConnectors = () => {
    setOpen(false);
    setChatMenu(null);
    navigate("/connectors");
  };

  const openMcp = () => {
    setOpen(false);
    setChatMenu(null);
    navigate("/mcp");
  };

  // The rail shows one icon per category; the expanded sidebar turns each category into a
  // collapsible dropdown. Four categories cover every destination above the footer utilities.
  const navCategories: NavCategory[] = [
    {
      key: "context",
      label: "Context",
      icon: (size) => <NavIcon name="context" size={size} />,
      items: [
        { path: "/memory", label: "Memory", icon: (size) => <NavIcon name="memory" size={size} />, onClick: openMemory },
        { path: "/knowledge", label: "Knowledge", icon: (size) => <NavIcon name="knowledge" size={size} />, onClick: openKnowledge },
        { path: "/skills", label: "Skills", icon: (size) => <NavIcon name="skills" size={size} />, onClick: openSkills },
      ],
    },
    {
      key: "agents",
      label: "Agents",
      icon: (size) => <NavIcon name="agents" size={size} />,
      items: [
        {
          path: "/custom-agents",
          label: "Custom agents",
          icon: (size) => <UserRound size={size} />,
          onClick: openCustomAgents,
        },
        { path: "/sub-agents", label: "Sub-agents", icon: (size) => <Bot size={size} />, onClick: openSubAgents },
        { path: "/multi-agent", label: "Multi-agent", icon: (size) => <Users size={size} />, onClick: openMultiAgent },
      ],
    },
    {
      key: "workspace",
      label: "Workspace",
      icon: (size) => <NavIcon name="workspace" size={size} />,
      items: [
        { path: "/kanban", label: "Board", icon: (size) => <SquareKanban size={size} />, onClick: openKanban },
        {
          path: "/automations",
          label: "Automations",
          icon: (size) => <CalendarClock size={size} />,
          onClick: openAutomations,
        },
        { path: "/artifacts", label: "Artifacts", icon: (size) => <Boxes size={size} />, onClick: openArtifacts },
        { path: "/slides", label: "Slides", icon: (size) => <Presentation size={size} />, onClick: openSlides },
        { path: "/designs", label: "Design", icon: (size) => <Palette size={size} />, onClick: openDesigns },
      ],
    },
    {
      key: "integrations",
      label: "Integrations",
      icon: (size) => <NavIcon name="integrations" size={size} />,
      items: [
        {
          path: "/channels",
          label: "Channels",
          icon: (size) => <MessagesSquare size={size} />,
          onClick: openChannels,
        },
        { path: "/connectors", label: "Connectors", icon: (size) => <Plug size={size} />, onClick: openConnectors },
        { path: "/mcp", label: "MCP", icon: (size) => <McpIcon size={size + 3} />, onClick: openMcp },
      ],
    },
  ];

  const renderSession = (session: SessionSummary) => {
    const isPinned = pinnedIds.includes(session.id);
    return (
      <div
        key={session.id}
        className={`session-item${activeId === session.id ? " active" : ""}`}
        onClick={() => selectSession(session)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            selectSession(session);
          }
        }}
        role="button"
        tabIndex={0}
        title={session.title}
      >
        {session.channelId ? (
          <MessagesSquare size={17} className="session-icon" />
        ) : session.scheduleId ? (
          <CalendarClock size={17} className="session-icon" />
        ) : (
          <MessageSquare size={17} className="session-icon" />
        )}
        <span className="session-title">{session.title || "New chat"}</span>
        {isPinned && <Pin size={14} className="pin-mark" />}
        <span className="session-time">{timeAgo(session.updatedAt)}</span>
        <button
          className="session-more"
          title="Chat options"
          aria-label="Chat options"
          aria-expanded={chatMenu?.session.id === session.id}
          onClick={(e) => {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            const railRect = e.currentTarget.closest(".rail")?.getBoundingClientRect();
            const menuWidth = 380;
            const menuHeight = 490;
            const preferredLeft = (railRect?.right ?? rect.right) + 8;
            const left =
              preferredLeft + menuWidth <= window.innerWidth - 12
                ? preferredLeft
                : Math.max(12, (window.innerWidth - menuWidth) / 2);
            const top = Math.max(
              12,
              Math.min(rect.top - 8, window.innerHeight - menuHeight - 12),
            );
            setChatMenu({ session, top, left });
          }}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <Ellipsis size={17} />
        </button>
      </div>
    );
  };

  return (
    <aside
      className={`rail${open ? " open" : ""}${resizing ? " resizing" : ""}`}
      onClick={onRailClick}
      style={open && railCustom ? { width: railWidth } : undefined}
    >
      {open && <div className="resize-handle right" {...resizeHandleProps} />}
      <div className="rail-collapsed">
        <div className="rail-brand" title="Mythopus">
          <Logo size={28} />
        </div>

        <button
          className={`rail-btn${location.pathname === "/" ? " active" : ""}`}
          data-label="New chat"
          aria-label="New chat"
          onClick={goHome}
        >
          <Plus size={19} />
        </button>

        <div className="rail-group" role="group" aria-label="Workspace categories">
          {navCategories.map((category) => {
            const active = category.items.some((item) => location.pathname === item.path);
            return (
              <button
                key={category.key}
                className={`rail-btn${active ? " active" : ""}`}
                data-label={category.label}
                aria-label={`${category.label} — open category`}
                aria-expanded={open && openCategory === category.key}
                onClick={() => {
                  // A rail icon opens the category it represents, so the sidebar never lands
                  // on an expanded panel with every dropdown still closed.
                  setOpenCategory(category.key);
                  setOpen(true);
                }}
              >
                {category.icon(19)}
              </button>
            );
          })}
        </div>

        <div className="rail-spacer" />

        <button className="rail-btn" data-label="Open sidebar" aria-label="Open sidebar" onClick={() => setOpen(true)}>
          <PanelLeft size={19} />
        </button>
        <button
          className={`rail-btn${location.pathname === "/settings" ? " active" : ""}`}
          data-label="Settings"
          aria-label="Settings"
          onClick={openSettings}
        >
          <Settings size={19} />
        </button>
        <ProfileMenu
          variant="rail"
          profiles={profiles}
          activeProfile={activeProfile}
          onCreate={() => setCreateOpen(true)}
          onEdit={() => setEditOpen(true)}
          onSwitch={switchProfile}
        />
      </div>

      <div className="rail-expanded">
        <div className="sidebar-head">
          <div className="sidebar-brand">
            <span className="brand-mark"><Logo size={24} /></span>
            <span>mythopus</span>
          </div>
          <button className="icon-btn" onClick={() => setOpen(false)} title="Close sidebar">
            <X size={16} />
          </button>
        </div>

        <button className="new-chat" onClick={goHome}>
          <span className="new-chat-label">
            <Plus size={16} /> New chat
          </span>
          <span className="kbd">⌘K</span>
        </button>

        <nav className="sidebar-nav" aria-label="Workspace">
          {navCategories.map((category) => {
            const isOpen = openCategory === category.key;
            const active = category.items.some((item) => location.pathname === item.path);
            return (
              <div className={`sidebar-nav-group${isOpen ? " open" : ""}`} key={category.key}>
                <button
                  className={`sidebar-action sidebar-category${active ? " has-active" : ""}`}
                  onClick={() => setOpenCategory(isOpen ? null : category.key)}
                  aria-expanded={isOpen}
                  aria-controls={`sidebar-category-${category.key}`}
                >
                  {category.icon(19)}
                  <span className="sidebar-category-label">{category.label}</span>
                  <ChevronRight
                    size={15}
                    className={`sidebar-category-chevron${isOpen ? " open" : ""}`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <div className="sidebar-category-items" id={`sidebar-category-${category.key}`}>
                    {category.items.map((item) => (
                      <button
                        key={item.path}
                        className={`sidebar-action sidebar-subaction${location.pathname === item.path ? " active" : ""}`}
                        onClick={item.onClick}
                        aria-current={location.pathname === item.path ? "page" : undefined}
                      >
                        {item.icon(17)} {item.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="sidebar-section-row">
          <div className="sidebar-section">
            <span>Tasks</span>
            <span className="sidebar-section-shine" aria-hidden="true">
              Tasks
            </span>
          </div>
          {activeSessions.length > 0 && (
            <span className="version-badge sidebar-section-count">{plural(activeSessions.length, "task")}</span>
          )}
        </div>
        <div className="session-list">
          {activeSessions.length === 0 && <div className="empty">No chats yet</div>}
          {groups.map((group) => (
            <div className="session-group" key={group.key}>
              <div className="session-group-label">{group.label}</div>
              {group.sessions.map(renderSession)}
            </div>
          ))}
        </div>

        <div className="sidebar-footer">
          <button className="sidebar-action" onClick={() => setOpen(false)}>
            <PanelLeft size={19} /> Collapse sidebar
          </button>
          <button className={`sidebar-action${location.pathname === "/settings" ? " active" : ""}`} onClick={openSettings}>
            <Settings size={19} /> Settings
          </button>
          <ProfileMenu
            variant="footer"
            profiles={profiles}
            activeProfile={activeProfile}
            onCreate={() => setCreateOpen(true)}
            onEdit={() => setEditOpen(true)}
            onSwitch={switchProfile}
          />
        </div>
      </div>

      {chatMenu && (
        <ChatMenu
          key={chatMenu.session.id}
          session={chatMenu.session}
          pinned={pinnedIds.includes(chatMenu.session.id)}
          providerName={
            settings?.providers.find((provider) => provider.id === chatMenu.session.providerId)?.name ?? null
          }
          top={chatMenu.top}
          left={chatMenu.left}
          onClose={() => setChatMenu(null)}
          onRename={async (title) => {
            await rename(chatMenu.session.id, title);
            setChatMenu(null);
          }}
          onTogglePin={() => togglePin(chatMenu.session)}
          onDelete={() => {
            const session = chatMenu.session;
            setChatMenu(null);
            setPendingDelete(session);
          }}
        />
      )}

      {pendingDelete && (
        <div className="confirm-overlay" onClick={() => setPendingDelete(null)}>
          <div className="confirm-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="confirm-title">Delete chat?</div>
            <div className="confirm-text">“{pendingDelete.title || "New chat"}” will be permanently deleted.</div>
            <div className="confirm-actions">
              <button className="btn" onClick={() => setPendingDelete(null)}>
                Cancel
              </button>
              <button className="btn danger" onClick={() => void confirmDelete()}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      <ProfileDialog
        open={createOpen}
        mode="create"
        onClose={() => setCreateOpen(false)}
        onSaved={() => refreshProfiles()}
        onRestart={restart}
      />
      <ProfileDialog
        open={editOpen}
        mode="edit"
        profile={activeProfile}
        onClose={() => setEditOpen(false)}
        onSaved={() => refreshProfiles()}
        onRestart={restart}
      />
      {overlay}
    </aside>
  );
}
