import type { TaskMode } from "../agents/taskModes.ts";

/** A user-created mode: instructions plus the custom agent that should run with them. */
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
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ModeView extends ModeRecord {
  /** False when the selected custom agent was deleted after the mode was created. */
  agentAvailable: boolean;
  /** False when the pinned provider or model no longer resolves. */
  modelAvailable: boolean;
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
