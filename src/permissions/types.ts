/** Permission modes: which tools must be approved by the user before they run. */
export interface PermissionModeRecord {
  id: string;
  name: string;
  description: string;
  /** Tool names the mode gates. Empty means every tool runs without asking. */
  tools: string[];
  builtin?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface PermissionModeView extends PermissionModeRecord {
  toolCount: number;
}

/** How the user answered a permission request. */
export type PermissionDecision = "once" | "session" | "always" | "cancel";

/** One tool call waiting for the user's answer. */
export interface PermissionRequest {
  requestId: string;
  sessionId: string;
  toolCallId: string;
  tool: string;
  /** Compact, human-readable target: the command, the path, the pattern. */
  target: string;
  /** Why the mode gates this tool, shown under the tool name. */
  reason: string;
  createdAt: number;
  expiresAt: number;
}

export interface PermissionOutcome {
  decision: PermissionDecision;
  /** True when nobody answered in time, so the UI can say so once. */
  timedOut?: boolean;
}

export interface PermissionStore {
  version: number;
  updatedAt: number;
  builtinCatalogVersion: number;
  modes: PermissionModeRecord[];
  /** Tools the user approved for every session. */
  grants: string[];
}
