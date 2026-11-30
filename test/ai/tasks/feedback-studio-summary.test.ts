// @vitest-environment node
/**
 * Feedback Studio's summary on its own statement sets (the engine's summary
 * task under feedback-studio.summary): the answer without AI is valid for
 * each of the five checks, with one statement withheld and with half of a
 * dimension's statements withheld, and the input built for a round never
 * holds its name, subject, note or who it was paired with.
 */

import { describe, expect, it } from "vitest";
import { loadInstrument } from "@/lib/assessments/catalog";
import { scoreRound } from "@/lib/assessments/score";
import { assessmentSummaryInputFor } from "@/lib/assessments/summary";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { feedbackStudioSummaryTask } from "@/lib/ai/tasks/feedback-studio";
import { FEEDBACK_ROLES, FEEDBACK_ROLE_INSTRUMENT } from "@/lib/feedback-studio/state";

/** Counts for every statement but `skip`, six people spread across the scale. */
function countsFor(inst: AssessmentInstrument, skip: readonly string[] = []) {
  return Object.fromEntries(
    inst.items
      .filter((i) => !skip.includes(i.id))
      .map((item, k) => [item.id, k % 2 === 0 ? [0, 1, 2, 2, 1] : [1, 2, 2, 1, 0]])
  );
}

describe("feedback-studio.summary on the five statement sets", () => {
  it.each(FEEDBACK_ROLES.map((r) => [r, FEEDBACK_ROLE_INSTRUMENT[r]] as const))(
    "answers without AI for %s, whole and with statements withheld",
    async (_role, id) => {
      const inst = (await loadInstrument(id))!;
      const firstDim = inst.dimensions[0].id;
      const dimItems = inst.items.filter((i) => i.dimension === firstDim).map((i) => i.id);
      const variants = [
        countsFor(inst),
        countsFor(inst, [inst.items[inst.items.length - 1].id]),
        countsFor(inst, dimItems.slice(0, Math.ceil(dimItems.length / 2))),
      ];
      for (const counts of variants) {
        const round = {
          instrumentId: inst.id,
          version: inst.version,
          responses: 6,
          minN: 5,
          counts,
          name: "Upward feedback (Scrum Master)",
          note: "Alex asked for this",
          subject: "Alex",
          pairId: "fbask_secret",
        };
        const input = assessmentSummaryInputFor(inst, scoreRound(inst, round), {
          audience: "team",
        });
        const sent = JSON.stringify(input);
        for (const leak of ["Alex", "Upward feedback", "fbask_secret"])
          expect(sent).not.toContain(leak);
        const parsed = feedbackStudioSummaryTask.input.safeParse(input);
        expect(parsed.success, id).toBe(true);
        const out = feedbackStudioSummaryTask.fallback(
          feedbackStudioSummaryTask.input.parse(input)
        );
        expect(feedbackStudioSummaryTask.output.safeParse(out).success, id).toBe(true);
      }
    }
  );
});
