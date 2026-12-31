import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const root = await mkdtemp(join(tmpdir(), "mythopus-modes-"));
process.env.MYTHOPUS_ROOT = root;

const { ensureDatadir } = await import("../datadir/index.ts");
const { createCustomAgent, deleteCustomAgent, ensureCustomAgentStore, getCustomAgent } = await import(
  "../customagents/store.ts"
);
const {
  createMode,
  deleteMode,
  ensureModeStore,
  getMode,
  listModes,
  modesRegistryFile,
  updateMode,
} = await import("./store.ts");
const { BUILTIN_MODES, BUILTIN_MODES_CATALOG_VERSION } = await import("./builtins.ts");
const { BUILTIN_SKILLS } = await import("../skills/builtins.ts");
const { modeContextText } = await import("./prompt.ts");
const { applyModeModelSettings } = await import("./types.ts");
const { createPermissionMode, deletePermissionMode } = await import("../permissions/store.ts");
const { eventsToConversation, modeContextFor } = await import("../session/events.ts");
const { db } = await import("../db/index.ts");
const { repo } = await import("../db/repo.ts");
const { manager } = await import("../session/manager.ts");

ensureDatadir();
await db.init();
await ensureCustomAgentStore();
await createCustomAgent({ name: "reviewer", description: "Reviews code", systemPrompt: "You review code." });
await createCustomAgent({ name: "mode-writer", description: "Writes docs", systemPrompt: "You write docs." });
await ensureModeStore();

test.after(async () => {
  await manager.shutdown();
  await db.close();
  await rm(root, { recursive: true, force: true });
});

test("creates a mode with a custom agent and instructions", async () => {
  const mode = await createMode({
    name: "Review",
    description: "Review a change",
    instructions: "Read the diff before answering.",
    agent: "reviewer",
  });
  assert.equal(mode.name, "Review");
  assert.equal(mode.agent, "reviewer");
  assert.equal(mode.agentAvailable, true);
  assert.equal(mode.pinned, false);
  assert.match(mode.id, /^mode_/);
  assert.equal((await getMode(mode.id))?.instructions, "Read the diff before answering.");
});

test("pinning one mode moves it first and unpins the previous one", async () => {
  const first = await createMode({
    name: "First",
    instructions: "First instructions",
    agent: "reviewer",
    pinned: true,
  });
  const second = await createMode({
    name: "Second",
    instructions: "Second instructions",
    agent: "mode-writer",
    pinned: true,
  });
  const modes = await listModes();
  assert.equal(modes[0].id, second.id);
  assert.equal(modes.find((mode) => mode.id === first.id)?.pinned, false);
  assert.equal(modes.filter((mode) => mode.pinned).length, 1);
});

test("updates fields and rejects a duplicate name case-insensitively", async () => {
  const mode = await createMode({
    name: "Edit me",
    instructions: "Original",
    agent: "mode-writer",
  });
  const updated = await updateMode(mode.id, {
    name: "Edited",
    description: "Now with a description",
    instructions: "Updated instructions",
    agent: "reviewer",
  });
  assert.equal(updated.name, "Edited");
  assert.equal(updated.description, "Now with a description");
  assert.equal(updated.agent, "reviewer");

  await assert.rejects(
    () => createMode({ name: "edited", instructions: "Duplicate", agent: "mode-writer" }),
    /already exists/,
  );
});

test("requires an existing custom agent and real instructions", async () => {
  await assert.rejects(
    () => createMode({ name: "Missing agent", instructions: "Do work", agent: "nobody" }),
    /not found/i,
  );
  await assert.rejects(
    () => createMode({ name: "No instructions", instructions: "   ", agent: "mode-writer" }),
    /instructions are required/i,
  );
});

