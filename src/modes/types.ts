import type { TaskMode } from "../agents/taskModes.ts";

/** A mode: instructions plus the custom agent that should run with them. */
export interface ModeRecord {
  id: string;
  name: string;
  description: string;
  instructions: string;
  /** Name of the custom agent this mode activates. */
  agent: string;
  /** Tagged icon spec: "" | "lucide:<name>" | "svg:<markup>" | "img:<data url>". */
  icon: string;
  /** CSS colour applied to the icon; empty follows the theme (white on dark, black on light). */
  iconColor: string;
  /** Sampling temperature for this mode's model calls; null follows Settings → Preferences. */
  temperature: number | null;
  /** Reasoning effort for this mode's model calls; null follows Settings → Preferences. */
  reasoningEffort: string | null;
  /** Provider the mode runs on; null (with `modelId`) keeps the chat's own model. */
  providerId: string | null;
  /** Model the mode runs on; always set together with `providerId`. */
  modelId: string | null;
  /** Task mode applied when the mode activates; null keeps the chat's own task mode. */
  taskMode: TaskMode | null;
  /** Permission mode applied when the mode activates; null keeps the chat's own permission mode. */
  permissionModeId: string | null;
  pinned: boolean;
  /** Shipped with the app (seeded catalogue entry). Drives the badge and the stale-entry prune. */
  builtin?: boolean;
  /**
   * Catalogue version whose text this built-in record carries. Written by the seeder only, so a bump can
   * tell "still the text we shipped" from "the user edited it".
   */
  builtinInstructionsRevision?: number;
  /**
   * When the seeder last wrote the catalogue text. The user's own edits bump `updatedAt` past it, which
   * is how `alignBuiltinInstructionsUnlocked` knows to leave the record alone.
   */
  builtinSyncedAt?: number;
  createdAt: number;
  updatedAt: number;
}

/** A mode's materials are the custom agent and the system-prompt file it runs with. */
export interface ModeView extends ModeRecord {
  builtin: boolean;
  /** False when the selected custom agent was deleted after the mode was created. */
  agentAvailable: boolean;
  /** False when the agent's system-prompt file is missing, unreadable or empty. */
  promptAvailable: boolean;
  /** False when the pinned provider or model no longer resolves. Does not make the mode unusable. */
  modelAvailable: boolean;
  /**
   * False when the pinned permission mode was deleted. Does not make the mode unusable: activation
   * falls back to the built-in `ask` mode, never to a mode that asks less.
   */
  permissionModeAvailable: boolean;
  /**
   * False when a material is missing. An unavailable mode is hidden from the prompt box and flagged
   * in Settings → Modes; the record stays so it comes back as soon as its materials are restored.
   */
  available: boolean;
  /** Human-readable reasons for `available: false`, shown in Settings. */
  missingMaterials: string[];
}

export interface ModeModelSettings {
  temperature: number | null;
  reasoningEffort: string | null;
}

/**
 * A mode's model settings win over the global ones; `null` on the mode means "follow Settings".
 * `default` as an effort is the global value, not an override, so it falls through.
 */
export function applyModeModelSettings(
  mode: Pick<ModeRecord, "temperature" | "reasoningEffort"> | null | undefined,
  base: ModeModelSettings,
): ModeModelSettings {
  if (!mode) return base;
  const effort = mode.reasoningEffort?.trim();
  return {
    temperature: mode.temperature ?? base.temperature,
    reasoningEffort: effort && effort !== "default" ? effort : base.reasoningEffort,
  };
}
