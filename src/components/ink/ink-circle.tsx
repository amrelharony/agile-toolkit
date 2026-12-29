import type { ReactNode } from "react";
import { nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import type { InkTone } from "@/lib/ink/types";
import { washPath } from "@/lib/ink/wash";
import { cn } from "@/lib/utils";

const RINGS = [0, 1, 2, 3].map((i) =>
  nib(ring(20, 20, 17.2 - (i % 2) * 0.5, 16.8 + (i % 2) * 0.4, -2.4 + i * 0.7, 0.32), 2.4, i + 2)
);
const TICK = nib("M12 21.4Q15 23.4 17.4 26.8Q21.4 18 28.8 12.6", 3.4, 5);

interface InkCircleProps {
  children?: ReactNode;
  /** Two circles side by side want two seeds: an index will do. */
  seed?: number;
  /** A dab of paint inside it. `tool` is the page's own colour. Thin enough to read words on. */
  paint?: InkTone | "tool";
  /** The ring's ink. */
  tone?: InkTone;
  /** Its size and the text's size. Default `h-7 w-7 text-xs`. */
  className?: string;
  /**
   * Hide what it holds from assistive tech: for a number the page didn't have
   * before, or one the words beside it already say.
   */
  decorative?: boolean;
}

/**
 * A number, a letter or two, or a small icon, circled with the pen: a rank in a
 * list, a step, a person's initials. The ring is decorative; what it holds stays
 * the caller's own text, unless it is marked `decorative`.
 */
export function InkCircle({
  children,
  seed = 1,
  paint,
  tone = "ink",
  className,
  decorative,
}: InkCircleProps) {
  const n = Math.abs(Math.trunc(seed));
  return (
    <span
      aria-hidden={decorative || undefined}
      className={cn(
        "relative isolate inline-flex h-7 w-7 shrink-0 items-center justify-center text-xs font-semibold text-text",
        className
      )}
    >
      <svg
        viewBox="0 0 40 40"
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full overflow-visible"
        aria-hidden="true"
        focusable="false"
      >
        <circle cx={20} cy={20} r={17} fill="var(--card)" />
        {paint && (
          <path
            className={cn("ink-tint", paint !== "tool" && `ink-fill-${paint}`)}
            d={washPath({ cx: 21, cy: 21.4, rx: 18, ry: 17, seed: (n % 89) + 1 }, 0.12)}
            style={{
              opacity: 0.45,
              fill: paint === "tool" ? "var(--tool-pigment, var(--pigment-accent))" : undefined,
            }}
          />
        )}
        <path className={`ink-fill-${tone}`} d={RINGS[n % RINGS.length]} />
      </svg>
      {children}
    </span>
  );
}

/** A place in a ranked list: the first three on the page's own paint. */
export function RankMark({
  rank,
  className,
  decorative,
}: {
  rank: number;
  className?: string;
  decorative?: boolean;
}) {
  const top = rank <= 3;
  return (
    <InkCircle
      decorative={decorative}
      seed={rank}
      paint={top ? "tool" : undefined}
      tone={top ? "ink" : "sub"}
      className={cn("font-data", !top && "font-medium text-sub", className)}
    >
      {rank}
    </InkCircle>
  );
}

export type StepState = "done" | "now" | "next";

/** One step on a trail: ticked, being walked, or still ahead. Say the state in words too. */
export function StepMark({
  state,
  children,
  seed = 1,
  className,
  decorative,
}: {
  state: StepState;
  /** The step's number or icon; a done step shows its tick instead. */
  children?: ReactNode;
  seed?: number;
  className?: string;
  decorative?: boolean;
}) {
  if (state === "done") {
    return (
      <InkCircle seed={seed} paint="success" className={className} decorative={decorative}>
        <svg viewBox="0 0 40 40" className="h-full w-full" aria-hidden="true" focusable="false">
          <path className="ink-fill-success" d={TICK} />
        </svg>
      </InkCircle>
    );
  }
  return (
    <InkCircle
      decorative={decorative}
      seed={seed}
      paint={state === "now" ? "tool" : undefined}
      tone={state === "now" ? "ink" : "sub"}
      className={cn(state === "next" && "font-medium text-sub", className)}
    >
      {children}
    </InkCircle>
  );
}

/** The path from one step to the next: inked once walked, dotted while it is ahead. */
export function StepLink({ done = false, className }: { done?: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 100 6"
      preserveAspectRatio="none"
      className={cn("pointer-events-none h-1.5 min-w-3 flex-1", className)}
      aria-hidden="true"
      focusable="false"
    >
      <path
        className={cn("ink-rule", done ? "ink-tone-ink" : "ink-tone-sub")}
        d="M0 3.2C30 1.8 66 4.8 100 3.2"
        strokeWidth={2}
        strokeDasharray={done ? undefined : "0.5 5"}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/**
 * One stop of a trail laid across a row: the path that leads to it, its mark, and
 * the path on. Put it above the step's own words in each `li` of a flex row, where
 * it draws the whole trail without a gap. Decorative: the list and its words say
 * the order and the state.
 */
export function TrailStop({
  index,
  count,
  state,
  nextState = "next",
  children,
  className,
  markClassName,
}: {
  /** The step's place, from 0. */
  index: number;
  count: number;
  state: StepState;
  /** The state of the step after it: the path there is inked once it's reached. */
  nextState?: StepState;
  /** What the mark holds. Default the step's number. */
  children?: ReactNode;
  className?: string;
  markClassName?: string;
}) {
  return (
    <span className={cn("flex w-full items-center gap-1.5", className)} aria-hidden="true">
      {index > 0 ? <StepLink done={state !== "next"} /> : <span className="h-1.5 min-w-3 flex-1" />}
      <StepMark state={state} seed={index + 1} className={markClassName}>
        {children ?? index + 1}
      </StepMark>
      {index < count - 1 ? (
        <StepLink done={nextState !== "next"} />
      ) : (
        <span className="h-1.5 min-w-3 flex-1" />
      )}
    </span>
  );
}