test("stores a mode icon and colour, and defaults the colour to the theme", async () => {
  const plain = await createMode({ name: "Plain icon", instructions: "Do work", agent: "mode-writer" });
  assert.equal(plain.icon, "");
  assert.equal(plain.iconColor, "");

  const lucide = await createMode({
    name: "Lucide icon",
    instructions: "Do work",
    agent: "mode-writer",
    icon: "lucide:sparkles",
    iconColor: "#9bd9fe",
  });
  assert.equal(lucide.icon, "lucide:sparkles");
  assert.equal(lucide.iconColor, "#9bd9fe");

  const svg = await createMode({
    name: "Pasted svg",
    instructions: "Do work",
    agent: "mode-writer",
    icon: 'svg:<svg viewBox="0 0 24 24"><path d="M4 4h16v16H4z" /></svg>',
    iconColor: "coral",
  });
  assert.match(svg.icon, /^svg:<svg viewBox=/);
  assert.equal(svg.iconColor, "coral");

  // White used to be the default colour and is invisible in the light theme, so it means "theme ink".
  for (const white of ["white", "#fff", "#ffffff", "rgb(255, 255, 255)"]) {
    const themed = await createMode({
      name: `White ${white}`,
      instructions: "Do work",
      agent: "mode-writer",
      icon: "lucide:sparkles",
      iconColor: white,
    });
    assert.equal(themed.iconColor, "");
  }

  const image =
    "img:data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const uploaded = await createMode({
    name: "Uploaded icon",
    instructions: "Do work",
    agent: "mode-writer",
    icon: image,
  });
  assert.equal(uploaded.icon, image);

  const updated = await updateMode(lucide.id, { iconColor: "#ff5f56" });
  assert.equal(updated.iconColor, "#ff5f56");
  assert.equal(updated.icon, "lucide:sparkles");
  assert.equal((await updateMode(updated.id, { icon: "" })).icon, "");

  for (const alias of ["", "auto", "default", "theme", undefined]) {
    const mode = await createMode({
      name: `Auto ${String(alias)}`,
      instructions: "Do work",
      agent: "mode-writer",
      iconColor: alias,
    });
    assert.equal(mode.iconColor, "");
  }
  assert.equal((await updateMode(updated.id, { iconColor: "auto" })).iconColor, "");
});

test("rejects an unsafe or malformed mode icon", async () => {
  await assert.rejects(
    () =>
      createMode({
        name: "Script icon",
        instructions: "Do work",
        agent: "mode-writer",
        icon: 'svg:<svg viewBox="0 0 24 24"><script>alert(1)</script></svg>',
      }),
    /script, style|not a valid|unsupported/i,
  );
  await assert.rejects(
    () =>
      createMode({
        name: "Handler icon",
        instructions: "Do work",
        agent: "mode-writer",
        icon: 'svg:<svg viewBox="0 0 24 24" onload="alert(1)"><path d="M0 0h1" /></svg>',
      }),
    /script, style|not a valid|unsupported/i,
  );
  await assert.rejects(
    () => createMode({ name: "Bad name", instructions: "Do work", agent: "mode-writer", icon: "lucide:../evil" }),
    /valid Lucide icon name/i,
  );
  await assert.rejects(
    () => createMode({ name: "Bad markup", instructions: "Do work", agent: "mode-writer", icon: "svg:<div>x</div>" }),
    /svg|starts with/i,
  );
  await assert.rejects(
    () => createMode({ name: "Bad colour", instructions: "Do work", agent: "mode-writer", iconColor: "url(x)" }),
    /valid icon colour/i,
  );
});

test("deletes a mode", async () => {
  const mode = await createMode({ name: "Temporary", instructions: "Temporary", agent: "mode-writer" });
  await deleteMode(mode.id);
  assert.equal(await getMode(mode.id), null);
  await assert.rejects(() => deleteMode(mode.id), /not found/i);
});

test("a chat stores the task mode and activates the mode's agent", async () => {
  const mode = await createMode({
    name: "Review chat",
    instructions: "Review the change.",
    agent: "reviewer",
  });
  const session = await manager.create({ workspace: root, taskMode: "ask", modeId: mode.id });
  assert.equal(session.taskMode, "ask");
  assert.equal(session.modeId, mode.id);
  assert.equal(session.customAgent, "reviewer");

  const updated = await manager.update(session.id, { taskMode: "plan", modeId: null });
  assert.equal(updated?.taskMode, "plan");
  assert.equal(updated?.modeId, null);
  assert.equal(updated?.customAgent, null);
});

