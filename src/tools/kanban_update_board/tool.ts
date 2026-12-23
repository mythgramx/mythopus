import { z } from "zod";
import { defineTool, fail, ok } from "../types.ts";
import { updateBoard } from "../../kanban/store.ts";
import { boardLink, columnChoices, lookupBoard } from "../kanban_shared.ts";

const columnSchema = z.object({
  id: z.string().optional().describe("Existing column id. Omit for a new column."),
  name: z.string().min(1).max(40).describe("Column name."),
  kind: z
    .enum(["backlog", "todo", "doing", "review", "done"])
    .optional()
    .describe("Semantic role. “doing” counts as in progress, “done” completes a card."),
  wip_limit: z.number().int().min(1).max(99).nullish().describe("Work-in-progress limit, or null for none."),
});

export const schema = z.object({
  board: z.string().min(1).describe("Board id or board name."),
  name: z.string().min(1).max(80).optional().describe("New board name."),
  description: z.string().max(400).optional().describe("New one-line description."),
  enforce_wip: z.boolean().optional().describe("Reject moves that exceed a WIP limit."),
  columns: z
    .array(columnSchema)
    .min(1)
    .max(12)
    .optional()
    .describe(
      "Complete column list, left to right. Existing columns are matched by id or by name, so keep the names to keep their cards; a column you leave out is removed and its cards move to the first column.",
    ),
});

export const kanbanUpdateBoardTool = defineTool({
  name: "kanban_update_board",
  description:
    "Rename a board, change its description or WIP enforcement, or replace its column set (names, semantic kind, WIP limits, order). Existing columns are matched by id or name so their cards survive the edit.",
  schema,
  async execute(args) {
    try {
      const found = await lookupBoard(args.board);
      if (!found.view || !found.board) return fail(found.error ?? "Board not found.");
      const current = found.view;
      const columns = args.columns?.map((column) => {
        if (column.id) return column;
        const match = current.columns.find((entry) => entry.name.toLowerCase() === column.name.trim().toLowerCase());
        return { ...column, id: match?.id };
      });
      const view = await updateBoard(found.board.id, {
        name: args.name,
        description: args.description,
        wipEnforced: args.enforce_wip,
        columns,
      });
      return ok(
        `Updated board “${view.board.name}” (${view.board.id}).\n` +
          `columns: ${columnChoices(view)}\n` +
          `WIP enforcement: ${view.board.wipEnforced ? "on" : "off"} · cards: ${view.stats.total}\n` +
          `open ${boardLink(view.board.id)}`,
      );
    } catch (err) {
      return fail(`Could not update the board: ${(err as Error).message}`);
    }
  },
});
