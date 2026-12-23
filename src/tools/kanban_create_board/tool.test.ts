import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolContext, ToolResult } from "../types.ts";

const root = await mkdtemp(join(tmpdir(), "mythopus-kanban_create_board-"));
process.env.MYTHOPUS_ROOT = root;

const { ensureDatadir } = await import("../../datadir/index.ts");
const { db } = await import("../../db/index.ts");
const { createBoard, createCard, getBoard, getCard, listBoards } = await import("../../kanban/store.ts");
const { kanbanCreateBoardTool } = await import("./tool.ts");

ensureDatadir();
await db.init();

after(async () => {
  await db.close();
  await rm(root, { recursive: true, force: true });
});

const ctx: ToolContext = {
  workspace: root,
  sessionId: "kanban-tool-test",
  signal: new AbortController().signal,
  model: {},
};

async function run(args: Record<string, unknown>): Promise<ToolResult> {
  return (await kanbanCreateBoardTool.execute(kanbanCreateBoardTool.schema.parse(args) as never, ctx)) as ToolResult;
}

test("creates a template board and a custom column set", async () => {
  const created = await run({ name: "Launch", template: "content" });
  assert.equal(created.isError, undefined);
  assert.match(created.output, /Created board/);
  assert.match(created.output, /Ideas/);
  assert.match(created.output, /Writing/);

  const custom = await run({
    name: "Custom",
    columns: [
      { name: "Queue", kind: "todo" },
      { name: "Doing", kind: "doing", wip_limit: 2 },
      { name: "Done", kind: "done" },
    ],
    enforce_wip: true,
  });
  assert.equal(custom.isError, undefined);
  assert.match(custom.output, /WIP enforcement: on/);
  assert.match(custom.output, /Queue \(col_/);
});

test("rejects an empty name", async () => {
  const bad = await run({ name: "   " });
  assert.equal(bad.isError, true);
  assert.match(bad.output, /Board name is required/);
});
