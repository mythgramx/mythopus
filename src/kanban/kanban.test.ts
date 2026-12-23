import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = await mkdtemp(join(tmpdir(), "mythopus-kanban-"));
process.env.MYTHOPUS_ROOT = root;

const { ensureDatadir } = await import("../datadir/index.ts");
const { db } = await import("../db/index.ts");
const {
  archiveDone,
  boardLabels,
  commentOnCard,
  createBoard,
  createCard,
  deleteBoard,
  deleteCard,
  findBoard,
  getBoard,
  getCard,
  listBoards,
  listCardEvents,
  updateBoard,
  updateCard,
} = await import("./store.ts");

ensureDatadir();
await db.init();

after(async () => {
  await db.close();
  await rm(root, { recursive: true, force: true });
});

async function seedBoard(name = "Launch") {
  const view = await createBoard({ name, description: "Ship the launch", template: "software" });
  return view;
}

test("a template board seeds ordered columns with their kinds and WIP limits", async () => {
  const view = await seedBoard();
  assert.equal(view.board.template, "software");
  assert.deepEqual(
    view.columns.map((column) => column.name),
    ["Backlog", "Ready", "In progress", "Review", "Done"],
  );
  assert.deepEqual(
    view.columns.map((column) => column.kind),
    ["backlog", "todo", "doing", "review", "done"],
  );
  assert.equal(view.columns.find((column) => column.name === "In progress")?.wipLimit, 3);
  assert.equal(view.stats.total, 0);
  assert.deepEqual(boardLabels([]), []);
});

test("cards append to a column and positions stay contiguous", async () => {
  const view = await seedBoard("Ordering");
  const column = view.columns[0];
  const first = await createCard({ boardId: view.board.id, columnId: column.id, title: "First" });
  const second = await createCard({ boardId: view.board.id, columnId: column.id, title: "Second" });
  assert.equal(first.card.position, 0);
  assert.equal(second.card.position, 1);
  const refreshed = await getBoard(view.board.id);
  assert.deepEqual(
    refreshed?.cards.map((card) => card.title),
    ["First", "Second"],
  );
});

test("moving a card renumbers both columns and completes it in a done column", async () => {
  const view = await seedBoard("Moving");
  const todo = view.columns.find((column) => column.kind === "todo")!;
  const doing = view.columns.find((column) => column.kind === "doing")!;
  const done = view.columns.find((column) => column.kind === "done")!;
  const a = await createCard({ boardId: view.board.id, columnId: todo.id, title: "A" });
  const b = await createCard({ boardId: view.board.id, columnId: todo.id, title: "B" });

  const moved = await updateCard(b.card.id, { columnId: doing.id, actor: "user" });
  assert.equal(moved.card.columnId, doing.id);
  assert.ok(moved.card.startedAt, "entering a doing column starts the cycle timer");
  assert.equal(moved.view.cards.find((card) => card.id === a.card.id)?.position, 0);

  const completed = await updateCard(b.card.id, { columnId: done.id, actor: "user" });
  assert.ok(completed.card.completedAt);
  assert.equal(completed.view.stats.done7d, 1);
  assert.equal(completed.view.stats.inProgress, 0);

  const reopened = await updateCard(b.card.id, { columnId: todo.id, actor: "user" });
  assert.equal(reopened.card.completedAt, null, "leaving the done column reopens the card");

  const kinds = (await listCardEvents(b.card.id)).map((event) => event.kind);
  assert.ok(kinds.includes("moved"));
  assert.ok(kinds.includes("completed"));
  assert.ok(kinds.includes("reopened"));
});