test("stores the permission mode a mode pins and rejects an unknown one", async () => {
  const mode = await createMode({
    name: "Guarded",
    instructions: "Ask before touching anything.",
    agent: "reviewer",
    permissionModeId: "full",
  });
  assert.equal(mode.permissionModeId, "full");
  assert.equal(mode.permissionModeAvailable, true);

  const saved = await getMode(mode.id);
  assert.equal(saved?.permissionModeId, "full");

  const updated = await updateMode(mode.id, { permissionModeId: "ask" });
  assert.equal(updated.permissionModeId, "ask");
  const cleared = await updateMode(mode.id, { permissionModeId: null });
  assert.equal(cleared.permissionModeId, null);

  await assert.rejects(
    () =>
      createMode({
        name: "Bad permission",
        instructions: "Does it validate?",
        agent: "reviewer",
        permissionModeId: "nope",
      }),
    /Permission mode “nope” was not found/,
  );
  await deleteMode(mode.id);
});

test("activating a mode applies its permission mode", async () => {
  const full = await createMode({
    name: "Permission full",
    instructions: "Full access.",
    agent: "reviewer",
    permissionModeId: "full",
  });
  const asking = await createMode({
    name: "Permission ask",
    instructions: "Ask first.",
    agent: "reviewer",
    permissionModeId: "ask",
  });

  const session = await manager.create({ workspace: root, modeId: full.id });
  assert.equal(session.permissionMode, "full");

  // Switching modes applies the next mode's permission mode.
  const switched = await manager.update(session.id, { modeId: asking.id });
  assert.equal(switched?.permissionMode, "ask");

  // An explicit pick in the same request wins over the mode.
  const explicit = await manager.update(session.id, { modeId: full.id, permissionMode: "ask" });
  assert.equal(explicit?.permissionMode, "ask");

  const created = await manager.create({ workspace: root, modeId: full.id, permissionMode: "ask" });
  assert.equal(created.permissionMode, "ask");

  // A mode without a pinned permission mode leaves the chat's value alone.
  const plain = await createMode({ name: "Permission none", instructions: "Plain.", agent: "reviewer" });
  const kept = await manager.update(session.id, { modeId: plain.id });
  assert.equal(kept?.permissionMode, "ask");

  for (const id of [session.id, created.id]) await manager.delete(id).catch(() => {});
  for (const mode of [full, asking, plain]) await deleteMode(mode.id);
});

test("a deleted permission mode is flagged and activation falls back to ask", async () => {
  const custom = await createPermissionMode({ name: "Project guard", tools: ["file_write"] });
  const mode = await createMode({
    name: "Deleted permission",
    instructions: "Guard the writes.",
    agent: "reviewer",
    permissionModeId: custom.id,
  });
  assert.equal(mode.permissionModeAvailable, true);

  await deletePermissionMode(custom.id);
  const after = await getMode(mode.id);
  assert.equal(after?.permissionModeId, custom.id);
  assert.equal(after?.permissionModeAvailable, false);

  // A deleted permission mode must never resolve to a quieter one.
  const session = await manager.create({ workspace: root, modeId: mode.id });
  assert.equal(session.permissionMode, "ask");
  await manager.delete(session.id).catch(() => {});
  await deleteMode(mode.id);
});

test("mode context is replayed as part of the user turn", () => {
  const text = modeContextText({
    name: "Review",
    description: "Review a change",
    instructions: "Read the diff before answering.",
  });
  assert.match(text, /Active mode: Review/);
  assert.match(text, /Read the diff before answering\./);

  const events = [
    {
      seq: 1,
      type: "mode_context",
      data: JSON.stringify({ messageId: "m1", modeId: "mode_1", modeName: "Review", text }),
      ts: 1,
    },
    { seq: 2, type: "user_message", data: JSON.stringify({ messageId: "m1", text: "Check this" }), ts: 2 },
  ];
  const conversation = eventsToConversation(events);
  assert.equal(conversation.length, 1);
  assert.match(String(conversation[0].content), /Check this/);
  assert.match(String(conversation[0].content), /Read the diff before answering\./);
  assert.deepEqual(modeContextFor(events, "m1"), { modeId: "mode_1", text });
});

