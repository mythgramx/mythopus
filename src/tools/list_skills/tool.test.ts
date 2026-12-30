import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ctx = (dir: string) => ({ workspace: dir, sessionId: "t", signal: new AbortController().signal, model: {} });

let root = "";
let listSkillsTool: typeof import("./tool.ts").listSkillsTool;

before(async () => {
  root = await mkdtemp(join(tmpdir(), "mythopus-list-skills-"));
  process.env.MYTHOPUS_ROOT = root;
  ({ listSkillsTool } = await import("./tool.ts"));
});

after(async () => {
  await rm(root, { recursive: true, force: true });
});

test("list_skills lists the built-ins, then discovers skills from disk", async () => {
  const builtins: any = await listSkillsTool.execute({}, ctx(root));
  assert.match(builtins.output, /docx \(built-in\)/);
  assert.match(builtins.output, /Available skills \(\d+\)/);

  const skillDir = join(root, ".mythopus", "skills", "manual-skill");
  await mkdir(skillDir, { recursive: true });
  await writeFile(
    join(skillDir, "SKILL.md"),
    '---\nname: "manual-skill"\ndescription: "A manually created skill."\n---\n\n# Manual\n',
    "utf8",
  );

  const result: any = await listSkillsTool.execute({}, ctx(root));
  assert.match(result.output, /manual-skill/);
  assert.match(result.output, /A manually created skill\./);
  assert.match(result.output, /manual-skill[\\/]SKILL\.md/);

  const registry = JSON.parse(await readFile(join(root, ".mythopus", "skills", "skills.json"), "utf8"));
  assert.ok(registry.skills.some((skill: { name: string }) => skill.name === "manual-skill"));
  assert.equal(registry.skills.filter((skill: { builtin?: boolean }) => skill.builtin).length, registry.skills.length - 1);
});

test("list_skills recreates a deleted skills.json from the skills directory", async () => {
  const registryFile = join(root, ".mythopus", "skills", "skills.json");
  await rm(registryFile, { force: true });

  const result: any = await listSkillsTool.execute({}, ctx(root));
  assert.match(result.output, /manual-skill/);

  const registry = JSON.parse(await readFile(registryFile, "utf8"));
  assert.ok(registry.skills.some((skill: { name: string }) => skill.name === "manual-skill"));
  assert.equal(new Set(registry.skills.map((skill: { name: string }) => skill.name)).size, registry.skills.length);
});

test("list_skills recreates a deleted skills directory and re-seeds the built-ins", async () => {
  const skillsDir = join(root, ".mythopus", "skills");
  await rm(skillsDir, { recursive: true, force: true });

  const result: any = await listSkillsTool.execute({}, ctx(root));
  assert.match(result.output, /docx \(built-in\)/);

  const registry = JSON.parse(await readFile(join(skillsDir, "skills.json"), "utf8"));
  assert.ok(registry.skills.length >= 30);
  assert.ok(registry.builtinCatalogVersion >= 1);
});
