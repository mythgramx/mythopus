import { z } from "zod";
import { defineTool, fail, ok } from "../types.ts";
import { listBoards } from "../../kanban/store.ts";
import { KANBAN_TEMPLATES } from "../../kanban/types.ts";
import { boardLink, boardSummaryLine } from "../kanban_shared.ts";

export const schema = z.object({});

export const kanbanListBoardsTool = defineTool({
  name: "kanban_list_boards",
  description:
    "List the kanban boards the user keeps, with the card, done and blocked counts of each. Use it before creating a board or when you need a board id for another kanban tool.",
  schema,
  readOnly: true,
  async execute() {
    try {
      const boards = await listBoards();
      if (!boards.length) {
        return ok(
          `No kanban boards yet. Create one with kanban_create_board — templates: ${KANBAN_TEMPLATES.map(
            (template) => `${template.id} (${template.columns.map((column) => column.name).join(" → ")})`,
          ).join(", ")}.`,
        );
      }
      const lines = boards.map(
        (board) =>
          `${boardSummaryLine(board)}\n  cards=${board.cardCount} done=${board.doneCount} blocked=${board.blockedCount} · open ${boardLink(board.id)}`,
      );
      return ok(
        `Kanban boards (${boards.length}):\n\n${lines.join("\n\n")}\n\nTemplates for new boards: ${KANBAN_TEMPLATES.map(
          (template) => template.id,
        ).join(", ")}.`,
      );
    } catch (err) {
      return fail(`Could not list the boards: ${(err as Error).message}`);
    }
  },
});