test("a mode stores its own temperature and reasoning effort", async () => {
  const mode = await createMode({
    name: "Precise",
    instructions: "Answer with numbers only.",
    agent: "reviewer",
    temperature: 0.2,
    reasoningEffort: "high",
  });
  assert.equal(mode.temperature, 0.2);
  assert.equal(mode.reasoningEffort, "high");
  assert.equal((await getMode(mode.id))?.temperature, 0.2);

  const updated = await updateMode(mode.id, { temperature: 1.35, reasoningEffort: "low" });
  assert.equal(updated.temperature, 1.35);
  assert.equal(updated.reasoningEffort, "low");

  const cleared = await updateMode(mode.id, { temperature: null, reasoningEffort: null });
  assert.equal(cleared.temperature, null);
  assert.equal(cleared.reasoningEffort, null);
  await deleteMode(mode.id);
});

test("a mode with no model settings follows the global ones", async () => {
  const mode = await createMode({ name: "Plain", instructions: "Just answer.", agent: "reviewer" });
  assert.equal(mode.temperature, null);
  assert.equal(mode.reasoningEffort, null);
  await deleteMode(mode.id);
});

test("rejects a temperature outside 0-2 and a malformed reasoning effort", async () => {
  await assert.rejects(
    () => createMode({ name: "Hot", instructions: "x", agent: "reviewer", temperature: 2.5 }),
    /between 0 and 2/,
  );
  await assert.rejects(
    () => createMode({ name: "Cold", instructions: "x", agent: "reviewer", temperature: -0.1 }),
    /between 0 and 2/,
  );
  await assert.rejects(
    () => createMode({ name: "Spaced", instructions: "x", agent: "reviewer", reasoningEffort: "very high" }),
    /single word/,
  );
  await assert.rejects(
    () => createMode({ name: "Long", instructions: "x", agent: "reviewer", reasoningEffort: "x".repeat(65) }),
    /64 characters or fewer/,
  );
  assert.equal((await listModes()).some((mode) => mode.name === "Hot"), false);
});

test("the mode's model settings override the globals only where they are set", () => {
  const base = { temperature: 0.7, reasoningEffort: "medium" };
  assert.deepEqual(applyModeModelSettings(null, base), base);
  assert.deepEqual(applyModeModelSettings({ temperature: null, reasoningEffort: null }, base), base);
  assert.deepEqual(applyModeModelSettings({ temperature: 0, reasoningEffort: null }, base), {
    temperature: 0,
    reasoningEffort: "medium",
  });
  assert.deepEqual(applyModeModelSettings({ temperature: null, reasoningEffort: "max" }, base), {
    temperature: 0.7,
    reasoningEffort: "max",
  });
  // `default` is the global value, never an override.
  assert.deepEqual(applyModeModelSettings({ temperature: null, reasoningEffort: "default" }, base), base);
  assert.deepEqual(applyModeModelSettings({ temperature: 1.1, reasoningEffort: "high" }, base), {
    temperature: 1.1,
    reasoningEffort: "high",
  });
});

async function seedProvider(id: string, modelId: string, complete = true) {
  await repo.upsertProvider({ id, name: id, baseUrl: "http://127.0.0.1:9/v1", isCustom: true, enabled: true });
  await repo.replaceModels(id, [
    {
      id: modelId,
      name: modelId,
      contextWindow: complete ? 100_000 : null,
      maxOutput: complete ? 8_000 : null,
      vision: complete ? true : null,
      source: "manual",
    },
  ]);
}

