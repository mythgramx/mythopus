import type { AgentEvent } from "../session/events.ts";
import { newId } from "../util/ids.ts";
import { createLogger } from "../util/logger.ts";
import {
  addPermissionGrant,
  getPermissionMode,
  hasPermissionGrant,
  removePermissionGrant,
  resolvePermissionMode,
} from "./store.ts";
import type { PermissionDecision, PermissionOutcome, PermissionRequest } from "./types.ts";

/**
 * Runtime half of the permission system: decides which calls need approval, holds the pending
 * request until the user answers (or three minutes pass), and remembers the grants.
 *
 * Grants are per process: `session` grants belong to the chat and survive a refresh because the
 * session object lives in the backend, while `always` grants are written to the permission store.
 */

const log = createLogger("permissions");
const DEFAULT_TIMEOUT_MS = 3 * 60 * 1000;

function timeoutMs(): number {
  const configured = Number(process.env.MYTHOPUS_PERMISSION_TIMEOUT_MS);
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_TIMEOUT_MS;
}

export interface GateSession {
  id: string;
  emit(event: AgentEvent): void;
  controller: { signal: AbortSignal };
}

export type GuardResult = { allowed: true } | { allowed: false; output: string };

interface PendingPermission {
  request: PermissionRequest;
  timer: NodeJS.Timeout;
  resolve: (outcome: PermissionOutcome) => void;
}

/** Every unanswered request, so a route can answer one and a refresh can list it. */
const pending = new Map<string, PendingPermission>();

function settle(id: string, outcome: PermissionOutcome): boolean {
  const entry = pending.get(id);
  if (!entry) return false;
  pending.delete(id);
  clearTimeout(entry.timer);
  entry.resolve(outcome);
  return true;
}

export function respondToPermission(
  sessionId: string,
  requestId: string,
  decision: PermissionDecision,
): boolean {
  const entry = pending.get(requestId);
  if (!entry || entry.request.sessionId !== sessionId) return false;
  return settle(requestId, { decision });
}

export function pendingPermission(sessionId: string): PermissionRequest | null {
  for (const entry of pending.values()) {
    if (entry.request.sessionId === sessionId) return entry.request;
  }
  return null;
}

export function cancelSessionPermissions(sessionId: string): void {
  for (const [id, entry] of pending) {
    if (entry.request.sessionId === sessionId) settle(id, { decision: "cancel" });
  }
}

/** Human-readable target for the approval card: the command, the path, the pattern. */
export function permissionTarget(tool: string, args: unknown): string {
  const record = normalizeArgs(args);
  const text = (value: unknown, max = 400): string => {
    const raw = typeof value === "string" ? value : value == null ? "" : JSON.stringify(value);
    const compact = raw.replace(/\s+/g, " ").trim();
    return compact.length > max ? `${compact.slice(0, max - 1)}…` : compact;
  };
  if (tool === "shall_tool") return text(record.command) || "(no command)";
  if (tool === "file_read" || tool === "file_write" || tool === "str_replace") {
    return text(record.file_path ?? record.path) || "(no path)";
  }
  if (tool === "apply_patch") {
    const patch = String(record.input ?? "");
    const match = patch.match(/\*\*\* (?:Add|Update|Delete) File: (.+)/);
    const files = [...patch.matchAll(/\*\*\* (?:Add|Update|Delete) File: (.+)/g)].map((m) => m[1].trim());
    if (files.length > 1) return `${files[0]} and ${files.length - 1} more`;
    return match ? match[1].trim() : text(patch, 200) || "(empty patch)";
  }
  const json = text(record);
  return json || "(no arguments)";
}

