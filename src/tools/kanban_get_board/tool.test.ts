import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolContext, ToolResult } from "../types.ts";

const root = await mkdtemp(join(tmpdir(), "mythopus-kanban_get_board-"));
process.env.MYTHOPUS_ROOT = root;

const { ensureDatadir } = await import("../../datadir/index.ts");
const { db } = await import("../../db/index.ts");
const { createBoard, createCard, getBoard, getCard, listBoards } = await import("../../kanban/store.ts");
const { kanbanGetBoardTool } = await import("./tool.ts");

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
  return (await kanbanGetBoardTool.execute(kanbanGetBoardTool.schema.parse(args) as never, ctx)) as ToolResult;
}

test("lists columns and cards, and can hide the done column", async () => {
  const board = await createBoard({ name: "Sprint", template: "software" });
  const done = board.columns.find((column) => column.kind === "done")!;
  const doing = board.columns.find((column) => column.kind === "doing")!;
  const card = await createCard({ boardId: board.board.id, columnId: doing.id, title: "Write the tests" });
  await createCard({ boardId: board.board.id, columnId: done.id, title: "Old work" });

  const full = await run({ board: "Sprint" });
  assert.equal(full.isError, undefined);
  assert.match(full.output, /In progress/);
  assert.match(full.output, new RegExp(card.card.id));
  assert.match(full.output, /Old work/);

  const short = await run({ board: board.board.id, include_done: false });
  assert.doesNotMatch(short.output, /Old work/);
  assert.match(short.output, /hidden/);
});

test("explains an unknown board", async () => {
  const missing = await run({ board: "nope" });
  assert.equal(missing.isError, true);
  assert.match(missing.output, /kanban_list_boards/);
});
