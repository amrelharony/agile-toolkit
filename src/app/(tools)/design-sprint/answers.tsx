"use client";

import { ChoicePicture } from "@/components/ink/choice-picture";
import { Button } from "@/components/ui/button";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { ANSWER_ART, OUTPUT_ART } from "@/lib/ink/drawings/options/design-sprint";
import type { DesignSprintOutput } from "@/lib/stores/workspace-types";
import { SlotLayout } from "./output-slot";
import { ANSWER_LABEL, isAnswer, type QuestionAnswer } from "./outputs";
import { OutputPicture } from "./sprint-art";

/**
 * Test day's answers to the sprint questions the team wrote on Map day:
 * yes, no or unclear, and "Not answered" until someone chooses. The answer
 * is stored on the question itself, so the Map day shows it too: a customer who
 * nods, shakes their head or shrugs, and an empty chair until then.
 */

type AnswerChoice = QuestionAnswer | "none";

const OPTIONS: { value: AnswerChoice; label: string }[] = [
  { value: "none", label: "Not answered" },
  { value: "yes", label: ANSWER_LABEL.yes },
  { value: "no", label: ANSWER_LABEL.no },
  { value: "unclear", label: ANSWER_LABEL.unclear },
];

export function QuestionAnswers({
  questions,
  onAnswer,
  onOpenMap,
}: {
  questions: readonly DesignSprintOutput[];
  onAnswer: (question: DesignSprintOutput, answer: QuestionAnswer | null) => void;
  onOpenMap: () => void;
}) {
  const answered = questions.filter((q) => isAnswer(q.answer)).length;
  return (
    <SlotLayout
      name="Answers to the sprint questions"
      picture={
        <OutputPicture drawing={OUTPUT_ART["sprint-question"]} made={questions.length > 0} />
      }
      heading={
        <>
          Sprint questions{" "}
          {questions.length > 0 && (
            <span className="font-data text-xs font-normal text-sub">
              ({answered} of {questions.length} answered)
            </span>
          )}
        </>
      }
    >
      {questions.length === 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-sub">
          <p>No sprint questions on Map day, so there is nothing to answer.</p>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto md-fine:h-auto p-0"
            onClick={onOpenMap}
          >
            Open Map day
          </Button>
        </div>
      ) : (
        <>
          <p className="text-sm text-sub">Did the interviews answer the questions from Map day?</p>
          <ul className="space-y-2 @container">
            {questions.map((q) => (
              <li
                key={q.id}
                className="flex flex-col gap-2 rounded border border-border bg-bg p-2 @[32rem]:flex-row @[32rem]:items-center @[32rem]:justify-between"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <ChoicePicture
                    drawing={ANSWER_ART[isAnswer(q.answer) ? q.answer : "none"]}
                    className="h-10 w-10"
                  />
                  <span className="min-w-0 break-words text-sm text-text">{q.text}</span>
                </span>
                <ToggleGroup<AnswerChoice>
                  label={`Answer: ${q.text}`}
                  size="sm"
                  className="shrink-0"
                  options={OPTIONS}
                  value={isAnswer(q.answer) ? q.answer : "none"}
                  onValueChange={(v) => onAnswer(q, v === "none" ? null : v)}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </SlotLayout>
  );
}
