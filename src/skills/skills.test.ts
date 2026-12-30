import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const root = await mkdtemp(join(tmpdir(), "mythopus-skills-"));
process.env.MYTHOPUS_ROOT = root;

const { ensureDatadir } = await import("../datadir/index.ts");
const {
  ensureSkillsStore,
  listSkills,
  getSkillsStatus,
  restoreBuiltinSkills,
  createSkillFromContent,
  deleteSkill,
} = await import("./index.ts");
const { BUILTIN_SKILLS, BUILTIN_SKILLS_CATALOG_VERSION, BUILTIN_SKILL_CATEGORIES, builtinSkillsRoot } = await import(
  "./builtins.ts"
);

ensureDatadir();

const skillsDir = () => join(root, ".mythopus", "skills");
const registryFile = () => join(skillsDir(), "skills.json");
const catalogVersion = () => BUILTIN_SKILLS_CATALOG_VERSION;

async function readRegistry(): Promise<{ builtinCatalogVersion?: number; skills: { name: string; builtin?: boolean; path: string }[] }> {
  return JSON.parse(await readFile(registryFile(), "utf8"));
}

async function writeRegistry(registry: unknown): Promise<void> {
  await writeFile(registryFile(), `${JSON.stringify(registry, null, 2)}\n`, "utf8");
}

async function exists(path: string): Promise<boolean> {
  return Boolean(await stat(path).catch(() => null));
}

test.after(async () => {
  await rm(root, { recursive: true, force: true });
});

