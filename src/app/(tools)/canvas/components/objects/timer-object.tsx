"use client";

/**
 * In-canvas timer widget.
 *
 * The data model lives in `WhiteboardTimer` — only `durationSec`,
 * `running`, `startedAt`, `remainingSec`, `label` are stored. Display
 * recomputes the current remaining seconds on every animation frame
 * by subtracting `(now - startedAt) / 1000` from `durationSec`.
 *
 * Play / pause / reset buttons mutate the data model via the supplied
 * onMutate prop; the canvas's diff-sync pipeline broadcasts the
 * change so all peers see synchronised counts.
 */

import { memo, useEffect, useState } from "react";
import { Play, Pause, RotateCcw, Timer as TimerIcon } from "lucide-react";
import type { Rect } from "@/lib/geometry/bbox";
import type { WhiteboardTimer } from "@/lib/stores/workspace-types";
import { useVisibilityTick } from "@/lib/hooks/use-visibility-tick";
import {
  WORLD_TOUCH_HIT_PAIR_FIRST_CLASS,
  WORLD_TOUCH_HIT_PAIR_SECOND_CLASS,
} from "../../lib/touch-hit";

interface TimerObjectProps {
  object: WhiteboardTimer;
  selected: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
  onMutate: (patch: Partial<WhiteboardTimer>) => void;
}

/** Its text's line height: its own, so timerButtonsBox lays it out as drawn. */
const LINE_HEIGHT = 1.6;
const LABEL_FONT_PX = 11;
const LABEL_GAP_PX = 2;
/** The row of buttons' gap over it. */
const ROW_GAP_PX = 4;
/** A button's side (world px), and the gap between the two. */
const BUTTON_PX = 22;
const BUTTON_GAP_PX = 4;
const timeFontPx = (h: number) => Math.min(36, h * 0.45);

/**
 * Where a timer's buttons (Start or Pause, then Reset) are drawn, world
 * px (the timer unturned): the row that ends its column of label, time and
 * row, centred in its box (a label on one line, as a timer's short one
 * is). A finger's resize handles keep their targets off it
 * (lib/handle-subset handlesOver).
 */
export function timerButtonsBox(o: Pick<WhiteboardTimer, "x" | "y" | "w" | "h" | "label">): Rect {
  const column =
    (o.label ? LABEL_FONT_PX * LINE_HEIGHT + LABEL_GAP_PX : 0) +
    timeFontPx(o.h) * LINE_HEIGHT +
    ROW_GAP_PX +
    BUTTON_PX;
  const w = BUTTON_PX * 2 + BUTTON_GAP_PX;
  return { x: o.x + (o.w - w) / 2, y: o.y + (o.h + column) / 2 - BUTTON_PX, w, h: BUTTON_PX };
}

