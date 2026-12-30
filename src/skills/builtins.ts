import { fileURLToPath } from "node:url";

/**
 * Skills that ship with Mythopus and are seeded into `.mythopus/skills/` on first start.
 *
 * The skill bodies live next to this file under `builtin/<name>/` (SKILL.md plus the
 * references, scripts and templates the upstream authors shipped). Every folder carries a
 * `SOURCE.md` with the upstream repository, commit, licence and anything trimmed for
 * distribution. Bump `BUILTIN_SKILLS_CATALOG_VERSION` whenever this catalogue changes: a
 * version mismatch makes boot seed what is missing and prune built-ins that left the list.
 * Seeding never overwrites a skill the user has edited, and never touches a user-created
 * skill that happens to share a built-in name.
 */
export const BUILTIN_SKILLS_CATALOG_VERSION = 2;

export type BuiltinSkillCategory =
  | "agent"
  | "ui"
  | "website"
  | "game-2d"
  | "game-3d"
  | "game"
  | "mobile"
  | "docs"
  | "slides"
  | "sheets"
  | "data"
  | "media"
  | "writing"
  | "skills"
  | "browser";

export interface BuiltinSkillCategoryRecord {
  id: BuiltinSkillCategory;
  label: string;
}

/** Display order for the Skills page badges and the report. */
export const BUILTIN_SKILL_CATEGORIES: BuiltinSkillCategoryRecord[] = [
  { id: "agent", label: "Agent capability" },
  { id: "ui", label: "Design and interface" },
  { id: "website", label: "Websites and web apps" },
  { id: "game-2d", label: "Games: 2D" },
  { id: "game-3d", label: "Games: 3D" },
  { id: "game", label: "Game craft" },
  { id: "mobile", label: "Mobile apps" },
  { id: "docs", label: "Documents" },
  { id: "slides", label: "Slides" },
  { id: "sheets", label: "Spreadsheets" },
  { id: "data", label: "Data and CSV" },
  { id: "media", label: "Media generation" },
  { id: "writing", label: "Writing" },
  { id: "skills", label: "Skills and prompts" },
  { id: "browser", label: "Browser automation" },
];

export interface BuiltinSkillDef {
  /** Skill folder name and `.mythopus/skills/<name>` slug (lowercase, hyphens). */
  name: string;
  category: BuiltinSkillCategory;
  /** Upstream repository, or "mythopus" for skills written for this project. */
  source: string;
  license: string;
}

