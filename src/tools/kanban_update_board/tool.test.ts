import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolContext, ToolResult } from "../types.ts";

const root = await mkdtemp(join(tmpdir(), "mythopus-kanban_update_board-"));
process.env.MYTHOPUS_ROOT = root;

const { ensureDatadir } = await import("../../datadir/index.ts");
const { db } = await import("../../db/index.ts");
const { createBoard, createCard, getBoard, getCard, listBoards } = await import("../../kanban/store.ts");
const { kanbanUpdateBoardTool } = await import("./tool.ts");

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
  return (await kanbanUpdateBoardTool.execute(kanbanUpdateBoardTool.schema.parse(args) as never, ctx)) as ToolResult;
}

test("renames a board and edits columns by name without losing cards", async () => {
  const board = await createBoard({ name: "Old name", template: "blank" });
  const todo = board.columns[0];
  const card = await createCard({ boardId: board.board.id, columnId: todo.id, title: "Keep me" });

  const renamed = await run({
    board: "Old name",
    name: "New name",
    enforce_wip: true,
    columns: [
      { name: "To do", kind: "todo" },
      { name: "Doing", kind: "doing", wip_limit: 2 },
      { name: "Shipped", kind: "done" },
    ],
  });
  assert.equal(renamed.isError, undefined);
  assert.match(renamed.output, /New name/);
  assert.match(renamed.output, /WIP enforcement: on/);
  assert.match(renamed.output, /Shipped/);
  assert.equal((await getCard(card.card.id))?.columnId, todo.id, "the matching column kept its id");
});

test("explains an unknown board", async () => {
  const missing = await run({ board: "ghost", name: "X" });
  assert.equal(missing.isError, true);
  assert.match(missing.output, /No board found/);
});