function format(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

function TimerObjectImpl({ object: o, selected, onPointerDown, onMutate }: TimerObjectProps) {
  // R11-fix: initial state 0 → real value in useEffect. The previous
  // `useState(() => Date.now())` produced a different timestamp on
  // SSR vs client, triggering a hydration mismatch for every timer
  // widget on initial render. The 0 placeholder renders as "0:00"
  // for one frame, which is acceptable for a timer that's about to
  // show its real remaining time anyway.
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
  }, []);
  // R5: pause the tick when the tab is hidden so we don't burn CPU,
  // and catch up the display the moment it becomes visible again.
  // Extracted into useVisibilityTick — same contract as ceremony-timer.
  useVisibilityTick(o.running, 250, () => setNow(Date.now()));

  const remaining =
    o.running && o.startedAt
      ? Math.max(0, o.durationSec - (now - o.startedAt) / 1000)
      : (o.remainingSec ?? o.durationSec);
  const finished = remaining <= 0 && o.running;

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
    const t = setTimeout(
      () => onMutate({ running: false, startedAt: undefined, remainingSec: 0 }),
      Math.floor(Math.random() * 400)
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  const onStart = () => {
    if (o.running) return;
    onMutate({
      running: true,
      startedAt: Date.now() - (o.durationSec - (o.remainingSec ?? o.durationSec)) * 1000,
    });
  };
  const onPause = () => {
    if (!o.running) return;
    onMutate({ running: false, remainingSec: remaining, startedAt: undefined });
  };
  const onReset = () => {
    onMutate({ running: false, startedAt: undefined, remainingSec: o.durationSec });
  };

  return (
    <div
      onPointerDown={onPointerDown}
      data-canvas-object-kind="timer"
      data-canvas-object-id={o.id}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${o.x}px, ${o.y}px, 0)${o.rotation ? ` rotate(${o.rotation}deg)` : ""}`,
        width: o.w,
        height: o.h,
        background: finished ? "rgba(239, 68, 68, 0.15)" : "#0b0f17",
        border: `2px solid ${selected ? "var(--accent)" : finished ? "#f87171" : "#475569"}`,
        borderRadius: 10,
        boxShadow: selected
          ? "0 0 12px color-mix(in srgb, var(--accent) 40%, transparent)"
          : "0 1px 3px rgba(0,0,0,0.3)",
        cursor: o.locked ? "default" : "move",
        zIndex: o.z,
        opacity: o.locked ? 0.85 : 1,
        userSelect: "none",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: 8,
        boxSizing: "border-box",
        lineHeight: LINE_HEIGHT,
      }}
    >
      {o.label && (
        <div
          style={{
            fontSize: LABEL_FONT_PX,
            color: "#94a3b8",
            fontFamily: "ui-sans-serif, system-ui, sans-serif",
            marginBottom: LABEL_GAP_PX,
          }}
        >
          {o.label}
        </div>
      )}
      <div
        style={{
          fontSize: timeFontPx(o.h),
          fontFamily: "ui-monospace, SFMono-Regular, monospace",
          color: finished ? "#fecaca" : "#e5e7eb",
          fontVariantNumeric: "tabular-nums",
          fontWeight: 700,
        }}
      >
        {format(remaining)}
      </div>
      <div
        style={{ display: "flex", gap: BUTTON_GAP_PX, marginTop: ROW_GAP_PX }}
        // Stop the buttons' pointer events from starting a drag; to a
        // finger they're the board's controls, a tap working them at once
        // (selected or not), 44 px on screen on a coarse pointer and drawn
        // as they are (lib/touch-hit): the timer's box holds no bigger.
        // Selected, a finger's handles give way to them (timerButtonsBox).
        data-board-control
        onPointerDown={(e) => e.stopPropagation()}
      >
        {o.running ? (
          <button
            type="button"
            onClick={onPause}
            data-board-control
            className={WORLD_TOUCH_HIT_PAIR_FIRST_CLASS}
            aria-label="Pause timer"
            style={{ ...btn, background: "rgba(245,158,11,0.15)", color: "#fcd34d" }}
          >
            <Pause style={{ width: 12, height: 12 }} />
          </button>
        ) : (
          <button
            type="button"
            onClick={onStart}
            data-board-control
            className={WORLD_TOUCH_HIT_PAIR_FIRST_CLASS}
            aria-label="Start timer"
            style={{ ...btn, background: "rgba(52,211,153,0.15)", color: "#6ee7b7" }}
          >
            <Play style={{ width: 12, height: 12 }} />
          </button>
        )}
        <button
          type="button"
          onClick={onReset}
          data-board-control
          className={WORLD_TOUCH_HIT_PAIR_SECOND_CLASS}
          aria-label="Reset timer"
          style={{ ...btn, background: "rgba(148,163,184,0.15)", color: "#cbd5e1" }}
        >
          <RotateCcw style={{ width: 12, height: 12 }} />
        </button>
      </div>
      <div style={{ position: "absolute", top: 4, left: 6, color: "#475569" }}>
        <TimerIcon style={{ width: 10, height: 10 }} />
      </div>
    </div>
  );
}

const btn: React.CSSProperties = {
  // Its finger's hit area (a ::before) sits on it.
  position: "relative",
  width: BUTTON_PX,
  height: BUTTON_PX,
  borderRadius: 4,
  border: "none",
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
};

export const TimerObject = memo(TimerObjectImpl);
