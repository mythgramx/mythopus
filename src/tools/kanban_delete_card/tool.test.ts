import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolContext, ToolResult } from "../types.ts";

const root = await mkdtemp(join(tmpdir(), "mythopus-kanban_delete_card-"));
process.env.MYTHOPUS_ROOT = root;

const { ensureDatadir } = await import("../../datadir/index.ts");
const { db } = await import("../../db/index.ts");
const { createBoard, createCard, getBoard, getCard, listBoards } = await import("../../kanban/store.ts");
const { kanbanDeleteCardTool } = await import("./tool.ts");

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
  return (await kanbanDeleteCardTool.execute(kanbanDeleteCardTool.schema.parse(args) as never, ctx)) as ToolResult;
}

test("deletes a card", async () => {
  const board = await createBoard({ name: "Cleanup", template: "blank" });
  const card = await createCard({ boardId: board.board.id, title: "Duplicate" });

  const deleted = await run({ card_id: card.card.id });
  assert.equal(deleted.isError, undefined);
  assert.match(deleted.output, /Deleted card/);
  assert.equal(await getCard(card.card.id), null);
  const boards = await listBoards();
  assert.equal(boards.find((entry) => entry.id === board.board.id)?.cardCount, 0);
});

test("explains an unknown card", async () => {
  const missing = await run({ card_id: "card_missing" });
  assert.equal(missing.isError, true);
  assert.match(missing.output, /No card found/);
});
