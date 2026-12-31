import { mkdir, writeFile } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import { datadir } from "../datadir/index.ts";
import { db } from "../db/index.ts";
import { repo } from "../db/repo.ts";
import { avatarUrl, avatarUrlForName, TEAM_AVATAR_URL_PREFIX } from "./avatars.ts";
import { BUILTIN_CEOS, BUILTIN_TEAMS, BUILTIN_TEAMS_CATALOG_VERSION } from "./builtins.ts";
import { newId, newSessionId } from "../util/ids.ts";
import { isInside } from "../util/store.ts";
import {
  normalizeCeoDescription,
  normalizeCeoName,
  normalizeCeoPrompt,
  normalizeCeoTeamIds,
  normalizeTeamAgents,
  normalizeTeamDescription,
  normalizeTeamName,
  TEAM_LOGO_MAX_BYTES,
  type CeoChatRecord,
  type CeoInput,
  type CeoRecord,
  type PinnedAgentView,
  type TeamAgentChatRecord,
  type TeamAgentInput,
  type TeamAgentRecord,
  type TeamAgentStatus,
  type TeamChatAgentRole,
  type TeamChatRecord,
  type TeamRecord,
  type TeamView,
} from "./types.ts";

interface TeamRow {
  id: string;
  name: string;
  description: string;
  logo: string | null;
  enabled: number;
  builtin?: number;
  pinned?: number;
  pinned_at?: number | null;
  created_at: number;
  updated_at: number;
}

interface AgentRow {
  id: string;
  team_id: string;
  role: string;
  name: string;
  description: string;
  system_prompt: string;
  logo: string | null;
  position: number;
  created_at: number;
  updated_at: number;
}

interface ChatRow {
  id: string;
  team_id: string;
  leader_id: string;
  created_at: number;
  updated_at: number;
}

interface CeoRow {
  id: string;
  name: string;
  description: string;
  system_prompt: string;
  logo: string | null;
  builtin?: number;
  pinned?: number;
  pinned_at?: number | null;
  created_at: number;
  updated_at: number;
}

interface CeoChatRow {
  id: string;
  ceo_id: string;
  created_at: number;
  updated_at: number;
}

interface AgentChatRow {
  id: string;
  chat_id: string;
  agent_id: string;
  role: string;
  status: string;
  workspace: string;
  provider_id: string | null;
  model_id: string | null;
  context_window: number | null;
  created_at: number;
  updated_at: number;
  last_seq: number;
  persisted_seq: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  context_tokens: number;
  error: string | null;
  pending_report_to: string | null;
  pending_task: string | null;
}

const LOGO_EXTENSIONS: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/svg+xml": ".svg",
};

export function teamsDir(): string {
  return join(datadir.path, "teams");
}

export function teamsAssetsDir(): string {
  return join(teamsDir(), "assets");
}

export async function ensureTeamsStore(): Promise<void> {
  await mkdir(teamsAssetsDir(), { recursive: true });
}

