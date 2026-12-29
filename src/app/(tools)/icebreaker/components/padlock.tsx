import { draftBox, nib } from "@/lib/ink/draft";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { PEN_DIGITS } from "./digits";

/**
 * A lock of the escape game, with its number on it. `null` is a lock whose state
 * this screen doesn't know (a phone, or a room that keeps the score itself).
 */
export type LockState = "open" | "now" | "waiting" | "stuck" | null;

const BODY = draftBox(6, 25, 36, 28, { seed: 5, r: 5 });
const BODY_LINE = nib(BODY, 2.6, 4);
const SHUT = nib("M14 27L13.8 17.6Q14.4 6.4 24 6.2Q33.8 6.4 34.2 17.4L34 27", 4.4, 6);
/** One leg out of the body, the bow swung up. */
const AJAR = nib("M14 27L13.6 13.8Q13.8 2.8 23.4 2.4Q33.2 2.6 34.2 11.6L34.2 16", 4.4, 6);
/** A cross on a tag of its own: tried, and still shut. */
const TAG =
  "M41 41C46.8 40.8 50.4 44.2 50.4 49.2C50.2 54.4 46.4 57.4 41.4 57.2C36 57 32.8 53.6 33 48.8C33.2 44 36.4 41 41 41Z";
const TAG_LINE = nib(TAG, 1.8, 7);
const CROSS = "M38 45.6L45.4 53M45.4 45.4L37.8 52.8";
/** The key somebody is trying in it: this is the lock the team is on. */
const KEY_BOW =
  "M55 57.4Q54.8 62.6 50 62.6Q45 62.4 45.2 57.2Q45.6 52.6 50.2 52.6Q54.8 52.8 55 57.4Z";
const KEY = `M39.6 45L46.8 53.6M43.2 48.8L46.6 46M45.8 51.8L49 49.2${KEY_BOW}`;
const PAINT: Record<Exclude<LockState, null>, InkTone | null> = {
  open: "success",
  now: "warning",
  waiting: null,
  stuck: "danger",
};

/** The lock's lines in a 48 × 56 box, for the door and for a picture of one lock. */
export function PadlockShape({ state, number }: { state: LockState; number?: number }) {
  const paint = state === null ? "wood" : PAINT[state];
  const quiet = state === "waiting";
  return (
    <>
      <path
        className={quiet ? "ink-fill-sub" : "ink-fill-ink"}
        d={state === "open" ? AJAR : SHUT}
      />
      <path className="ink-paint ink-fill-paper" d={BODY} />
      {paint && <path className={`ink-paint ink-fill-${paint}`} d={BODY} />}
      <path className={quiet ? "ink-fill-sub" : "ink-fill-ink"} d={BODY_LINE} />
      {number !== undefined && PEN_DIGITS[number - 1] && (
        <path className="ink-fill-ink" d={PEN_DIGITS[number - 1]} />
      )}
      {state === "now" && (
        <>
          <path className="ink-paint ink-fill-paper" d={KEY_BOW} />
          <path className="ink-rule ink-tone-ink" d={KEY} strokeWidth={2.4} />
        </>
      )}
      {state === "stuck" && (
        <>
          <path className="ink-paint ink-fill-paper" d={TAG} />
          <path className="ink-fill-ink" d={TAG_LINE} />
          <path className="ink-rule ink-tone-danger" d={CROSS} strokeWidth={2.6} />
        </>
      )}
    </>
  );
}

/** One lock beside its own words. Decorative. */
export function Padlock({
  state = null,
  number,
  className,
}: {
  state?: LockState;
  number?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 48 56"
      className={cn("pointer-events-none h-11 w-auto shrink-0 overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      data-lock={state ?? undefined}
    >
      <PadlockShape state={state} number={number} />
    </svg>
  );
}
