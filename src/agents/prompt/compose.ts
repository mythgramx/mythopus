import { readFile } from "node:fs/promises";
import { platform } from "node:os";
import { datadir } from "../../datadir/index.ts";

/**
 * The foundation every agent runs on. A custom agent, a mode's agent, a team seat and a sub-agent each
 * carry a persona, and every one of them assumes this prompt owns the tool, path, memory and output rules,
 * so the persona is appended to the foundation rather than replacing it.
 */
const MEMORY_PROMPT_BLOCK = /<!-- memory:start -->[\s\S]*?<!-- memory:end -->/;

const MEMORY_OFF_NOTE =
  "Memory is turned off in Settings → Memory: nothing is injected into requests and `memory_search` is unavailable.";

const ROLE_HEADING = "# Active specialist role";

let foundationTemplate: string | null = null;

export function renderSystemPrompt(template: string, workspace: string, memoryEnabled: boolean): string {
  const text = memoryEnabled ? template : template.replace(MEMORY_PROMPT_BLOCK, MEMORY_OFF_NOTE);
  return text
    .replaceAll("${workspaceRoot}", workspace)
    .replaceAll("${memoryDir}", datadir.memory)
    .replaceAll("${knowledgeDir}", datadir.knowledge)
    .replaceAll("${platform}", `${platform()}`)
    .replaceAll("${date}", new Date().toISOString().slice(0, 10));
}

export async function loadFoundationPrompt(): Promise<string> {
  if (foundationTemplate === null) {
    foundationTemplate = await readFile(new URL("./system-prompt.md", import.meta.url), "utf8");
  }
  return foundationTemplate;
}

/**
 * Foundation first, persona second: the persona narrows the craft and the foundation keeps the rules that
 * make it safe to act on a real machine. `persona` is null for a default chat.
 */
export async function composeSystemPrompt(
  persona: string | null | undefined,
  workspace: string,
  memoryEnabled: boolean,
): Promise<string> {
  const foundation = renderSystemPrompt(await loadFoundationPrompt(), workspace, memoryEnabled);
  const role = persona?.trim();
  if (!role) return foundation;
  const rendered = renderSystemPrompt(role, workspace, memoryEnabled);
  return `${foundation}\n\n---\n\n${ROLE_HEADING}\n\n${rendered}`;
}
