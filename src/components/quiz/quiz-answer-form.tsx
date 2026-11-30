"use client";

/**
 * Answering a quiz question, in practice or on a phone in a live quiz. An
 * adapter over the vote kit's answer forms, so a quiz answers the way a
 * Quick Vote round does:
 *  - single, true or false and a poll: one radio button per option;
 *  - multi: checkboxes, up to `pickMax` (all but one by default);
 *  - order: tap the options in their order, then move one up or down.
 * Options carry their letters ("A. …") so a phone matches the big screen.
 * The button reads "Lock in"; nothing is picked to start with, and the
 * draft lives only in the form until it is sent. A refused send is said in
 * a quiz's words (one answer to a question, never a round's).
 *
 * `onSubmit` gets the pick as display indexes (for an order question, in
 * the player's order). Callers key the form by question id.
 */

import { ChoiceAnswerForm } from "@/components/collab/vote-room/choice-answer-form";
import { RankAnswerForm } from "@/components/collab/vote-room/rank-answer-form";
import { submitError } from "@/components/collab/vote-room/vote-answer-form";
import type { ChoiceDraft, ChoiceSheet } from "@/lib/realtime/vote-room/choice";
import type { RankDraft, RankSheet } from "@/lib/realtime/vote-room/rank";
import type { VoteSubmitResult } from "@/lib/realtime/vote-room/use-vote-room";
import { optionLetter, type QuizShownQuestion } from "@/lib/quiz/game";

/** The answer button's label. */
export const QUIZ_SUBMIT_LABEL = "Lock in";

/** Said when an answer is sent after its question closed (a live quiz's "closed" or "late"). */
export const QUIZ_SEND_CLOSED = "Time's up: this question has closed.";

/** A refused send in a quiz's words; anything else as the vote kit says it. */
export function quizSubmitError(result: VoteSubmitResult): string | null {
  switch (result) {
    case "closed":
      return QUIZ_SEND_CLOSED;
    case "already-answered":
      return "You've already answered this question.";
    case "failed":
      return "Couldn't send your answer. Try again.";
    default:
      return submitError(result);
  }
}

export interface QuizAnswerFormProps {
  question: QuizShownQuestion;
  /** The pick in display indexes. */
  onSubmit: (pick: number[]) => Promise<VoteSubmitResult>;
  /** Why answering is off right now ("Time's up"): shown, and the button is disabled. */
  disabledReason?: string | null;
}

const optionId = (i: number) => `o${i}`;

const lettered = (q: QuizShownQuestion) =>
  q.options.map((text, i) => ({ id: optionId(i), text: `${optionLetter(i)}. ${text}` }));

/** The choice sheet a single, multi, true-or-false or poll question answers on. */
export function quizChoiceSheet(q: QuizShownQuestion): ChoiceSheet {
  const n = q.options.length;
  const multi = q.kind === "multi";
  return {
    id: q.id,
    title: q.prompt,
    mode: multi ? "multi" : "single",
    limit: multi ? Math.max(1, Math.min(q.pickMax ?? n - 1, n)) : 1,
    options: lettered(q),
  };
}

/** The rank sheet an order question answers on. */
export function quizRankSheet(q: QuizShownQuestion): RankSheet {
  return { id: q.id, title: q.prompt, options: lettered(q) };
}

/** A choice form's draft as display indexes, lowest first. */
export function pickFromChoice(draft: ChoiceDraft, options: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < options; i++) if ((draft[optionId(i)] ?? 0) > 0) out.push(i);
  return out;
}

/** A rank form's draft as display indexes, first place first. */
export function pickFromRank(draft: RankDraft, options: number): number[] {
  return Array.from({ length: options }, (_, i) => i)
    .filter((i) => typeof draft[optionId(i)] === "number")
    .sort((a, b) => (draft[optionId(a)] as number) - (draft[optionId(b)] as number));
}

export function QuizAnswerForm({ question, onSubmit, disabledReason = null }: QuizAnswerFormProps) {
  const n = question.options.length;
  if (question.kind === "order") {
    return (
      <div role="group" aria-label={question.prompt} className="min-w-0">
        <RankAnswerForm
          sheet={quizRankSheet(question)}
          onSubmit={(draft) => onSubmit(pickFromRank(draft, n))}
          disabledReason={disabledReason}
          submitLabel={QUIZ_SUBMIT_LABEL}
          errorText={quizSubmitError}
        />
      </div>
    );
  }
  return (
    <div className="min-w-0">
      <ChoiceAnswerForm
        sheet={quizChoiceSheet(question)}
        onSubmit={(draft) => onSubmit(pickFromChoice(draft, n))}
        disabledReason={disabledReason}
        submitLabel={QUIZ_SUBMIT_LABEL}
        errorText={quizSubmitError}
      />
    </div>
  );
}
