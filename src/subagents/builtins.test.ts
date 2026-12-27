import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

const root = await mkdtemp(join(tmpdir(), "mythopus-builtin-sub-agents-"));
process.env.MYTHOPUS_ROOT = root;

const { BUILTIN_SUB_AGENTS, BUILTIN_SUB_AGENT_CATALOG_VERSION, builtinSubAgentNames } = await import(
  "./builtins.ts"
);
const {
  createSubAgent,
  deleteSubAgent,
  ensureSubAgentStore,
  getSubAgent,
  listSubAgents,
  missingBuiltinSubAgents,
  readSubAgentPrompt,
  restoreBuiltinSubAgents,
  subAgentsDir,
  subAgentsRegistryFile,
} = await import("./store.ts");
const { SUB_AGENT_BLOCKED_TOOLS, assignableToolNames } = await import("./tools.ts");

const EXPECTED = [
  "coder",
  "writer",
  "web-researcher",
  "file-explorer",
  "debugger",
  "ui-designer",
  "slide-builder",
  "task-planner",
  "general-purpose",
  "seo-auditor",
  "lead-finder",
  "spreadsheet-builder",
  "data-analyst",
];

after(async () => {
  await rm(root, { recursive: true, force: true });
});

test("the catalogue is exactly the thirteen shipped sub-agents", () => {
  assert.deepEqual(builtinSubAgentNames().sort(), [...EXPECTED].sort());
  assert.equal(new Set(builtinSubAgentNames()).size, BUILTIN_SUB_AGENTS.length);
});

test("every built-in is valid and ships with the full assignable tool set", () => {
  const assignable = assignableToolNames();
  assert.ok(assignable.length > 20);
  assert.ok(assignable.every((tool) => !SUB_AGENT_BLOCKED_TOOLS.has(tool)));
  for (const entry of BUILTIN_SUB_AGENTS) {
    assert.match(entry.name, /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, `bad name ${entry.name}`);
    assert.ok(entry.description.length > 0 && entry.description.length <= 300, `description ${entry.name}`);
    // A specialist is defined by its prompt: every built-in gets every tool a sub-agent may use.
    assert.equal(entry.tools, "all", `${entry.name} must ship with the full tool set`);
    assert.match(entry.prompt, /final message/, `prompt ${entry.name} has no delivery contract`);
    assert.ok(entry.prompt.split("\n").length >= 6, `prompt ${entry.name} is too thin`);
    assert.ok(entry.prompt.endsWith("\n"), `prompt ${entry.name} must end with a newline`);
  }
});

test("a user agent created before the first boot keeps its name and content", async () => {
  const mine = await createSubAgent({
    name: "coder",
    description: "My own coder",
    systemPrompt: "You code my way.",
    tools: ["file_read"],
  });
  assert.ok(!mine.builtin);

  const agents = await ensureSubAgentStore();
  const coder = agents.find((entry) => entry.name === "coder");
  assert.ok(coder);
  assert.ok(!coder.builtin);
  assert.equal(coder.description, "My own coder");
  assert.equal(await readSubAgentPrompt("coder"), "You code my way.\n");

  assert.equal(agents.filter((entry) => entry.builtin).length, EXPECTED.length - 1);
  assert.deepEqual(missingBuiltinSubAgents(agents), []);
});

test("every seeded built-in receives every assignable tool", async () => {
  const full = [...assignableToolNames()].sort();
  for (const agent of await listSubAgents()) {
    if (!agent.builtin) continue;
    assert.deepEqual([...agent.tools].sort(), full, `${agent.name} is missing tools`);
  }
  const general = await getSubAgent("general-purpose");
  assert.equal(general.builtin, true);
  assert.deepEqual([...general.tools].sort(), full);
});

test("a built-in record points at a real prompt file inside the store", async () => {
  const agent = await getSubAgent("lead-finder");
  assert.equal(agent.systemPromptFile, join(subAgentsDir(), "lead-finder", "system-prompt.md"));
  const prompt = await readFile(agent.systemPromptFile, "utf8");
  assert.match(prompt, /lead-finding unit/i);
  assert.match(prompt, /final message/);
  assert.ok(!agent.tools.includes("call_sub_agents"));
  const info = await stat(agent.systemPromptFile);
  assert.ok(info.isFile());
});

