/**
 * The retro board's timer, kept by the wall clock.
 *
 * A running board saves when it ends (`timerEndsAt`) beside the seconds it
 * started from, and what is left is worked out from that. It used to save
 * a count that each open page subtracted a second from, so the clock stood
 * still with the page closed or its tab in the background, and ran twice as
 * fast with the board open in two tabs. Everything that starts or stops the
 * timer goes through here, so an end time never stays on a stopped board.
 */

import type { BoardState } from "@/app/(tools)/retro/types";

export type TimedBoard = Pick<BoardState, "timerSeconds" | "timerRunning" | "timerEndsAt">;

/** Whether a running board has no end time: saved before there was one. */
export function lacksTimerEnd(board: TimedBoard): boolean {
  return board.timerRunning && !Number.isFinite(board.timerEndsAt);
}

/**
 * Whole seconds left, never negative. Never more than it started from
 * either: the clock of the device that started it may run ahead of this one's.
 */
export function boardTimerLeft(board: TimedBoard, now = Date.now()): number {
  const from = Math.max(0, board.timerSeconds);
  if (!board.timerRunning || !Number.isFinite(board.timerEndsAt)) return from;
  return Math.max(0, Math.min(from, Math.ceil(((board.timerEndsAt as number) - now) / 1000)));
}

/** `board` with its timer running from `seconds`. */
export function withTimerRunning<B extends TimedBoard>(
  board: B,
  seconds: number,
  now = Date.now()
): B {
  return {
    ...board,
    timerSeconds: seconds,
    timerRunning: true,
    timerEndsAt: now + seconds * 1000,
  };
}

/** `board` with its timer stopped, at what is left unless `seconds` says otherwise. */
export function withTimerStopped<B extends TimedBoard>(
  board: B,
  seconds: number = boardTimerLeft(board)
): B {
  const next: B = { ...board, timerSeconds: seconds, timerRunning: false };
  delete next.timerEndsAt;
  return next;
}

/**
 * `next` with a timer that holds together, for a write that sets the fields
 * one by one (Amr, MCP), given the board as it was. What the write changed
 * is what counts: a board stopped keeps what was left, a new time or a new
 * end takes effect while it runs, and a board that starts gets a new end.
 * `patch` is what the caller sent on an update: a time sent on its own is a
 * new time even when it is the one the board started from ("5 minutes
 * again"). Sent with the end it had, the whole board came back.
 */
export function withTimerWritten<B extends TimedBoard>(
  next: B,
  before: TimedBoard | undefined,
  patch?: Readonly<Record<string, unknown>>,
  now = Date.now()
): B {
  const newSeconds =
    next.timerSeconds !== before?.timerSeconds ||
    (patch?.timerSeconds !== undefined && patch.timerEndsAt === undefined);
  if (!next.timerRunning) {
    if (next.timerEndsAt === undefined) return next;
    return withTimerStopped(
      next,
      newSeconds || !before ? next.timerSeconds : boardTimerLeft(before, now)
    );
  }
  if (Number.isFinite(next.timerEndsAt) && next.timerEndsAt !== before?.timerEndsAt) {
    const left = Math.ceil(((next.timerEndsAt as number) - now) / 1000);
    return left > next.timerSeconds ? { ...next, timerSeconds: left } : next;
  }
  return newSeconds || !before?.timerRunning || lacksTimerEnd(next)
    ? withTimerRunning(next, Math.max(0, next.timerSeconds), now)
    : next;
}
