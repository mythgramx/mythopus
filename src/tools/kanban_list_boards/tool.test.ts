import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolContext, ToolResult } from "../types.ts";

const root = await mkdtemp(join(tmpdir(), "mythopus-kanban_list_boards-"));
process.env.MYTHOPUS_ROOT = root;

const { ensureDatadir } = await import("../../datadir/index.ts");
const { db } = await import("../../db/index.ts");
const { createBoard, createCard, getBoard, getCard, listBoards } = await import("../../kanban/store.ts");
const { kanbanListBoardsTool } = await import("./tool.ts");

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
  return (await kanbanListBoardsTool.execute(kanbanListBoardsTool.schema.parse(args) as never, ctx)) as ToolResult;
}

test("explains how to start when there are no boards, then lists them", async () => {
  const empty = await run({});
  assert.equal(empty.isError, undefined);
  assert.match(empty.output, /No kanban boards yet/);

  const board = await createBoard({ name: "Roadmap", template: "software" });
  await createCard({ boardId: board.board.id, title: "Ship it" });

  const listed = await run({});
  assert.equal(listed.isError, undefined);
  assert.match(listed.output, /Roadmap/);
  assert.match(listed.output, new RegExp(board.board.id));
  assert.match(listed.output, /cards=1/);
});