test("the store records the catalogue version and seeding is idempotent", async () => {
  const registry = JSON.parse(await readFile(subAgentsRegistryFile(), "utf8"));
  assert.equal(registry.builtinCatalogVersion, BUILTIN_SUB_AGENT_CATALOG_VERSION);
  assert.equal(typeof registry.builtinSeededAt, "number");

  const before = (await listSubAgents()).length;
  assert.equal(before, EXPECTED.length);
  await ensureSubAgentStore();
  await ensureSubAgentStore();
  assert.equal((await listSubAgents()).length, before);
});

test("a deleted built-in stays deleted while the catalogue version is unchanged", async () => {
  await deleteSubAgent("slide-builder");
  await ensureSubAgentStore();
  const names = (await listSubAgents()).map((entry) => entry.name);
  assert.ok(!names.includes("slide-builder"));
  assert.deepEqual(missingBuiltinSubAgents(await listSubAgents()), ["slide-builder"]);
});

test("restoring brings back only the missing built-ins and leaves user agents alone", async () => {
  const { restored, removed, subAgents } = await restoreBuiltinSubAgents();
  assert.deepEqual(restored, ["slide-builder"]);
  assert.deepEqual(removed, []);

  const slideBuilder = subAgents.find((entry) => entry.name === "slide-builder");
  assert.ok(slideBuilder?.builtin);
  assert.match(await readSubAgentPrompt("slide-builder"), /deck-building unit/i);

  const coder = subAgents.find((entry) => entry.name === "coder");
  assert.ok(!coder?.builtin);
  assert.equal(coder?.description, "My own coder");
  assert.deepEqual(missingBuiltinSubAgents(subAgents), []);
});

test("a new catalogue version removes stale built-ins and seeds the new ones", async () => {
  // Simulate a store seeded by an older release: one stale built-in, one user agent, old version.
  const staleDir = join(subAgentsDir(), "old-specialist");
  await mkdir(staleDir, { recursive: true });
  const stalePrompt = join(staleDir, "system-prompt.md");
  await writeFile(stalePrompt, "Old prompt.\n", "utf8");
  const registry = JSON.parse(await readFile(subAgentsRegistryFile(), "utf8"));
  registry.builtinCatalogVersion = BUILTIN_SUB_AGENT_CATALOG_VERSION - 1;
  registry.subAgents = registry.subAgents.filter((entry: { name: string }) => entry.name !== "writer");
  registry.subAgents.push({
    name: "old-specialist",
    description: "From the previous catalogue",
    tools: ["file_read"],
    systemPromptPath: stalePrompt,
    builtin: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });
  await writeFile(subAgentsRegistryFile(), JSON.stringify(registry, null, 2), "utf8");

  const agents = await ensureSubAgentStore();
  const names = agents.map((entry) => entry.name);
  assert.ok(!names.includes("old-specialist"), "stale built-in must be removed");
  assert.ok(names.includes("writer"), "missing built-in must be seeded again");
  await assert.rejects(stat(staleDir), "the stale prompt folder must be deleted");
  assert.equal(agents.find((entry) => entry.name === "coder")?.builtin, false, "user agents survive the migration");

  const written = JSON.parse(await readFile(subAgentsRegistryFile(), "utf8"));
  assert.equal(written.builtinCatalogVersion, BUILTIN_SUB_AGENT_CATALOG_VERSION);
});

test("a catalogue version bump restores full tools on built-ins and leaves user agents alone", async () => {
  const registry = JSON.parse(await readFile(subAgentsRegistryFile(), "utf8"));
  registry.builtinCatalogVersion = BUILTIN_SUB_AGENT_CATALOG_VERSION - 1;
  const trimmed = registry.subAgents.find((entry: { name: string }) => entry.name === "debugger");
  trimmed.tools = ["file_read"];
  const mine = registry.subAgents.find((entry: { name: string }) => entry.name === "coder");
  mine.tools = ["file_read"];
  await writeFile(subAgentsRegistryFile(), JSON.stringify(registry, null, 2), "utf8");

  const agents = await ensureSubAgentStore();
  const full = [...assignableToolNames()].sort();
  assert.deepEqual([...(agents.find((entry) => entry.name === "debugger")?.tools ?? [])].sort(), full);
  assert.deepEqual(agents.find((entry) => entry.name === "coder")?.tools, ["file_read"]);
  assert.ok(!agents.find((entry) => entry.name === "coder")?.builtin);
});