/** Tool call arguments arrive as a JSON string from the model; accept both shapes. */
function normalizeArgs(args: unknown): Record<string, unknown> {
  if (typeof args === "string") {
    try {
      const parsed: unknown = JSON.parse(args);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return (args ?? {}) as Record<string, unknown>;
}

function deniedOutput(tool: string, reason: "cancel" | "timeout"): string {
  if (reason === "timeout") {
    return `Permission timed out: the user did not answer the request to run ${tool} within ${Math.round(
      timeoutMs() / 60000,
    )} minutes, so it was not executed. Do not retry it and do not work around it — ask the user how to proceed.`;
  }
  return `Permission denied: the user cancelled this ${tool} call, so it was not executed. Do not retry it and do not work around it — ask the user what to do instead.`;
}

/** Grants and pending requests for one chat. Created per session, cached for the process. */
export class PermissionGate {
  private readonly sessionGrants = new Set<string>();
  private readonly onceGrants = new Map<string, number>();
  private modeId: string | null = null;
  private modeTools: string[] | null = null;

  constructor(private readonly sessionId: string) {}

  private async tools(modeId: string | null): Promise<string[]> {
    if (this.modeTools && this.modeId === modeId) return this.modeTools;
    const mode = await resolvePermissionMode(modeId);
    this.modeId = mode.id;
    this.modeTools = mode.tools;
    return this.modeTools;
  }

  /** Called whenever the chat's permission mode changes so the next call uses the new tools. */
  invalidate(): void {
    this.modeId = null;
    this.modeTools = null;
  }

  sessionGrantList(): string[] {
    return [...this.sessionGrants].sort();
  }

  resetSessionGrants(tool?: string): void {
    if (tool) {
      this.sessionGrants.delete(tool);
      this.onceGrants.delete(tool);
      return;
    }
    this.sessionGrants.clear();
    this.onceGrants.clear();
  }

  /**
   * Resolves whether this call may run. When the active mode gates the tool, the user is asked and
   * the answer updates the grants (once / this session / every session).
   */
  async guard(session: GateSession, call: { id: string; name: string; args: unknown }, permissionMode: string | null): Promise<GuardResult> {
    const tools = await this.tools(permissionMode);
    if (!tools.includes(call.name)) return { allowed: true };
    if (this.sessionGrants.has(call.name)) return { allowed: true };

    const onceLeft = this.onceGrants.get(call.name) ?? 0;
    if (onceLeft > 0) {
      if (onceLeft === 1) this.onceGrants.delete(call.name);
      else this.onceGrants.set(call.name, onceLeft - 1);
      return { allowed: true };
    }
    if (await hasPermissionGrant(call.name)) return { allowed: true };

    const mode = await getPermissionMode(this.modeId);
    const now = Date.now();
    const request: PermissionRequest = {
      requestId: newId("perm"),
      sessionId: this.sessionId,
      toolCallId: call.id,
      tool: call.name,
      target: permissionTarget(call.name, call.args),
      reason: mode ? `${mode.name} asks before this tool runs.` : "This tool needs your approval.",
      createdAt: now,
      expiresAt: now + timeoutMs(),
    };

    const outcome = await new Promise<PermissionOutcome>((resolve) => {
      const timer = setTimeout(() => settle(request.requestId, { decision: "cancel", timedOut: true }), timeoutMs());
      timer.unref?.();
      pending.set(request.requestId, { request, timer, resolve });
      session.emit({ type: "tool_permission", ...request });
      if (session.controller.signal.aborted) settle(request.requestId, { decision: "cancel" });
      session.controller.signal.addEventListener(
        "abort",
        () => settle(request.requestId, { decision: "cancel" }),
        { once: true },
      );
    });

    session.emit({
      type: "tool_permission_resolved",
      requestId: request.requestId,
      tool: request.tool,
      decision: outcome.decision,
      timedOut: outcome.timedOut ? true : undefined,
    });

    if (outcome.decision === "session") {
      this.sessionGrants.add(call.name);
      log.debug(`${this.sessionId}: ${call.name} approved for this chat`);
      return { allowed: true };
    }
    if (outcome.decision === "always") {
      await addPermissionGrant(call.name);
      log.debug(`${this.sessionId}: ${call.name} approved for every chat`);
      return { allowed: true };
    }
    if (outcome.decision === "once") {
      // Approving once must not leak into the next call: nothing is stored.
      return { allowed: true };
    }
    log.debug(`${this.sessionId}: ${call.name} ${outcome.timedOut ? "timed out" : "cancelled"}`);
    return { allowed: false, output: deniedOutput(call.name, outcome.timedOut ? "timeout" : "cancel") };
  }
}

const gates = new Map<string, PermissionGate>();

export function permissionGateFor(sessionId: string): PermissionGate {
  let gate = gates.get(sessionId);
  if (!gate) {
    gate = new PermissionGate(sessionId);
    gates.set(sessionId, gate);
  }
  return gate;
}

export function dropPermissionGate(sessionId: string): void {
  cancelSessionPermissions(sessionId);
  gates.delete(sessionId);
}

export async function resetPermissionGrant(tool?: string): Promise<void> {
  if (tool) await removePermissionGrant(tool);
  else {
    const { clearPermissionGrants } = await import("./store.ts");
    await clearPermissionGrants();
  }
}

export const PERMISSION_TIMEOUT_MS = DEFAULT_TIMEOUT_MS;
