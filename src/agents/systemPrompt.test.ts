import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ALL_TOOLS } from "../tools/index.ts";
import { composeSystemPrompt, loadFoundationPrompt, renderSystemPrompt } from "./prompt/compose.ts";

const WORKSPACE = "/tmp/mythopus-workspace";

const SECTIONS = [
  "SYSTEM_FOUNDATION",
  "EXECUTION_WORKFLOW",
  "PLANNING",
  "TOOL_USAGE",
  "SKILLS",
  "SUB_AGENTS",
  "MEMORY",
  "KNOWLEDGE",
  "ARTIFACTS",
  "SLIDES",
  "DESIGN",
  "CODING",
  "WRITING",
  "ERROR_HANDLING",
  "INSTRUCTIONS",
  "OUTPUT_FORMAT",
];

test("the foundation prompt carries every required section in order", async () => {
  const prompt = await loadFoundationPrompt();
  const headings = prompt.split("\n").filter((line) => /^# \d+\. /.test(line));
  assert.equal(headings.length, SECTIONS.length);
  headings.forEach((heading, index) => {
    assert.match(heading, new RegExp(`^# ${index + 1}\\. ${SECTIONS[index]}$`));
  });
});

test("the foundation stays inside its size budget", async () => {
  const prompt = await loadFoundationPrompt();
  // Injected on every request, so growth is a cost decision: raise this only with a measured reason.
  assert.ok(prompt.length > 60_000, `prompt is unexpectedly thin: ${prompt.length} chars`);
  assert.ok(prompt.length < 100_000, `prompt exceeds its budget: ${prompt.length} chars`);
});

test("every tool the app can expose is named in the prompt", async () => {
  const prompt = await loadFoundationPrompt();
  const missing = ALL_TOOLS.filter((tool) => !prompt.includes(`\`${tool.name}\``)).map((tool) => tool.name);
  assert.deepEqual(missing, [], `tools missing from the prompt: ${missing.join(", ")}`);
});

test("template placeholders and the memory block survive", async () => {
  const prompt = await loadFoundationPrompt();
  for (const placeholder of ["${workspaceRoot}", "${memoryDir}", "${knowledgeDir}", "${platform}", "${date}"]) {
    assert.ok(prompt.includes(placeholder), `missing placeholder ${placeholder}`);
  }
  assert.equal(prompt.match(/<!-- memory:start -->/g)?.length, 1);
  assert.equal(prompt.match(/<!-- memory:end -->/g)?.length, 1);
  assert.ok(prompt.indexOf("<!-- memory:start -->") < prompt.indexOf("<!-- memory:end -->"));
});

test("no escaped backticks or leftover placeholders reach the model", async () => {
  const rendered = await composeSystemPrompt(null, WORKSPACE, true);
  assert.equal(rendered.includes("\\`"), false, "the prompt contains escaped backticks");
  assert.equal(/\$\{(?!workspaceRoot)/.test(rendered), false, "a placeholder was not substituted");
  assert.ok(rendered.includes(WORKSPACE));
  assert.ok(rendered.includes("<!-- memory:start -->"));
});

test("memory off replaces the memory block with one note", async () => {
  const template = await loadFoundationPrompt();
  const rendered = renderSystemPrompt(template, WORKSPACE, false);
  assert.equal(rendered.includes("<!-- memory:start -->"), false);
  assert.equal(rendered.includes("<!-- memory:end -->"), false);
  assert.match(rendered, /Memory is turned off/);
  assert.ok(rendered.length < template.length);
});

test("a persona is appended to the foundation instead of replacing it", async () => {
  const composed = await composeSystemPrompt("You are the coding seat. Work in ${workspaceRoot}.", WORKSPACE, true);
  const foundation = await composeSystemPrompt(null, WORKSPACE, true);
  assert.ok(composed.startsWith(foundation));
  assert.match(composed, /# Active specialist role\n\nYou are the coding seat\. Work in \/tmp\/mythopus-workspace\./);
  assert.equal(composed.includes("${workspaceRoot}"), false);
});

test("the prompt has no placeholder prose left behind", async () => {
  const prompt = await readFile(new URL("./prompt/system-prompt.md", import.meta.url), "utf8");
  // "Lorem ipsum" and "Your text here" appear legitimately as prohibitions, so only real stubs are checked.
  for (const marker of ["TODO", "FIXME", "TBD", "as an AI"]) {
    assert.equal(prompt.includes(marker), false, `found placeholder text: ${marker}`);
  }
});
