"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Pause, Play, SkipForward, Square, Timer } from "lucide-react";
import { StepMark } from "@/components/ink/ink-circle";
import { MiniDial } from "@/components/ink/mini-dial";
import { AmrBeside } from "@/components/shared/amr-still";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { ChimeToggle } from "@/components/timer/chime-toggle";
import type { RefFor } from "@/hooks/use-return-focus";
import { useVisibilityTick } from "@/lib/hooks/use-visibility-tick";
import { AMR_THAT_IS_A_WRAP } from "@/lib/mascot/pictures/that-is-a-wrap";
import { overtimeText, timesUp } from "@/lib/celebrate/chime";
import {
  dockOvertime,
  formatClock,
  timerRemaining,
  useRingsOwnAlarm,
  type DockedTimer,
} from "@/lib/timer/dock-timer";
import { currentStep, runSeconds, type StepRun } from "@/lib/timer/step-timer";
import { durationText } from "@/app/(tools)/ceremony-timer/agenda";
import { cn } from "@/lib/utils";

/**
 * The run of a structure's steps: the current step's clock (the docked
 * timer, which the shell hides on this page), what happens in it, and the
 * whole sequence with done, now and next. The shell's DockedTimer still
 * runs here: it stops the clock at 0:00 and announces "time's up". This
 * panel rings the shared time's-up alarm (`timesUp`, with the shared
 * "Chime when time is up" switch) and counts the overtime up until the next
 * step; while it shows a step, it tells the dock not to ring here too
 * (`useRingsOwnAlarm`).
 *
 * Its controls register with the page's useReturnFocus: "timer:controls"
 * (Pause, or Next step once time is up), where Start sends focus, and
 * "timer:close", where Finish sends it.
 */
export function StepTimerPanel({
  run,
  timer,
  refFor,
  onPause,
  onResume,
  onNext,
  onStop,
}: {
  run: StepRun;
  /** The dock's countdown for the current step; null once the run is finished. */
  timer: DockedTimer | null;
  refFor: RefFor;
  onPause: () => void;
  onResume: () => void;
  onNext: () => void;
  onStop: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const running = Boolean(timer && timer.endsAt !== null);
  const counting = Boolean(timer && timer.endsAt === null && typeof timer.endedAt === "number");
  useVisibilityTick(running || counting, 1000, () => setNow(Date.now()));
  // A pause, resume or new step shows at once, not on the next tick.
  useEffect(() => setNow(Date.now()), [timer]);

  const step = currentStep(run);
  const remaining = timer ? timerRemaining(timer, now) : 0;
  const done = remaining === 0;
  const last = run.index === run.steps.length - 1;
  const canPause = Boolean(timer && !done);

  // Ring once when this step's clock runs out here (not for a step that was
  // already over when the panel opened).
  const wasDoneRef = useRef(done);
  useEffect(() => {
    if (done && !wasDoneRef.current && timer) timesUp({ sound: timer.chime });
    wasDoneRef.current = done;
  }, [done, timer]);
  // This panel rings for its step, so the dock (on this page too) doesn't.
  useRingsOwnAlarm(timer?.href ?? null);

  return (
    <SectionCard title={`Step timer: ${run.title}`} icon={Timer}>
      {run.finished || !step ? (
        <div className="flex flex-wrap items-center gap-3">
          <AmrBeside picture={AMR_THAT_IS_A_WRAP} className="min-w-0 flex-1 basis-48">
            <p className="text-sm text-text" role="status">
              All {run.steps.length} steps done ({durationText(runSeconds(run))} planned).
            </p>
          </AmrBeside>
          <Button
            ref={refFor("timer:close")}
            type="button"
            size="sm"
            variant="outline"
            onClick={onStop}
          >
            Close
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-sub">
              Step {run.index + 1} of {run.steps.length}
            </p>
            <p className="text-base font-semibold text-text">{step.label}</p>
            {step.hint && <p className="text-sm text-sub">{step.hint}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <MiniDial
              left={timer ? remaining / timer.totalSeconds : 0}
              over={done}
              className="h-12 w-12"
            />
            <span
              role="timer"
              aria-label={`${step.label}: ${done ? "time's up" : `${formatClock(remaining)} left`}`}
              className={cn(
                "font-mono text-3xl font-bold tabular-nums",
                done ? "text-warning" : "text-text"
              )}
            >
              {done ? "Time's up" : formatClock(remaining)}
              {done && counting && timer && (
                <span className="ml-2 text-base font-semibold">
                  {overtimeText(dockOvertime(timer, now))}
                </span>
              )}
            </span>
            <span className="flex flex-wrap items-center gap-2">
              {canPause && (
                <Button
                  ref={refFor("timer:controls")}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1"
                  onClick={running ? onPause : onResume}
                >
                  {running ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                  {running ? "Pause" : "Resume"}
                </Button>
              )}
              <Button
                // Only the fallback for "timer:controls": a second Enter
                // after Start is harmless on Pause, but here skips a step.
                ref={canPause ? undefined : refFor("timer:controls")}
                type="button"
                size="sm"
                className="gap-1"
                onClick={onNext}
              >
                {last ? <Check aria-hidden="true" /> : <SkipForward aria-hidden="true" />}
                {last ? "Finish" : "Next step"}
              </Button>
              <Button type="button" size="sm" variant="ghost" className="gap-1" onClick={onStop}>
                <Square aria-hidden="true" />
                Stop
              </Button>
            </span>
          </div>
          <ChimeToggle />
        </div>
      )}

      <ol className="mt-4 space-y-1 border-t border-border pt-3" aria-label="Steps">
        {run.steps.map((s, i) => {
          const state = run.finished || i < run.index ? "done" : i === run.index ? "now" : "next";
          return (
            <li
              key={s.id}
              aria-current={state === "now" ? "step" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded px-2 py-1 text-sm",
                state === "now" && "bg-accent/10 text-text font-medium",
                state === "done" && "text-sub line-through",
                state === "next" && "text-sub"
              )}
            >
              <StepMark state={state} seed={i + 1} className="h-6 w-6" decorative>
                {i + 1}
              </StepMark>
              <span className="min-w-0 flex-1">
                {state === "done" && <span className="sr-only">Done: </span>}
                {s.label}
              </span>
              <span className="shrink-0 font-mono text-xs">{durationText(s.seconds)}</span>
            </li>
          );
        })}
      </ol>
    </SectionCard>
  );
}
