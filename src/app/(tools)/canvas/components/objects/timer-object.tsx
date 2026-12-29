"use client";

/**
 * In-canvas timer widget.
 *
 * The data model lives in `WhiteboardTimer` — only `durationSec`,
 * `running`, `startedAt`, `remainingSec`, `label` are stored. Display
 * recomputes the current remaining seconds on every animation frame
 * by subtracting `(now - startedAt) / 1000` from `durationSec`.
 *
 * Play / pause / reset buttons change the clock via the supplied onUse
 * prop (the board's onObjectUse: it works on a locked timer). Start and
 * Pause add no undo step; Reset and +1m are one, whose undo puts the
 * clock back (lib/widget-use). The canvas's diff-sync pipeline broadcasts
 * the change so all peers see synchronised counts.
 *
 * It is drawn as a stopwatch: what is left of its length stands in the
 * groove round its box (lib/object-ink timerDial), over the digits' shoulders.
 *
 * Time's up is read from those same fields (lib/timer-clock): stopped at
 * zero, or running past its end. It stays red, with +1m in Start's place,
 * until Reset or +1m, so a peer who joins late sees it too. The alarm
 * (the chime, the title, the board's status) is the board's, which rings
 * for timers off screen as well (hooks/use-timer-alarm).
 *
 * A double-click on it edits its label (onDoubleClick, then `editing`).
 */

