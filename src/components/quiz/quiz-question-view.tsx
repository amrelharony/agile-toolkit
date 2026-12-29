/**
 * A quiz question on screen: "Question 2 of 10", the prompt, and its options
 * lettered A to F in the order the players see them. Shared by practice and
 * the live quiz room (the host's screen, the big screen, a phone's reveal).
 *
 * Once the answer shows (`correct`), the right options carry a tick and the
 * words "Right answer"; an order question lists the right order instead.
 * `picked` marks the person's own answer ("Your answer"). Nothing here is a
 * control: answering is `QuizAnswerForm`'s.
 *
 * Text is plain text. Pure view: no hooks, no AI, no realtime code.
 */

import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";
import { optionLetter, type QuizShownQuestion } from "@/lib/quiz/game";
import { AnswerTrail, roomMarks } from "./answer-marks";
import { OptionLetter, OwnWords, RightWords } from "./option-letter";

export interface QuizPromptProps {
  question: QuizShownQuestion;
  /** Show "Question 2 of 10" above the prompt (default true). */
  showCount?: boolean;
  headingLevel?: 2 | 3;
  headingId?: string;
  /** For moving focus to the prompt (it takes focus with tabIndex -1). */
  headingRef?: Ref<HTMLHeadingElement>;
  /** "lg" on a shared screen. */
  size?: "md" | "lg";
  /** Draw how far the game has got above the count: a live room, where nobody's answers may show. */
  trail?: boolean;
  /** What the count and the prompt stand in, for a game whose questions are cards. */
  frame?: (prompt: ReactNode) => ReactNode;
}

/** The question's count line and its prompt as a heading. */
export function QuizPrompt({
  question,
  showCount = true,
  headingLevel = 2,
  headingId,
  headingRef,
  size = "md",
  trail = false,
  frame,
}: QuizPromptProps) {
  const Heading = headingLevel === 3 ? "h3" : "h2";
  const prompt = (
    <div className="min-w-0 space-y-1">
      {trail && (
        <div className="pb-1">
          <AnswerTrail marks={roomMarks(question)} size={size} />
        </div>
      )}
      {showCount && (
        <p className={cn("font-data text-sub", size === "lg" ? "text-base" : "text-xs")}>
          Question {question.n} of {question.of}
        </p>
      )}
      <Heading
        id={headingId}
        ref={headingRef}
        tabIndex={headingRef ? -1 : undefined}
        className={cn(
          "break-words font-semibold text-text outline-none",
          size === "lg" ? "text-2xl sm:text-3xl" : "text-lg"
        )}
      >
        {question.prompt}
      </Heading>
    </div>
  );
  return frame ? <>{frame(prompt)}</> : prompt;
}

export interface QuizQuestionViewProps extends QuizPromptProps {
  /** Display indexes of the right answer, once it shows; for an order question, the right order. */
  correct?: readonly number[] | null;
  /** Display indexes the person picked (for an order question, their order). */
  picked?: readonly number[] | null;
  className?: string;
}

function OptionRow({
  index,
  text,
  right,
  mine,
  size,
}: {
  index: number;
  text: string;
  right: boolean;
  mine: boolean;
  size: "md" | "lg";
}) {
  return (
    <li
      className={cn(
        "flex min-w-0 items-start gap-3 rounded-lg border bg-card px-3 py-2",
        right ? "border-success" : mine ? "border-accent" : "border-border"
      )}
    >
      <OptionLetter index={index} right={right} mine={mine} size={size} />
      <span className={cn("min-w-0 flex-1", size === "lg" ? "pt-1.5" : "pt-1")}>
        <span className={cn("block break-words text-text", size === "lg" ? "text-xl" : "text-sm")}>
          {text}
        </span>
        {(right || mine) && (
          <span
            className={cn(
              "mt-1 flex flex-wrap gap-x-3 gap-y-1",
              size === "lg" ? "text-base" : "text-xs"
            )}
          >
            {right && <RightWords>Right answer</RightWords>}
            {mine && <OwnWords />}
          </span>
        )}
      </span>
    </li>
  );
}

/** An order's options as "C. text" lines, in that order. */
function OrderLines({
  title,
  order,
  options,
  size,
}: {
  title: string;
  order: readonly number[];
  options: readonly string[];
  size: "md" | "lg";
}) {
  return (
    <div className="min-w-0 space-y-1">
      <p className={cn("font-medium text-text", size === "lg" ? "text-lg" : "text-sm")}>{title}</p>
      <ol className="list-decimal space-y-1 pl-6">
        {order.map((d) => (
          <li
            key={d}
            className={cn("break-words text-text", size === "lg" ? "text-xl" : "text-sm")}
          >
            {optionLetter(d)}. {options[d]}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function QuizQuestionView({
  question,
  correct = null,
  picked = null,
  className,
  size = "md",
  ...prompt
}: QuizQuestionViewProps) {
  const isOrder = question.kind === "order";
  const right = new Set(isOrder ? [] : (correct ?? []));
  const mine = new Set(isOrder ? [] : (picked ?? []));
  return (
    <div className={cn("min-w-0 space-y-3", className)}>
      <QuizPrompt question={question} size={size} {...prompt} />
      <ol className="space-y-2">
        {question.options.map((text, i) => (
          <OptionRow
            key={i}
            index={i}
            text={text}
            right={right.has(i)}
            mine={mine.has(i)}
            size={size}
          />
        ))}
      </ol>
      {isOrder && correct && correct.length > 0 && (
        <OrderLines
          title="The right order"
          order={correct}
          options={question.options}
          size={size}
        />
      )}
      {isOrder && picked && picked.length > 0 && (
        <OrderLines title="Your order" order={picked} options={question.options} size={size} />
      )}
    </div>
  );
}
