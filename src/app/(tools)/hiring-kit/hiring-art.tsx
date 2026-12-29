import { InkCircle } from "@/components/ink/ink-circle";
import { MiniDial } from "@/components/ink/mini-dial";
import { PersonBadge } from "@/components/ink/person-badge";
import type { HiringCandidate, ScoreChoice } from "@/lib/hiring/candidates/model";
import { nib } from "@/lib/ink/draft";
import {
  CLEAR_EVIDENCE,
  DOOR_DONE,
  DOOR_DRAFT,
  DOOR_OPEN,
  FOLDER,
  FOLDER_DECIDED,
  FOLDER_OPEN,
  NOT_ASKED_ART,
  NO_EVIDENCE,
  PAST_WORK,
  SITUATION,
  SOME_EVIDENCE,
  STRONG_EVIDENCE,
  WORK_SAMPLE,
} from "@/lib/ink/drawings/options/hiring-kit";
import type { InkDrawing } from "@/lib/ink/types";
import type { HiringPlanStatus, HiringQuestionKind } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/** A score's page: as much on it as the answer gave. */
export const SCORE_ART: Record<ScoreChoice, InkDrawing> = {
  "1": NO_EVIDENCE,
  "2": SOME_EVIDENCE,
  "3": CLEAR_EVIDENCE,
  "4": STRONG_EVIDENCE,
  na: NOT_ASKED_ART,
};

export const KIND_ART: Record<HiringQuestionKind, InkDrawing> = {
  past: PAST_WORK,
  situation: SITUATION,
  exercise: WORK_SAMPLE,
};

export const DOOR_ART: Record<HiringPlanStatus, InkDrawing> = {
  draft: DOOR_DRAFT,
  open: DOOR_OPEN,
  closed: DOOR_DONE,
};

/** A candidate's folder. Which way a decision went is never in the picture. */
export const folderOf = (c: Pick<HiringCandidate, "decision" | "debriefOpenedAt">): InkDrawing =>
  c.decision ? FOLDER_DECIDED : c.debriefOpenedAt ? FOLDER_OPEN : FOLDER;

const TOOL_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };

const BLOCKS = [
  "M2.4 26.4L4.4 19.2L23.6 19L25.6 26.2Z",
  "M5.4 18.6L7.2 11.8L20.8 11.6L22.6 18.4Z",
  "M8.4 11.2L10 5L18 4.8L19.6 11Z",
];
const BLOCK_LINES = BLOCKS.map((d, i) => nib(d, 1.9, i + 2));

/** How much a competency counts: one to three weights on the pile. */
export function Weights({ count, className }: { count: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 28 30"
      className={cn("pointer-events-none h-6 w-6 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-weights={count}
    >
      {BLOCKS.map((d, i) =>
        i < count ? (
          <g key={d}>
            <path className="ink-paint" d={d} style={TOOL_PAINT} />
            <path className="ink-fill-ink" d={BLOCK_LINES[i]} />
          </g>
        ) : (
          <path
            key={d}
            className="ink-rule ink-tone-sub"
            d={d}
            strokeWidth={1.3}
            strokeDasharray="2.2 2.4"
          />
        )
      )}
    </svg>
  );
}

/** An interview's length in clocks: a whole dial for every hour, a slice for the rest. */
export function MinutesMark({ minutes }: { minutes: number }) {
  const dials = Math.max(1, Math.ceil(minutes / 60));
  return (
    <span className="pointer-events-none inline-flex flex-wrap gap-0.5" aria-hidden="true">
      {Array.from({ length: dials }, (_, i) => (
        <MiniDial
          key={i}
          left={Math.min(1, (minutes - i * 60) / 60)}
          color="var(--tool-pigment, var(--pigment-accent))"
          className="h-7 w-7"
        />
      ))}
    </span>
  );
}

/** A stage's interviewers, or the place nobody has taken yet. */
export function InterviewerBadges({ names }: { names: readonly string[] }) {
  if (names.length === 0) {
    return (
      <svg
        viewBox="0 0 28 28"
        className="pointer-events-none h-7 w-7 shrink-0"
        aria-hidden="true"
        focusable="false"
      >
        <circle
          className="ink-rule ink-tone-sub"
          cx={14}
          cy={14}
          r={11.6}
          strokeWidth={1.6}
          strokeDasharray="3 3"
        />
      </svg>
    );
  }
  return (
    <span className="inline-flex flex-wrap gap-0.5" aria-hidden="true">
      {names.map((n, i) => (
        <PersonBadge key={`${n}-${i}`} name={n} className="h-7 w-7" />
      ))}
    </span>
  );
}

/** A stop on the way through the interviews: it sits on its card's edge, and the way goes on under it. */
export function StageStop({ index, last }: { index: number; last: boolean }) {
  return (
    <>
      <InkCircle
        seed={index + 1}
        paint="tool"
        decorative
        className="absolute -left-3.5 top-4 font-data"
      >
        {index + 1}
      </InkCircle>
      {!last && (
        <span
          className="pointer-events-none absolute -bottom-5 -left-px h-5 border-l-2 border-dotted border-sub"
          aria-hidden="true"
        />
      )}
    </>
  );
}

/** The two answers a competency is judged against, as somebody would say them. */
export const WEAK_ANSWER = "ink-balloon border-dashed text-text [overflow-wrap:anywhere]";
export const STRONG_ANSWER =
  "ink-balloon text-text [overflow-wrap:anywhere] [--note:var(--pigment-accent)]";
