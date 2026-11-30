/**
 * One person's answers (the vote kit's `AnswerDraft`: statement id → the
 * point value picked, or null when skipped) as the engine's sheet of point
 * indexes, ready for `addSheet`. A value the scale doesn't hold reads as
 * skipped. Pure, shared by the pass-the-phone round and the self check.
 */

import type { AnswerDraft } from "@/lib/realtime/vote-room/protocol";
import type { AssessmentInstrument } from "@/lib/assessments/types";

export function sheetFromAnswers(
  inst: Pick<AssessmentInstrument, "items" | "scale">,
  answers: AnswerDraft
): Record<string, number | null> {
  const index = new Map(inst.scale.points.map((p, i) => [p.value, i]));
  return Object.fromEntries(
    inst.items.map((item) => {
      const v = answers[item.id];
      return [item.id, typeof v === "number" ? (index.get(v) ?? null) : null];
    })
  );
}
