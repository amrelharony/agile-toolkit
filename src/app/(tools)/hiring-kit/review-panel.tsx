"use client";

import { useRef, useState } from "react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { AiButton, AiSuggestions } from "@/components/ai";
import { Button } from "@/components/ui/button";
import type { AiSource } from "@/lib/ai/task-types";
import { useToolAi } from "@/lib/ai/use-tool-ai";
import {
  hiringReviewQuestionsTask,
  reviewQuestionsInput,
  reviewsFor,
  type QuestionReview,
} from "@/lib/ai/tasks/hiring-kit.lite";
import { QUESTION_FLAG_NAME } from "@/lib/hiring/flags";
import { plural, withQuestionChanged } from "@/lib/hiring/model";
import { HIRING_KIT_ACTIONS } from "@/lib/history/event-actions";
import { HIRING_CHECK_LIMITS_LINE, HIRING_REVIEW_AI_LINE } from "@/lib/site/hiring-disclosure";
import type { HiringPlan, HiringQuestion } from "@/lib/stores/workspace-types";
import type { HiringHandle } from "./hiring-handle";

/** Why Check the questions is off on a locked plan. */
export const LOCKED_REASON = "The questions are locked while the plan has scores.";

/** A review's issues in words: "Yes or no, Vague". */
const issuesText = (r: QuestionReview) => r.issues.map((i) => QUESTION_FLAG_NAME[i]).join(", ");

/**
 * Check the questions: Amr's review of every question in the plan (or,
 * without AI, the same question checks), listing only the ones with an
 * issue. A suggested rewrite replaces the question's words when used, with
 * Undo. Off on a locked plan, whose questions stay as they are. It always
 * says that the checks miss some: a question with no flag can be unfair.
 */
