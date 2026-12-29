/** Severity as bolts, one for each of the five steps: on a threat's card and over the form's slider. */

import { cn } from "@/lib/utils";

const BOLT = "M7.2 0.8L1.6 8.6L5 8.9L2.8 15.2L9.8 6.6L6.2 6.2L9.2 1Z";
const STEPS = [1, 2, 3, 4, 5] as const;

/** A saved severity as a step from 1 to 5: a hand-edited one may be anything, and 3 stands in for none. */
export function severityStep(value: unknown): number {
  const n = Number(value) || 3;
  return Math.min(5, Math.max(1, Math.round(n)));
}

/** 4 and 5 are what the page counts as critical. */
const toneOf = (level: number) => (level >= 4 ? "text-danger" : "text-warning");

const boltClass = (step: number, level: number) =>
  step <= level ? cn("fill-current", toneOf(level)) : "ink-rule ink-tone-sub";

/** That many bolts out of five, beside the number. */
export function SeverityBolts({ severity, className }: { severity: unknown; className?: string }) {
  const level = severityStep(severity);
  return (
    <svg
      viewBox="0 0 56 16"
      className={cn("h-4 w-14 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-bolts={level}
    >
      {STEPS.map((step) => (
        <path
          key={step}
          d={BOLT}
          transform={`translate(${(step - 1) * 11.2} 0)`}
          strokeWidth={1.1}
          className={boltClass(step, level)}
        />
      ))}
    </svg>
  );
}

const HEIGHTS = ["h-3", "h-4", "h-5", "h-6", "h-7"];

/** The slider's five stops, a bigger bolt over each. As wide as the thumb, so they stand over it. */
export function SeverityScale({ level }: { level: number }) {
  return (
    <div className="ink-slot flex h-7 items-end justify-between" aria-hidden="true">
      {STEPS.map((step) => (
        <span key={step} className="flex w-4 justify-center pointer-coarse:w-6">
          <svg
            viewBox="0 0 11.2 16"
            className={cn("w-auto shrink-0 overflow-visible", HEIGHTS[step - 1])}
            focusable="false"
            data-step={step <= level ? "on" : "off"}
          >
            <path
              d={BOLT}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
              className={boltClass(step, level)}
            />
          </svg>
        </span>
      ))}
    </div>
  );
}
