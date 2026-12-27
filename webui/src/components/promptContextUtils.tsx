import type { ReactNode } from "react";
import { Bot, FileText, Plug, ScrollText, Sparkles } from "lucide-react";
import { getClassWithColor } from "file-icons-js";
import type { PromptContextItem, PromptContextKind } from "../lib/types.ts";
import { McpIcon } from "./McpIcon.tsx";
import { NAV_ICONS } from "../lib/navIcons.tsx";

type KindIcon = (props: { size?: number; className?: string }) => ReactNode;

export const KIND_ICONS: Record<PromptContextKind, KindIcon> = {
  instruction: ScrollText,
  skill: NAV_ICONS.skills,
  memory: NAV_ICONS.memory,
  subagent: Bot,
  knowledge: NAV_ICONS.knowledge,
  mcp: McpIcon,
  connector: Plug,
  file: FileText,
};

export const KIND_HINTS: Record<PromptContextKind, string> = {
  instruction: "Send its instructions with this message.",
  skill: "Send the skill file with this message.",
  memory: "Send the memory file content with this message.",
  subagent: "Tell the agent it may call this sub-agent.",
  knowledge: "Send the entry guide and files with this message.",
  mcp: "Tell the agent to use this MCP server.",
  connector: "Tell the agent to use this connected app.",
  file: "Send the file content with this message.",
};

/** The icon for a context kind, or the connector's own logo when it has one. */
export function PromptContextIcon({ item, size = 15 }: { item: PromptContextItem; size?: number }) {
  if (item.kind === "file") return <FileGlyph name={item.name} size={size} />;
  const Icon = KIND_ICONS[item.kind] ?? Sparkles;
  if (item.logoUrl) {
    return (
      <img
        className="pc-logo"
        src={item.logoUrl}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={(event) => {
          (event.currentTarget as HTMLImageElement).style.display = "none";
        }}
      />
    );
  }
  return <Icon size={size} />;
}

/** The real file-type glyph from file-icons-js (its own colour class), with a neutral fallback. */
export function FileGlyph({ name, size = 16 }: { name: string; size?: number }) {
  const iconClass = getClassWithColor(name);
  if (iconClass) {
    return (
      <i
        className={`icon ${iconClass} pc-file-glyph`}
        style={{ transform: `scale(${size / 16})` }}
        aria-hidden="true"
      />
    );
  }
  return <FileText size={size} strokeWidth={1.8} />;
}

/** Bold the part of a name or path that matches the filter. */
export function Highlight({ text, query }: { text: string; query: string }) {
  const needle = query.trim();
  if (!needle) return <>{text}</>;
  const at = text.toLowerCase().indexOf(needle.toLowerCase());
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="pc-mark">{text.slice(at, at + needle.length)}</mark>
      {text.slice(at + needle.length)}
    </>
  );
}

export function workspaceLabel(workspace: string): string {
  const trimmed = workspace.replace(/[\\/]+$/, "");
  const name = trimmed.split(/[\\/]/).pop();
  return name || "workspace";
}

export function Key({ children }: { children: ReactNode }) {
  return <kbd className="pc-key">{children}</kbd>;
}
