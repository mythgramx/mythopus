import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const root = await mkdtemp(join(tmpdir(), "mythopus-modes-"));
process.env.MYTHOPUS_ROOT = root;

const { ensureDatadir } = await import("../datadir/index.ts");
const { createCustomAgent, ensureCustomAgentStore } = await import("../customagents/store.ts");
const {
  createMode,
  deleteMode,
  ensureModeStore,
  getMode,
  listModes,
  updateMode,
} = await import("./store.ts");
const { modeContextText } = await import("./prompt.ts");
const { applyModeModelSettings } = await import("./types.ts");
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
