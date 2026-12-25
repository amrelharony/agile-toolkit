import type { ReactNode } from "react";
import Link from "@/components/motion/transition-link";
import { LICENSE_PATH } from "@/lib/comics/rights";
import { TEAM_EXERCISE_URL } from "@/lib/site/owner";

import { weeklyPrompt } from "@/lib/decisions/exercises";

/** A released weekly edition can have no theme or an as-yet unknown one. */
export function WeeklyExercise({
  ep,
  title,
  themes,
  logLink,
}: {
  ep: number;
  title: string;
  themes: readonly string[];
  logLink: ReactNode;
}) {
  const { question, example } = weeklyPrompt(ep, themes);

  return (
    <section aria-labelledby="team-exercise" className="space-y-3 border-b border-border pb-2">
      <h2
        id="team-exercise"
        tabIndex={-1}
        className="scroll-mt-24 font-display text-lg font-semibold text-text"
      >
        15-minute team exercise
      </h2>
      <p className="text-sm leading-relaxed text-sub">
        Share the link to <em>{title}</em> ahead of time. For company use, check the{" "}
        <Link
          href={LICENSE_PATH}
          prefetch={false}
          className="text-text underline underline-offset-4"
        >
          comic licence
        </Link>
        .
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm leading-relaxed text-sub">
        <dt className="font-semibold tabular-nums text-accent">3 min</dt>
        <dd>
          <strong className="text-text">Write alone.</strong> Pick a moment in the story. What
          happened, and what did you assume?
        </dd>
        <dt className="font-semibold tabular-nums text-accent">7 min</dt>
        <dd>
          <strong className="text-text">Compare notes.</strong> {question}
        </dd>
        <dt className="font-semibold tabular-nums text-accent">5 min</dt>
        <dd>
          <strong className="text-text">Agree on one change.</strong> Name an owner and a date to
          review it.
        </dd>
      </dl>
      <div className="rounded-lg bg-surface px-3 py-2 text-sm leading-relaxed text-sub">
        <p className="font-medium text-text">Example decision</p>
        <p>{example}</p>
      </div>
      <p className="text-sm leading-relaxed text-sub">
        Open the Decision Log to adapt this example and add an owner and review date. Choose{" "}
        <strong className="text-text">New ADR</strong> to start from scratch instead.
      </p>
      <div className="flex flex-wrap items-center gap-x-5 text-sm [&>a]:inline-flex [&>a]:min-h-11 [&>a]:items-center">
        {logLink}
        <a href={TEAM_EXERCISE_URL} className="text-text underline underline-offset-4">
          Try Volume 2’s AI meeting exercise
        </a>
      </div>
    </section>
  );
}
