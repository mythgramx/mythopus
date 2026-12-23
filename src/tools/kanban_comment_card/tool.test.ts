import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolContext, ToolResult } from "../types.ts";

const root = await mkdtemp(join(tmpdir(), "mythopus-kanban_comment_card-"));
process.env.MYTHOPUS_ROOT = root;

const { ensureDatadir } = await import("../../datadir/index.ts");
const { db } = await import("../../db/index.ts");
const { createBoard, createCard, getBoard, getCard, listBoards } = await import("../../kanban/store.ts");
const { kanbanCommentCardTool } = await import("./tool.ts");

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
  return (await kanbanCommentCardTool.execute(kanbanCommentCardTool.schema.parse(args) as never, ctx)) as ToolResult;
}

test("records a comment on the card", async () => {
  const board = await createBoard({ name: "Notes", template: "blank" });
  const card = await createCard({ boardId: board.board.id, title: "Investigate" });

  const commented = await run({ card_id: card.card.id, text: "Root cause found in the parser." });
  assert.equal(commented.isError, undefined);
  assert.match(commented.output, /1 comment/);
  assert.equal((await getCard(card.card.id))?.commentCount, 1);
});

test("explains an unknown card", async () => {
  const missing = await run({ card_id: "card_missing", text: "hi" });
  assert.equal(missing.isError, true);
  assert.match(missing.output, /No card found/);
});
