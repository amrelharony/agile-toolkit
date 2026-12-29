"use client";

import type { ReactNode, RefObject } from "react";
import { Check, Coffee, MonitorPlay, Pause, Play, SkipForward, Square, Timer } from "lucide-react";
import { StepMark } from "@/components/ink/ink-circle";
import { MiniDial, clockColor } from "@/components/ink/mini-dial";
import { Stopwatch } from "@/components/ink/stopwatch";
import { Button } from "@/components/ui/button";
import { AmrStill } from "@/components/shared/amr-still";
import { SectionCard } from "@/components/shared/section-card";
import {
  clockTime,
  currentStep,
  lengthText,
  stepsSeconds,
  type TimerRun,
} from "@/lib/facilitator-timers/model";
import { AMR_ALL_DONE } from "@/lib/mascot/pictures/all-done";
import { formatClock, type DockedTimer } from "@/lib/timer/dock-timer";
import { cn } from "@/lib/utils";
import { BackClock, CoffeeMug } from "./break-pictures";
import { RoundTomatoes, SketchSheet } from "./run-pictures";

/** "+1:05" over a break's return time. */
function overText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `+${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * The big countdown while presenting: sized to the screen below `sm`, so
 * "1:00:00" stays inside a phone's width, and capped to it in any case.
 */
export const BIG_CLOCK = "max-w-full break-words text-[clamp(2.5rem,15vw,4.5rem)] sm:text-8xl";

/**
 * The clock's picture round its digits: a stopwatch on the page, and on the big
 * screen a dial over them, because there the digits need all the width.
 */
function Face({
  left,
  over,
  big,
  children,
}: {
  left: number;
  over: boolean;
  big: boolean;
  children: ReactNode;
}) {
  if (big)
    return (
      <>
        <MiniDial left={left} over={over} className="h-24 w-24 sm:h-28 sm:w-28" />
        {children}
      </>
    );
  return (
    <div className="w-full max-w-[240px]">
      <Stopwatch left={over ? 1 : left} color={clockColor(left, over)}>
        {children}
      </Stopwatch>
    </div>
  );
}

/** What the run is made of, filling up: a tomato a round, or a frame a sketch. */
function RunPicture({ run, spent, big }: { run: TimerRun; spent: number; big: boolean }) {
  const before = run.steps.slice(0, run.index);
  const step = currentStep(run);
  if (run.kind === "crazy-8s")
    return (
      <SketchSheet
        count={run.steps.length}
        done={before.length}
        spent={spent}
        className={cn(
          "h-auto w-full",
          big ? "max-w-[260px] sm:max-w-[340px]" : "max-w-[240px] sm:max-w-[300px]"
        )}
      />
    );
  const rounds = run.steps.filter((s) => s.kind === "focus").length;
  if (run.kind !== "pomodoro" || rounds === 0) return null;
  return (
    <RoundTomatoes
      rounds={rounds}
      done={before.filter((s) => s.kind === "focus").length}
      spent={step?.kind === "focus" ? spent : 0}
    />
  );
}

/** A step as long as it takes, beside its minutes: painted up to where it has got to. */
function StepLength({ share, spent }: { share: number; spent: number }) {
  return (
    <span className="w-8 shrink-0 @md:w-28" aria-hidden="true">
      <span
        // Square ends: on a phone a short step rounded off read as a nought before its minutes.
        className="ml-auto block h-2.5 min-w-1 overflow-hidden rounded-[1px] border-[1.5px] border-text/70 bg-card"
        style={{ width: `${share * 100}%` }}
        data-step-length={share.toFixed(3)}
      >
        <span
          className="block h-full bg-accent/50 print:[print-color-adjust:exact]"
          style={{ width: `${Math.max(0, Math.min(1, spent)) * 100}%` }}
        />
      </span>
    </span>
  );
}

/** The digits' size on the page's stopwatch: words are set smaller, to stand on one line. */
const dialDigits = (words: boolean) => (words ? "text-2xl" : "text-4xl");

/**
 * The timer that's on: the step's countdown in large type (a break shows
 * the time to be back, and counts up once it has passed), the steps done,
 * now and next, and the controls. The docked timer is its clock, so it
 * keeps counting on other pages, and a pause there pauses it here too.
 *
 * The first control is one button whose job follows the state (Pause,
 * Resume, Start the next step, Finish, End break, Close), so keyboard
 * focus stays on it as a step runs out and the next one starts.
 */
export function TimerPanel({
  run,
  dock,
  remaining,
  backAt,
  now,
  big,
  controlsRef,
  onPause,
  onResume,
  onNext,
  onStop,
  onPresent,
}: {
  run: TimerRun;
  /** The dock's countdown for the step; null once the run is finished. */
  dock: DockedTimer | null;
  remaining: number;
  /** A break's return time, as its clock says now (it moves with a pause). */
  backAt?: number;
  now: number;
  /** Presenting: the timer fills the screen. */
  big: boolean;
  /** The first control, whatever it does now: where focus goes after a change. */
  controlsRef?: RefObject<HTMLButtonElement>;
  onPause: () => void;
  onResume: () => void;
  onNext: () => void;
  onStop: () => void;
  onPresent: () => void;
}) {
  const step = currentStep(run);
  const running = Boolean(dock && dock.endsAt !== null && remaining > 0);
  const done = remaining <= 0;
  const paused = !run.finished && !done && !running;
  const last = run.index >= run.steps.length - 1;
  const isBreak = run.kind === "break";
  const next = run.steps[run.index + 1];
  const share = dock ? remaining / dock.totalSeconds : 0;
  const longest = Math.max(1, ...run.steps.map((s) => s.seconds));

  const primary = run.finished
    ? { label: "Close", icon: <Square aria-hidden="true" />, onClick: onStop, solid: true }
    : done && isBreak
      ? { label: "End break", icon: <Square aria-hidden="true" />, onClick: onStop, solid: true }
      : done
        ? {
            label: last ? "Finish" : next ? `Start ${next.label.toLowerCase()}` : "Next step",
            icon: last ? <Check aria-hidden="true" /> : <SkipForward aria-hidden="true" />,
            onClick: onNext,
            solid: true,
          }
        : {
            label: running ? "Pause" : "Resume",
            icon: running ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />,
            onClick: running ? onPause : onResume,
            solid: false,
          };

  const controls = (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <Button
        ref={controlsRef}
        type="button"
        variant={primary.solid ? "default" : "outline"}
        className="gap-1.5"
        onClick={primary.onClick}
      >
        {primary.icon}
        {primary.label}
      </Button>
      {!run.finished && !done && !isBreak && (
        <Button type="button" variant="ghost" className="gap-1.5" onClick={onNext}>
          {last ? <Check aria-hidden="true" /> : <SkipForward aria-hidden="true" />}
          {last ? "Finish" : "Next step"}
        </Button>
      )}
      {!run.finished && !(isBreak && done) && (
        <Button type="button" variant="ghost" className="gap-1.5" onClick={onStop}>
          <Square aria-hidden="true" />
          {isBreak ? "End break" : "Stop"}
        </Button>
      )}
      {!big && (
        <Button type="button" variant="ghost" className="gap-1.5" onClick={onPresent}>
          <MonitorPlay aria-hidden="true" />
          Show on the big screen
        </Button>
      )}
    </div>
  );

  if (isBreak) {
    const over = backAt === undefined ? 0 : Math.max(0, (now - backAt) / 1000);
    return (
      <SectionCard title="Break" icon={Coffee} titleSize="base">
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <p
            className={cn(
              "font-display text-text",
              big ? "text-5xl sm:text-7xl" : "text-3xl sm:text-4xl"
            )}
          >
            {paused
              ? "Break paused"
              : backAt === undefined
                ? "Break"
                : `Back at ${clockTime(backAt)}`}
          </p>
          <div className="flex items-center justify-center gap-4 sm:gap-8">
            <CoffeeMug
              left={share}
              className={big ? "h-36 w-36 sm:h-56 sm:w-56" : "h-32 w-32 sm:h-40 sm:w-40"}
            />
            <BackClock
              backAt={paused ? undefined : backAt}
              now={now}
              className={big ? "h-36 w-36 sm:h-56 sm:w-56" : "h-32 w-32 sm:h-40 sm:w-40"}
            />
          </div>
          <span
            role="timer"
            aria-label={
              done
                ? `Break: time's up, ${overText(over)} over`
                : `Break: ${formatClock(remaining)} left${paused ? ", paused" : ""}`
            }
            className={cn(
              "font-data font-bold tabular-nums",
              big ? BIG_CLOCK : "text-5xl",
              done ? "text-warning" : "text-text"
            )}
          >
            {done ? overText(over) : formatClock(remaining)}
          </span>
          {/* Said aloud by the page's announcement, so not a live region too. */}
          <p className="text-sm text-sub">
            {done
              ? "Time's up: welcome back."
              : paused
                ? "Paused. Resume to count down to the return time again."
                : "Enjoy the break. The clock keeps going on other pages."}
          </p>
          {controls}
        </div>
      </SectionCard>
    );
  }

  return (
    <SectionCard title={run.title} icon={Timer} titleSize="base">
      <div className="flex flex-col items-center gap-3 py-2 text-center">
        {run.finished || !step ? (
          // The page says it aloud as the run ends, so this isn't a live region too.
          <>
            <AmrStill picture={AMR_ALL_DONE} decorative />
            <p className="text-base text-text">
              {run.title} done{run.steps.length > 1 && `: all ${run.steps.length} steps`} (
              {lengthText(stepsSeconds(run.steps))}).
            </p>
          </>
        ) : (
          <>
            <p className="text-xs font-semibold uppercase tracking-wider text-sub">
              Step {run.index + 1} of {run.steps.length}
            </p>
            <p className={cn("font-display text-text", big ? "text-4xl sm:text-6xl" : "text-2xl")}>
              {step.label}
            </p>
            <div
              className={cn(
                "flex w-full items-center justify-center gap-3",
                // A sheet stands beside the clock where there's room; tomatoes go under it.
                !big && run.kind === "crazy-8s" ? "flex-wrap gap-x-8" : "flex-col"
              )}
            >
              <Face left={share} over={done} big={big}>
                <span
                  role="timer"
                  aria-label={`${step.label}: ${done ? "time's up" : `${formatClock(remaining)} left`}`}
                  className={cn(
                    "font-data font-bold tabular-nums",
                    big ? BIG_CLOCK : dialDigits(done),
                    done ? "text-warning" : "text-text"
                  )}
                >
                  {done ? "Time's up" : formatClock(remaining)}
                </span>
              </Face>
              <RunPicture run={run} spent={1 - share} big={big} />
            </div>
            {next && (
              <p className="text-sm text-sub">
                Next: {next.label}, {lengthText(next.seconds)}
              </p>
            )}
          </>
        )}
        {controls}
      </div>
      {!big && (
        <ol className="@container mt-4 space-y-1 border-t border-border pt-3" aria-label="Steps">
          {run.steps.map((s, i) => {
            const spent = i < run.index || run.finished ? 1 : i === run.index ? 1 - share : 0;
            const state = run.finished || i < run.index ? "done" : i === run.index ? "now" : "next";
            return (
              <li
                key={s.id}
                aria-current={state === "now" ? "step" : undefined}
                className={cn(
                  "relative flex items-center gap-2.5 rounded px-2 py-1 text-sm",
                  state === "now" && "bg-accent/10 font-medium text-text",
                  state === "done" && "text-sub line-through",
                  state === "next" && "text-sub"
                )}
              >
                {i < run.steps.length - 1 && (
                  <span
                    className="absolute -bottom-4 left-5 top-[calc(50%+0.75rem)] w-0.5 -translate-x-1/2 bg-text/60 print:[print-color-adjust:exact]"
                    aria-hidden="true"
                  />
                )}
                {/* The list counts its steps for a screen reader already. */}
                <StepMark state={state} seed={i + 1} className="h-6 w-6" decorative>
                  {i + 1}
                </StepMark>
                <span className="min-w-0 flex-1">
                  {state === "done" && <span className="sr-only">Done: </span>}
                  {s.label}
                </span>
                <StepLength share={s.seconds / longest} spent={spent} />
                <span className="min-w-11 shrink-0 text-right font-data text-xs">
                  {lengthText(s.seconds)}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </SectionCard>
  );
}
