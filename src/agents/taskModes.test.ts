import assert from "node:assert/strict";
import test from "node:test";
import { normalizeTaskMode, SWARM_FALLBACK, taskModeSection, TASK_MODES } from "./taskModes.ts";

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
