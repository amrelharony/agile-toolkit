import { durationText } from "@/app/(tools)/ceremony-timer/agenda";
import { InkArt } from "@/components/ink/ink-art";
import { StepMark } from "@/components/ink/ink-circle";
import { STEP_ART } from "@/lib/ink/drawings/options/squad-session";
import type { TimedStep } from "@/lib/timer/step-timer";
import { cn } from "@/lib/utils";

/** One paint a step, written out whole for Tailwind. */
const PAINTS = [
  "bg-[var(--pigment-accent)]",
  "bg-[var(--pigment-accent2)]",
  "bg-[var(--pigment-warning)]",
];

/** How many minutes a step takes, as the squares of its block. */
export const minutesOf = (step: TimedStep) => Math.max(1, Math.round(step.seconds / 60));

/**
 * The session before it starts: its minutes in one strip, a square each, with a
 * picture of what they are for over every step's own. The list under it says the
 * same in words, each step under its block once there is room.
 */
export function SessionPlan({ steps }: { steps: readonly TimedStep[] }) {
  return (
    <div className="@container">
      <div className="flex" aria-hidden="true">
        {steps.map((s) => (
          <span
            key={s.id}
            className="flex min-w-0 basis-0 justify-center pb-1"
            style={{ flexGrow: minutesOf(s) }}
          >
            {STEP_ART[s.id] && (
              <InkArt
                drawing={STEP_ART[s.id]}
                still
                rich
                prints
                className="h-14 w-14 @lg:h-20 @lg:w-20"
              />
            )}
          </span>
        ))}
      </div>
      <div className="flex" aria-hidden="true" data-session-strip="">
        {steps.map((s, i) => (
          <span
            key={s.id}
            className={cn(
              "flex h-5 min-w-0 basis-0 border-y-[1.75px] border-r-[1.75px] border-text [.hc_&]:bg-card",
              i === 0 && "rounded-l-[5px] border-l-[1.75px]",
              i === steps.length - 1 && "rounded-r-[6px]",
              PAINTS[i % PAINTS.length]
            )}
            style={{ flexGrow: minutesOf(s) }}
          >
            {Array.from({ length: minutesOf(s) }, (_, m) => (
              <span key={m} className={cn("h-full flex-1", m > 0 && "border-l border-text/50")} />
            ))}
          </span>
        ))}
      </div>
      <ol className="mt-3 flex list-none flex-col gap-2 text-sm text-text @lg:flex-row @lg:gap-0">
        {steps.map((s, i) => (
          <li
            key={s.id}
            className="flex min-w-0 items-center gap-2 @lg:basis-0 @lg:flex-col @lg:gap-1 @lg:px-1 @lg:text-center"
            style={{ flexGrow: minutesOf(s) }}
          >
            <StepMark state="next" seed={i + 1} decorative>
              {i + 1}
            </StepMark>
            <span className="min-w-0 flex-1">
              <span className="sr-only">{i + 1}. </span>
              {s.label}
            </span>
            <span className="shrink-0 font-mono text-xs text-sub">{durationText(s.seconds)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