test("seeds the whole built-in catalogue on first boot", async () => {
  const skills = await ensureSkillsStore();
  assert.equal(skills.length, BUILTIN_SKILLS.length);
  assert.equal(skills.filter((skill) => skill.builtin).length, BUILTIN_SKILLS.length);
  for (const skill of skills) {
    assert.equal(skill.name, skill.name.toLowerCase());
    assert.match(skill.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(skill.description.length > 10, `${skill.name} has no description`);
    assert.ok(skill.description.length <= 300, `${skill.name} description is too long`);
    assert.ok(await exists(skill.skillFile), `${skill.name} has no SKILL.md on disk`);
    assert.ok(skill.path.startsWith(skillsDir()), `${skill.name} was not copied into the store`);
  }
  const registry = await readRegistry();
  assert.equal(registry.builtinCatalogVersion, catalogVersion());
});

test("every catalogue entry ships a complete folder in the repository", async () => {
  for (const def of BUILTIN_SKILLS) {
    const directory = join(builtinSkillsRoot(), def.name);
    const skillFile = join(directory, "SKILL.md");
    const source = join(directory, "SOURCE.md");
    const content = await readFile(skillFile, "utf8");
    assert.match(content, /^---\r?\n[\s\S]*?description\s*:/, `${def.name}/SKILL.md has no frontmatter description`);
    assert.ok(content.length > 500, `${def.name}/SKILL.md is suspiciously short`);
    assert.ok(await exists(source), `${def.name} has no SOURCE.md (upstream + licence provenance)`);
    assert.ok(def.license.length > 0);
    assert.ok(def.source.length > 0);
  }
});

test("covers every requested topic, including the two required browser skills", async () => {
  const names = new Set(BUILTIN_SKILLS.map((skill) => skill.name));
  for (const required of [
    "agent-browser",
    "playwright-cli",
    "skill-creator",
    "csv-operations",
    "docx",
    "pptx",
    "xlsx",
    "phoneme-not-a-skill",
  ]) {
    if (required === "phoneme-not-a-skill") {
      assert.equal(names.has(required), false);
      continue;
    }
    assert.ok(names.has(required), `missing required skill ${required}`);
  }

  const categories = new Set(BUILTIN_SKILLS.map((skill) => skill.category));
  for (const required of ["ui", "slides", "docs", "sheets", "data", "media", "writing", "mobile", "game-2d", "game-3d", "agent", "skills", "browser", "website"]) {
    assert.ok(categories.has(required as never), `no skill covers the ${required} category`);
  }
  for (const category of BUILTIN_SKILL_CATEGORIES) {
    assert.ok(categories.has(category.id), `category ${category.id} has no skills`);
  }
  assert.ok(BUILTIN_SKILLS.length >= 30, `expected at least 30 skills, got ${BUILTIN_SKILLS.length}`);

  // The browser skills keep the reference material the upstream ships with them.
  const browser = join(builtinSkillsRoot(), "agent-browser");
  assert.ok(await exists(join(browser, "references", "core.md")));
  assert.ok(await exists(join(browser, "references", "electron.md")));
  const playwright = join(builtinSkillsRoot(), "playwright-cli");
  assert.ok(await exists(join(playwright, "references", "tracing.md")));
  assert.ok(await exists(join(playwright, "references", "session-management.md")));
});

test("re-seeding is idempotent", async () => {
  const before = await listSkills();
  const again = await ensureSkillsStore();
  assert.equal(again.length, before.length);
  const registry = await readRegistry();
  assert.equal(registry.skills.length, new Set(registry.skills.map((skill) => skill.name)).size);
  assert.equal(registry.builtinCatalogVersion, catalogVersion());
});

test("never overwrites a built-in the user edited", async () => {
  const docx = (await listSkills()).find((skill) => skill.name === "docx");
  assert.ok(docx);
  const edited = "---\nname: docx\ndescription: My edited Word skill.\n---\n\n# House rules\n";
  await writeFile(docx!.skillFile, edited, "utf8");

  await ensureSkillsStore();
  assert.equal(await readFile(docx!.skillFile, "utf8"), edited);
  const after = (await listSkills()).find((skill) => skill.name === "docx");
  assert.equal(after?.builtin, true);
  // The registry description survives too: the store owns metadata, the file owns the body.
  assert.equal(after?.description, docx!.description);
});

test("a deleted built-in stays deleted until it is restored", async () => {
  await deleteSkill("pdf");
  const deleted = await listSkills();
  assert.equal(deleted.some((skill) => skill.name === "pdf"), false);

  await ensureSkillsStore();
  assert.equal((await listSkills()).some((skill) => skill.name === "pdf"), false);

  const status = await getSkillsStatus();
  assert.ok(status.missingBuiltins.includes("pdf"));
  assert.equal(status.builtinCount, BUILTIN_SKILLS.length - 1);
  assert.equal(status.builtinTotal, BUILTIN_SKILLS.length);

  const restored = await restoreBuiltinSkills();
  assert.equal(restored.missingBuiltins.length, 0);
  const pdf = restored.skills.find((skill) => skill.name === "pdf");
  assert.ok(pdf?.builtin);
  assert.ok(await exists(pdf!.skillFile));
});

test("a catalogue version bump re-seeds what is missing and prunes what left the list", async () => {
  // Simulate an upgrade: an old catalogue version, a missing built-in, and a retired one.
  await deleteSkill("theme-factory");
  const retired = join(skillsDir(), "retired-skill");
  await mkdir(retired, { recursive: true });
  await writeFile(join(retired, "SKILL.md"), "---\nname: retired-skill\ndescription: Gone.\n---\n", "utf8");
  const registry = await readRegistry();
  registry.builtinCatalogVersion = 0;
  registry.skills.push({ name: "retired-skill", builtin: true, path: join(retired, "SKILL.md") });
  await writeRegistry(registry);

  const skills = await ensureSkillsStore();
  assert.ok(skills.some((skill) => skill.name === "theme-factory"), "the missing built-in was not re-seeded");
  assert.equal(skills.some((skill) => skill.name === "retired-skill"), false, "the retired built-in was not pruned");
  assert.equal(await exists(retired), false, "the retired built-in folder was left behind");
  assert.equal((await readRegistry()).builtinCatalogVersion, catalogVersion());
});

test("a user skill that owns a built-in name is left alone", async () => {
  await deleteSkill("xlsx");
  await createSkillFromContent({
    name: "xlsx",
    description: "Our own spreadsheet conventions.",
    content: "---\nname: xlsx\ndescription: Our own spreadsheet conventions.\n---\n\n# Internal sheet rules\n",
  });

  // Force a catalogue pass so seeding looks at xlsx again.
  const registry = await readRegistry();
  registry.builtinCatalogVersion = 0;
  await writeRegistry(registry);
  await ensureSkillsStore();

  const xlsx = (await listSkills()).find((skill) => skill.name === "xlsx");
  assert.equal(xlsx?.builtin, false);
  assert.match(await readFile(xlsx!.skillFile, "utf8"), /Internal sheet rules/);
  assert.equal((await getSkillsStatus()).missingBuiltins.includes("xlsx"), false);
});

test("status reports the catalogue and the store paths", async () => {
  const status = await getSkillsStatus();
  assert.equal(status.builtinTotal, BUILTIN_SKILLS.length);
  assert.equal(status.catalogCurrent, true);
  assert.equal(status.catalogVersion, catalogVersion());
  assert.equal(status.skillsFile, registryFile());
  assert.deepEqual(status.missingBuiltins, []);
  assert.ok(status.builtinCount >= BUILTIN_SKILLS.length - 1);
});
