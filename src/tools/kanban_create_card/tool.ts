import { z } from "zod";
import { defineTool, fail, ok } from "../types.ts";
import { createCard } from "../../kanban/store.ts";
import { boardLink, columnChoices, lookupBoard, resolveColumn } from "../kanban_shared.ts";

export const schema = z.object({
  board: z.string().min(1).describe("Board id or board name."),
  column: z
    .string()
    .optional()
    .describe("Column name, id or kind (“todo”, “doing”, “done”). Defaults to the first column."),
  title: z.string().min(1).max(200).describe("Short imperative title, for example “Add the pricing page”."),
  description: z
    .string()
    .max(20000)
    .optional()
    .describe("Details: what to do, the acceptance criteria, file paths, links. Markdown is fine."),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional().describe("Priority. Defaults to medium."),
  labels: z.array(z.string().max(24)).max(8).optional().describe("Short labels such as “web”, “copy”, “bug”."),
  assignee: z.string().max(60).optional().describe("Who owns the card: “agent”, a sub-agent name or the user's name."),
  due: z.string().optional().describe("Due date as YYYY-MM-DD (a calendar day)."),
  checklist: z.array(z.string()).max(40).optional().describe("Checklist items, each a short step."),
  estimate: z.number().min(0).max(100).optional().describe("Effort estimate in points or hours, per your board convention."),
  blocked: z.boolean().optional().describe("Mark the card blocked now."),
  blocked_reason: z.string().max(500).optional().describe("What it is waiting on, when blocked."),
});

export const kanbanCreateCardTool = defineTool({
  name: "kanban_create_card",
  description:
    "Add a card to a kanban board. Cards are the unit of work on the board: title, description, priority, labels, assignee, due date, checklist and estimate. The card is linked to this chat so the user can jump back to it.",
  schema,
  async execute(args, ctx) {
    try {
      const found = await lookupBoard(args.board);
      if (!found.view || !found.board) return fail(found.error ?? "Board not found.");
      const column = resolveColumn(found.view, args.column) ?? found.view.columns[0];
      if (!column) return fail("This board has no columns.");
      const { card } = await createCard({
        boardId: found.board.id,
        columnId: column.id,
        title: args.title,
        description: args.description,
        priority: args.priority,
        labels: args.labels,
        checklist: args.checklist,
        assignee: args.assignee,
        dueAt: args.due ?? null,
        blocked: args.blocked === true,
        blockedReason: args.blocked_reason,
        estimate: args.estimate,
        sessionId: ctx.sessionId ?? null,
        actor: "agent",
      });
      return ok(
        `Created card ${card.id} “${card.title}” in ${column.name} on “${found.board.name}”.\n` +
          `priority=${card.priority}${card.labels.length ? ` labels=${card.labels.join(", ")}` : ""}${
            card.assignee ? ` assignee=${card.assignee}` : ""
          }${card.dueAt ? ` due=${new Date(card.dueAt).toISOString().slice(0, 10)}` : ""}\n` +
          `open ${boardLink(found.board.id)}\n` +
          `Columns: ${columnChoices(found.view)}`,
      );
    } catch (err) {
      return fail(`Could not create the card: ${(err as Error).message}`);
    }
  },
});
