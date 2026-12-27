import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

const root = await mkdtemp(join(tmpdir(), "mythopus-builtin-agents-"));
process.env.MYTHOPUS_ROOT = root;

const { BUILTIN_CUSTOM_AGENTS, builtinCustomAgentNames } = await import("./builtins.ts");
const {
  createCustomAgent,
  customAgentsDir,
  customAgentsRegistryFile,
  deleteCustomAgent,
  ensureCustomAgentStore,
  getCustomAgent,
  listCustomAgents,
  missingBuiltinCustomAgents,
  readCustomAgentPrompt,
  restoreBuiltinCustomAgents,
} = await import("./store.ts");
const { ALL_TOOLS } = await import("../tools/index.ts");
const { defaultCustomAgentTools } = await import("./store.ts");

after(async () => {
  await rm(root, { recursive: true, force: true });
});

test("the built-in catalogue is complete and valid", () => {
  assert.equal(BUILTIN_CUSTOM_AGENTS.length, 16);
  const names = builtinCustomAgentNames();
  assert.equal(new Set(names).size, names.length, "built-in names must be unique");
  const known = new Set(ALL_TOOLS.map((tool) => tool.name));
  assert.ok(known.size > 60);
  for (const agent of BUILTIN_CUSTOM_AGENTS) {
    assert.match(agent.name, /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, `bad name ${agent.name}`);
    assert.ok(agent.name.length <= 70);
    assert.ok(agent.description.length > 0 && agent.description.length <= 300, `description ${agent.name}`);
    assert.ok(agent.prompt.split("\n").length >= 5, `prompt ${agent.name} is too thin`);
    // A specialist is defined by its prompt: every built-in gets the full tool set.
    assert.equal(agent.tools, "all", `${agent.name} must ship with the full tool set`);
  }
  // The categories the product promises, by slug.
  for (const expected of [
    "coding-agent",
    "game-dev",
    "mobile-dev",
    "designer",
    "slides",
    "writer",
    "sheets",
    "docs",
    "research-agent",
    "lead-generator",
    "marketing-agent",
    "seo-agent",
    "social-media-agent",
    "mail-agent",
    "data-analysis-agent",
    "media-agent",
  ]) {
    assert.ok(names.includes(expected), `missing built-in ${expected}`);
  }
});

test("seeding never overwrites an agent the user already created under a built-in name", async () => {
  const mine = await createCustomAgent({
    name: "writer",
    description: "My own writer",
    systemPrompt: "You write my way.",
    tools: ["file_read"],
  });
  assert.ok(!mine.builtin);

  const agents = await ensureCustomAgentStore();
  const writer = agents.find((agent) => agent.name === "writer");
  assert.ok(writer);
  assert.equal(writer.builtin, false);
  assert.equal(writer.description, "My own writer");
  assert.equal(await readCustomAgentPrompt("writer"), "You write my way.\n");

  // Every other built-in is created on the first boot.
  const builtins = agents.filter((agent) => agent.builtin);
  // "writer" is the user's own record, so every other built-in was created.
  assert.equal(builtins.length, BUILTIN_CUSTOM_AGENTS.length - 1);
  // "writer" is present under that name, so nothing is reported missing.
  assert.deepEqual(missingBuiltinCustomAgents(agents), []);
});

test("a built-in agent is a normal record with a prompt file on disk", async () => {
  const agent = await getCustomAgent("coding-agent");
  assert.equal(agent.builtin, true);
  assert.equal(agent.systemPromptFile, join(customAgentsDir(), "coding-agent", "system-prompt.md"));
  const prompt = await readFile(agent.systemPromptFile, "utf8");
  assert.match(prompt, /coding agent/i);
  assert.ok(prompt.endsWith("\n"));
  assert.ok(agent.tools.includes("str_replace"));
  assert.ok(agent.tools.includes("shall_tool"));
});

test("the store records that built-ins were seeded", async () => {
  const registry = JSON.parse(await readFile(customAgentsRegistryFile(), "utf8"));
  assert.equal(typeof registry.builtinSeededAt, "number");
  assert.equal(
    registry.customAgents.filter((entry: { builtin?: boolean }) => entry.builtin).length,
    BUILTIN_CUSTOM_AGENTS.length - 1,
  );
});

