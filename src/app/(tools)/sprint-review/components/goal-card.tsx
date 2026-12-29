"use client";

import { useId } from "react";
import Link from "@/components/motion/transition-link";
import { ArrowRight } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { AmrStill } from "@/components/shared/amr-still";
import { FLAG_ASKED, GOAL_FLAGS } from "@/lib/ink/drawings/options/signs";
import { AMR_NO_GOAL } from "@/lib/mascot/pictures/no-goal";
import { GOAL_OUTCOME_LABEL } from "@/lib/sprints/goal-doc";
import type { ReviewFacts } from "@/lib/sprints/review-doc";
import { sprintHref } from "@/lib/sprints/use-selected-sprint";
import type { Sprint, SprintGoalOutcome } from "@/lib/stores/workspace-types";

/** As in Sprint Goal, where the answer is given. */
const STAMP: Record<SprintGoalOutcome["met"], string> = {
  met: "ink-stamp text-success",
  partly: "ink-stamp text-warning",
  "not-met": "ink-stamp text-danger",
};

const LINK =
  "inline-flex max-w-full items-center gap-1 text-sm text-accent underline-offset-2 [overflow-wrap:anywhere] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded";

/**
 * The sprint's goal and the answer to "Did we meet the sprint goal?", both
 * read from Sprint Goal (the review never keeps a second copy). Without an
 * answer, a link to give it there; in the example, no links leave it.
 */
export function GoalCard({
  sprint,
  facts,
  example,
  amr = true,
}: {
  sprint: Sprint;
  facts: ReviewFacts;
  example: boolean;
  /** Amr with no flag when there is no goal; not while the page's empty state has him. */
  amr?: boolean;
}) {
  const headingId = useId();
  const outcome = facts.goalOutcome;
  const href = sprintHref("/sprint-goal", sprint.id);
  return (
    <section
      aria-labelledby={headingId}
      className="flex items-start gap-4 rounded-lg border border-border bg-card p-4 text-sm"
    >
      {/* Amr has the place while there is no goal. */}
      {facts.goal && (
        <InkArt
          drawing={outcome ? GOAL_FLAGS[outcome.met] : FLAG_ASKED}
          still
          rich
          className="h-14 w-14 shrink-0 sm:h-[4.5rem] sm:w-[4.5rem]"
        />
      )}
      <div className="min-w-0 flex-1">
        <h2 id={headingId} className="text-xs font-semibold text-accent">
          Sprint goal
        </h2>
        {facts.goal ? (
          <p className="mt-0.5 break-words font-display text-lg font-semibold leading-snug text-text">
            {facts.goal}
          </p>
        ) : (
          <div className="mt-1 flex items-center gap-3">
            {amr && <AmrStill picture={AMR_NO_GOAL} size="sm" decorative />}
            <p className="min-w-0 flex-1 text-sub">{sprint.name} has no sprint goal.</p>
          </div>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-text">Did we meet the sprint goal?</span>
          {outcome ? (
            <span className={STAMP[outcome.met]}>{GOAL_OUTCOME_LABEL[outcome.met]}</span>
          ) : (
            <span className="text-sub">
              {facts.goal ? "Not answered yet" : "No goal to answer for"}
            </span>
          )}
        </div>
        {outcome?.note && <p className="mt-1 break-words text-sub">{outcome.note}</p>}
        {!example && (
          <p className="mt-3">
            <Link href={href} className={LINK}>
              {outcome
                ? "Change the answer in Sprint Goal"
                : facts.goal
                  ? "Answer it in Sprint Goal"
                  : `Set ${sprint.name}'s goal in Sprint Goal`}
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}
