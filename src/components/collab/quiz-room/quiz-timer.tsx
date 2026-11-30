"use client";

/**
 * A live quiz question's countdown, from the quiz's own state (the one
 * timer a quiz room has; the room-extras timer stays off). "10 seconds
 * left." is said once a question, politely, for a limit longer than that,
 * and the countdown itself says time's up once, assertively, and rings
 * (`RoomCountdown` with `alarm`). Mount one per device, keyed by the
 * question, so each question warns once; the big screen draws its own
 * silent one.
 */

import { useEffect, useRef } from "react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { RoomCountdown, useTimerNow } from "@/components/collab/room-countdown";
import { roomTimerLeft, type RoomTimer } from "@/lib/realtime/room-timer";

/** The point at which "10 seconds left." is said, once a question. */
export const QUIZ_WARN_AT_SECONDS = 10;

export interface QuizTimerProps {
  timer: RoomTimer | null;
  /** Say and ring time's up here (default true; one per device). */
  alarm?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function QuizTimer({ timer, alarm = true, size = "md", className }: QuizTimerProps) {
  const now = useTimerNow(timer);
  const announce = useAnnounce();
  const warned = useRef(false);
  const left = timer ? roomTimerLeft(timer, now) : null;
  const total = timer?.totalSeconds ?? 0;
  useEffect(() => {
    if (!alarm || warned.current || left === null || timer?.endsAt === null) return;
    if (total > QUIZ_WARN_AT_SECONDS && left > 0 && left <= QUIZ_WARN_AT_SECONDS) {
      warned.current = true;
      announce(`${QUIZ_WARN_AT_SECONDS} seconds left.`);
    }
  }, [alarm, left, total, timer?.endsAt, announce]);
  if (!timer) return null;
  return <RoomCountdown timer={timer} alarm={alarm} size={size} className={className} />;
}
