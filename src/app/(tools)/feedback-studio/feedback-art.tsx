import { Meter } from "@/components/ink/meter";
import { Tally } from "@/components/ink/tally";
import type { FeedbackKind, FeedbackModel } from "@/lib/feedback-studio/models";
import type { FeedbackAbout } from "@/lib/feedback-studio/state";
import {
  ALL_ROUND,
  CHANGE,
  COIN,
  KEEP,
  SBI,
  UPWARD,
  WRAP,
} from "@/lib/ink/drawings/options/feedback-studio";
import type { InkDrawing } from "@/lib/ink/types";

export const MODEL_ART: Record<FeedbackModel, InkDrawing> = { sbi: SBI, coin: COIN, wrap: WRAP };
export const KIND_ART: Record<FeedbackKind, InkDrawing> = { keep: KEEP, change: CHANGE };
export const ABOUT_ART: Record<FeedbackAbout, InkDrawing> = { me: UPWARD, colleague: ALL_ROUND };

/** As many slips as are still counted at a glance. */
const SLIPS_MAX = 12;

/**
 * The answers that came in, against the people asked: totals only, no slip is
 * anybody's. More answers than people stand in their own colour.
 */
export function AnswersMark({ answers, asked }: { answers: number; asked: number }) {
  const over = Math.max(0, answers - asked);
  if (Math.max(answers, asked) > SLIPS_MAX) {
    return (
      <span className="block w-32 max-w-full">
        <Meter value={answers} max={asked} small />
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-0.5" data-answers={`${answers}/${asked}`}>
      <Tally shape="slip" count={Math.min(answers, asked)} of={asked} />
      {over > 0 && <Tally shape="slip" count={over} tone="warning" />}
    </span>
  );
}
