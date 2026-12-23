import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolContext, ToolResult } from "../types.ts";

const root = await mkdtemp(join(tmpdir(), "mythopus-kanban_update_card-"));
process.env.MYTHOPUS_ROOT = root;

const { ensureDatadir } = await import("../../datadir/index.ts");
const { db } = await import("../../db/index.ts");
const { createBoard, createCard, getBoard, getCard, listBoards } = await import("../../kanban/store.ts");
const { kanbanUpdateCardTool } = await import("./tool.ts");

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
  return (await kanbanUpdateCardTool.execute(kanbanUpdateCardTool.schema.parse(args) as never, ctx)) as ToolResult;
}

test("moves a card by column name and takes a 1-based position", async () => {
  const board = await createBoard({ name: "Flow", template: "software" });
  const todo = board.columns.find((column) => column.kind === "todo")!;
  const first = await createCard({ boardId: board.board.id, columnId: todo.id, title: "First" });
  const second = await createCard({ boardId: board.board.id, columnId: todo.id, title: "Second" });

  const moved = await run({ card_id: second.card.id, column: "done" });
  assert.equal(moved.isError, undefined);
  assert.match(moved.output, /column=Done/);
  assert.ok((await getCard(second.card.id))?.completedAt);

  const reordered = await run({ card_id: first.card.id, column: "todo", position: 1 });
  assert.equal(reordered.isError, undefined);
  assert.equal((await getCard(first.card.id))?.columnId, todo.id);
});

test("explains an unknown card", async () => {
  const missing = await run({ card_id: "card_missing", title: "X" });
  assert.equal(missing.isError, true);
  assert.match(missing.output, /kanban_get_board/);
});
