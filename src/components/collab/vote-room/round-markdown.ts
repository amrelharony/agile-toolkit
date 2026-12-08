/**
 * A revealed round as Markdown, by its kind (a grid round's tables as its
 * grid shows them): the participant's Download on `/join`
 * (`vote-join-room.tsx`). Kept out of `round-views.tsx`, which every
 * page that hosts a vote room loads, so Quick Vote's grid reading
 * (`lib/quick-vote/grid.ts`) and picture lines come down only with the
 * join page.
 */

import { voteRoundMarkdown } from "@/lib/realtime/vote-room/aggregate";
import { allocationRoundMarkdown } from "@/lib/realtime/vote-room/allocation";
import { choiceRoundMarkdown } from "@/lib/realtime/vote-room/choice";
import { numberRoundMarkdown } from "@/lib/realtime/vote-room/number";
import { pairRoundMarkdown } from "@/lib/realtime/vote-room/pair";
import { pairLayoutOf } from "@/lib/realtime/vote-room/pair-layout";
import { rankRoundMarkdown } from "@/lib/realtime/vote-room/rank";
import {
  isAllocationResult,
  isChoiceResult,
  isNumberResult,
  isPairResult,
  isRankResult,
  type RoundResult,
} from "@/lib/realtime/vote-room/kinds";
import { pinnedOnLine } from "@/lib/quick-vote/backdrop-ids";
import { pairGridMarkdown } from "@/lib/quick-vote/grid";

/** The round as Markdown, by its kind (a grid round's tables as its grid shows them). */
export function roundMarkdown(r: RoundResult): string {
  if (isAllocationResult(r)) return allocationRoundMarkdown(r);
  if (isPairResult(r)) {
    const layout = pairLayoutOf({ id: r.sheetId });
    if (layout.kind === "grid") return pairGridMarkdown(r, "grid");
    if (layout.kind === "picture") {
      const picture = pinnedOnLine(layout.backdrop);
      return pairGridMarkdown(r, "picture", picture ? { picture } : {});
    }
    return pairRoundMarkdown(r);
  }
  if (isChoiceResult(r)) return choiceRoundMarkdown(r);
  if (isRankResult(r)) return rankRoundMarkdown(r);
  if (isNumberResult(r)) return numberRoundMarkdown(r);
  return voteRoundMarkdown(r);
}