export const BUILTIN_SKILLS: BuiltinSkillDef[] = [
  // Documents
  { name: "docx", category: "docs", source: "anthropics/skills", license: "Apache-2.0" },
  { name: "pdf", category: "docs", source: "anthropics/skills", license: "Apache-2.0" },
  { name: "perfect-docs", category: "docs", source: "mattpocock/skills", license: "MIT" },
  // Slides
  { name: "pptx", category: "slides", source: "anthropics/skills", license: "Apache-2.0" },
  // Spreadsheets
  { name: "xlsx", category: "sheets", source: "anthropics/skills", license: "Apache-2.0" },
  // Data and CSV
  { name: "csv-operations", category: "data", source: "mythopus", license: "MIT" },
  { name: "exploratory-data-analysis", category: "data", source: "K-Dense-AI/scientific-agent-skills", license: "MIT" },
  // Design and interface
  { name: "frontend-design", category: "ui", source: "anthropics/skills", license: "Apache-2.0" },
  { name: "apple-design", category: "ui", source: "emilkowalski/skills", license: "MIT" },
  { name: "improve-animations", category: "ui", source: "emilkowalski/skills", license: "MIT" },
  { name: "canvas-design", category: "ui", source: "anthropics/skills", license: "Apache-2.0" },
  { name: "theme-factory", category: "ui", source: "anthropics/skills", license: "Apache-2.0" },
  { name: "brand-guidelines", category: "ui", source: "anthropics/skills", license: "Apache-2.0" },
  { name: "game-ui-ux", category: "ui", source: "gamedev-skills/awesome-gamedev-agent-skills", license: "Apache-2.0" },
  // Websites and web apps
  { name: "web-artifacts-builder", category: "website", source: "anthropics/skills", license: "Apache-2.0" },
  { name: "webapp-testing", category: "website", source: "anthropics/skills", license: "Apache-2.0" },
  // Games: 2D
  { name: "phaser-core", category: "game-2d", source: "gamedev-skills/awesome-gamedev-agent-skills", license: "Apache-2.0" },
  { name: "godot-2d-movement", category: "game-2d", source: "gamedev-skills/awesome-gamedev-agent-skills", license: "Apache-2.0" },
  // Games: 3D
  { name: "threejs-scene-setup", category: "game-3d", source: "gamedev-skills/awesome-gamedev-agent-skills", license: "Apache-2.0" },
  { name: "godot-3d-essentials", category: "game-3d", source: "gamedev-skills/awesome-gamedev-agent-skills", license: "Apache-2.0" },
  // Game craft
  { name: "game-feel", category: "game", source: "gamedev-skills/awesome-gamedev-agent-skills", license: "Apache-2.0" },
  // Mobile apps
  { name: "mobile-native", category: "mobile", source: "emilkowalski/skills", license: "MIT" },
  { name: "write-swift", category: "mobile", source: "emilkowalski/skills", license: "MIT" },
  { name: "animate-expo", category: "mobile", source: "emilkowalski/skills", license: "MIT" },
  // Media generation
  { name: "algorithmic-art", category: "media", source: "anthropics/skills", license: "Apache-2.0" },
  { name: "slack-gif-creator", category: "media", source: "anthropics/skills", license: "Apache-2.0" },
  { name: "image-direction", category: "media", source: "Leonxlnx/taste-skill", license: "MIT" },
  // Writing
  { name: "writing-shape", category: "writing", source: "mattpocock/skills", license: "MIT" },
  { name: "taste-copywriting", category: "writing", source: "Leonxlnx/taste-skill", license: "MIT" },
  { name: "internal-comms", category: "writing", source: "anthropics/skills", license: "Apache-2.0" },
  // Skills and prompts
  { name: "skill-creator", category: "skills", source: "anthropics/skills", license: "Apache-2.0" },
  { name: "writing-skills", category: "skills", source: "obra/superpowers", license: "MIT" },
  { name: "writing-for-agents", category: "skills", source: "mattpocock/skills", license: "MIT" },
  // Agent capability
  { name: "mcp-builder", category: "agent", source: "anthropics/skills", license: "Apache-2.0" },
  { name: "brainstorming", category: "agent", source: "obra/superpowers", license: "MIT" },
  { name: "writing-plans", category: "agent", source: "obra/superpowers", license: "MIT" },
  { name: "executing-plans", category: "agent", source: "obra/superpowers", license: "MIT" },
  { name: "systematic-debugging", category: "agent", source: "obra/superpowers", license: "MIT" },
  { name: "test-driven-development", category: "agent", source: "obra/superpowers", license: "MIT" },
  { name: "requesting-code-review", category: "agent", source: "obra/superpowers", license: "MIT" },
  { name: "receiving-code-review", category: "agent", source: "obra/superpowers", license: "MIT" },
  { name: "verification-before-completion", category: "agent", source: "obra/superpowers", license: "MIT" },
  { name: "dispatching-parallel-agents", category: "agent", source: "obra/superpowers", license: "MIT" },
  { name: "subagent-driven-development", category: "agent", source: "obra/superpowers", license: "MIT" },
  { name: "using-git-worktrees", category: "agent", source: "obra/superpowers", license: "MIT" },
  // Browser automation
  { name: "agent-browser", category: "browser", source: "vercel-labs/agent-browser", license: "Apache-2.0" },
  { name: "playwright-cli", category: "browser", source: "microsoft/playwright-cli", license: "Apache-2.0" },
];

/** Absolute path of the vendored skill tree that ships with the app (read-only). */
export function builtinSkillsRoot(): string {
  return fileURLToPath(new URL("./builtin", import.meta.url));
}

const BY_NAME = new Map(BUILTIN_SKILLS.map((skill) => [skill.name, skill]));

export function builtinSkill(name: string): BuiltinSkillDef | undefined {
  return BY_NAME.get(name);
}