test("a mode stores the provider, model and task mode it runs with", async () => {
  await seedProvider("mode-provider", "mode-model");
  const mode = await createMode({
    name: "Pinned model",
    instructions: "Use the pinned model.",
    agent: "reviewer",
    providerId: "mode-provider",
    modelId: "mode-model",
    taskMode: "plan",
  });
  assert.equal(mode.providerId, "mode-provider");
  assert.equal(mode.modelId, "mode-model");
  assert.equal(mode.taskMode, "plan");
  assert.equal(mode.modelAvailable, true);

  const cleared = await updateMode(mode.id, { providerId: null, modelId: null, taskMode: null });
  assert.equal(cleared.providerId, null);
  assert.equal(cleared.modelId, null);
  assert.equal(cleared.taskMode, null);
  await deleteMode(mode.id);
});

test("rejects half a model pair, an unknown model, incomplete metadata and a bad task mode", async () => {
  await seedProvider("mode-provider", "mode-model");
  await seedProvider("mode-partial", "partial-model", false);

  await assert.rejects(
    () => createMode({ name: "Half", instructions: "x", agent: "reviewer", providerId: "mode-provider" }),
    /both a provider and a model/i,
  );
  await assert.rejects(
    () =>
      createMode({
        name: "Missing",
        instructions: "x",
        agent: "reviewer",
        providerId: "mode-provider",
        modelId: "nope",
      }),
    /was not found/i,
  );
  await assert.rejects(
    () =>
      createMode({
        name: "Incomplete",
        instructions: "x",
        agent: "reviewer",
        providerId: "mode-partial",
        modelId: "partial-model",
      }),
    /missing required metadata/i,
  );
  await assert.rejects(
    () =>
      createMode({
        name: "Bad task",
        instructions: "x",
        agent: "reviewer",
        taskMode: "turbo" as never,
      }),
    /default, plan, ask or swarm/i,
  );
  await assert.rejects(
    () =>
      createMode({
        name: "No provider",
        instructions: "x",
        agent: "reviewer",
        providerId: "ghost",
        modelId: "mode-model",
      }),
    /was not found/i,
  );
});

test("a mode whose model disappears reports it as unavailable", async () => {
  await seedProvider("mode-provider", "mode-model");
  const mode = await createMode({
    name: "Vanishing",
    instructions: "x",
    agent: "reviewer",
    providerId: "mode-provider",
    modelId: "mode-model",
  });
  assert.equal(mode.modelAvailable, true);
  await repo.deleteManualModel("mode-provider", "mode-model");
  assert.equal((await getMode(mode.id))?.modelAvailable, false);
  await deleteMode(mode.id);
});

test("activating a mode applies its task mode and pinned model to the chat", async () => {
  await seedProvider("mode-provider", "mode-model");
  await repo.setSetting("default_provider", "");
  await repo.setSetting("default_model", "");
  const mode = await createMode({
    name: "Preset chat",
    instructions: "Preset.",
    agent: "reviewer",
    providerId: "mode-provider",
    modelId: "mode-model",
    taskMode: "swarm",
  });
  const session = await manager.create({ workspace: root, modeId: mode.id, taskMode: "ask" });
  assert.equal(session.taskMode, "swarm");
  assert.equal(session.providerId, "mode-provider");
  assert.equal(session.modelId, "mode-model");
  assert.equal(session.contextWindow, 100_000);
  await manager.delete(session.id).catch(() => {});

  // A chat without the mode keeps what it was given.
  const plain = await manager.create({ workspace: root, taskMode: "ask" });
  assert.equal(plain.taskMode, "ask");
  assert.ok(!plain.providerId);
  assert.ok(!plain.modelId);
  await manager.delete(plain.id).catch(() => {});
});

test("seeds the built-in modes with their agent, icon and instructions", async () => {
  const modes = await listModes();
  assert.ok(BUILTIN_MODES.length >= 11);
  assert.equal(new Set(BUILTIN_MODES.map((entry) => entry.name)).size, BUILTIN_MODES.length);
  for (const builtin of BUILTIN_MODES) {
    const mode = modes.find((entry) => entry.name === builtin.name);
    assert.ok(mode, `missing built-in mode ${builtin.name}`);
    assert.equal(mode.builtin, true);
    assert.equal(mode.agent, builtin.agent);
    assert.equal(mode.icon, builtin.icon);
    assert.match(mode.icon, /^lucide:[a-z0-9-]+$/);
    assert.equal(mode.iconColor, builtin.iconColor);
    assert.ok(mode.instructions.length > 300);
    assert.equal(mode.available, true);
    assert.equal(mode.agentAvailable, true);
    assert.equal(mode.promptAvailable, true);
    assert.deepEqual(mode.missingMaterials, []);
  }
});

