"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import Link from "@/components/motion/transition-link";
import { usePathname } from "next/navigation";
import { Pause, Play, X } from "lucide-react";
import { MiniDial } from "@/components/ink/mini-dial";
import { TimeUpBell } from "@/components/timer/time-up-bell";
import { IconButton } from "@/components/ui/icon-button";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { useVisibilityTick } from "@/lib/hooks/use-visibility-tick";
import { useAlarmPrefs } from "@/lib/celebrate/alarm-prefs";
import { overtimeText, timesUp } from "@/lib/celebrate/chime";
import { useChimeReady } from "@/lib/celebrate/chime-ready";
import {
  dockOvertime,
  formatClock,
  ringsOwnAlarm,
  saysOwnTimesUp,
  timerRemaining,
  useDockTimer,
} from "@/lib/timer/dock-timer";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { cn } from "@/lib/utils";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The running ceremony timer, docked at the bottom left while you use other
 * tools (a facilitator jumping from the agenda to the retro shouldn't lose
 * the clock). Hidden on the timer's own page. Pause, resume, open the
 * timer, or stop it.
 *
 * At zero it stops there (`expire`), says so once, and rings the shared
 * time's-up alarm (`timesUp`), on any page, the owner's included, unless
 * the owner's page is open and rings its own (`ringsOwnAlarm`: the
 * Ceremony Timer, a step timer panel, Facilitator Timers' run). It leaves
 * the words to an owner page that says time's up itself the same way
 * (`saysOwnTimesUp`: the Ceremony Timer, Facilitator Timers' run). Then it
 * counts the overtime up until it is stopped.
 *
 * Amr's phone sheet covers it, so while the sheet is open it is out of reach
 * like the page's main (inert: no Tab or screen-reader stop behind the sheet),
 * a timer that comes while the sheet is open too. It follows the mascot
 * store's `panel` from a store listener, not a render, so it is let go in the
 * same moment as main, before focus goes back to an opener here.
 */
export function DockedTimer() {
  const pathname = usePathname();
  const timer = useDockTimer((s) => s.timer);
  const { pause, resume, stop } = useDockTimer.getState();
  const announce = useAnnounce();
  const [now, setNow] = useState(() => Date.now());
  const announcedEndRef = useRef(false);
  const running = Boolean(timer && timer.endsAt !== null);
  const rootRef = useRef<HTMLDivElement>(null);
  const shown = Boolean(timer && pathname !== timer.href);
  // Mounted on every page of the app, so this readies the shared chime for
  // whichever timer rings there (Safari needs a click for it beforehand).
  const sound = useAlarmPrefs((s) => s.sound);
  useChimeReady(sound || timer?.chime === true);

  // Inert under Amr's phone sheet, set by hand (React 18 has no `inert` prop).
  // Only what this made inert is let go: something else may hold it too.
  useIsomorphicLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    let made = false;
    const follow = (sheet: boolean) => {
      if (sheet && !made && !el.hasAttribute("inert")) {
        el.setAttribute("inert", "");
        made = true;
      } else if (!sheet && made) {
        el.removeAttribute("inert");
        made = false;
      }
    };
    follow(useMascotStore.getState().panel === "sheet");
    const unsubscribe = useMascotStore.subscribe((s) => follow(s.panel === "sheet"));
    return () => {
      unsubscribe();
      follow(false);
    };
  }, [shown]);

  const remaining = timer ? timerRemaining(timer, now) : 0;
  const done = Boolean(timer) && remaining === 0;
  const counting = Boolean(timer && timer.endsAt === null && typeof timer.endedAt === "number");

  useVisibilityTick(running || counting, 1000, () => setNow(Date.now()));

  const endsAt = timer?.endsAt ?? null;
  // Read again as it starts or resumes, before it paints: paused, `now`
  // stood still, and it showed the time left plus the length of the pause
  // until the first tick.
  useIsomorphicLayoutEffect(() => setNow(Date.now()), [endsAt]);

  // A tab in the background barely ticks: wake up at the end itself, so the
  // title flashes on time.
  useEffect(() => {
    if (endsAt === null) return;
    const t = setTimeout(() => setNow(Date.now()), Math.max(0, endsAt - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [endsAt]);

  // Time's up while docked: stop ticking and say so once.
  useEffect(() => {
    if (!timer) {
      announcedEndRef.current = false;
      return;
    }
    if (timer.endsAt !== null && remaining === 0) {
      useDockTimer.getState().expire();
      if (!announcedEndRef.current) {
        announcedEndRef.current = true;
        const away = pathname !== timer.href;
        // The timer's own page may say time's up itself, and ring its own.
        if (away || !saysOwnTimesUp(timer.href)) announce(`${timer.label}: time's up`, "assertive");
        if (away || !ringsOwnAlarm(timer.href)) timesUp({ sound: timer.chime });
      }
    } else if (remaining > 0) {
      announcedEndRef.current = false;
    }
  }, [timer, remaining, announce, pathname]);

  if (!timer || !shown) return null;
  const over = counting ? dockOvertime(timer, now) : 0;

  return (
    <div
      ref={rootRef}
      data-vt-hold="dock-timer"
      className={cn(
        // A slip of paper taped over the page; at zero the paper itself turns.
        "ink-note taped fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-4 z-40 flex max-w-[calc(100vw-2rem)] items-center gap-1 py-1 pl-3 pr-1 text-sm md:left-20",
        done && "border-warning"
      )}
      style={
        {
          "--note": done
            ? "color-mix(in srgb, var(--pigment-warning) 65%, var(--card))"
            : "var(--card)",
        } as CSSProperties
      }
    >
      {done ? (
        <TimeUpBell className="-ml-1 h-7 w-7" />
      ) : (
        <MiniDial left={remaining / timer.totalSeconds} className="-ml-1 h-7 w-7" />
      )}
      <Link
        href={timer.href}
        className="flex min-w-0 items-baseline gap-2 rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        aria-label={`${timer.label} timer: ${done ? "time's up" : `${formatClock(remaining)} left`}. Open the timer`}
      >
        {/* On a phone the name gives way, so "Time's up +1:35 over" stays on one line. */}
        <span className="min-w-0 max-w-[8rem] truncate font-medium text-text">{timer.label}</span>
        <span
          role="timer"
          className={cn(
            "shrink-0 whitespace-nowrap font-mono tabular-nums",
            done ? "text-warning" : "text-sub"
          )}
        >
          {done ? "Time's up" : formatClock(remaining)}
          {counting && <span className="ml-1.5">{overtimeText(over)}</span>}
        </span>
      </Link>
      {!done && (
        <IconButton
          label={running ? "Pause the timer" : "Resume the timer"}
          icon={running ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          onClick={() => (running ? pause() : resume())}
        />
      )}
      <IconButton label="Stop and close the timer" icon={<X aria-hidden="true" />} onClick={stop} />
    </div>
  );
}