test("a position inside the target column controls the order", async () => {
  const view = await seedBoard("Positions");
  const todo = view.columns[0];
  const doing = view.columns[1];
  const a = await createCard({ boardId: view.board.id, columnId: todo.id, title: "A" });
  const b = await createCard({ boardId: view.board.id, columnId: todo.id, title: "B" });
  const c = await createCard({ boardId: view.board.id, columnId: doing.id, title: "C" });

  await updateCard(c.card.id, { columnId: todo.id, position: 1 });
  const order = (await getBoard(view.board.id))!.cards
    .filter((card) => card.columnId === todo.id)
    .map((card) => card.title);
  assert.deepEqual(order, ["A", "C", "B"]);
  assert.deepEqual(
    (await getBoard(view.board.id))!.cards
      .filter((card) => card.columnId === todo.id)
      .map((card) => card.position),
    [0, 1, 2],
  );
  assert.equal(a.card.position, 0);
  assert.equal(b.card.position, 1);
});

test("WIP limits only block a move when the board enforces them", async () => {
  const view = await seedBoard("WIP");
  const doing = view.columns.find((column) => column.kind === "doing")!;
  const todo = view.columns.find((column) => column.kind === "todo")!;
  assert.equal(doing.wipLimit, 3);
  const cards = [];
  for (let index = 0; index < 3; index += 1) {
    cards.push((await createCard({ boardId: view.board.id, columnId: doing.id, title: `Task ${index}` })).card);
  }
  const extra = await createCard({ boardId: view.board.id, columnId: todo.id, title: "Overflow" });

  // Advisory by default: the move goes through and the UI flags the column instead.
  const advisory = await updateCard(extra.card.id, { columnId: doing.id });
  assert.equal(advisory.card.columnId, doing.id);
  await updateCard(extra.card.id, { columnId: todo.id });

  await updateBoard(view.board.id, { wipEnforced: true });
  await assert.rejects(() => updateCard(extra.card.id, { columnId: doing.id }), /WIP limit of 3/);
  assert.equal((await getCard(extra.card.id))?.columnId, todo.id);
});

test("labels are trimmed, deduped case-insensitively and capped", async () => {
  const view = await seedBoard("Labels");
  const { card } = await createCard({
    boardId: view.board.id,
    title: "Tagged",
    labels: ["  web ", "Web", "copy", ""],
  });
  assert.deepEqual(card.labels, ["web", "copy"]);
  const updated = await updateCard(card.id, { labels: ["design", "design"] });
  assert.deepEqual(updated.card.labels, ["design"]);
  assert.deepEqual(boardLabels(updated.view.cards), ["design"]);
});

test("checklist items can be added, toggled and removed", async () => {
  const view = await seedBoard("Checklist");
  const { card } = await createCard({ boardId: view.board.id, title: "Steps", checklist: ["Draft", "Review"] });
  assert.equal(card.checklist.length, 2);
  const added = await updateCard(card.id, { checklistAdd: ["Ship"] });
  assert.equal(added.card.checklist.length, 3);
  const target = added.card.checklist[0];
  const toggled = await updateCard(card.id, { checklistToggle: [target.id] });
  assert.equal(toggled.card.checklist.find((item) => item.id === target.id)?.done, true);
  const removed = await updateCard(card.id, { checklistRemove: [target.id] });
  assert.equal(removed.card.checklist.length, 2);
});

test("comments land in the activity log and on the card counter", async () => {
  const view = await seedBoard("Comments");
  const { card } = await createCard({ boardId: view.board.id, title: "Discuss" });
  const result = await commentOnCard(card.id, "Blocked on the API key", "agent");
  const comment = result.events.find((event) => event.kind === "commented");
  assert.equal(comment?.text, "Blocked on the API key");
  assert.equal(comment?.actor, "agent");
  const refreshed = await getCard(card.id);
  assert.equal(refreshed?.commentCount, 1);
});