export function ReviewPanel({
  plan,
  locked,
  handle,
}: {
  plan: HiringPlan;
  locked: boolean;
  handle: HiringHandle;
}) {
  const announce = useAnnounce();
  const ai = useToolAi(hiringReviewQuestionsTask);
  const [result, setResult] = useState<{ reviews: QuestionReview[]; source: AiSource } | null>(
    null
  );
  const [problem, setProblem] = useState<string | null>(null);
  const askRef = useRef<HTMLDivElement>(null);
  /** The questions whose suggested rewrite was used, since the last check. */
  const usedRef = useRef(new Set<string>());
  // On a locked plan the lock line above already says why and what to do
  // (HIRING_LOCKED_TEXT, with Save a copy), so the reason here only points to it.
  const disabledReason = locked
    ? LOCKED_REASON
    : plan.questions.length === 0
      ? "Add a question first."
      : null;
  const numbers = new Map(plan.questions.map((q, i) => [q.id, i + 1]));
  const byId = new Map(plan.questions.map((q) => [q.id, q]));
  // Reviews of questions still in the plan, as it is now.
  const reviews = (result?.reviews ?? []).filter((r) => byId.has(r.id));
  const rewrites = locked ? [] : reviews.filter((r) => r.rewrite);
  const plain = reviews.filter((r) => locked || !r.rewrite);

  const applyRewrite = (r: QuestionReview) => {
    const before = byId.get(r.id);
    if (!before || !r.rewrite) return false;
    const old: HiringQuestion = before;
    let used: string | undefined;
    const out = handle.undoable({
      planId: plan.id,
      id: `hiring-rewrite-${r.id}-${Date.now()}`,
      label: `Reworded question ${numbers.get(r.id) ?? ""}`.trim(),
      change: (p) => {
        const next = withQuestionChanged(p, r.id, {
          text: r.rewrite!,
          kind: old.kind,
          lookFor: old.lookFor,
          followUps: old.followUps ?? [],
        });
        if (typeof next !== "string") used = next.questions.find((q) => q.id === old.id)?.text;
        return next;
      },
      // The words only: a look-for or a follow-up written since stays, and so do newer words.
      revert: (p) => ({
        ...p,
        questions: p.questions.map((q) =>
          q.id === old.id && q.text === used
            ? { ...q, text: old.text, ...(old.bankId ? { bankId: old.bankId } : {}) }
            : q
        ),
      }),
    });
    setProblem(out);
    if (out) return false;
    usedRef.current.add(r.id);
    handle.log(plan.id, HIRING_KIT_ACTIONS.PLAN_UPDATED, { planId: plan.id });
    return true;
  };

  /**
   * Dismiss on the rewrites turns them down, not the review: each question
   * keeps its issues in the flagged list. A question whose rewrite was used
   * has new words, so what was said about the old ones goes.
   */
  const dismissRewrites = () =>
    setResult((cur) =>
      cur
        ? {
            ...cur,
            reviews: cur.reviews
              .filter((r) => !usedRef.current.has(r.id))
              .map((r): QuestionReview => ({ id: r.id, issues: r.issues })),
          }
        : cur
    );

  return (
    <section aria-labelledby="hiring-check" className="space-y-3">
      <h3 id="hiring-check" className="font-display text-base text-text">
        Check the questions
      </h3>
      <div ref={askRef} className="space-y-2">
        <AiButton
          task={hiringReviewQuestionsTask}
          input={() => reviewQuestionsInput(plan)}
          label="Check the questions"
          fallbackLabel="Check the questions"
          disabledReason={disabledReason}
          onResult={(data, meta) => {
            const shown = reviewsFor(reviewQuestionsInput(plan), data);
            usedRef.current = new Set();
            setResult({ reviews: shown, source: meta.source });
            setProblem(null);
            handle.log(plan.id, HIRING_KIT_ACTIONS.QUESTIONS_REVIEWED, {
              source: meta.source === "ai" ? "ai" : "rules",
              flagged: shown.length,
            });
            announce(
              shown.length === 0
                ? "No question was flagged."
                : `${plural(shown.length, "question")} flagged.`
            );
          }}
        />
        {/* Said only while the button will send: not while it is off (a locked
            plan, no questions yet), and not without AI. */}
        {!disabledReason && (ai.available || ai.reason === "loading") && (
          <p className="text-xs text-sub">{HIRING_REVIEW_AI_LINE}</p>
        )}
        <p className="text-xs text-sub">{HIRING_CHECK_LIMITS_LINE}</p>
      </div>
      {result && (
        <div className="space-y-3">
          <p className="text-sm text-text">
            {reviews.length === 0
              ? "No question was flagged."
              : `${plural(reviews.length, "question")} flagged${
                  result.source === "ai" ? " by Amr" : " by the question checks"
                }.`}
          </p>
          {rewrites.length > 0 && (
            <AiSuggestions
              items={rewrites}
              source={result.source}
              title="Suggested rewrites"
              acceptLabel="Use"
              itemKey={(r) => r.id}
              render={(r) => ({
                title: r.rewrite ?? "",
                detail: `Instead of question ${numbers.get(r.id)}: “${byId.get(r.id)?.text ?? ""}” (${issuesText(r)})`,
              })}
              onAccept={(r) => applyRewrite(r)}
              onDismiss={dismissRewrites}
              returnFocus={() => askRef.current?.querySelector<HTMLElement>("button")}
            />
          )}
          {plain.length > 0 && (
            <ul className="space-y-1 text-sm" aria-label="Flagged questions">
              {plain.map((r) => (
                <li key={r.id} className="min-w-0 text-text">
                  <span className="font-semibold">Question {numbers.get(r.id)}:</span>{" "}
                  {issuesText(r)}
                </li>
              ))}
            </ul>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setResult(null);
              askRef.current?.querySelector<HTMLElement>("button")?.focus();
            }}
          >
            Close the review
          </Button>
        </div>
      )}
      {problem && (
        <p role="status" className="text-sm text-warning">
          {problem}
        </p>
      )}
    </section>
  );
}