function teamFromRow(row: TeamRow): TeamRecord {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    logo: row.logo,
    enabled: row.enabled === 1,
    builtin: row.builtin === 1,
    pinned: row.pinned === 1,
    pinnedAt: row.pinned_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function agentFromRow(row: AgentRow): TeamAgentRecord {
  return {
    id: row.id,
    teamId: row.team_id,
    role: row.role === "leader" ? "leader" : "member",
    name: row.name,
    description: row.description ?? "",
    systemPrompt: row.system_prompt ?? "",
    logo: row.logo,
    position: row.position,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function chatFromRow(row: ChatRow): TeamChatRecord {
  return {
    id: row.id,
    teamId: row.team_id,
    leaderId: row.leader_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const AGENT_STATUSES: TeamAgentStatus[] = ["idle", "running", "error", "aborted", "interrupted"];

const CHAT_ROLES: TeamChatAgentRole[] = ["ceo", "leader", "member"];

function agentChatFromRow(row: AgentChatRow): TeamAgentChatRecord {
  return {
    id: row.id,
    chatId: row.chat_id,
    agentId: row.agent_id,
    role: CHAT_ROLES.includes(row.role as TeamChatAgentRole) ? (row.role as TeamChatAgentRole) : "member",
    status: (AGENT_STATUSES.includes(row.status as TeamAgentStatus) ? row.status : "idle") as TeamAgentStatus,
    workspace: row.workspace,
    providerId: row.provider_id,
    modelId: row.model_id,
    contextWindow: row.context_window,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastSeq: row.last_seq ?? 0,
    persistedSeq: row.persisted_seq ?? 0,
    promptTokens: row.prompt_tokens ?? 0,
    completionTokens: row.completion_tokens ?? 0,
    totalTokens: row.total_tokens ?? 0,
    contextTokens: row.context_tokens ?? 0,
    error: row.error,
    pendingReportTo: row.pending_report_to,
    pendingTask: row.pending_task,
  };
}

function view(team: TeamRecord, agents: TeamAgentRecord[]): TeamView {
  const ordered = agents.toSorted((a, b) => {
    if (a.role !== b.role) return a.role === "leader" ? -1 : 1;
    return a.position - b.position;
  });
  return {
    ...team,
    agents: ordered,
    leader: ordered.find((agent) => agent.role === "leader") ?? null,
    members: ordered.filter((agent) => agent.role === "member"),
  };
}

// ---- teams ---------------------------------------------------------------

export async function listTeams(): Promise<TeamView[]> {
  const [teams, agents] = await Promise.all([
    db.all<TeamRow>("SELECT * FROM agent_teams ORDER BY updated_at DESC"),
    db.all<AgentRow>("SELECT * FROM agent_team_agents ORDER BY position ASC"),
  ]);
  const byTeam = new Map<string, TeamAgentRecord[]>();
  for (const row of agents) {
    const agent = agentFromRow(row);
    byTeam.set(agent.teamId, [...(byTeam.get(agent.teamId) ?? []), agent]);
  }
  return teams.map((row) => view(teamFromRow(row), byTeam.get(row.id) ?? []));
}

/**
 * Pinned shortcuts for the prompt box: teams first, then CEO agents, each group in pin order with the
 * name breaking ties. The groups keep the row stable — a CEO never sits between two teams — while a
 * newly pinned team still lands after the teams already there.
 */
export async function listPinnedAgents(): Promise<PinnedAgentView[]> {
  const [teams, ceos] = await Promise.all([listTeams(), listCeos()]);
  const pinned: PinnedAgentView[] = [
    ...teams
      .filter((team) => team.pinned)
      .map((team) => ({
        kind: "team" as const,
        id: team.id,
        name: team.name,
        logo: team.logo,
        enabled: team.enabled,
        pinnedAt: team.pinnedAt,
      })),
    ...ceos
      .filter((ceo) => ceo.pinned)
      .map((ceo) => ({
        kind: "ceo" as const,
        id: ceo.id,
        name: ceo.name,
        logo: ceo.logo,
        enabled: true,
        pinnedAt: ceo.pinnedAt,
      })),
  ];
  return pinned.sort(
    (a, b) =>
      (a.kind === b.kind ? 0 : a.kind === "team" ? -1 : 1) ||
      (a.pinnedAt ?? 0) - (b.pinnedAt ?? 0) ||
      a.name.localeCompare(b.name),
  );
}

export async function getTeam(id: string): Promise<TeamView | null> {
  const row = await db.get<TeamRow>("SELECT * FROM agent_teams WHERE id = ?", [id]);
  if (!row) return null;
  const agents = await db.all<AgentRow>(
    "SELECT * FROM agent_team_agents WHERE team_id = ? ORDER BY position ASC",
    [id],
  );
  return view(teamFromRow(row), agents.map(agentFromRow));
}

export async function getTeamAgent(id: string): Promise<TeamAgentRecord | null> {
  const row = await db.get<AgentRow>("SELECT * FROM agent_team_agents WHERE id = ?", [id]);
  return row ? agentFromRow(row) : null;
}

export async function listTeamAgents(teamId: string): Promise<TeamAgentRecord[]> {
  const rows = await db.all<AgentRow>(
    "SELECT * FROM agent_team_agents WHERE team_id = ? ORDER BY position ASC",
    [teamId],
  );
  return rows.map(agentFromRow);
}

function agentStatements(teamId: string, agents: TeamAgentInput[]): { sql: string; params?: unknown[] }[] {
  const now = Date.now();
  const statements: { sql: string; params?: unknown[] }[] = [];
  agents.forEach((agent, index) => {
    const id = agent.id ?? newId("agent");
    statements.push({
      sql: `INSERT INTO agent_team_agents(id,team_id,role,name,description,system_prompt,logo,position,created_at,updated_at)
            VALUES (?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET
              role = excluded.role,
              name = excluded.name,
              description = excluded.description,
              system_prompt = excluded.system_prompt,
              logo = excluded.logo,
              position = excluded.position,
              updated_at = excluded.updated_at`,
      params: [
        id,
        teamId,
        agent.role,
        agent.name,
        agent.description,
        agent.systemPrompt,
        agent.logo ?? null,
        index,
        now,
        now,
      ],
    });
  });
  return statements;
}

export async function createTeam(input: {
  name: string;
  description?: string;
  logo?: string | null;
  enabled?: boolean;
  agents: unknown;
}): Promise<TeamView> {
  const name = normalizeTeamName(input.name);
  const description = normalizeTeamDescription(input.description ?? "");
  const agents = normalizeTeamAgents(input.agents);
  const id = newId("team");
  const now = Date.now();
  await db.execMany([
    {
      sql: `INSERT INTO agent_teams(id,name,description,logo,enabled,created_at,updated_at) VALUES (?,?,?,?,?,?,?)`,
      params: [id, name, description, input.logo ?? null, input.enabled === false ? 0 : 1, now, now],
    },
    ...agentStatements(id, agents),
  ]);
  const created = await getTeam(id);
  if (!created) throw new Error("Could not save the multi-agent team.");
  return created;
}

export interface UpdateTeamPatch {
  name?: string;
  description?: string;
  logo?: string | null;
  enabled?: boolean;
  agents?: unknown;
}

/**
 * Update a team. Agents are replaced in place: an incoming agent that keeps its id updates the
 * row, so its existing chats stay linked; agents that are no longer present are removed.
 */
export async function updateTeam(id: string, patch: UpdateTeamPatch): Promise<TeamView> {
  const current = await getTeam(id);
  if (!current) throw new Error("Multi-agent team not found.");

  const sets: string[] = [];
  const params: unknown[] = [];
  if (patch.name !== undefined) {
    sets.push("name = ?");
    params.push(normalizeTeamName(patch.name));
  }
  if (patch.description !== undefined) {
    sets.push("description = ?");
    params.push(normalizeTeamDescription(patch.description));
  }
  if (patch.logo !== undefined) {
    sets.push("logo = ?");
    params.push(patch.logo ?? null);
  }
  if (patch.enabled !== undefined) {
    sets.push("enabled = ?");
    params.push(patch.enabled ? 1 : 0);
  }
  if (sets.length) {
    sets.push("updated_at = ?");
    params.push(Date.now(), id);
    await db.exec(`UPDATE agent_teams SET ${sets.join(", ")} WHERE id = ?`, params);
  }

  if (patch.agents !== undefined) {
    const agents = normalizeTeamAgents(patch.agents);
    const keep = new Set(agents.map((agent) => agent.id).filter(Boolean) as string[]);
    const removed = current.agents.filter((agent) => !keep.has(agent.id)).map((agent) => agent.id);
    const statements = agentStatements(id, agents);
    for (const agentId of removed) statements.push({ sql: "DELETE FROM agent_team_agents WHERE id = ?", params: [agentId] });
    await db.execMany(statements);
  }

  const next = await getTeam(id);
  if (!next) throw new Error("Multi-agent team not found.");
  return next;
}

export async function setTeamEnabled(id: string, enabled: boolean): Promise<TeamView> {
  return updateTeam(id, { enabled });
}

/**
 * Pin or unpin a team's Home shortcut. The timestamp decides the shortcut order, and `updated_at`
 * marks the record as user-owned so a later catalogue bump never re-pins it.
 */
export async function setTeamPinned(id: string, pinned: boolean): Promise<TeamView> {
  const team = await getTeam(id);
  if (!team) throw new Error("Multi-agent team not found.");
  const now = Date.now();
  await db.exec("UPDATE agent_teams SET pinned = ?, pinned_at = ?, updated_at = ? WHERE id = ?", [
    pinned ? 1 : 0,
    pinned ? now : null,
    now,
    id,
  ]);
  const next = await getTeam(id);
  if (!next) throw new Error("Multi-agent team not found.");
  return next;
}

export async function deleteTeam(id: string): Promise<string[]> {
  const chats = await db.all<{ id: string }>("SELECT id FROM team_chats WHERE team_id = ?", [id]);
  const statements: { sql: string; params?: unknown[] }[] = [];
  for (const chat of chats) {
    statements.push(
      {
        sql: "DELETE FROM team_agent_events WHERE chat_agent_id IN (SELECT id FROM team_agent_chats WHERE chat_id = ?)",
        params: [chat.id],
      },
      { sql: "DELETE FROM team_agent_chats WHERE chat_id = ?", params: [chat.id] },
      { sql: "DELETE FROM team_chats WHERE id = ?", params: [chat.id] },
      { sql: "DELETE FROM events WHERE session_id = ?", params: [chat.id] },
      { sql: "DELETE FROM sessions WHERE id = ?", params: [chat.id] },
    );
  }
  statements.push(
    { sql: "DELETE FROM agent_team_agents WHERE team_id = ?", params: [id] },
    { sql: "DELETE FROM ceo_agent_teams WHERE team_id = ?", params: [id] },
    { sql: "DELETE FROM agent_teams WHERE id = ?", params: [id] },
  );
  await db.execMany(statements);
  return chats.map((chat) => chat.id);
}

// ---- logo assets ---------------------------------------------------------

export interface SavedTeamAsset {
  path: string;
  url: string;
}

/** Decode a data URL from the browser and store it under `.mythopus/teams/assets`. */
export async function saveTeamAsset(dataUrl: unknown): Promise<SavedTeamAsset> {
  if (typeof dataUrl !== "string") throw new Error("Upload an image file.");
  const match = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) throw new Error("The logo must be a base64 image data URL.");
  const mime = match[1].toLowerCase();
  const extension = LOGO_EXTENSIONS[mime];
  if (!extension) throw new Error("Use a PNG, JPG, WebP, GIF or SVG logo.");
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length) throw new Error("The uploaded logo is empty.");
  if (buffer.byteLength > TEAM_LOGO_MAX_BYTES) throw new Error("The logo must be 4 MB or smaller.");
  await ensureTeamsStore();
  const file = `${newId("logo")}${extension}`;
  const path = join(teamsAssetsDir(), file);
  await writeFile(path, buffer);
  return { path, url: `/api/teams/assets/${file}` };
}

/** Resolve a stored asset by file name, refusing anything outside the assets directory. */
export function resolveTeamAsset(file: string): string | null {
  const name = basename(String(file ?? ""));
  if (!name || extname(name).toLowerCase() === "") return null;
  const path = resolve(teamsAssetsDir(), name);
  if (!isInside(teamsAssetsDir(), path)) return null;
  return path;
}

// ---- chats ---------------------------------------------------------------

export async function createTeamChat(input: {
  chatId: string;
  teamId: string;
  leaderId: string;
}): Promise<TeamChatRecord> {
  const now = Date.now();
  await db.exec(
    `INSERT INTO team_chats(id,team_id,leader_id,created_at,updated_at) VALUES (?,?,?,?,?)`,
    [input.chatId, input.teamId, input.leaderId, now, now],
  );
  const row = (await db.get<ChatRow>("SELECT * FROM team_chats WHERE id = ?", [input.chatId]))!;
  return chatFromRow(row);
}

/** Newest chat of one team — what a pinned shortcut reopens instead of starting another chat. */
export async function latestTeamChatId(teamId: string): Promise<string | null> {
  const row = await db.get<{ id: string }>(
    "SELECT id FROM team_chats WHERE team_id = ? ORDER BY created_at DESC LIMIT 1",
    [teamId],
  );
  return row?.id ?? null;
}

export async function getTeamChat(chatId: string): Promise<TeamChatRecord | null> {
  const row = await db.get<ChatRow>("SELECT * FROM team_chats WHERE id = ?", [chatId]);
  return row ? chatFromRow(row) : null;
}

export async function touchTeamChat(chatId: string): Promise<void> {
  await db.exec("UPDATE team_chats SET updated_at = ? WHERE id = ?", [Date.now(), chatId]).catch(() => {});
}

export function newTeamChatId(): string {
  return newSessionId();
}

export async function createTeamAgentChat(input: {
  chatId: string;
  agentId: string;
  role: TeamChatAgentRole;
  workspace: string;
  providerId: string | null;
  modelId: string | null;
  contextWindow: number | null;
}): Promise<TeamAgentChatRecord> {
  const id = newId("tchat");
  const now = Date.now();
  await db.exec(
    `INSERT INTO team_agent_chats(id,chat_id,agent_id,role,status,workspace,provider_id,model_id,context_window,created_at,updated_at,last_seq,persisted_seq)
     VALUES (?,?,?,?,'idle',?,?,?,?,?,?,0,0)`,
    [
      id,
      input.chatId,
      input.agentId,
      input.role,
      input.workspace,
      input.providerId,
      input.modelId,
      input.contextWindow,
      now,
      now,
    ],
  );
  const row = (await db.get<AgentChatRow>("SELECT * FROM team_agent_chats WHERE id = ?", [id]))!;
  return agentChatFromRow(row);
}

export async function getTeamAgentChat(id: string): Promise<TeamAgentChatRecord | null> {
  const row = await db.get<AgentChatRow>("SELECT * FROM team_agent_chats WHERE id = ?", [id]);
  return row ? agentChatFromRow(row) : null;
}

export async function findTeamAgentChat(
  chatId: string,
  agentId: string,
): Promise<TeamAgentChatRecord | null> {
  // The UI addresses a conversation by its row id; tools and the roster use the team agent id.
  const row = await db.get<AgentChatRow>(
    "SELECT * FROM team_agent_chats WHERE chat_id = ? AND (agent_id = ? OR id = ?)",
    [chatId, agentId, agentId],
  );
  return row ? agentChatFromRow(row) : null;
}

export async function listTeamAgentChats(chatId: string): Promise<TeamAgentChatRecord[]> {
  const rows = await db.all<AgentChatRow>(
    "SELECT * FROM team_agent_chats WHERE chat_id = ? ORDER BY created_at ASC",
    [chatId],
  );
  return rows.map(agentChatFromRow);
}

export async function updateTeamAgentChat(
  id: string,
  patch: {
    status?: TeamAgentStatus;
    error?: string | null;
    pendingReportTo?: string | null;
    pendingTask?: string | null;
    contextTokens?: number;
  },
): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [];
  if (patch.status !== undefined) {
    sets.push("status = ?");
    params.push(patch.status);
  }
  if (patch.error !== undefined) {
    sets.push("error = ?");
    params.push(patch.error);
  }
  if (patch.pendingReportTo !== undefined) {
    sets.push("pending_report_to = ?");
    params.push(patch.pendingReportTo);
  }
  if (patch.pendingTask !== undefined) {
    sets.push("pending_task = ?");
    params.push(patch.pendingTask);
  }
  if (patch.contextTokens !== undefined) {
    sets.push("context_tokens = ?");
    params.push(patch.contextTokens);
  }
  if (!sets.length) return;
  sets.push("updated_at = ?");
  params.push(Date.now(), id);
  await db.exec(`UPDATE team_agent_chats SET ${sets.join(", ")} WHERE id = ?`, params);
}

export async function clearTeamAgentEvents(chatAgentId: string): Promise<void> {
  await db.execMany([
    { sql: "DELETE FROM team_agent_events WHERE chat_agent_id = ?", params: [chatAgentId] },
    {
      sql: `UPDATE team_agent_chats SET last_seq = 0, persisted_seq = 0, prompt_tokens = 0, completion_tokens = 0,
              total_tokens = 0, context_tokens = 0, error = NULL, updated_at = ?
            WHERE id = ?`,
      params: [Date.now(), chatAgentId],
    },
  ]);
}

export async function markRunningTeamAgentsInterrupted(): Promise<string[]> {
  const rows = await db.all<{ id: string; chat_id: string }>(
    "SELECT id, chat_id FROM team_agent_chats WHERE status = 'running'",
  );
  if (!rows.length) return [];
  await db.exec("UPDATE team_agent_chats SET status = 'interrupted', updated_at = ? WHERE status = 'running'", [
    Date.now(),
  ]);
  return rows.map((row) => row.chat_id);
}

export async function deleteTeamChatsForSession(sessionId: string): Promise<void> {
  await db.execMany([
    {
      sql: "DELETE FROM team_agent_events WHERE chat_agent_id IN (SELECT id FROM team_agent_chats WHERE chat_id = ?)",
      params: [sessionId],
    },
    { sql: "DELETE FROM team_agent_chats WHERE chat_id = ?", params: [sessionId] },
    { sql: "DELETE FROM team_chats WHERE id = ?", params: [sessionId] },
  ]);
}

/** Apply a model or workspace change to every conversation of one team chat. */
export async function updateTeamAgentChats(
  chatId: string,
  patch: { workspace?: string; providerId?: string; modelId?: string; contextWindow?: number | null },
): Promise<void> {
  const fields: string[] = [];
  const params: unknown[] = [];
  if (patch.workspace !== undefined) {
    fields.push("workspace = ?");
    params.push(patch.workspace);
  }
  if (patch.providerId !== undefined) {
    fields.push("provider_id = ?");
    params.push(patch.providerId);
  }
  if (patch.modelId !== undefined) {
    fields.push("model_id = ?");
    params.push(patch.modelId);
  }
  if (patch.contextWindow !== undefined) {
    fields.push("context_window = ?");
    params.push(patch.contextWindow);
  }
  if (!fields.length) return;
  fields.push("updated_at = ?");
  params.push(Date.now(), chatId);
  await db.exec(`UPDATE team_agent_chats SET ${fields.join(", ")} WHERE chat_id = ?`, params);
}

// ---- CEO agents ----------------------------------------------------------

function ceoFromRow(row: CeoRow, teams: TeamView[]): CeoRecord {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    systemPrompt: row.system_prompt ?? "",
    logo: row.logo,
    builtin: row.builtin === 1,
    pinned: row.pinned === 1,
    pinnedAt: row.pinned_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    teams,
  };
}

/** Resolve CEO → team links, keeping the selection order and dropping teams that were deleted. */
async function ceoTeamsByCeo(): Promise<Map<string, TeamView[]>> {
  const [links, teams] = await Promise.all([
    db.all<{ ceo_id: string; team_id: string }>("SELECT * FROM ceo_agent_teams ORDER BY position ASC"),
    listTeams(),
  ]);
  const byId = new Map(teams.map((team) => [team.id, team]));
  const out = new Map<string, TeamView[]>();
  for (const link of links) {
    const team = byId.get(link.team_id);
    if (!team) continue;
    out.set(link.ceo_id, [...(out.get(link.ceo_id) ?? []), team]);
  }
  return out;
}

export async function listCeos(): Promise<CeoRecord[]> {
  const [rows, byCeo] = await Promise.all([
    db.all<CeoRow>("SELECT * FROM ceo_agents ORDER BY updated_at DESC"),
    ceoTeamsByCeo(),
  ]);
  return rows.map((row) => ceoFromRow(row, byCeo.get(row.id) ?? []));
}

export async function getCeo(id: string): Promise<CeoRecord | null> {
  const row = await db.get<CeoRow>("SELECT * FROM ceo_agents WHERE id = ?", [id]);
  if (!row) return null;
  const byCeo = await ceoTeamsByCeo();
  return ceoFromRow(row, byCeo.get(id) ?? []);
}

/** Validate the selected teams and keep their order, so the CEO roster is stable. */
async function assertTeamsExist(teamIds: string[]): Promise<void> {
  const teams = await listTeams();
  const known = new Set(teams.map((team) => team.id));
  const missing = teamIds.filter((id) => !known.has(id));
  if (missing.length) throw new Error("One of the selected multi-agent teams no longer exists. Reload and try again.");
}

function ceoTeamStatements(ceoId: string, teamIds: string[]): { sql: string; params?: unknown[] }[] {
  return teamIds.map((teamId, index) => ({
    sql: "INSERT INTO ceo_agent_teams(ceo_id,team_id,position) VALUES (?,?,?)",
    params: [ceoId, teamId, index],
  }));
}

export async function createCeo(input: CeoInput): Promise<CeoRecord> {
  const name = normalizeCeoName(input.name);
  const description = normalizeCeoDescription(input.description);
  const systemPrompt = normalizeCeoPrompt(input.systemPrompt);
  const teamIds = normalizeCeoTeamIds(input.teamIds);
  await assertTeamsExist(teamIds);

  const id = newId("ceo");
  const now = Date.now();
  await db.execMany([
    {
      sql: `INSERT INTO ceo_agents(id,name,description,system_prompt,logo,created_at,updated_at)
            VALUES (?,?,?,?,?,?,?)`,
      params: [id, name, description, systemPrompt, input.logo ?? null, now, now],
    },
    ...ceoTeamStatements(id, teamIds),
  ]);
  const created = await getCeo(id);
  if (!created) throw new Error("Could not save the CEO agent.");
  return created;
}

export interface UpdateCeoPatch {
  name?: string;
  description?: string;
  systemPrompt?: string;
  logo?: string | null;
  teamIds?: string[];
}

export async function updateCeo(id: string, patch: UpdateCeoPatch): Promise<CeoRecord> {
  const current = await getCeo(id);
  if (!current) throw new Error("CEO agent not found.");

  const sets: string[] = [];
  const params: unknown[] = [];
  if (patch.name !== undefined) {
    sets.push("name = ?");
    params.push(normalizeCeoName(patch.name));
  }
  if (patch.description !== undefined) {
    sets.push("description = ?");
    params.push(normalizeCeoDescription(patch.description));
  }
  if (patch.systemPrompt !== undefined) {
    sets.push("system_prompt = ?");
    params.push(normalizeCeoPrompt(patch.systemPrompt));
  }
  if (patch.logo !== undefined) {
    sets.push("logo = ?");
    params.push(patch.logo ?? null);
  }
  if (sets.length) {
    sets.push("updated_at = ?");
    params.push(Date.now(), id);
    await db.exec(`UPDATE ceo_agents SET ${sets.join(", ")} WHERE id = ?`, params);
  }

  if (patch.teamIds !== undefined) {
    const teamIds = normalizeCeoTeamIds(patch.teamIds);
    await assertTeamsExist(teamIds);
    await db.execMany([
      { sql: "DELETE FROM ceo_agent_teams WHERE ceo_id = ?", params: [id] },
      ...ceoTeamStatements(id, teamIds),
    ]);
  }

  const next = await getCeo(id);
  if (!next) throw new Error("CEO agent not found.");
  return next;
}

/** Delete a CEO agent, its team links and every chat it started. Returns the deleted chat ids. */
/** Pin or unpin a CEO agent's Home shortcut, mirroring `setTeamPinned()`. */
export async function setCeoPinned(id: string, pinned: boolean): Promise<CeoRecord> {
  const ceo = await getCeo(id);
  if (!ceo) throw new Error("CEO agent not found.");
  const now = Date.now();
  await db.exec("UPDATE ceo_agents SET pinned = ?, pinned_at = ?, updated_at = ? WHERE id = ?", [
    pinned ? 1 : 0,
    pinned ? now : null,
    now,
    id,
  ]);
  const next = await getCeo(id);
  if (!next) throw new Error("CEO agent not found.");
  return next;
}

export async function deleteCeo(id: string): Promise<string[]> {
  const chats = await db.all<{ id: string }>("SELECT id FROM ceo_chats WHERE ceo_id = ?", [id]);
  const statements: { sql: string; params?: unknown[] }[] = [];
  for (const chat of chats) {
    statements.push(
      {
        sql: "DELETE FROM team_agent_events WHERE chat_agent_id IN (SELECT id FROM team_agent_chats WHERE chat_id = ?)",
        params: [chat.id],
      },
      { sql: "DELETE FROM team_agent_chats WHERE chat_id = ?", params: [chat.id] },
      { sql: "DELETE FROM ceo_chats WHERE id = ?", params: [chat.id] },
      { sql: "DELETE FROM events WHERE session_id = ?", params: [chat.id] },
      { sql: "DELETE FROM sessions WHERE id = ?", params: [chat.id] },
    );
  }
  statements.push(
    { sql: "DELETE FROM ceo_agent_teams WHERE ceo_id = ?", params: [id] },
    { sql: "DELETE FROM ceo_agents WHERE id = ?", params: [id] },
  );
  await db.execMany(statements);
  return chats.map((chat) => chat.id);
}

export async function createCeoChat(input: { chatId: string; ceoId: string }): Promise<CeoChatRecord> {
  const now = Date.now();
  await db.exec(`INSERT INTO ceo_chats(id,ceo_id,created_at,updated_at) VALUES (?,?,?,?)`, [
    input.chatId,
    input.ceoId,
    now,
    now,
  ]);
  const row = (await db.get<CeoChatRow>("SELECT * FROM ceo_chats WHERE id = ?", [input.chatId]))!;
  return { id: row.id, ceoId: row.ceo_id, createdAt: row.created_at, updatedAt: row.updated_at };
}

/** Newest chat of one CEO agent — what a pinned shortcut reopens. */
export async function latestCeoChatId(ceoId: string): Promise<string | null> {
  const row = await db.get<{ id: string }>(
    "SELECT id FROM ceo_chats WHERE ceo_id = ? ORDER BY created_at DESC LIMIT 1",
    [ceoId],
  );
  return row?.id ?? null;
}

export async function getCeoChat(chatId: string): Promise<CeoChatRecord | null> {
  const row = await db.get<CeoChatRow>("SELECT * FROM ceo_chats WHERE id = ?", [chatId]);
  return row ? { id: row.id, ceoId: row.ceo_id, createdAt: row.created_at, updatedAt: row.updated_at } : null;
}

export async function touchCeoChat(chatId: string): Promise<void> {
  await db.exec("UPDATE ceo_chats SET updated_at = ? WHERE id = ?", [Date.now(), chatId]).catch(() => {});
}

// ---- built-in catalogue --------------------------------------------------

const BUILTIN_TEAMS_VERSION_KEY = "builtin_teams_version";

export interface SeedBuiltinTeamsResult {
  /** Names of the teams this call created. */
  teams: string[];
  /** Names of the CEOs this call created. */
  ceos: string[];
  /** Names of the built-in teams removed because they left the catalogue. */
  removedTeams: string[];
  /** Names of the built-in CEOs removed because they left the catalogue. */
  removedCeos: string[];
  /** Built-in teams, agents and CEOs that received their catalogue avatar this call. */
  avatars: number;
  /** Built-in teams, agents and CEOs whose prompt was rewritten from the catalogue this call. */
  prompts: number;
}

const EMPTY_SEED: SeedBuiltinTeamsResult = {
  teams: [],
  ceos: [],
  removedTeams: [],
  removedCeos: [],
  avatars: 0,
  prompts: 0,
};

/** Built-in team names that are not in the store right now. */
export function missingBuiltinTeams(teams: TeamView[]): string[] {
  const present = new Set(teams.map((team) => team.name.trim().toLowerCase()));
  return BUILTIN_TEAMS.filter((team) => !present.has(team.name.trim().toLowerCase())).map((team) => team.name);
}

/** Built-in CEO names that are not in the store right now. */
export function missingBuiltinCeos(ceos: CeoRecord[]): string[] {
  const present = new Set(ceos.map((ceo) => ceo.name.trim().toLowerCase()));
  return BUILTIN_CEOS.filter((ceo) => !present.has(ceo.name.trim().toLowerCase())).map((ceo) => ceo.name);
}

/**
 * Seed the built-in teams and CEO agents, once per catalogue version.
 *
 * A version mismatch (or `force`, which is what the restore action uses) prunes the built-ins that left
 * the catalogue and creates the missing ones. A team or CEO the user already has under the same name is
 * never touched, so renaming a built-in out of the way keeps both.
 */
export async function seedBuiltinTeams(force = false): Promise<SeedBuiltinTeamsResult> {
  const stored = Number(await repo.getSetting(BUILTIN_TEAMS_VERSION_KEY)) || 0;
  if (!force && stored === BUILTIN_TEAMS_CATALOG_VERSION) return { ...EMPTY_SEED };

  const catalogTeams = new Set(BUILTIN_TEAMS.map((team) => team.name));
  const catalogCeos = new Set(BUILTIN_CEOS.map((ceo) => ceo.name));

  const removedTeams: string[] = [];
  for (const team of await listTeams()) {
    if (!team.builtin || catalogTeams.has(team.name)) continue;
    await deleteTeam(team.id);
    removedTeams.push(team.name);
  }
  const removedCeos: string[] = [];
  for (const ceo of await listCeos()) {
    if (!ceo.builtin || catalogCeos.has(ceo.name)) continue;
    await deleteCeo(ceo.id);
    removedCeos.push(ceo.name);
  }

  const createdTeams: string[] = [];
  const teamNames = new Set((await listTeams()).map((team) => team.name.trim().toLowerCase()));
  for (const team of BUILTIN_TEAMS) {
    if (teamNames.has(team.name.trim().toLowerCase())) continue;
    const created = await createTeam({
      name: team.name,
      description: team.description,
      logo: avatarUrl(team.avatar.style, team.avatar.seed, team.avatar.background),
      enabled: true,
      agents: team.agents.map((agent) => ({
        role: agent.role,
        name: agent.name,
        description: agent.description,
        systemPrompt: agent.systemPrompt,
        logo: avatarUrl(agent.avatar.style, agent.avatar.seed, agent.avatar.background),
      })),
    });
    await db.exec("UPDATE agent_teams SET builtin = 1 WHERE id = ?", [created.id]);
    teamNames.add(team.name.trim().toLowerCase());
    createdTeams.push(team.name);
  }

  const teamIdByName = new Map((await listTeams()).map((team) => [team.name.trim().toLowerCase(), team.id]));
  const createdCeos: string[] = [];
  const ceoNames = new Set((await listCeos()).map((ceo) => ceo.name.trim().toLowerCase()));
  for (const ceo of BUILTIN_CEOS) {
    if (ceoNames.has(ceo.name.trim().toLowerCase())) continue;
    const teamIds = ceo.teams
      .map((name) => teamIdByName.get(name.trim().toLowerCase()))
      .filter((id): id is string => Boolean(id));
    const created = await createCeo({
      name: ceo.name,
      description: ceo.description,
      systemPrompt: ceo.systemPrompt,
      logo: avatarUrl(ceo.avatar.style, ceo.avatar.seed, ceo.avatar.background),
      teamIds,
    });
    await db.exec("UPDATE ceo_agents SET builtin = 1 WHERE id = ?", [created.id]);
    ceoNames.add(ceo.name.trim().toLowerCase());
    createdCeos.push(ceo.name);
  }

  const prompts = await alignBuiltinPrompts();
  const avatars = await alignBuiltinAvatars();
  await alignBuiltinPins();
  await repo.setSetting(BUILTIN_TEAMS_VERSION_KEY, String(BUILTIN_TEAMS_CATALOG_VERSION));
  return { teams: createdTeams, ceos: createdCeos, removedTeams, removedCeos, avatars, prompts };
}

/**
 * A logo this app generated for `seed` in any style. Those URLs are catalogue defaults, not user
 * choices, which is what lets a style change reach an install that already has avatars.
 */
function isGeneratedAvatarFor(logo: string, seed: string): boolean {
  const path = logo.split("?")[0];
  return path.startsWith(`${TEAM_AVATAR_URL_PREFIX}/`) && path.endsWith(`/${encodeURIComponent(seed)}.svg`);
}

/**
 * Give every built-in team, agent and CEO its catalogue avatar.
 *
 * Empty logos are filled, and a logo that is still the generated avatar of the same seed in an older
 * style (or with a different background) is rewritten to the current catalogue URL. Anything else — an
 * upload, a brand URL, or a generated avatar with another seed — is a choice the user made and is never
 * touched. Each statement repeats the value it read, so a concurrent pick is not clobbered.
 */
/**
 * Pre-pin the built-in catalogue so Home opens with a shortcut per team and for the CEO.
 *
 * Only a record the user has never touched (`updated_at === created_at`) is pinned, so a built-in the
 * user unpinned or edited stays exactly as they left it — the same rule the avatar alignment uses.
 * Returns how many shortcuts this call created.
 */
export async function alignBuiltinPins(): Promise<number> {
  const now = Date.now();
  let pinned = 0;
  const targets: Array<{ table: "agent_teams" | "ceo_agents"; name: string }> = [
    ...BUILTIN_TEAMS.map((team) => ({ table: "agent_teams" as const, name: team.name })),
    ...BUILTIN_CEOS.map((ceo) => ({ table: "ceo_agents" as const, name: ceo.name })),
  ];
  for (const target of targets) {
    const row = await db.get<{ id: string }>(
      `SELECT id FROM ${target.table}
        WHERE name = ? AND builtin = 1 AND pinned = 0 AND updated_at = created_at`,
      [target.name],
    );
    if (!row) continue;
    await db.exec(`UPDATE ${target.table} SET pinned = 1, pinned_at = ? WHERE id = ?`, [now, row.id]);
    pinned += 1;
  }
  return pinned;
}

/**
 * Rewrite the prompt and description of a built-in team, its agents and a CEO from the catalogue.
 *
 * Only a record the user has never touched (`updated_at === created_at`) is rewritten — the same rule the
 * avatar and pin alignment use — so a prompt someone edited is never overwritten. Those two alignments write
 * the logo and the pin without moving `updated_at`, which is what keeps this signal honest. It runs only on a
 * catalogue version bump (seeding is version-gated), so a normal boot never touches a stored prompt.
 */
export async function alignBuiltinPrompts(): Promise<number> {
  const statements: { sql: string; params?: unknown[] }[] = [];
  for (const team of await listTeams()) {
    if (!team.builtin) continue;
    const spec = BUILTIN_TEAMS.find((entry) => entry.name.trim().toLowerCase() === team.name.trim().toLowerCase());
    if (!spec) continue;
    statements.push({
      sql: `UPDATE agent_teams SET description = ? WHERE id = ? AND updated_at = created_at AND description <> ?`,
      params: [spec.description, team.id, spec.description],
    });
    for (const agent of team.agents) {
      const agentSpec = spec.agents.find(
        (entry) => entry.name.trim().toLowerCase() === agent.name.trim().toLowerCase(),
      );
      if (!agentSpec) continue;
      statements.push({
        sql: `UPDATE agent_team_agents SET system_prompt = ?, description = ?
               WHERE id = ? AND updated_at = created_at AND (system_prompt <> ? OR description <> ?)`,
        params: [
          agentSpec.systemPrompt,
          agentSpec.description,
          agent.id,
          agentSpec.systemPrompt,
          agentSpec.description,
        ],
      });
    }
  }
  for (const ceo of await listCeos()) {
    if (!ceo.builtin) continue;
    const spec = BUILTIN_CEOS.find((entry) => entry.name.trim().toLowerCase() === ceo.name.trim().toLowerCase());
    if (!spec) continue;
    statements.push({
      sql: `UPDATE ceo_agents SET system_prompt = ?, description = ?
             WHERE id = ? AND updated_at = created_at AND (system_prompt <> ? OR description <> ?)`,
      params: [spec.systemPrompt, spec.description, ceo.id, spec.systemPrompt, spec.description],
    });
  }
  if (statements.length) await db.execMany(statements);
  return statements.length;
}

export async function alignBuiltinAvatars(): Promise<number> {
  const statements: { sql: string; params?: unknown[] }[] = [];
  const fill = (table: string, id: string, current: string | null, logo: string, seed: string) => {
    if (current) {
      if (current === logo || !isGeneratedAvatarFor(current, seed)) return;
      statements.push({ sql: `UPDATE ${table} SET logo = ? WHERE id = ? AND logo = ?`, params: [logo, id, current] });
      return;
    }
    statements.push({
      sql: `UPDATE ${table} SET logo = ? WHERE id = ? AND (logo IS NULL OR logo = '')`,
      params: [logo, id],
    });
  };

  for (const team of await listTeams()) {
    if (!team.builtin) continue;
    const builtin = BUILTIN_TEAMS.find((entry) => entry.name.trim().toLowerCase() === team.name.trim().toLowerCase());
    if (!builtin) continue;
    fill(
      "agent_teams",
      team.id,
      team.logo,
      avatarUrl(builtin.avatar.style, builtin.avatar.seed, builtin.avatar.background),
      builtin.avatar.seed,
    );
    for (const agent of team.agents) {
      const spec = builtin.agents.find((entry) => entry.name.trim().toLowerCase() === agent.name.trim().toLowerCase());
      if (spec) {
        fill(
          "agent_team_agents",
          agent.id,
          agent.logo,
          avatarUrl(spec.avatar.style, spec.avatar.seed, spec.avatar.background),
          spec.avatar.seed,
        );
        continue;
      }
      // A renamed built-in agent has no catalogue spec: derive the seed from its name.
      const logo = avatarUrlForName(agent.name);
      fill("agent_team_agents", agent.id, agent.logo, logo, logo.split("/")[4]);
    }
  }

  for (const ceo of await listCeos()) {
    if (!ceo.builtin) continue;
    const spec = BUILTIN_CEOS.find((entry) => entry.name.trim().toLowerCase() === ceo.name.trim().toLowerCase());
    if (spec) {
      fill(
        "ceo_agents",
        ceo.id,
        ceo.logo,
        avatarUrl(spec.avatar.style, spec.avatar.seed, spec.avatar.background),
        spec.avatar.seed,
      );
      continue;
    }
    const logo = avatarUrlForName(ceo.name);
    fill("ceo_agents", ceo.id, ceo.logo, logo, logo.split("/")[4]);
  }

  if (statements.length) await db.execMany(statements);
  return statements.length;
}
