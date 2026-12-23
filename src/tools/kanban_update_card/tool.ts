import { z } from "zod";
import { defineTool, fail, ok } from "../types.ts";
import { getBoard, getCard, updateCard } from "../../kanban/store.ts";
import { boardLink, cardLine, columnChoices, resolveColumn } from "../kanban_shared.ts";

export const schema = z.object({
  card_id: z.string().min(1).describe("Card id from kanban_get_board."),
  title: z.string().min(1).max(200).optional().describe("New title."),
  description: z.string().max(20000).optional().describe("New description (replaces the current one)."),
  column: z.string().optional().describe("Move the card to this column (name, id or kind such as “done”)."),
  position: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("1-based position inside the target column (1 = top). Omit to append at the bottom."),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional().describe("New priority."),
  labels: z.array(z.string().max(24)).max(8).optional().describe("Replace the labels."),
  assignee: z.string().max(60).optional().describe("New owner. Send an empty string to clear it."),
  due: z.string().optional().describe("Due date as YYYY-MM-DD. Send an empty string to clear it."),
  estimate: z.number().min(0).max(100).optional().describe("New estimate."),
  blocked: z.boolean().optional().describe("Block or unblock the card."),
  blocked_reason: z.string().max(500).optional().describe("Why it is blocked."),
  checklist_add: z.array(z.string()).max(40).optional().describe("Checklist items to append."),
  checklist_toggle: z.array(z.string()).optional().describe("Checklist item ids to tick or untick."),
  checklist_remove: z.array(z.string()).optional().describe("Checklist item ids to delete."),
  archive: z.boolean().optional().describe("Archive the card so it leaves the board."),
});

export const kanbanUpdateCardTool = defineTool({
  name: "kanban_update_card",
  description:
    "Update one card: fields, labels, checklist, blocked state, or move it to another column (this is how you advance work and how you complete it by moving it to the done column). Moving into a “doing” column starts the cycle timer; moving into “done” completes the card.",
  schema,
  async execute(args) {
    try {
      const existing = await getCard(args.card_id);
      if (!existing) {
        return fail(`No card found with id “${args.card_id}”. Call kanban_get_board to see the card ids.`);
      }
      const board = await getBoard(existing.boardId);
      if (!board) return fail("This card belongs to a board that no longer exists.");
      const column = args.column === undefined ? undefined : resolveColumn(board, args.column);
      if (args.column !== undefined && !column) {
        return fail(`No column matches “${args.column}”. Columns: ${columnChoices(board)}`);
      }
      const { card, view } = await updateCard(args.card_id, {
        title: args.title,
        description: args.description,
        columnId: column?.id,
        position: args.position === undefined ? undefined : args.position - 1,
        priority: args.priority,
        labels: args.labels,
        assignee: args.assignee,
        dueAt: args.due === undefined ? undefined : args.due,
        estimate: args.estimate,
        blocked: args.blocked,
        blockedReason: args.blocked_reason,
        checklistAdd: args.checklist_add,
        checklistToggle: args.checklist_toggle,
        checklistRemove: args.checklist_remove,
        archived: args.archive,
        actor: "agent",
      });
      const target = view.columns.find((entry) => entry.id === card.columnId);
      return ok(
        `Updated card ${card.id}.\n${cardLine(card, target)}\n` +
          `open ${boardLink(view.board.id)}`,
      );
    } catch (err) {
      return fail(`Could not update the card: ${(err as Error).message}`);
    }
  },
});
