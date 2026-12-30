import { repo } from "../../db/repo.ts";

export interface MemoryAgentSettings {
  /** Effective switch: false while memory itself is off, whatever the agent switch says. */
  enabled: boolean;
  /** The stored memory-agent switch, kept so the UI can show the user's own choice. */
  agentEnabled: boolean;
  /** The memory master switch (`memory_enabled`): off turns every memory feature off. */
  masterEnabled: boolean;
  /** Minutes of chat inactivity (measured from the last user input) before a run starts. */
  intervalMinutes: number;
}

export const DEFAULT_MEMORY_AGENT_SETTINGS: MemoryAgentSettings = {
  enabled: true,
  agentEnabled: true,
  masterEnabled: true,
  intervalMinutes: 15,
};

const MIN_INTERVAL_MINUTES = 1;
const MAX_INTERVAL_MINUTES = 1440;

export function normalizeMemoryAgentInterval(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_MEMORY_AGENT_SETTINGS.intervalMinutes;
  return Math.min(MAX_INTERVAL_MINUTES, Math.max(MIN_INTERVAL_MINUTES, Math.round(parsed)));
}

function parseBoolean(raw: string | null, fallback: boolean): boolean {
  if (raw === null || raw === "") return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "boolean") return parsed;
  } catch {
    // Fall through to the raw string comparison.
  }
  if (raw === "true") return true;
  if (raw === "false") return false;
  return fallback;
}

export async function loadMemoryAgentSettings(): Promise<MemoryAgentSettings> {
  const [masterRaw, enabledRaw, intervalRaw] = await Promise.all([
    repo.getSetting("memory_enabled"),
    repo.getSetting("memory_agent_enabled"),
    repo.getSetting("memory_agent_interval_minutes"),
  ]);
  // The master switch wins: a user who turns memory off expects nothing memory-related to run,
  // including the background agent, without having to find a second switch.
  const masterEnabled = parseBoolean(masterRaw, true);
  const agentEnabled = parseBoolean(enabledRaw, DEFAULT_MEMORY_AGENT_SETTINGS.enabled);
  return {
    enabled: masterEnabled && agentEnabled,
    agentEnabled,
    masterEnabled,
    intervalMinutes: normalizeMemoryAgentInterval(
      intervalRaw === null || intervalRaw === "" ? DEFAULT_MEMORY_AGENT_SETTINGS.intervalMinutes : intervalRaw,
    ),
  };
}
