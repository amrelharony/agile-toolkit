"use client";

/**
 * One question in My quizzes: its number, words, kind and status chip
 * ("Ready", "Check this", "Has [brackets] to fill" or "Too close to the
 * Guide's wording"), and its own buttons, each named with the question.
 * "Check" opens the question with its marked answer (an order question's
 * options in their right order), offering "Mark as checked", which is
 * refused, with the reason shown, while brackets are left or it repeats
 * the Guide's wording.
 */

import { forwardRef } from "react";
import { ArrowDown, ArrowUp, Check, PencilLine, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { QuizItem } from "@/lib/stores/workspace-types";
import { questionHasPlaceholder } from "@/lib/quiz/bank";
import { optionLetter } from "@/lib/quiz/game";
import { QUIZ_KIND_LABEL, rightOrder } from "@/lib/quiz-tool/form";
import { cn } from "@/lib/utils";

/** Where the closeness check stands: the Guide's runs loaded, still loading, or failed. */
export type GuideCheck =
  | { state: "ready"; close: (q: QuizItem) => boolean }
  | { state: "loading" }
  | { state: "failed"; retry: () => void };

export interface QuestionStatus {
  chip: "Ready" | "Check this" | "Has [brackets] to fill" | "Too close to the Guide's wording";
  /** Why "Mark as checked" can't be pressed yet, or null. */
  blocked: string | null;
  /** A question that isn't a draft (one the person typed) and repeats the Guide: a soft note only. */
  softNote: boolean;
}

/** The note under a typed question that repeats the Guide's wording. */
export const SOFT_GUIDE_NOTE = "This repeats the Guide's wording. That's fine for your own use.";
/** Why a drafted question that repeats the Guide can't be checked. */
export const TOO_CLOSE_REASON =
  "Reword it first: it shares eight or more words in a row with the Scrum Guide.";
/** Why a question with brackets can't be checked. */
export const BRACKETS_REASON = "Fill in [the brackets] first: edit the question.";
/** While the Guide's text loads. */
export const CHECKING_REASON = "Checking the wording against the Scrum Guide…";
/** When the Guide's text didn't load. */
export const CHECK_FAILED_REASON = "Couldn't check the wording against the Scrum Guide.";

/** A question's chip and whether it can be marked as checked. */
export function questionStatus(q: QuizItem, guide: GuideCheck): QuestionStatus {
  const brackets = questionHasPlaceholder(q);
  const drafted = q.checked === false;
  const close = guide.state === "ready" && guide.close(q);
  let blocked: string | null = null;
  if (drafted) {
    if (brackets) blocked = BRACKETS_REASON;
    else if (guide.state === "loading") blocked = CHECKING_REASON;
    else if (guide.state === "failed") blocked = CHECK_FAILED_REASON;
    else if (close) blocked = TOO_CLOSE_REASON;
  }
  const chip: QuestionStatus["chip"] = brackets
    ? "Has [brackets] to fill"
    : drafted && close
      ? "Too close to the Guide's wording"
      : drafted
        ? "Check this"
        : "Ready";
  return { chip, blocked, softNote: !drafted && close };
}

const CHIP_CLASS: Record<QuestionStatus["chip"], string> = {
  Ready: "border-success/40 bg-success/10",
  "Check this": "border-warning/50 bg-warning/10",
  "Has [brackets] to fill": "border-warning/50 bg-warning/10",
  "Too close to the Guide's wording": "border-danger/50 bg-danger/10",
};

const shortText = (s: string, max = 50) =>
  s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;

export interface QuestionRowProps {
  q: QuizItem;
  n: number;
  of: number;
  status: QuestionStatus;
  guide: GuideCheck;
  checking: boolean;
  onCheckOpen: () => void;
  onCheckClose: () => void;
  onMarkChecked: () => void;
  onEdit: () => void;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
}

export const QuestionRow = forwardRef<HTMLParagraphElement, QuestionRowProps>(function QuestionRow(
  {
    q,
    n,
    of,
    status,
    guide,
    checking,
    onCheckOpen,
    onCheckClose,
    onMarkChecked,
    onEdit,
    onMove,
    onDelete,
  },
  promptRef
) {
  const name = shortText(q.prompt);
  const reasonId = `quiz-q-${q.id}-reason`;
  return (
    <li className="min-w-0 space-y-2 rounded-lg border border-border bg-card p-3">
      <div className="flex min-w-0 flex-wrap items-start gap-2">
        <span className="shrink-0 font-data text-sm text-sub">{n}.</span>
        <div className="min-w-0 flex-1 basis-48 space-y-1">
          <p
            ref={promptRef}
            tabIndex={-1}
            className="break-words text-sm font-medium text-text outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {q.prompt}
          </p>
          <p className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-sub">
            <span>{QUIZ_KIND_LABEL[q.kind]}</span>
            {q.tags && q.tags.length > 0 && <span>· {q.tags.join(", ")}</span>}
            <span
              className={cn(
                "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium text-text",
                CHIP_CLASS[status.chip]
              )}
            >
              {status.chip}
            </span>
          </p>
          {status.softNote && <p className="text-xs text-sub">{SOFT_GUIDE_NOTE}</p>}
        </div>
      </div>

      {checking && (
        <div className="min-w-0 space-y-2 rounded-md border border-border bg-surface p-3">
          <p className="text-sm text-text">Check the answer before this question can play.</p>
          {q.kind === "order" ? (
            // The answer's order, which isn't always the order the options are stored in.
            <>
              <p id={`quiz-q-${q.id}-order`} className="text-xs text-sub">
                The right order, first to last:
              </p>
              <ol aria-labelledby={`quiz-q-${q.id}-order`} className="min-w-0 space-y-1">
                {rightOrder(q).map((o, i) => (
                  <li
                    key={i}
                    className="flex min-w-0 flex-wrap items-baseline gap-x-2 break-words rounded px-2 py-1 text-sm text-text"
                  >
                    <span>
                      {i + 1}. {o}
                    </span>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <ul className="min-w-0 space-y-1">
              {q.options.map((o, i) => {
                const right = q.kind !== "poll" && q.answer.includes(i);
                return (
                  <li
                    key={i}
                    className={cn(
                      "flex min-w-0 flex-wrap items-baseline gap-x-2 break-words rounded px-2 py-1 text-sm text-text",
                      right && "border border-success/40 bg-success/10 font-medium"
                    )}
                  >
                    <span>
                      {optionLetter(i)}. {o}
                    </span>
                    {right && <span className="text-xs">Right answer</span>}
                  </li>
                );
              })}
            </ul>
          )}
          {q.explain && <p className="break-words text-sm text-sub">{q.explain}</p>}
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="toolkit"
              size="sm"
              className={cn("gap-1.5", status.blocked && "opacity-60")}
              aria-disabled={status.blocked ? true : undefined}
              aria-describedby={status.blocked ? reasonId : undefined}
              onClick={() => {
                if (!status.blocked) onMarkChecked();
              }}
            >
              <Check aria-hidden="true" />
              Mark as checked
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={onCheckClose}>
              Close
            </Button>
          </div>
          {status.blocked && (
            <p id={reasonId} className="flex flex-wrap items-center gap-2 text-xs text-sub">
              {status.blocked}
              {guide.state === "failed" && (
                <Button type="button" variant="outline" size="sm" onClick={guide.retry}>
                  Try again
                </Button>
              )}
            </p>
          )}
        </div>
      )}

      <div className="flex min-w-0 flex-wrap items-center gap-1">
        {q.checked === false && !checking && (
          <Button
            type="button"
            variant="toolkit"
            size="sm"
            className="gap-1.5"
            aria-label={`Check: ${name}`}
            onClick={onCheckOpen}
          >
            <Check aria-hidden="true" />
            Check
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-1.5"
          aria-label={`Edit: ${name}`}
          onClick={onEdit}
        >
          <PencilLine aria-hidden="true" />
          Edit
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-1.5"
          aria-label={`Move up: ${name}`}
          disabled={n === 1}
          onClick={() => onMove(-1)}
        >
          <ArrowUp aria-hidden="true" />
          Move up
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-1.5"
          aria-label={`Move down: ${name}`}
          disabled={n === of}
          onClick={() => onMove(1)}
        >
          <ArrowDown aria-hidden="true" />
          Move down
        </Button>
        <Button
          type="button"
          variant="danger-ghost"
          size="sm"
          className="gap-1.5"
          aria-label={`Delete: ${name}`}
          onClick={onDelete}
        >
          <Trash2 aria-hidden="true" />
          Delete
        </Button>
      </div>
    </li>
  );
});