import { memo, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { AlarmClockPlus, RotateCcw } from "lucide-react";
import { clockColor } from "@/components/ink/mini-dial";
import type { Rect } from "@/lib/geometry/bbox";
import type { WhiteboardTimer } from "@/lib/stores/workspace-types";
import { useVisibilityTick } from "@/lib/hooks/use-visibility-tick";
import { MAX_TITLE_LEN } from "@/lib/whiteboard/object-validator";
import {
  WORLD_TOUCH_HIT_PAIR_FIRST_CLASS,
  WORLD_TOUCH_HIT_PAIR_SECOND_CLASS,
} from "../../lib/touch-hit";
import {
  TIMER_FINISHED,
  TIMER_STEP_SEC,
  formatClock,
  timerAdd,
  timerPause,
  timerRemaining,
  timerReset,
  timerStart,
  timerTimesUp,
} from "../../lib/timer-clock";
import type { ClockChange } from "../../lib/widget-use";
import {
  DIAL,
  SHEET_CORNERS,
  cssCorners,
  inkMix,
  timeFontPx,
  timerCrown,
  timerDial,
} from "../../lib/object-ink";
import { PEN, sheetShadow } from "./drawn-parts";
import { InlineEditor } from "./object-render-primitives";

interface TimerObjectProps {
  object: WhiteboardTimer;
  selected: boolean;
  /** Its label's editor is open. */
  editing?: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
  /** A double-click: the board decides whether it edits the label. */
  onDoubleClick?: () => void;
  /** The label's new text (Enter, Esc or leaving it). */
  onCommitEdit?: (text: string) => void;
  /** Its clock changed by its own buttons (the board's onObjectUse). */
  onUse: (patch: Partial<WhiteboardTimer>, change?: ClockChange) => void;
}

/** Its text's line height: its own, so timerButtonsBox lays it out as drawn. */
const LINE_HEIGHT = 1.6;
const LABEL_FONT_PX = 13;
const LABEL_GAP_PX = 2;
/** The row of buttons' gap over it. */
const ROW_GAP_PX = 4;
/** A button's side (world px), and the gap between the two. */
const BUTTON_PX = 26;
const BUTTON_GAP_PX = 4;
/** The digits' own line height: closer than the text's, so the box holds the row under them. */
const TIME_LINE_HEIGHT = 1.1;
/** The case's own line round the box, px. */
const EDGE_PX = 2;

/** How tall its column of label, time and buttons is, px. */
const columnPx = (o: Pick<WhiteboardTimer, "w" | "h" | "label" | "durationSec">): number =>
  (o.label ? LABEL_FONT_PX * LINE_HEIGHT + LABEL_GAP_PX : 0) +
  timeFontPx(o) * TIME_LINE_HEIGHT +
  ROW_GAP_PX +
  BUTTON_PX;

/** How much shorter the line of a label on paper of its own is, over and under its letters, px. */
const LABEL_TRIM_PX = 3;
/** Whether a timer is so low that its label reaches into the groove round its box. */
const labelInGroove = (o: WhiteboardTimer): boolean =>
  (o.h - columnPx(o)) / 2 + LABEL_TRIM_PX < DIAL.inset + DIAL.width / 2 + 1;

/**
 * Where a timer's buttons (Start or Pause, then Reset) are drawn, world
 * px (the timer unturned): the row that ends its column of label, time and
 * row, centred in its box (a label on one line, as a timer's short one
 * is). A finger's resize handles keep their targets off it
 * (lib/handle-subset handlesOver).
 */
export function timerButtonsBox(
  o: Pick<WhiteboardTimer, "x" | "y" | "w" | "h" | "label" | "durationSec">
): Rect {
  const column = columnPx(o);
  const w = BUTTON_PX * 2 + BUTTON_GAP_PX;
  return { x: o.x + (o.w - w) / 2, y: o.y + (o.h + column) / 2 - BUTTON_PX, w, h: BUTTON_PX };
}

/** A press on its buttons is theirs: no drag, and no label edit from a quick second press. */
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

function TimerObjectImpl({
  object: o,
  selected,
  editing = false,
  onPointerDown,
  onDoubleClick,
  onCommitEdit,
  onUse,
}: TimerObjectProps) {
  // R11-fix: initial state 0 → real value in useEffect. The previous
  // `useState(() => Date.now())` produced a different timestamp on
  // SSR vs client, triggering a hydration mismatch for every timer
  // widget on initial render. The 0 placeholder renders as "0:00"
  // for one frame, which is acceptable for a timer that's about to
  // show its real remaining time anyway.
  const [now, setNow] = useState(0);
  // Read again as it starts, resumes or gains a minute, before it paints:
  // `now` stands still while the timer does, and the first tick is 250 ms
  // off, so it showed its length plus the time since it was last read.
  useLayoutEffect(() => {
    setNow(Date.now());
  }, [o.running, o.startedAt]);
  // R5: pause the tick when the tab is hidden so we don't burn CPU,
  // and catch up the display the moment it becomes visible again.
  // Extracted into useVisibilityTick — same contract as ceremony-timer.
  useVisibilityTick(o.running, 250, () => setNow(Date.now()));

  const remaining = timerRemaining(o, now);
  // Before the first tick (now 0) only what's saved counts.
  const timesUp = now > 0 ? timerTimesUp(o, now) : !o.running && o.remainingSec === 0;
  const finished = timesUp && o.running;

  // R5: when the running timer reaches 0, persist running=false ONCE so
  // the next reload doesn't see "running with negative remaining" (the
  // display previously stayed red forever; the data model said running
  // but the math said 0). Fire only when transitioning to finished
  // (running + remaining<=0) to avoid an infinite mutation loop.
  useEffect(() => {
    if (!finished) return;
    // In a shared board, EVERY visible peer reaches 0 at ~the same instant and
    // would each persist running=false → N redundant store writes + broadcasts
    // at the finish boundary. Stagger by a small random delay and cancel if the
    // timer flips to stopped meanwhile: the first peer to persist broadcasts
    // running=false → o.running becomes false → `finished` turns false → this
    // effect's cleanup clears every other peer's pending write. The display
    // already reads 0:00 from `remaining`, so the deferral is invisible.
    const t = setTimeout(() => onUse({ ...TIMER_FINISHED }), Math.floor(Math.random() * 400));
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  const use = (patch: Partial<WhiteboardTimer> | null, change: ClockChange) => {
    if (patch) onUse(patch, change);
  };
  const onStart = () => use(timerStart(o, Date.now()), "live");
  const onPause = () => use(timerPause(o, Date.now()), "live");
  const onReset = () => use(timerReset(o), "step");
  const onAddMinute = () => use(timerAdd(o, TIMER_STEP_SEC, Date.now()), "step");
  const sheet = timesUp ? inkMix("var(--danger)", "var(--card)", 0.14) : "var(--card)";

  return (
    // Pointer surface only: keyboard users select objects with Tab and
    // edit with Enter on the board (role="application"), as a frame's.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      onPointerDown={editing ? undefined : onPointerDown}
      onDoubleClick={onDoubleClick}
      data-canvas-object-kind="timer"
      data-canvas-object-id={o.id}
      data-times-up={timesUp ? "" : undefined}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${o.x}px, ${o.y}px, 0)${o.rotation ? ` rotate(${o.rotation}deg)` : ""}`,
        width: o.w,
        height: o.h,
        background: sheet,
        border: `${EDGE_PX}px solid ${timesUp ? "var(--danger)" : PEN}`,
        borderRadius: cssCorners(SHEET_CORNERS),
        boxShadow: sheetShadow(selected),
        cursor: o.locked ? "default" : "move",
        zIndex: o.z,
        opacity: o.locked ? 0.85 : 1,
        userSelect: "none",
        WebkitUserSelect: "none",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: 8,
        boxSizing: "border-box",
        lineHeight: LINE_HEIGHT,
      }}
    >
      <Dial
        w={o.w}
        h={o.h}
        durationSec={o.durationSec}
        left={timesUp ? 0 : Math.max(0, Math.min(1, remaining / o.durationSec))}
        timesUp={timesUp}
      />
      {(o.label || editing) && (
        <div
          dir={editing ? undefined : "auto"}
          className={editing ? undefined : "truncate"}
          title={editing ? undefined : o.label}
          style={{
            maxWidth: "100%",
            // Cut at its end, never across its letters, in a low timer.
            flexShrink: 0,
            fontSize: LABEL_FONT_PX,
            color: "var(--sub)",
            fontFamily: "ui-sans-serif, system-ui, sans-serif",
            marginBottom: LABEL_GAP_PX,
            ...(editing
              ? {
                  position: "relative",
                  width: "100%",
                  height: LABEL_FONT_PX * LINE_HEIGHT,
                }
              : labelInGroove(o)
                ? {
                    // On paper of its own: no line runs through its letters.
                    margin: `${LABEL_TRIM_PX}px 0 ${LABEL_TRIM_PX + LABEL_GAP_PX}px`,
                    padding: "0 4px",
                    lineHeight: `${LABEL_FONT_PX * LINE_HEIGHT - LABEL_TRIM_PX * 2}px`,
                    background: sheet,
                  }
                : null),
          }}
        >
          {editing ? (
            <InlineEditor
              initialText={o.label ?? ""}
              onCommit={(text) => onCommitEdit?.(text)}
              label="Timer label"
              maxLength={MAX_TITLE_LEN}
              background="transparent"
              color="var(--text)"
              fontSize={LABEL_FONT_PX}
              align="center"
              padding={0}
            />
          ) : (
            o.label
          )}
        </div>
      )}
      <div
        style={{
          fontSize: timeFontPx(o),
          lineHeight: TIME_LINE_HEIGHT,
          fontFamily: "ui-monospace, SFMono-Regular, monospace",
          color: timesUp ? "var(--danger)" : "var(--text)",
          fontVariantNumeric: "tabular-nums",
          fontWeight: 700,
          whiteSpace: "nowrap",
        }}
      >
        {timesUp ? (
          // Smaller in the same line, so the buttons stay where they were.
          <span style={{ fontSize: "0.5em" }}>Time&rsquo;s up</span>
        ) : (
          formatClock(remaining)
        )}
      </div>
      {/* The buttons' row: its presses are theirs (they're the controls). */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div
        style={{ display: "flex", gap: BUTTON_GAP_PX, marginTop: ROW_GAP_PX }}
        // Stop the buttons' pointer events from starting a drag; to a
        // finger they're the board's controls, a tap working them at once
        // (selected or not), 44 px on screen on a coarse pointer and drawn
        // as they are (lib/touch-hit): the timer's box holds no bigger.
        // Selected, a finger's handles give way to them (timerButtonsBox).
        data-board-control
        onPointerDown={stop}
        onDoubleClick={stop}
      >
        {timesUp ? (
          <button
            type="button"
            onClick={onAddMinute}
            data-board-control
            className={WORLD_TOUCH_HIT_PAIR_FIRST_CLASS}
            aria-label="Add a minute"
            title="+1m"
            style={btn}
          >
            <AlarmClockPlus style={{ width: 14, height: 14 }} />
          </button>
        ) : o.running ? (
          <button
            type="button"
            onClick={onPause}
            data-board-control
            className={WORLD_TOUCH_HIT_PAIR_FIRST_CLASS}
            aria-label="Pause timer"
            style={btn}
          >
            <KeyMark d={PAUSE_MARK} paint="var(--pigment-warning)" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onStart}
            data-board-control
            className={WORLD_TOUCH_HIT_PAIR_FIRST_CLASS}
            aria-label="Start timer"
            style={btn}
          >
            <KeyMark d={PLAY_MARK} paint="var(--pigment-success)" />
          </button>
        )}
        <button
          type="button"
          onClick={onReset}
          data-board-control
          className={WORLD_TOUCH_HIT_PAIR_SECOND_CLASS}
          aria-label="Reset timer"
          style={btn}
        >
          <RotateCcw style={{ width: 14, height: 14 }} />
        </button>
      </div>
    </div>
  );
}

/**
 * The stopwatch round a timer's digits: the groove inside its edge, filled for
 * the share of its length that is left, a tick for each minute, and the winder
 * on its top edge, ringing once the time is up. Decorative: the digits and
 * "Time's up" say it.
 */
const Dial = memo(function Dial({
  w,
  h,
  durationSec,
  left,
  timesUp,
}: {
  w: number;
  h: number;
  durationSec: number;
  /** The share of its length that is left, 0 to 1. */
  left: number;
  timesUp: boolean;
}) {
  const { track, ticks } = useMemo(() => timerDial(w, h, durationSec), [w, h, durationSec]);
  const crown = useMemo(() => timerCrown(w), [w]);
  return (
    <svg
      width={w}
      height={h}
      // From the corner of the box, not from inside its edge.
      style={{
        position: "absolute",
        left: -EDGE_PX,
        top: -EDGE_PX,
        overflow: "visible",
        pointerEvents: "none",
        // Under the words: a low timer's reach into the groove.
        zIndex: -1,
      }}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-fill-paper" d={crown.neck} style={{ stroke: PEN }} strokeWidth={1.5} />
      <path className="ink-fill-paper" d={crown.cap} />
      <path className="ink-paint ink-fill-warning" d={crown.cap} />
      <path d={crown.cap} style={{ stroke: PEN }} strokeWidth={1.5} />
      <path d={crown.button} style={{ stroke: PEN }} strokeWidth={3.6} />
      {timesUp && <path d={crown.ringing} stroke="var(--danger)" strokeWidth={2} />}
      <path
        d={track}
        stroke={timesUp ? "var(--danger)" : "var(--surface-deep)"}
        strokeWidth={DIAL.width}
      />
      {left > 0 && (
        <path
          data-timer-left={left}
          d={track}
          pathLength={1}
          stroke={clockColor(left, false)}
          strokeWidth={DIAL.width}
          strokeDasharray={`${left} 2`}
          strokeLinecap="butt"
        />
      )}
      <path d={ticks} style={{ stroke: PEN }} strokeWidth={1.3} />
    </svg>
  );
});

const PLAY_MARK = "M4.4 2.8Q9.4 5.1 13 8Q9.4 11 4.6 13.3Z";
const PAUSE_MARK = "M3.6 3.1L6.7 3L6.8 13L3.7 13.1ZM9.4 3L12.4 2.9L12.5 12.9L9.5 13Z";

/** Start's and Pause's mark on their key, painted and gone round with the pen. */
function KeyMark({ d, paint }: { d: string; paint: string }) {
  return (
    <svg viewBox="0 0 16 16" width={14} height={14} aria-hidden="true" focusable="false">
      <path
        d={d}
        fill={paint}
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const btn: React.CSSProperties = {
  // Its finger's hit area (a ::before) sits on it.
  position: "relative",
  width: BUTTON_PX,
  height: BUTTON_PX,
  borderRadius: "6px 5px 7px 5px / 5px 7px 5px 6px",
  border: `1.5px solid ${PEN}`,
  background: "var(--card)",
  color: "var(--text)",
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

export const TimerObject = memo(TimerObjectImpl);
