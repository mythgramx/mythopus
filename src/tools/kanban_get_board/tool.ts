import { z } from "zod";
import { defineTool, fail, ok } from "../types.ts";
import { boardLink, cardLine, columnUsage, lookupBoard } from "../kanban_shared.ts";

export const schema = z.object({
  board: z.string().min(1).describe("Board id or board name."),
  include_done: z
    .boolean()
    .default(true)
    .describe("Include the cards of the done column. Set false to keep the answer short on a busy board."),
});

export const kanbanGetBoardTool = defineTool({
  name: "kanban_get_board",
  description:
    "Read a kanban board: its columns (with WIP usage), every card with id, priority, labels, assignee, due date, checklist progress and blocked state, plus the board stats. Read this before moving or updating a card so you use real card ids.",
  schema,
  readOnly: true,
  async execute(args) {
    try {
      const found = await lookupBoard(args.board);
      if (!found.view || !found.board) return fail(found.error ?? "Board not found.");
      const { board, columns, cards, stats } = found.view;
      const lines = [
        `${board.name} (${board.id})${board.description ? ` — ${board.description}` : ""}`,
        `open ${boardLink(board.id)}`,
        `cards=${stats.total} in_progress=${stats.inProgress} done_7d=${stats.done7d} blocked=${stats.blocked} overdue=${stats.overdue}${
          stats.avgCycleHours != null ? ` avg_cycle_hours=${stats.avgCycleHours}` : ""
        }`,
        "",
      ];
      const includeDone = args.include_done !== false;
      for (const column of columns) {
        const columnCards = cards.filter((card) => card.columnId === column.id);
        lines.push(`## ${column.name} (${column.id}) · ${column.kind} · ${columnUsage(column, cards)}`);
        if (column.kind === "done" && !includeDone) {
          lines.push(`  ${columnCards.length} card(s) hidden. Pass include_done: true to list them.`);
        } else if (!columnCards.length) {
          lines.push("  (empty)");
        } else {
          for (const card of columnCards) lines.push(cardLine(card, column));
        }
        lines.push("");
      }
      return ok(lines.join("\n").trim());
    } catch (err) {
      return fail(`Could not read the board: ${(err as Error).message}`);
    }
  },
});
