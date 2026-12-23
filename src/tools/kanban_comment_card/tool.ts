import { z } from "zod";
import { defineTool, fail, ok } from "../types.ts";
import { commentOnCard, getCard } from "../../kanban/store.ts";
import { boardLink } from "../kanban_shared.ts";

export const schema = z.object({
  card_id: z.string().min(1).describe("Card id from kanban_get_board."),
  text: z
    .string()
    .min(1)
    .max(4000)
    .describe("The note to add: progress, a decision, what you tried, a blocker, or the result of the work."),
});

export const kanbanCommentCardTool = defineTool({
  name: "kanban_comment_card",
  description:
    "Add a comment to a card's activity log. Use it to record progress, decisions and results on the card itself, so the board carries the history instead of only the chat.",
  schema,
  async execute(args) {
    try {
      const card = await getCard(args.card_id);
      if (!card) return fail(`No card found with id “${args.card_id}”.`);
      const { events } = await commentOnCard(args.card_id, args.text, "agent");
      const total = events.filter((event) => event.kind === "commented").length;
      return ok(`Commented on “${card.title}” (${card.id}). The card now has ${total} comment(s).\nopen ${boardLink(card.boardId)}`);
    } catch (err) {
      return fail(`Could not comment on the card: ${(err as Error).message}`);
    }
  },
});
