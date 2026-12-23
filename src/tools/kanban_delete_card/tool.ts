import { z } from "zod";
import { defineTool, fail, ok } from "../types.ts";
import { deleteCard, getCard } from "../../kanban/store.ts";
import { boardLink } from "../kanban_shared.ts";

export const schema = z.object({
  card_id: z.string().min(1).describe("Card id from kanban_get_board."),
});

export const kanbanDeleteCardTool = defineTool({
  name: "kanban_delete_card",
  description:
    "Delete a card and its activity log permanently. Prefer archiving a finished card (kanban_update_card with archive: true) when the history still matters; delete only for duplicates and mistakes.",
  schema,
  async execute(args) {
    try {
      const card = await getCard(args.card_id);
      if (!card) return fail(`No card found with id “${args.card_id}”.`);
      const result = await deleteCard(args.card_id);
      if (!result) return fail(`Could not delete card “${args.card_id}”.`);
      return ok(
        `Deleted card ${card.id} “${card.title}”. The board now has ${result.view.stats.total} card(s).\nopen ${boardLink(result.boardId)}`,
      );
    } catch (err) {
      return fail(`Could not delete the card: ${(err as Error).message}`);
    }
  },
});
