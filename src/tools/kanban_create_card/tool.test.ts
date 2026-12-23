import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolContext, ToolResult } from "../types.ts";

const root = await mkdtemp(join(tmpdir(), "mythopus-kanban_create_card-"));
process.env.MYTHOPUS_ROOT = root;

const { ensureDatadir } = await import("../../datadir/index.ts");
const { db } = await import("../../db/index.ts");
const { createBoard, createCard, getBoard, getCard, listBoards } = await import("../../kanban/store.ts");
const { kanbanCreateCardTool } = await import("./tool.ts");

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
  return (await kanbanCreateCardTool.execute(kanbanCreateCardTool.schema.parse(args) as never, ctx)) as ToolResult;
}

test("creates a card in a named column and links it to the chat", async () => {
  const board = await createBoard({ name: "Work", template: "software" });
  const doing = board.columns.find((column) => column.kind === "doing")!;

  const created = await run({
    board: "Work",
    column: "In progress",
    title: "Add the pricing page",
    description: "Three tiers, annual toggle.",
    priority: "high",
    labels: ["web", "copy"],
    assignee: "site-builder",
    due: "2030-01-04",
    checklist: ["Copy", "Build", "Review"],
    estimate: 3,
  });
  assert.equal(created.isError, undefined);
  assert.match(created.output, /Created card card_/);
  assert.match(created.output, /In progress/);
  assert.match(created.output, /priority=high/);

  const view = await getBoard(board.board.id);
  const card = view?.cards[0];
  assert.equal(card?.columnId, doing.id);
  assert.equal(card?.sessionId, "kanban-tool-test");
  assert.equal(card?.checklist.length, 3);
  assert.ok(card?.dueAt != null);
});

test("explains an unknown board", async () => {
  const missing = await run({ board: "ghost", title: "X" });
  assert.equal(missing.isError, true);
  assert.match(missing.output, /No board found/);
});
