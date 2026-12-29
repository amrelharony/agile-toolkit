"use client";

import { useId } from "react";
import { StepLink, type StepState } from "@/components/ink/ink-circle";
import { cn } from "@/lib/utils";
import { PHASE_HINT, PHASE_LABEL, PREMORTEM_PHASES, type PremortemPhase } from "../model";
import { PhasePicture } from "./premortem-art";

/**
 * Write → Group → Vote → Act. The facilitator moves the room on; every step
 * stays reachable, so going back to add a cause someone remembered late is
 * one click. In a narrow page they stand two by two, so the current one is
 * always in sight.
 */
export function PhaseStepper({
  phase,
  onChange,
  activeRef,
}: {
  phase: PremortemPhase;
  onChange: (phase: PremortemPhase) => void;
  /** The current step's button, where focus goes when the Next button is gone (the last phase). */
  activeRef?: (el: HTMLElement | null) => void;
}) {
  const current = PREMORTEM_PHASES.indexOf(phase);
  const hintId = useId();
  return (
    <nav aria-label="Premortem phases" className="mb-4 @container">
      <ol className="grid grid-cols-2 gap-x-2 gap-y-3 @[34rem]:grid-cols-4 @[34rem]:gap-x-4">
        {PREMORTEM_PHASES.map((p, i) => {
          const active = p === phase;
          const state: StepState = active ? "now" : i < current ? "done" : "next";
          return (
            <li key={p} className="min-w-0">
              <button
                ref={active ? activeRef : undefined}
                type="button"
                onClick={() => onChange(p)}
                aria-current={active ? "step" : undefined}
                aria-label={`Step ${i + 1} of ${PREMORTEM_PHASES.length}: ${PHASE_LABEL[p]}`}
                aria-describedby={`${hintId}-${p}`}
                className={cn(
                  "flex h-full w-full flex-col items-start gap-1 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-surface hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  active ? "text-text" : "text-sub"
                )}
              >
                {/* The path runs on into the next step's button, up to its picture. */}
                <span className="flex w-full items-center gap-2 print:hidden" aria-hidden="true">
                  <PhasePicture phase={p} state={state} />
                  {i < PREMORTEM_PHASES.length - 1 && (
                    <StepLink
                      done={state === "done"}
                      // Two by two, the second step has nothing beside it to lead to.
                      className={cn("-mr-3", i === 1 && "hidden @[34rem]:block")}
                    />
                  )}
                </span>
                <span className="min-w-0">
                  <span className={cn("block text-sm", active ? "font-bold" : "font-medium")}>
                    <span aria-hidden="true">{i + 1}. </span>
                    {PHASE_LABEL[p]}
                  </span>
                  <span id={`${hintId}-${p}`} className="block text-xs text-sub">
                    {PHASE_HINT[p]}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
