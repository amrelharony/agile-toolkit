"use client";

import { useEffect, useState } from "react";
import { MiniDial } from "@/components/ink/mini-dial";
import { DockOvertime } from "@/components/timer/dock-overtime";
import { DockPauseButton } from "@/components/timer/dock-pause-button";
import { useVisibilityTick } from "@/lib/hooks/use-visibility-tick";
import {
  formatClock,
  timerRemaining,
  useDockTimer,
  type DockedTimer,
} from "@/lib/timer/dock-timer";
import { FLOW_GAMES_HREF } from "./timer";

/** This page's docked clock and the seconds left on it, ticking while it runs. */
export function useFlowClock(): { timer: DockedTimer | null; remaining: number } {
  const dock = useDockTimer((s) => s.timer);
  const ours = dock && dock.href === FLOW_GAMES_HREF ? dock : null;
  const running = ours !== null && ours.endsAt !== null;
  const [now, setNow] = useState(() => Date.now());
  useVisibilityTick(running, 1000, () => setNow(Date.now()));
  // A start shows at once, not on the next tick.
  useEffect(() => setNow(Date.now()), [dock]);
  return { timer: ours, remaining: ours ? timerRemaining(ours, now) : 0 };
}

/**
 * The round's clock, large, while this page holds the dock: "Dot game
 * round 2 · 02:31", or "Time's up" with the overtime. The dock says
 * "time's up" and rings; this only shows it, and runs on a clock the pill
 * paused on another page.
 */
export function FlowClock({ className }: { className?: string }) {
  const { timer, remaining } = useFlowClock();
  if (!timer) return null;
  const up = timer.endsAt === null && remaining === 0;
  const paused = timer.endsAt === null && !up;
  return (
    <p className={className}>
      <span className="inline-flex min-w-0 max-w-full items-center gap-x-3 rounded-md border border-border bg-card px-3 py-2">
        <MiniDial
          left={remaining / timer.totalSeconds}
          over={up}
          paused={paused}
          className="h-14 w-14"
        />
        <span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span className="min-w-0 break-words text-sm text-sub">{timer.label}</span>
          <span className="font-data text-2xl text-text">
            {up ? "Time's up" : formatClock(remaining)}
          </span>
          {up && <DockOvertime timer={timer} className="text-sm text-sub" />}
          {paused && <span className="text-sm text-sub">Paused</span>}
          {!up && <DockPauseButton timer={timer} />}
        </span>
      </span>
    </p>
  );
}
