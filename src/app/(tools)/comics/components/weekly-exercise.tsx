import type { ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import Link from "@/components/motion/transition-link";
import { LICENSE_PATH } from "@/lib/comics/rights";
import { TEAM_EXERCISE_URL } from "@/lib/site/owner";
import { AGREE_CHANGE, COMPARE_NOTES, WRITE_ALONE } from "@/lib/ink/drawings/options/comics-story";
import type { InkDrawing } from "@/lib/ink/types";
import { weeklyPrompt } from "@/lib/decisions/exercises";
import { cn } from "@/lib/utils";

/** The exercise's three parts, in minutes, each in a colour of its own on the ruler. */
export const EXERCISE_PARTS = [
  { minutes: 3, art: WRITE_ALONE, fill: "bg-[var(--chart-1)]", line: "border-[var(--chart-1)]" },
  { minutes: 7, art: COMPARE_NOTES, fill: "bg-[var(--chart-3)]", line: "border-[var(--chart-3)]" },
  { minutes: 5, art: AGREE_CHANGE, fill: "bg-[var(--chart-4)]", line: "border-[var(--chart-4)]" },
] as const;
const TOTAL = EXERCISE_PARTS.reduce((sum, p) => sum + p.minutes, 0);
const share = (minutes: number) => ({ width: `${(minutes / TOTAL) * 100}%` });

/** A tick a minute, a long one where a part begins or ends. */
const TICKS = Array.from({ length: TOTAL + 1 }, (_, i) => i);
const STARTS = EXERCISE_PARTS.reduce<number[]>(
  (at, p) => [...at, at[at.length - 1] + p.minutes],
  [0]
);

/**
 * The quarter of an hour, ruled by the minute, with its three parts laid along it
 * to scale. Decorative: the steps under it say their minutes.
 */
function ExerciseRuler() {
  return (
    <div aria-hidden="true" className="pointer-events-none" data-exercise-ruler="">
      <div className="meter">
        {EXERCISE_PARTS.map((p) => (
          <div key={p.minutes} className={cn("meter-fill", p.fill)} style={share(p.minutes)} />
        ))}
      </div>
      <div className="px-[3.5px]">
        <svg
          viewBox={`0 0 ${TOTAL} 8`}
          preserveAspectRatio="none"
          className="block h-2 w-full overflow-visible"
          focusable="false"
        >
          {TICKS.map((t) => (
            <path
              key={t}
              className="ink-rule ink-tone-sub"
              d={`M${t} 0V${STARTS.includes(t) ? 7.6 : 3.6}`}
              strokeWidth={STARTS.includes(t) ? 2 : 1.25}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        <div className="flex text-center text-xs font-medium tabular-nums text-sub">
          {EXERCISE_PARTS.map((p) => (
            <span key={p.minutes} style={share(p.minutes)}>
              {p.minutes} min
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * A step's minutes, over its colour on the ruler, with what the team does in them: under
 * the drawing on a phone, beside it where there is room, so a step of one line stays low.
 */
function Minutes({ part }: { part: { minutes: number; art: InkDrawing; line: string } }) {
  return (
    <dt className="flex flex-col items-center gap-1 text-center @lg:flex-row @lg:gap-2.5 font-semibold tabular-nums text-accent">
      <InkArt drawing={part.art} still rich className="ink-slot h-11 w-11" />
      <span className={cn("border-b-[3px] px-0.5 leading-5", part.line)}>{part.minutes} min</span>
    </dt>
  );
}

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
        className="scroll-mt-10 font-display text-lg font-semibold text-text"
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
      <ExerciseRuler />
      <dl className="@container grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3 text-sm leading-relaxed text-sub">
        <Minutes part={EXERCISE_PARTS[0]} />
        <dd>
          <strong className="text-text">Write alone.</strong> Pick a moment in the story. What
          happened, and what did you assume?
        </dd>
        <Minutes part={EXERCISE_PARTS[1]} />
        <dd>
          <strong className="text-text">Compare notes.</strong> {question}
        </dd>
        <Minutes part={EXERCISE_PARTS[2]} />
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
