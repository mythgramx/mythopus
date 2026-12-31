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

test("every prompt is a working manual: standard, method, tools, skills, gates, deliver", async () => {
  const { BUILTIN_SKILLS } = await import("../skills/builtins.ts");
  const skills = new Set(BUILTIN_SKILLS.map((entry) => entry.name));
  const assignable = new Set(assignableToolNames());
  // A section floor keeps each prompt a manual rather than a paragraph.
  const minimum: Record<string, number> = {
    coder: 3800,
    writer: 3000,
    "web-researcher": 3000,
    "file-explorer": 2600,
    debugger: 2800,
    "ui-designer": 3000,
    "slide-builder": 2800,
    "task-planner": 2400,
    "general-purpose": 2800,
    "seo-auditor": 2600,
    "lead-finder": 2600,
    "spreadsheet-builder": 2400,
    "data-analyst": 2600,
  };

  for (const entry of BUILTIN_SUB_AGENTS) {
    const prompt = entry.prompt;
    assert.ok(prompt.length >= minimum[entry.name], `${entry.name} is ${prompt.length} chars, too thin`);

    for (const heading of ["## The work", "## Tools", "## Skills to read first", "## Gates", "## Deliver"]) {
      assert.ok(prompt.includes(heading), `${entry.name} is missing ${heading}`);
    }

    const numbered = prompt.match(/^\d+\. /gm)?.length ?? 0;
    assert.ok(numbered >= 5, `${entry.name} has only ${numbered} method steps`);

    const section = prompt.split("## Skills to read first")[1]?.split("## ")[0] ?? "";
    const referenced = [...section.matchAll(/\*\*([a-z0-9]+(?:-[a-z0-9]+)*)\*\*/g)].map((hit) => hit[1]);
    assert.ok(referenced.length >= 2, `${entry.name} names ${referenced.length} skills`);
    for (const skill of referenced) {
      assert.ok(skills.has(skill), `${entry.name} references unknown skill "${skill}"`);
    }

    const named = [...assignable].filter((tool) => prompt.includes(`\`${tool}\``));
    assert.ok(named.length >= 3, `${entry.name} names only ${named.length} tools`);
    assert.ok(!prompt.includes("`call_sub_agents`"), `${entry.name} must not delegate further`);
    assert.ok(!/\bTODO\b|lorem ipsum|\[insert/i.test(prompt), `${entry.name} ships placeholder text`);
  }
});

test("descriptions say when to use the agent, and fit the picker", () => {
  for (const entry of BUILTIN_SUB_AGENTS) {
    assert.ok(entry.description.length >= 60, `${entry.name} description is too vague`);
    assert.ok(entry.description.length <= 300, `${entry.name} description does not fit the picker`);
    assert.match(entry.description, /[.:]$/, `${entry.name} description should read as a sentence`);
  }
});

test("every seeded built-in records the catalogue revision it was written from", async () => {
  for (const agent of await listSubAgents()) {
    if (!agent.builtin) continue;
    assert.equal(
      agent.builtinRevision,
      BUILTIN_SUB_AGENT_CATALOG_VERSION,
      `${agent.name} was not stamped with the catalogue revision`,
    );
  }
});

test("a catalogue bump refreshes an untouched prompt and keeps an edited one", async () => {
  const registry = JSON.parse(await readFile(subAgentsRegistryFile(), "utf8"));
  registry.builtinCatalogVersion = BUILTIN_SUB_AGENT_CATALOG_VERSION - 1;

  // An untouched built-in from an older catalogue: no revision stamp, an old prompt on disk.
  const untouched = registry.subAgents.find((entry: { name: string }) => entry.name === "web-researcher");
  assert.ok(untouched?.builtin, "the fixture needs a real built-in");
  delete untouched.builtinRevision;
  delete untouched.builtinSyncedAt;
  untouched.updatedAt = untouched.createdAt;
  untouched.description = "Stale description.";
  const untouchedFile = join(subAgentsDir(), "web-researcher", "system-prompt.md");
  await writeFile(untouchedFile, "Old research prompt.\n", "utf8");

  // A built-in the user rewrote: `updatedAt` moved past `createdAt`, so the catalogue must not touch it.
  const edited = registry.subAgents.find((entry: { name: string }) => entry.name === "data-analyst");
  delete edited.builtinRevision;
  edited.updatedAt = edited.createdAt + 60_000;
  const editedFile = join(subAgentsDir(), "data-analyst", "system-prompt.md");
  await writeFile(editedFile, "My own analysis prompt.\n", "utf8");

  await writeFile(subAgentsRegistryFile(), JSON.stringify(registry, null, 2), "utf8");
  await ensureSubAgentStore();

  const refreshed = await readFile(untouchedFile, "utf8");
  assert.match(refreshed, /You are a research unit/);
  assert.match(refreshed, /## Skills to read first/);
  assert.match(refreshed, /final message/);

  assert.equal(await readFile(editedFile, "utf8"), "My own analysis prompt.\n", "an edited prompt must survive");

  const after = JSON.parse(await readFile(subAgentsRegistryFile(), "utf8"));
  const untouchedRow = after.subAgents.find((entry: { name: string }) => entry.name === "web-researcher");
  assert.equal(untouchedRow.builtinRevision, BUILTIN_SUB_AGENT_CATALOG_VERSION);
  assert.equal(
    untouchedRow.description,
    BUILTIN_SUB_AGENTS.find((entry) => entry.name === "web-researcher")?.description,
  );
  assert.ok(untouchedRow.builtinSyncedAt > 0);
  const editedRow = after.subAgents.find((entry: { name: string }) => entry.name === "data-analyst");
  assert.equal(editedRow.builtinRevision, undefined, "an edited prompt is not marked as synced");
});
