import { z } from "zod";
import { defineTool, fail, ok } from "../types.ts";
import { createBoard } from "../../kanban/store.ts";
import { KANBAN_TEMPLATES } from "../../kanban/types.ts";
import { boardLink, columnChoices } from "../kanban_shared.ts";

const columnSchema = z.object({
  name: z.string().min(1).max(40).describe("Column name, for example “In progress”."),
  kind: z
    .enum(["backlog", "todo", "doing", "review", "done"])
    .optional()
    .describe("Semantic role. “doing” counts as in progress, “done” completes a card."),
  wip_limit: z.number().int().min(1).max(99).nullish().describe("Work-in-progress limit, or null for none."),
});

export const schema = z.object({
  name: z.string().min(1).max(80).describe("Board name."),
  description: z.string().max(400).optional().describe("One line about what this board tracks."),
  template: z
    .enum(["software", "content", "research", "blank"])
    .optional()
    .describe("Starter column set. Ignored when columns are given."),
  columns: z
    .array(columnSchema)
    .min(1)
    .max(12)
    .optional()
    .describe("Explicit columns, left to right. Omit to use the template."),
  enforce_wip: z
    .boolean()
    .optional()
    .describe("Reject moves that would exceed a column's WIP limit instead of only flagging them."),
});

export const kanbanCreateBoardTool = defineTool({
  name: "kanban_create_board",
  description:
    "Create a kanban board with columns. Templates: software, content, research, blank. Use one board per project or workstream, then put the work on it with kanban_create_card.",
  schema,
  async execute(args) {
    try {
      const view = await createBoard({
        name: args.name,
        description: args.description,
        template: args.template,
        wipEnforced: args.enforce_wip === true,
        columns: args.columns?.map((column) => ({
          name: column.name,
          kind: column.kind,
          wipLimit: column.wip_limit ?? null,
        })),
      });
      const template = KANBAN_TEMPLATES.find((entry) => entry.id === view.board.template);
      return ok(
        `Created board “${view.board.name}” (${view.board.id}).\n` +
          `columns: ${columnChoices(view)}\n` +
          `template: ${template ? template.name : view.board.template} · WIP enforcement: ${
            view.board.wipEnforced ? "on" : "off"
          }\n` +
          `open ${boardLink(view.board.id)}\n` +
          "Add cards with kanban_create_card.",
      );
    } catch (err) {
      return fail(`Could not create the board: ${(err as Error).message}`);
    }
  },
});
