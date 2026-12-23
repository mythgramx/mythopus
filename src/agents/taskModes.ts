import { readFile } from "node:fs/promises";
import { createLogger } from "../util/logger.ts";

const log = createLogger("task-modes");

export type TaskMode = "default" | "plan" | "ask" | "swarm";

export const TASK_MODES: { id: TaskMode; label: string; description: string }[] = [
  { id: "default", label: "Default", description: "Normal execution. Use tools as needed." },
  {
    id: "plan",
    label: "Plan first",
    description: "Write a comprehensive plan before changing anything, then execute it.",
  },
  {
    id: "ask",
    label: "Ask",
    description: "Tools are disabled. Answer questions and explain without running anything.",
  },
  {
    id: "swarm",
    label: "Swarm",
    description: "Split the work across sub-agents, creating the ones that do not exist yet, and run them in parallel.",
  },
];

export function normalizeTaskMode(value: unknown): TaskMode {
  return value === "plan" || value === "ask" || value === "swarm" ? value : "default";
}

/** The delegation tools Swarm mode cannot run without. */
export const SWARM_TOOLS = ["list_sub_agents", "create_sub_agent", "call_sub_agents"] as const;

/** Minimal swarm contract used when the markdown file has no section for the mode. */
export const SWARM_FALLBACK = `# Current task mode: Swarm

The user selected **Swarm**. You are the orchestrator: split the task into independent units and hand
every unit to a sub-agent. Call \`list_sub_agents\` first, \`create_sub_agent\` for any role that does not
exist yet, then dispatch the units in parallel with \`call_sub_agents\` (one entry per unit). Give every
unit its own absolute output path, keep a todo ledger, verify the results yourself, and re-delegate the
failures. Do not do the bulk work in this context, and never claim a unit is done because it was
dispatched.`;

/** Minimal safety net if `prompt/task-modes.md` is missing or has no section for a mode. */
const FALLBACK_SECTIONS: Record<TaskMode, string> = {
  default: `# Current task mode: Default

Normal execution. Use the available tools to complete the task and verify the result.`,
  plan: `# Current task mode: Plan first

Before you change any file or run a command that mutates state, explore with read-only tools,
write a comprehensive plan, record it with \`todo_write\`, and use \`submit_plan\` when the change is
large or risky. Then execute the plan.`,
  ask: `# Current task mode: Ask

All tools are disabled. Answer from the conversation and your own knowledge. Never claim to have
inspected a file, run a command or changed code.`,
  swarm: SWARM_FALLBACK,
};

let promptSections: Promise<Record<TaskMode, string>> | null = null;

function parseTaskModePrompts(source: string): Record<TaskMode, string> {
  const sections: Record<TaskMode, string> = { default: "", plan: "", ask: "", swarm: "" };
  const marker = /^<!--\s*mode:(default|plan|ask|swarm)\s*-->\s*$/gm;
  const matches = [...source.matchAll(marker)];
  for (let index = 0; index < matches.length; index += 1) {
    const mode = matches[index][1] as TaskMode;
    const start = (matches[index].index ?? 0) + matches[index][0].length;
    const end = index + 1 < matches.length ? (matches[index + 1].index ?? source.length) : source.length;
    const text = source.slice(start, end).trim();
    if (text) sections[mode] = text;
  }
  return sections;
}

async function loadTaskModePrompts(): Promise<Record<TaskMode, string>> {
  if (!promptSections) {
    promptSections = readFile(new URL("./prompt/task-modes.md", import.meta.url), "utf8")
      .then(parseTaskModePrompts)
      .catch((err) => {
        log.warn(`could not load task-modes.md: ${(err as Error).message}`);
        return { ...FALLBACK_SECTIONS };
      });
  }
  return promptSections;
}

/** The active mode's full contract, loaded from `prompt/task-modes.md` and cached per process. */
export async function taskModeSection(mode: TaskMode): Promise<string> {
  const sections = await loadTaskModePrompts();
  return sections[mode] || FALLBACK_SECTIONS[mode];
}
