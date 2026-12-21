import type { ReactNode } from "react";
import Link from "@/components/motion/transition-link";
import { LICENSE_PATH } from "@/lib/comics/rights";
import { TEAM_EXERCISE_URL } from "@/lib/site/owner";

/** Original facilitation prompts, separate from the comic and its field note. */
const prompts = new Map<string, [question: string, example: string]>([
  [
    "T01",
    [
      "Which word could two people have understood differently?",
      "Define “ready” with one example before taking the next request.",
    ],
  ],
  [
    "T02",
    [
      "Whose contribution was easy to miss?",
      "Name the people who unblocked the work in Friday’s demo.",
    ],
  ],
  [
    "T03",
    [
      "Which assumption could change the forecast?",
      "Check supplier lead time before promising a delivery date.",
    ],
  ],
  [
    "T04",
    [
      "Whose role changed, and what did the team still need from them?",
      "Ask the previous owner to review the first handover.",
    ],
  ],
  [
    "T05",
    [
      "Who kept the work moving behind the scenes?",
      "Rotate the job of chasing unanswered requests each week.",
    ],
  ],
  [
    "T06",
    [
      "What would a person need to check before relying on the AI output?",
      "Have the meeting chair verify every decision in the AI summary.",
    ],
  ],
  [
    "T07",
    [
      "Who could make the call, and who was waiting for permission?",
      "Let the support lead approve routine account corrections.",
    ],
  ],
  [
    "T08",
    [
      "What would a new teammate have to ask someone to explain?",
      "Pair a new starter with a colleague on the next support request.",
    ],
  ],
  [
    "T09",
    [
      "What evidence could make you change your mind?",
      "Compare two weeks of support requests before changing the form.",
    ],
  ],
  [
    "T10",
    [
      "What was proposed, and what did people actually agree to?",
      "Read back each decision before the meeting ends.",
    ],
  ],
  [
    "T11",
    [
      "Which part of the process helped here, and which part got in the way?",
      "Try a five-minute conversation before scheduling a workshop.",
    ],
  ],
  [
    "T12",
    [
      "What would tell you that the work was good enough?",
      "Ask a first-time user to try the instructions before publication.",
    ],
  ],
]);

/** A released weekly edition can have no theme or an as-yet unknown one. */
export function WeeklyExercise({
  title,
  themes,
  logLink,
}: {
  title: string;
  themes: readonly string[];
  logLink: ReactNode;
}) {
  const [question, example] = themes.map((code) => prompts.get(code)).find(Boolean) ?? [
    "What would you have done differently in that moment?",
    "End the next meeting by agreeing who will follow up.",
  ];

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
        In the Decision Log, choose <strong className="text-text">New ADR</strong>. Use the change
        as the title and put the owner and review date in Context.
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
