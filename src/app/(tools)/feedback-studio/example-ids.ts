import { FEEDBACK_LIMITS } from "@/lib/feedback-studio/state";
import { exampleId } from "@/lib/utils/example-id";

/**
 * What the page needs of Feedback Studio's example without loading it: the
 * example's ids, and the line said when it doesn't fit. The example itself
 * (./example) loads on Load example's click, so no visit downloads it
 * otherwise; it re-exports these.
 */

export const EXAMPLE_ASK_UPWARD = exampleId("fbask-alex");
export const EXAMPLE_ASK_COLLEAGUE = exampleId("fbask-priya");
export const EXAMPLE_ROUND_TEAM = exampleId("asmt-alex-team");
export const EXAMPLE_ROUND_OWN = exampleId("asmt-alex-own");

/**
 * Said when the example's notes or rounds were left out because they would
 * pass what the tool keeps (someone's own rows are never pushed out to make
 * room): "added" when loading it, "brought back" for Clear example's Undo.
 */
export function exampleLeftOutLine(
  left: { notes: boolean; asks: boolean },
  verb: "added" | "brought back"
): string | null {
  if (!left.notes && !left.asks) return null;
  const what = !left.asks
    ? "The example notes weren't"
    : !left.notes
      ? "The example rounds weren't"
      : "The example wasn't";
  const keeps = [
    left.notes ? `${FEEDBACK_LIMITS.notes} notes` : "",
    left.asks ? `${FEEDBACK_LIMITS.asks} rounds` : "",
  ]
    .filter(Boolean)
    .join(" and ");
  return `${what} ${verb}: this keeps ${keeps} at most. Remove some of yours to make room.`;
}
