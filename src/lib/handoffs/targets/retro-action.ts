/**
 * Hand-off target: a retro action.
 *
 * An action item on the current retro board (./retro-board.ts), owned by the
 * source's owner, so it shows in Retro Actions and is carried into the next
 * retro like one typed there (a maturity roadmap step, say).
 */

import type { HandoffRoute } from "../types";
import { sentActionState, targetDoneIn } from "@/lib/retro/actions";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { addRetroCard, findRetroCard, removeRetroCard } from "./retro-board";

/** Read from the card the send made, or the copy a later retro carried it over as. */
function state(id: string) {
  const ws = useWorkspaceStore.getState();
  return sentActionState(ws.retroBoards, id, targetDoneIn(ws));
}

export const retroActionRoute: HandoffRoute = {
  id: "retro-action",
  label: "Retro action",
  doneLabel: "Added as a retro action",
  targetToolId: "retro-actions",
  targetHref: () => "/retro-actions",
  send: (src) => addRetroCard(src, true),
  remove: removeRetroCard,
  snapshot: findRetroCard,
  exists: (id) => state(id) !== "gone",
  isDone: (id) => state(id) === "done",
};
