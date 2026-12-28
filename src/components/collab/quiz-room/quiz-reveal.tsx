/**
 * A live quiz question once its answer shows: each option lettered A to F
 * with a bar of how many picked it (for an order question, how many put it
 * in its right place), the right options marked with a tick and the words
 * "Right answer", how many answered and got it right, and the host's
 * explanation. A poll answered by fewer than QUIZ_POLL_MIN_ANSWERS shows
 * no picks, and says why.
 *
 * Plain bars, no chart library, widths from theme tokens. Pure view: no
 * hooks, no AI, no realtime code.
 */

import { CheckCircle2, CircleDot } from "lucide-react";
import { AmrBeside } from "@/components/shared/amr-still";
import { AMR_KEPT_PRIVATE } from "@/lib/mascot/pictures/kept-private";
import { cn } from "@/lib/utils";
import { answerSentence, optionLetter } from "@/lib/quiz/game";
import { QUIZ_POLL_MIN_ANSWERS } from "@/lib/quiz/limits";
import { QuizPrompt } from "@/components/quiz/quiz-question-view";
import type { QuizQuestionWire, QuizRevealWire } from "@/lib/realtime/quiz-room/protocol";

/** What a withheld poll says. */
export const QUIZ_POLL_WITHHELD = `Fewer than ${QUIZ_POLL_MIN_ANSWERS} answered, so the picks stay hidden.`;

/**
 * The right answer in words, by its letters on screen: "The answer was B,
 * Sprint Goal.", "The right answers were A and C.", "The right order is C,
 * A, B and D." Empty for a poll.
 */
export function revealAnswerSentence(q: QuizQuestionWire, correct: readonly number[]): string {
  // The wire's options are already in display order, so the order is the identity.
  return answerSentence({
    kind: q.kind,
    answer: [...correct],
    order: q.options.map((_, i) => i),
    options: q.options,
  });
}

/** "12 answered, 7 fully right." / "A poll: 4 answered." */
export function revealCountLine(q: QuizQuestionWire, r: QuizRevealWire): string {
  if (q.kind === "poll") {
    return r.counts
      ? `A poll: ${r.answered} answered.`
      : `A poll: ${r.answered} answered. ${QUIZ_POLL_WITHHELD}`;
  }
  return `${r.answered} answered, ${r.right} fully right.`;
}

export interface QuizRevealBarsProps {
  question: QuizQuestionWire;
  reveal: QuizRevealWire;
  /** The viewer's own pick (display indexes), marked "Your answer". */
  picked?: readonly number[] | null;
  /** "lg" on a shared screen. */
  size?: "md" | "lg";
  /** Show the prompt above the bars (default true). */
  showPrompt?: boolean;
  headingLevel?: 2 | 3;
  className?: string;
}

export function QuizRevealBars({
  question,
  reveal,
  picked = null,
  size = "md",
  showPrompt = true,
  headingLevel = 2,
  className,
}: QuizRevealBarsProps) {
  const lg = size === "lg";
  const isOrder = question.kind === "order";
  const counts = reveal.counts;
  const top = Math.max(1, ...(counts ?? [0]));
  const right = new Set(isOrder ? [] : reveal.correct);
  const mine = new Set(isOrder ? [] : (picked ?? []));
  const countLine = (
    <p className={cn("text-sub", lg ? "text-lg" : "text-sm")}>
      {question.kind === "poll"
        ? revealCountLine(question, reveal)
        : `${revealAnswerSentence(question, reveal.correct)} ${revealCountLine(question, reveal)}`}
    </p>
  );
  return (
    <div className={cn("min-w-0 space-y-3", className)}>
      {showPrompt && <QuizPrompt question={question} size={size} headingLevel={headingLevel} />}
      <ol className="space-y-2">
        {question.options.map((text, i) => {
          const n = counts?.[i] ?? null;
          const place = isOrder ? reveal.correct.indexOf(i) : -1;
          const isRight = right.has(i);
          return (
            <li
              key={i}
              className={cn(
                "min-w-0 space-y-1 rounded-lg border bg-card px-3 py-2",
                isRight ? "border-success" : mine.has(i) ? "border-accent" : "border-border"
              )}
            >
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                <span
                  className={cn(
                    "shrink-0 font-data font-semibold text-text",
                    lg ? "text-xl" : "text-sm"
                  )}
                >
                  {optionLetter(i)}.
                </span>
                <span
                  className={cn(
                    "min-w-0 flex-1 basis-32 break-words text-text",
                    lg ? "text-xl" : "text-sm"
                  )}
                >
                  {text}
                </span>
                {n !== null && (
                  <span className={cn("shrink-0 font-data text-text", lg ? "text-xl" : "text-sm")}>
                    {isOrder ? `${n} put it in place ${place + 1}` : n}
                  </span>
                )}
              </div>
              {(isRight || mine.has(i) || (isOrder && place >= 0)) && (
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  {isRight && (
                    <span className="inline-flex items-center gap-1 font-medium text-success">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Right answer
                    </span>
                  )}
                  {isOrder && place >= 0 && (
                    <span className="inline-flex items-center gap-1 font-medium text-success">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Right place: {place + 1}
                    </span>
                  )}
                  {mine.has(i) && (
                    <span className="inline-flex items-center gap-1 text-sub">
                      <CircleDot className="h-3.5 w-3.5" aria-hidden="true" />
                      Your answer
                    </span>
                  )}
                </div>
              )}
              {n !== null && (
                <span className="block h-2 rounded bg-card-hover" data-plot="" aria-hidden="true">
                  <span
                    className={cn(
                      "block h-2 rounded",
                      isRight || (isOrder && place >= 0) ? "bg-success/70" : "bg-accent/70"
                    )}
                    style={{ width: `${Math.round((n / top) * 100)}%` }}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {question.kind === "poll" && !counts ? (
        <AmrBeside picture={AMR_KEPT_PRIVATE}>{countLine}</AmrBeside>
      ) : (
        countLine
      )}
      {isOrder && picked && picked.length > 0 && (
        <p className={cn("break-words text-sub", lg ? "text-lg" : "text-sm")}>
          Your order: {picked.map(optionLetter).join(", ")}.
        </p>
      )}
      {reveal.explain && (
        <p className={cn("break-words text-text", lg ? "text-lg" : "text-sm")}>{reveal.explain}</p>
      )}
    </div>
  );
}
