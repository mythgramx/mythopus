import assert from "node:assert/strict";
import test from "node:test";
import { normalizeTaskMode, SWARM_FALLBACK, taskModeSection, TASK_MODES } from "./taskModes.ts";
import { BUILTIN_SKILLS } from "../skills/builtins.ts";

test("there are exactly four task modes", () => {
  assert.deepEqual(
    TASK_MODES.map((mode) => mode.id),
    ["default", "plan", "ask", "swarm"],
  );
  const swarm = TASK_MODES.find((mode) => mode.id === "swarm");
  assert.equal(swarm?.label, "Swarm");
  assert.match(swarm?.description ?? "", /sub-agent/i);
});

test("unknown values fall back to default", () => {
  assert.equal(normalizeTaskMode("plan"), "plan");
  assert.equal(normalizeTaskMode("ask"), "ask");
  assert.equal(normalizeTaskMode("swarm"), "swarm");
  assert.equal(normalizeTaskMode("default"), "default");
  assert.equal(normalizeTaskMode("something-else"), "default");
  assert.equal(normalizeTaskMode(null), "default");
});

test("swarm mode is a hard delegation contract", async () => {
  const text = await taskModeSection("swarm");
  // Delegation is mandatory, not a suggestion.
  assert.match(text, /hard contract, not a suggestion/i);
  assert.match(text, /must be delegated/i);
  assert.match(text, /violation of this mode/i);
  // The roster is built before dispatch.
  assert.match(text, /`list_sub_agents`/);
  assert.match(text, /`create_sub_agent`/);
  assert.match(text, /`call_sub_agents`/);
  assert.match(text, /one entry per unit/i);
  assert.match(text, /cannot create or call other sub-agents/i);
  // Parallel dispatch, unique outputs, verification and re-delegation.
  assert.match(text, /in parallel/i);
  assert.match(text, /absolute output path/i);
  assert.match(text, /dispatch is not a deliverable/i);
  assert.match(text, /Re-delegate a failure once/i);
  // The 100-website fan-out is spelled out as the reference case.
  assert.match(text, /100 websites/i);
  assert.match(text, /100 entries/i);
});

test("swarm fallback covers the contract when the markdown file is missing", () => {
  // The fallback lives in taskModes.ts and must name the same three tools.
  assert.match(SWARM_FALLBACK, /list_sub_agents/);
  assert.match(SWARM_FALLBACK, /create_sub_agent/);
  assert.match(SWARM_FALLBACK, /call_sub_agents/);
  assert.match(SWARM_FALLBACK, /orchestrator/i);
});

test("plan first requires a comprehensive plan before changes", async () => {
  const text = await taskModeSection("plan");
  assert.match(text, /comprehensive plan/i);
  assert.match(text, /todo_write/);
  assert.match(text, /before you change any file/i);
  assert.match(text, /submit_plan/);
  assert.match(text, /Phase 5 — Verify and report/);
});

test("ask mode disables tools and forbids claiming to have run them", async () => {
  const text = await taskModeSection("ask");
  assert.match(text, /All tools are disabled/i);
  assert.match(text, /Never claim to have inspected a file/i);
  assert.match(text, /Do not call tools/i);
  assert.match(text, /switch to \*\*Default\*\* or \*\*Plan first\*\*/i);
});

test("default mode is normal execution", async () => {
  const text = await taskModeSection("default");
  assert.match(text, /Normal execution/i);
  assert.match(text, /Verify/i);
  assert.match(text, /Do not claim to have run a command/i);
});

test("all four prompts are substantial and loaded from the markdown file", async () => {
  for (const mode of TASK_MODES) {
    const text = await taskModeSection(mode.id);
    assert.ok(text.length > 700, `${mode.id} prompt is too short: ${text.length}`);
    assert.match(text, new RegExp(`# Current task mode: ${mode.label.replace(" first", "")}`, "i"));
  }
});

/** Each section is a working manual, not a paragraph: size, structure and named tools. */
test("every task mode is a full contract with named tools", async () => {
  const tools = [
    "file_read",
    "file_write",
    "str_replace",
    "apply_patch",
    "grep",
    "glob",
    "astgrep",
    "lsp",
    "shall_tool",
    "read_directory",
    "read_image",
    "web_search",
    "fatch_web_urls",
    "todo_write",
    "submit_plan",
    "call_sub_agents",
    "list_sub_agents",
    "create_sub_agent",
    "save_artifacts",
    "show_artifact_to_user",
    "present_design",
    "memory_search",
    "knowledge_search",
    "list_skills",
  ];
  const minimum: Record<string, number> = { default: 5000, plan: 7000, ask: 4000, swarm: 9000 };
  // Ask has no tools by design; the other three must tell the model which tool does what.
  const minTools: Record<string, number> = { default: 6, plan: 5, ask: 0, swarm: 6 };
  for (const mode of TASK_MODES) {
    const text = await taskModeSection(mode.id);
    assert.ok(text.length >= minimum[mode.id], `${mode.id} contract is too thin: ${text.length} chars`);
    const headings = text.match(/^## /gm) ?? [];
    assert.ok(headings.length >= 5, `${mode.id} has only ${headings.length} sections`);
    const named = tools.filter((tool) => text.includes("`" + tool + "`"));
    assert.ok(
      named.length >= minTools[mode.id],
      `${mode.id} names only ${named.length} tools: ${named.join(", ")}`,
    );
  }
});

/** The mode contracts point at the built-in skill catalogue, and every slug must be real. */
test("mode contracts reference real built-in skills", async () => {
  const known = new Set(BUILTIN_SKILLS.map((skill) => skill.name));
  for (const mode of ["default", "plan", "swarm"] as const) {
    const text = await taskModeSection(mode);
    const section = text.split("## Skills to read first")[1] ?? "";
    assert.ok(section.length > 0, `${mode} has no skills section`);
    const slugs = [...section.matchAll(/\*\*([a-z0-9]+(?:-[a-z0-9]+)*)\*\*/g)].map((match) => match[1]);
    assert.ok(slugs.length >= 3, `${mode} names only ${slugs.length} skills`);
    for (const slug of slugs) {
      assert.ok(known.has(slug), `${mode} references an unknown skill: ${slug}`);
    }
  }
});

/** Ask mode has no tools, so it must name skills as advice instead of instructing the model to read them. */
test("ask mode never instructs the model to read a skill", async () => {
  const text = await taskModeSection("ask");
  assert.doesNotMatch(text, /call `list_skills`/i);
  assert.match(text, /name the built-in skills/i);
});