test("seeding is idempotent", async () => {
  await ensureCustomAgentStore();
  const before = (await listCustomAgents()).length;
  assert.equal(before, BUILTIN_CUSTOM_AGENTS.length);
  await ensureCustomAgentStore();
  await ensureCustomAgentStore();
  assert.equal((await listCustomAgents()).length, before);
});

test("a deleted built-in stays deleted on the next boot", async () => {
  await deleteCustomAgent("slides");
  await ensureCustomAgentStore();
  const names = (await listCustomAgents()).map((agent) => agent.name);
  assert.ok(!names.includes("slides"));
  assert.deepEqual(missingBuiltinCustomAgents(await listCustomAgents()), ["slides"]);
});

test("restoring brings back only the missing built-ins and leaves user agents alone", async () => {
  const { restored, customAgents } = await restoreBuiltinCustomAgents();
  // "writer" exists as the user's own agent, so only the deleted "slides" comes back.
  assert.deepEqual(restored, ["slides"]);

  const slides = customAgents.find((agent) => agent.name === "slides");
  assert.ok(slides?.builtin);
  assert.match(await readCustomAgentPrompt("slides"), /presentation designer/i);

  const writer = customAgents.find((agent) => agent.name === "writer");
  assert.equal(writer?.builtin, false);
  assert.equal(writer?.description, "My own writer");
  assert.deepEqual(missingBuiltinCustomAgents(customAgents), []);
});

test("restoring again is a no-op", async () => {
  const { restored, customAgents } = await restoreBuiltinCustomAgents();
  assert.deepEqual(restored, []);
  assert.equal(customAgents.length, BUILTIN_CUSTOM_AGENTS.length);
});

test("built-in prompt folders live inside the custom agent store", async () => {
  const info = await stat(join(customAgentsDir(), "data-analysis-agent", "system-prompt.md"));
  assert.ok(info.isFile());
  const registry = JSON.parse(await readFile(customAgentsRegistryFile(), "utf8"));
  for (const entry of registry.customAgents) {
    assert.ok(entry.systemPromptPath.startsWith(customAgentsDir()), entry.systemPromptPath);
  }
});

test("every seeded built-in holds the full tool set", async () => {
  const full = defaultCustomAgentTools();
  assert.ok(full.length > 60);
  const builtins = (await listCustomAgents()).filter((agent) => agent.builtin);
  assert.ok(builtins.length > 0);
  for (const agent of builtins) {
    assert.deepEqual([...agent.tools].sort(), [...full].sort(), `${agent.name} is missing tools`);
  }
  const record = JSON.parse(await readFile(customAgentsRegistryFile(), "utf8"));
  assert.equal(typeof record.builtinCatalogVersion, "number");
});

test("a catalogue version bump restores full tools on built-ins and leaves user agents alone", async () => {
  const { writeFile } = await import("node:fs/promises");
  const record = JSON.parse(await readFile(customAgentsRegistryFile(), "utf8"));
  record.builtinCatalogVersion = 1;
  const trimmed = record.customAgents.find((entry: { name: string }) => entry.name === "game-dev");
  trimmed.tools = ["file_read", "shall_tool"];
  const mine = record.customAgents.find((entry: { name: string }) => entry.name === "writer");
  mine.tools = ["file_read"];
  await writeFile(customAgentsRegistryFile(), JSON.stringify(record, null, 2), "utf8");

  const agents = await ensureCustomAgentStore();
  const full = defaultCustomAgentTools();
  const gameDev = agents.find((agent) => agent.name === "game-dev");
  assert.deepEqual([...gameDev!.tools].sort(), [...full].sort(), "built-in tools must be refreshed");
  const writer = agents.find((agent) => agent.name === "writer");
  assert.deepEqual(writer?.tools, ["file_read"], "a user agent keeps the tools the user chose");
  assert.ok(!writer?.builtin);
});