/** The bullets of a contract's "Skills to read first" section, in order. */
function skillReferences(instructions: string): string[] {
  const section = instructions.split("### Skills to read first")[1];
  assert.ok(section, "contract is missing its skills section");
  const body = section.split(/\n### /)[0];
  return [...body.matchAll(/^- \*\*([a-z0-9]+(?:-[a-z0-9]+)*)\*\*/gm)].map((match) => match[1]);
}

test("every built-in contract follows the same shape and names real built-in skills", async () => {
  const skills = new Set(BUILTIN_SKILLS.map((skill) => skill.name));
  assert.ok(BUILTIN_MODES_CATALOG_VERSION >= 3);

  for (const builtin of BUILTIN_MODES) {
    const text = builtin.instructions;
    const where = builtin.name;

    // A contract, not a blurb: a heading, a brief, the work, the skills, the gates, the deliverable and
    // the disqualifiers, in that order.
    assert.match(text, /^## \S+/m, `${where}: starts with a level-2 heading`);
    assert.ok(text.length > 2500, `${where}: instructions are ${text.length} chars, expected a real contract`);
    for (const section of ["Skills to read first", "Gates", "Deliver", "Disqualifying"]) {
      assert.ok(text.includes(`### ${section}`), `${where}: missing the ${section} section`);
    }
    assert.ok(
      text.indexOf("### Skills to read first") < text.indexOf("### Gates"),
      `${where}: skills must be listed before the gates`,
    );

    // Every skill a contract tells the agent to read has to exist, and there must be enough of them to
    // be useful: a stale name is worse than no name, because the agent cannot find it.
    const referenced = skillReferences(text);
    assert.ok(referenced.length >= 3, `${where}: only ${referenced.length} skills referenced`);
    for (const name of referenced) {
      assert.ok(skills.has(name), `${where}: references unknown skill "${name}"`);
    }

    // The instruction to discover them has to be there, otherwise the names are useless on their own.
    assert.match(text, /list_skills/, `${where}: never tells the agent to call list_skills`);
  }
});

test("a catalogue bump rewrites the text of untouched built-ins and keeps a user's edit", async () => {
  const modes = await listModes();
  const untouched = modes.filter((mode) => mode.builtin)[0];
  const edited = modes.filter((mode) => mode.builtin).at(-1)!;
  const catalogueText = (name: string) => BUILTIN_MODES.find((entry) => entry.name === name)!.instructions;

  const file = modesRegistryFile();
  const registry = JSON.parse(await readFile(file, "utf8")) as {
    builtinCatalogVersion?: number;
    modes: {
      id: string;
      instructions: string;
      description: string;
      builtinSyncedAt?: number;
      builtinInstructionsRevision?: number;
      createdAt: number;
      updatedAt: number;
    }[];
  };

  // An older release shipped shorter text and no revision marker at all.
  const legacy = registry.modes.find((entry) => entry.id === untouched.id)!;
  legacy.instructions = "Old, thin instructions.";
  legacy.builtinInstructionsRevision = 1;
  legacy.builtinSyncedAt = legacy.createdAt;

  // The user rewrote the other one, which is what `updateMode` records: `updatedAt` moves forward.
  const mine = registry.modes.find((entry) => entry.id === edited.id)!;
  mine.instructions = "Hand edited by the user.";
  mine.builtinInstructionsRevision = 1;
  mine.builtinSyncedAt = mine.createdAt;
  mine.updatedAt = mine.createdAt + 1_000;

  registry.builtinCatalogVersion = 0;
  await writeFile(file, `${JSON.stringify(registry, null, 2)}\n`, "utf8");

  const reseeded = await ensureModeStore();
  const refreshed = reseeded.find((mode) => mode.id === untouched.id)!;
  assert.equal(refreshed.instructions, catalogueText(untouched.name), "untouched built-in got the new contract");
  assert.equal(refreshed.builtinInstructionsRevision, BUILTIN_MODES_CATALOG_VERSION);
  assert.equal(refreshed.updatedAt, untouched.createdAt, "refreshing text must not look like a user edit");

  const kept = reseeded.find((mode) => mode.id === edited.id)!;
  assert.equal(kept.instructions, "Hand edited by the user.", "a user edit survives a catalogue bump");

  // Leave the store as the suite found it.
  await updateMode(edited.id, { instructions: catalogueText(edited.name) });
});

test("hides a mode whose custom agent was deleted and cannot activate it", async () => {
  await createCustomAgent({ name: "scratch-reviewer", description: "temp", systemPrompt: "You review." });
  const mode = await createMode({
    name: "Scratch reviewer",
    instructions: "Review it.",
    agent: "scratch-reviewer",
  });
  assert.equal(mode.available, true);

  await deleteCustomAgent("scratch-reviewer");
  const hidden = await getMode(mode.id);
  assert.equal(hidden?.agentAvailable, false);
  assert.equal(hidden?.promptAvailable, false);
  assert.equal(hidden?.available, false);
  assert.match(hidden?.missingMaterials.join(" "), /custom agent .* no longer exists/i);

  // It stays listed for Settings, but the API never activates a mode without materials.
  const session = await manager.create({ workspace: root, modeId: mode.id });
  assert.equal(session.modeId, null);
  assert.equal(session.customAgent, null);
  await manager.delete(session.id).catch(() => {});
  await deleteMode(mode.id);
});

test("hides a mode whose agent system prompt is empty or missing, and restores it when repaired", async () => {
  await createCustomAgent({ name: "scratch-prompt", description: "temp", systemPrompt: "You exist." });
  const agent = await getCustomAgent("scratch-prompt");
  const mode = await createMode({ name: "Scratch prompt", instructions: "Do it.", agent: "scratch-prompt" });
  assert.equal(mode.promptAvailable, true);

  await writeFile(agent.systemPromptFile, "", "utf8");
  const empty = await getMode(mode.id);
  assert.equal(empty?.agentAvailable, true);
  assert.equal(empty?.promptAvailable, false);
  assert.equal(empty?.available, false);
  assert.match(empty?.missingMaterials.join(" "), /system prompt .* is empty/i);

  await rm(agent.systemPromptFile, { force: true });
  const missing = await getMode(mode.id);
  assert.equal(missing?.available, false);
  assert.match(missing?.missingMaterials.join(" "), /system prompt .* is missing/i);

  await writeFile(agent.systemPromptFile, "You exist again.\n", "utf8");
  assert.equal((await getMode(mode.id))?.available, true);
  await deleteMode(mode.id);
});

test("re-seeding after a catalogue version bump restores deleted built-ins and keeps edits and user modes", async () => {
  const before = await listModes();
  const edited = before.find((mode) => mode.builtin)!;
  const removed = before.find((mode) => mode.builtin && mode.id !== edited.id)!;
  const user = await createMode({ name: "My own mode", instructions: "Mine.", agent: "reviewer" });
  await updateMode(edited.id, { instructions: "Edited by the user." });
  await deleteMode(removed.id);

  // Simulate an upgrade: the registry was written by an older catalogue version.
  const file = modesRegistryFile();
  const registry = JSON.parse(await readFile(file, "utf8")) as { builtinCatalogVersion?: number };
  assert.equal(registry.builtinCatalogVersion, BUILTIN_MODES_CATALOG_VERSION);
  registry.builtinCatalogVersion = 0;
  await writeFile(file, `${JSON.stringify(registry, null, 2)}\n`, "utf8");

  const reseeded = await ensureModeStore();
  assert.ok(reseeded.find((mode) => mode.name === removed.name), "deleted built-in was re-seeded");
  assert.equal(reseeded.find((mode) => mode.id === edited.id)?.instructions, "Edited by the user.");
  assert.equal(reseeded.find((mode) => mode.id === user.id)?.instructions, "Mine.");
  assert.equal(reseeded.filter((mode) => mode.name === edited.name).length, 1);
});

test("seeding never duplicates or replaces a user mode that uses a built-in name", async () => {
  const builtin = BUILTIN_MODES[BUILTIN_MODES.length - 1];
  const existing = (await listModes()).find((mode) => mode.name === builtin.name);
  if (existing) await deleteMode(existing.id);
  const mine = await createMode({
    name: builtin.name,
    instructions: "My version of it.",
    agent: "reviewer",
  });
  assert.equal(mine.builtin, false);

  const file = modesRegistryFile();
  const registry = JSON.parse(await readFile(file, "utf8")) as { builtinCatalogVersion?: number };
  registry.builtinCatalogVersion = 0;
  await writeFile(file, `${JSON.stringify(registry, null, 2)}\n`, "utf8");

  const reseeded = await ensureModeStore();
  const matches = reseeded.filter((mode) => mode.name === builtin.name);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].id, mine.id);
  assert.equal(matches[0].builtin, false);
  assert.equal(matches[0].instructions, "My version of it.");
});

