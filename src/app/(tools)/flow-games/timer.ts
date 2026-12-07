"use client";

import { claimDock, countdown, useDockTimer, type DockedTimer } from "@/lib/timer/dock-timer";
import { stepDock, type StepRun } from "@/lib/timer/step-timer";

/**
 * A round's clock, on the app's docked timer, so it keeps counting while
 * the facilitator opens another tool; the shell's pill shows it on every
 * other page and says "time's up". The page never rings its own alarm
 * (no `useRingsOwnAlarm`): the dock rings the shared one here, as it does
 * on Ice Breaker and Six Hats.
 *
 * Another page's timer is never replaced: the page says who holds the dock
 * instead, and nothing starts.
 */

/** The page that owns a round's docked timer. */
export const FLOW_GAMES_HREF = "/flow-games";

export type DockClaim = { ok: true } | { ok: false; holder: DockedTimer };

/** A round of `seconds` on the dock, running from `now`, unless another page holds it. */
export function startFlowRound(
  label: string,
  seconds: number,
  now: number = Date.now()
): DockClaim {
  const clock = countdown(label, FLOW_GAMES_HREF, seconds);
  return claimDock({ ...clock, endsAt: now + clock.totalSeconds * 1000 });
}

/** A step run's current step on the dock, unless another page holds it. */
export function startFlowStep(run: StepRun, now: number = Date.now()): DockClaim {
  const dock = stepDock(run, now);
  if (!dock) return { ok: true };
  return claimDock(dock);
}

/** Stop this page's docked timer; another page's is left alone. */
export function stopFlowTimer(): void {
  const dock = useDockTimer.getState();
  if (dock.timer?.href === FLOW_GAMES_HREF) dock.stop();
}

/** "The Standup timer is running. Stop it before starting this one." */
export const holderLine = (holder: DockedTimer) =>
  `The ${holder.label} timer is running. Stop it before starting this one.`;
