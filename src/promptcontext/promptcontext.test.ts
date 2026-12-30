import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const root = await mkdtemp(join(tmpdir(), "mythopus-prompt-context-"));
process.env.MYTHOPUS_ROOT = root;

const { ensureDatadir } = await import("../datadir/index.ts");
const { db } = await import("../db/index.ts");
const { ensureSkillsStore, createSkillFromContent } = await import("../skills/index.ts");
const { ensureMemoryStore, createMemory } = await import("../memory/index.ts");
const { ensureKnowledgeStore, createKnowledge } = await import("../knowledge/index.ts");
const { ensureSubAgentStore, createSubAgent } = await import("../subagents/store.ts");
const { ensureInstructionStore, createInstruction } = await import("../instructions/index.ts");
const { listPromptContext, resolvePromptContext } = await import("./index.ts");
const { searchWorkspaceFiles } = await import("./files.ts");

ensureDatadir();
await db.init();
await ensureSkillsStore();
await ensureMemoryStore();
await ensureKnowledgeStore();
await ensureSubAgentStore();
await ensureInstructionStore();

await createSkillFromContent({
  name: "pdf-forms",
  description: "Fill PDF forms",
  content: "# PDF forms\n\nUse pdftk to fill forms.",
});
await createMemory({ filename: "project.md", description: "Project facts", content: "The API lives on port 1000." });
await createKnowledge({
  name: "Billing runbook",
  useWhen: "When billing breaks",
  items: [{ kind: "text", name: "notes.md", content: "Restart the billing worker." }],
});
await createSubAgent({ name: "researcher", description: "Finds sources", systemPrompt: "You research." });
await createInstruction({ name: "House style", description: "Code style", instructions: "Prefer small functions." });

test.after(async () => {
  await db.close();
  await rm(root, { recursive: true, force: true });
});

test("lists attachable context, hiding built-in memory files", async () => {
  const { groups, count } = await listPromptContext();
  const byKind = new Map(groups.map((group) => [group.kind, group]));
  assert.ok(count >= 5);
  const attachableSkills = byKind.get("skill")?.items.map((item) => item.id) ?? [];
  assert.ok(attachableSkills.includes("pdf-forms"));
  // The built-in catalogue is seeded on boot and every skill is attachable.
  assert.ok(attachableSkills.includes("skill-creator"));
  assert.ok(attachableSkills.length >= 40, `expected the built-ins plus pdf-forms, got ${attachableSkills.length}`);
  assert.deepEqual(byKind.get("memory")?.items.map((item) => item.name), ["project"]);
  const subAgentIds = byKind.get("subagent")?.items.map((item) => item.id) ?? [];
  assert.ok(subAgentIds.includes("researcher"));
  // The built-in sub-agent set is seeded on boot and every one is attachable.
  assert.ok(subAgentIds.length >= 14, `expected the built-ins plus researcher, got ${subAgentIds.length}`);
  assert.deepEqual(byKind.get("instruction")?.items.map((item) => item.name), ["House style"]);
  assert.equal(byKind.get("knowledge")?.items.length, 1);
  assert.equal(byKind.get("connector")?.items.length, 0);
});

test("resolves each kind into a model block", async () => {
  const { groups } = await listPromptContext();
  const pick = (kind: string, id?: string) => {
    const items = groups.find((group) => group.kind === kind)!.items;
    return id ? items.find((item) => item.id === id)! : items[0];
  };
  const resolved = await resolvePromptContext([
    { kind: "skill", id: pick("skill", "pdf-forms").id },
    { kind: "memory", id: pick("memory").id },
    { kind: "subagent", id: pick("subagent", "researcher").id },
    { kind: "knowledge", id: pick("knowledge").id },
    { kind: "instruction", id: pick("instruction").id },
  ]);
  assert.equal(resolved.items.length, 5);
  assert.match(resolved.text, /Attached context for this request/);
  assert.match(resolved.text, /Skill: pdf-forms/);
  assert.match(resolved.text, /pdftk/);
  assert.match(resolved.text, /Memory file: project/);
  assert.match(resolved.text, /port 1000/);
  assert.match(resolved.text, /Sub-agent: researcher/);
  assert.match(resolved.text, /call_sub_agents/);
  assert.match(resolved.text, /Knowledge: Billing runbook/);
  assert.match(resolved.text, /Restart the billing worker/);
  assert.match(resolved.text, /Custom instructions: House style/);
});