/** Relative luminance of a six-digit hex colour (WCAG). */
function luminance(hex: string): number {
  const value = Number.parseInt(hex.slice(1), 16);
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("every built-in mode carries its own icon colour that reads on dark and light", async () => {
  const modes = await listModes();
  const builtins = modes.filter((mode) => mode.builtin);
  assert.ok(builtins.length > 0);

  for (const mode of builtins) {
    const catalogue = BUILTIN_MODES.find((entry) => entry.name === mode.name);
    assert.ok(catalogue, `unknown built-in ${mode.name}`);
    assert.equal(mode.iconColor, catalogue.iconColor);
    assert.match(mode.iconColor, /^#[0-9a-f]{6}$/i);
    // One hex has to work on every palette: the black shell, the dark surface and white.
    for (const background of ["#000000", "#121212", "#ffffff"]) {
      assert.ok(
        contrast(mode.iconColor, background) >= 3.5,
        `${mode.name} ${mode.iconColor} vs ${background} is ${contrast(mode.iconColor, background).toFixed(2)}`,
      );
    }
  }

  const catalogueColors = BUILTIN_MODES.map((mode) => mode.iconColor);
  assert.equal(new Set(catalogueColors).size, BUILTIN_MODES.length, "icon colours repeat");
});

test("a catalogue bump paints untouched built-ins and keeps an edited colour", async () => {
  const builtins = (await listModes()).filter((mode) => mode.builtin);
  const untouched = builtins[0];
  const edited = builtins[1];
  const user = await createMode({
    name: "Colour check",
    instructions: "Mine.",
    agent: "reviewer",
    iconColor: "#123456",
  });

  const file = modesRegistryFile();
  const registry = JSON.parse(await readFile(file, "utf8")) as {
    builtinCatalogVersion?: number;
    modes: { id: string; iconColor: string; createdAt: number; updatedAt: number }[];
  };
  const clearColor = (id: string, editedByUser: boolean) => {
    const record = registry.modes.find((entry) => entry.id === id)!;
    record.iconColor = "";
    // "Untouched" is what the old seed wrote; an edited mode has a later timestamp.
    record.updatedAt = editedByUser ? record.createdAt + 1_000 : record.createdAt;
  };
  clearColor(untouched.id, false);
  clearColor(edited.id, true);
  registry.builtinCatalogVersion = 0;
  await writeFile(file, `${JSON.stringify(registry, null, 2)}\n`, "utf8");

  const reseeded = await ensureModeStore();
  const catalogueColor = (name: string) => BUILTIN_MODES.find((entry) => entry.name === name)!.iconColor;
  assert.equal(reseeded.find((mode) => mode.id === untouched.id)?.iconColor, catalogueColor(untouched.name));
  assert.equal(reseeded.find((mode) => mode.id === edited.id)?.iconColor, "");
  assert.equal(reseeded.find((mode) => mode.id === user.id)?.iconColor, "#123456");
  await deleteMode(user.id);
});
