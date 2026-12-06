"use client";

/**
 * The box games' pitch timebox while it is on the dock: the page's one
 * clock, beside its Game switcher, so it shows with Pause and Stop
 * whichever game is on screen (another game, a finished box game, Buy a
 * feature) and names the box game it times. A box game's view only starts
 * it ("Start the 2-minute timebox"); the dock shows no pill on the page
 * that owns the timer, so this is the clock here. Loaded only while a
 * pitch is being timed.
 */

import { useEffect, useId, useLayoutEffect, useRef } from "react";
import type { DockedTimer } from "@/lib/timer/dock-timer";
import { DockTimebox } from "../../example-mapping/timebox";

/** The page that owns the pitch timer on the dock (the page pins its own copy equal). */
export const PITCH_HREF = "/buy-a-feature";

/** Minutes a team has for its pitch. */
export const PITCH_MINUTES = 2;

let focusOnShow = false;

/**
 * Called as a pitch starts: the start button that had focus goes, so the
 * clock takes focus when it appears.
 */
export function focusPitchClockOnShow() {
  focusOnShow = true;
}

export function PitchClock({
  timer,
  onGoneWithFocus,
}: {
  timer: DockedTimer;
  /** It went (its own Stop) while focus was in it: the page says where focus goes. */
  onGoneWithFocus?: () => void;
}) {
  const labelId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const gone = useRef(onGoneWithFocus);
  gone.current = onGoneWithFocus;

  useEffect(() => {
    if (!focusOnShow) return;
    focusOnShow = false;
    ref.current?.focus();
  }, []);

  // A layout cleanup runs before the clock leaves the page, while focus can still be seen in it.
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      if (!el?.contains(document.activeElement)) return;
      const tell = gone.current;
      if (tell) window.setTimeout(tell, 0);
    };
  }, []);

  return (
    <div
      ref={ref}
      role="group"
      aria-labelledby={labelId}
      tabIndex={-1}
      className="min-w-0 space-y-1 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <p id={labelId} className="break-words text-xs text-sub">
        Pitch timebox: {timer.label}
      </p>
      <DockTimebox label={timer.label} href={PITCH_HREF} minutes={PITCH_MINUTES} what="a pitch" />
    </div>
  );
}