test("dedupes selections and skips unknown ids", async () => {
  const { groups } = await listPromptContext();
  const skill = groups.find((group) => group.kind === "skill")!.items.find((item) => item.id === "pdf-forms")!;
  const resolved = await resolvePromptContext([
    { kind: "skill", id: skill.id },
    { kind: "skill", id: skill.id },
    { kind: "skill", id: "does-not-exist" },
    { kind: "not-a-kind", id: "x" },
    null,
    { kind: "memory", id: "" },
  ]);
  assert.equal(resolved.items.length, 1);
  assert.equal(resolved.text.match(/Skill: pdf-forms/g)?.length, 1);
});

test("returns an empty block for no selections", async () => {
  assert.deepEqual(await resolvePromptContext(undefined), { items: [], text: "" });
  assert.deepEqual(await resolvePromptContext([]), { items: [], text: "" });
});

test("lists files in the selected workspace", async () => {
  const workspace = join(root, "workspace");
  await mkdir(join(workspace, "src"), { recursive: true });
  await writeFile(join(workspace, "src", "app.ts"), "export const answer = 42;\n");
  await writeFile(join(workspace, "README.md"), "# Notes\n");
  await writeFile(join(workspace, "icon.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]));

  const all = await searchWorkspaceFiles(workspace, "");
  assert.deepEqual(all.map((file) => file.relative).sort(), ["README.md", "icon.png", "src/app.ts"]);

  const matched = await searchWorkspaceFiles(workspace, "app");
  assert.equal(matched.length, 1);
  assert.equal(matched[0].name, "app.ts");
  assert.equal(matched[0].relative, "src/app.ts");

  assert.deepEqual(await searchWorkspaceFiles(join(root, "missing"), "app"), []);
});

test("returns every workspace file with no result cap", async () => {
  const workspace = join(root, "many-files");
  await mkdir(join(workspace, "docs"), { recursive: true });
  for (let index = 0; index < 75; index += 1) {
    await writeFile(join(workspace, "docs", `note-${String(index).padStart(2, "0")}.md`), `# ${index}\n`);
  }

  // More than the old 60-result cap: every file must still be reachable from the @ picker.
  const matched = await searchWorkspaceFiles(workspace, "note-");
  assert.equal(matched.length, 75);
  assert.equal(new Set(matched.map((file) => file.relative)).size, 75);

  const all = await searchWorkspaceFiles(workspace, "");
  assert.equal(all.length, 75);
});

test("resolves a workspace file reference and refuses paths outside it", async () => {
  const workspace = join(root, "workspace");
  const inside = join(workspace, "src", "app.ts");
  const outside = join(root, "secret.txt");
  await writeFile(outside, "do not send");

  const resolved = await resolvePromptContext([{ kind: "file", id: inside }], { workspace });
  assert.equal(resolved.items.length, 1);
  assert.equal(resolved.items[0].name, "app.ts");
  assert.equal(resolved.items[0].description, "src/app.ts");
  assert.match(resolved.text, /File: src\/app\.ts/);
  assert.match(resolved.text, /export const answer = 42;/);
  assert.match(resolved.text, /```ts/);

  const binary = await resolvePromptContext([{ kind: "file", id: join(workspace, "icon.png") }], { workspace });
  assert.equal(binary.items.length, 1);
  assert.match(binary.text, /File: icon\.png/);
  assert.match(binary.text, /binary file/);
  assert.match(binary.text, /read_image/);

  assert.deepEqual(await resolvePromptContext([{ kind: "file", id: outside }], { workspace }), {
    items: [],
    text: "",
  });
  assert.deepEqual(await resolvePromptContext([{ kind: "file", id: inside }]), { items: [], text: "" });
});