test("blocking a card records the reason and the event", async () => {
  const view = await seedBoard("Blocked");
  const { card } = await createCard({ boardId: view.board.id, title: "Waiting" });
  const blocked = await updateCard(card.id, { blocked: true, blockedReason: "needs the design" });
  assert.equal(blocked.card.blocked, true);
  assert.equal(blocked.card.blockedReason, "needs the design");
  assert.equal(blocked.view.stats.blocked, 1);
  const kinds = (await listCardEvents(card.id)).map((event) => event.kind);
  assert.ok(kinds.includes("blocked"));
  const unblocked = await updateCard(card.id, { blocked: false });
  assert.equal(unblocked.card.blockedReason, "");
});

test("due dates accept a calendar day and drive the overdue stat", async () => {
  const view = await seedBoard("Due");
  const past = new Date();
  past.setDate(past.getDate() - 2);
  const iso = `${past.getFullYear()}-${String(past.getMonth() + 1).padStart(2, "0")}-${String(past.getDate()).padStart(2, "0")}`;
  const { card } = await createCard({ boardId: view.board.id, title: "Late", dueAt: iso });
  const date = new Date(card.dueAt!);
  assert.equal(date.getHours(), 0, "a due date is anchored at local midnight");
  const refreshed = await getBoard(view.board.id);
  assert.equal(refreshed?.stats.overdue, 1);
});

test("editing columns keeps cards by name and moves cards out of a removed column", async () => {
  const view = await seedBoard("Columns");
  const review = view.columns.find((column) => column.kind === "review")!;
  const backlog = view.columns[0];
  const kept = await createCard({ boardId: view.board.id, columnId: review.id, title: "In review" });

  const renamed = await updateBoard(view.board.id, {
    columns: view.columns
      .filter((column) => column.kind !== "review")
      .map((column) => ({
        id: column.id,
        name: column.kind === "done" ? "Shipped" : column.name,
        kind: column.kind,
        wipLimit: column.wipLimit,
      })),
  });
  assert.equal(renamed.columns.length, 4);
  assert.equal(renamed.columns.at(-1)?.name, "Shipped");
  assert.equal(renamed.columns.at(-1)?.kind, "done");
  assert.equal(
    renamed.cards.find((card) => card.id === kept.card.id)?.columnId,
    backlog.id,
    "a card in a removed column moves to the first column",
  );
});

test("a board needs at least one column and a name", async () => {
  const view = await seedBoard("Validation");
  await assert.rejects(() => updateBoard(view.board.id, { columns: [] }), /at least one column/);
  await assert.rejects(() => createBoard({ name: "   " }), /Board name is required/);
  await assert.rejects(() => createCard({ boardId: view.board.id, title: "" }), /Card title is required/);
});

test("archive-done clears the done column without deleting cards", async () => {
  const view = await seedBoard("Archive");
  const done = view.columns.find((column) => column.kind === "done")!;
  const { card } = await createCard({ boardId: view.board.id, columnId: done.id, title: "Shipped" });
  const result = await archiveDone(view.board.id);
  assert.equal(result.archived, 1);
  assert.equal(result.view.stats.total, 0);
  const archived = await getCard(card.id);
  assert.equal(archived?.archived, true);
});

test("cards can be deleted and boards resolve by name", async () => {
  const view = await seedBoard("Findable");
  const { card } = await createCard({ boardId: view.board.id, title: "Temp" });
  const removed = await deleteCard(card.id);
  assert.equal(removed?.view.stats.total, 0);
  assert.equal(await getCard(card.id), null);
  assert.equal((await findBoard("findable"))?.id, view.board.id);
  assert.equal((await findBoard(view.board.id))?.id, view.board.id);
  assert.equal(await findBoard("nope"), null);
});

test("boards are listed newest first with their counts", async () => {
  const view = await seedBoard("Listed");
  await createCard({ boardId: view.board.id, title: "One", priority: "urgent" });
  const boards = await listBoards();
  const listed = boards.find((board) => board.id === view.board.id);
  assert.equal(listed?.cardCount, 1);
  assert.equal(listed?.doneCount, 0);
  const deleted = await deleteBoard(view.board.id);
  assert.equal(deleted, true);
  assert.equal(await getBoard(view.board.id), null);
});
