"use client";

import { useId, useState, type FormEvent } from "react";
import { Bell, BellOff, Pause, Play, Square } from "lucide-react";
import { MiniDial, clockColor } from "@/components/ink/mini-dial";
import { Stopwatch } from "@/components/ink/stopwatch";
import { nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";
import { useAlarmPrefs } from "@/lib/celebrate/alarm-prefs";
import {
  SESSION_TIMER_LABEL_MAX,
  SESSION_TIMER_PRESETS_MIN,
  SESSION_TIMER_STEP_MS,
  formatTimerLeft,
} from "@/lib/whiteboard/session-timer";
import { formatClock, parseClock } from "../lib/timer-clock";
import { SESSION_TIMER_ADD_NAME } from "../lib/pick-status";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import {
  nudgeBoardTimer,
  pauseBoardTimer,
  resumeBoardTimer,
  startBoardTimer,
  stopBoardTimer,
  useBoardTimer,
  useTimerLeft,
} from "../hooks/use-session-timer";
import { CanvasSheet } from "./canvas-sheet";
import { SESSION_TIMER_TAKE_NAME } from "./session-timer-pill";
import { TimerMark } from "./tool-marks";

/** The length the sheet offers first: 5 minutes. */
const FIRST_LENGTH_SEC = 300;

/** A 44 px button in the sheet. */
const BUTTON =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-border px-3 text-sm text-text hover:bg-surface-deep focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 disabled:hover:bg-transparent";
const FIELD =
  "min-h-11 w-full min-w-0 rounded-lg border border-border bg-surface-deep px-3 text-sm text-text placeholder:text-sub";

/** A preset: its dial over its minutes. */
export const PRESET_BUTTON = "w-[3.25rem] flex-col gap-0.5 px-1.5 py-1.5 font-mono";
const LONGEST_PRESET = Math.max(...SESSION_TIMER_PRESETS_MIN);

/** A preset's minutes as a slice of the longest one's dial. */
export function PresetDial({ min }: { min: number }) {
  return (
    <MiniDial left={min / LONGEST_PRESET} color="var(--accent)" className="h-[1.875rem] w-7" />
  );
}

const HAND = nib("M20 23.4L20 4.6", 3, 5);

/** The timer that runs, as a watch beside its digits: the time left round its rim, and a hand on where it ends. */
function RunningWatch({ left, up, paused }: { left: number; up: boolean; paused: boolean }) {
  const share = up ? 0 : Math.max(0, Math.min(1, left));
  return (
    <Stopwatch left={share} color={clockColor(share, false)} className="mb-1 mt-3 w-20 shrink-0">
      <svg
        viewBox="0 0 40 40"
        className="h-10 w-10 shrink-0 overflow-visible"
        aria-hidden="true"
        focusable="false"
      >
        {paused ? (
          <path
            className="ink-rule ink-tone-ink"
            d="M15.4 13V27.4M24.8 12.8V27.2"
            strokeWidth={4}
          />
        ) : (
          <>
            <path className="ink-fill-ink" d={HAND} transform={`rotate(${share * 360} 20 20)`} />
            <circle cx={20} cy={20} r={2.8} className="ink-fill-ink" />
          </>
        )}
      </svg>
    </Stopwatch>
  );
}

/**
 * The board's session timer, for its facilitators (the owner and the
 * co-facilitators): a new run (the presets, 1 to 15 minutes, a length
 * typed as m:ss, and what it times), and while one runs, its controls
 * (Pause or Resume, -1m, +1m, Stop), every one 44 px. A sheet from the
 * bottom on a phone, the panel on wider screens. Opened from the board
 * toolbar's Timer, the Board menu (a phone's too), the board's own menu
 * (a right-click or a hold on bare board: a guest co-facilitator's way
 * in), and the pill. Starting one closes it, for the board and the pill.
 */
export function SessionTimerSheet({ boardId }: { boardId: string }) {
  const open = useBoardChromeStore((s) => s.sheet === "sessionTimer");
  const close = () => useBoardChromeStore.getState().closeSheet("sessionTimer");
  const t = useBoardTimer(boardId);
  const leftMs = useTimerLeft(t?.anchor ?? null);
  const sound = useAlarmPrefs((s) => s.sound);
  const setSound = useAlarmPrefs((s) => s.setSound);
  const [length, setLength] = useState(formatClock(FIRST_LENGTH_SEC));
  const [label, setLabel] = useState("");
  const [invalid, setInvalid] = useState(false);
  const lengthId = useId();
  const labelId = useId();
  const errorId = useId();
  const sec = parseClock(length);
  const up = t !== null && leftMs <= 0;
  const paused = t !== null && !t.anchor.running && !up;

  const start = (e?: FormEvent) => {
    e?.preventDefault();
    if (sec === null) {
      setInvalid(true);
      return;
    }
    if (startBoardTimer(sec * 1000, label)) close();
  };

  return (
    <CanvasSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      size="half"
      title={
        <>
          <TimerMark className="h-5 w-5" aria-hidden="true" />
          Session timer
        </>
      }
      label="Session timer"
      description="A timer everyone on the board sees."
      closeLabel="Close session timer"
      data-testid="session-timer-sheet"
      bodyClassName="space-y-4 px-3 pb-4 pt-3"
    >
      {t && (
        <section aria-label="This timer" className="flex items-center gap-4">
          <RunningWatch left={leftMs / Math.max(1, t.timer.durationMs)} up={up} paused={paused} />
          <div className="min-w-0 flex-1 space-y-2">
            <p
              className={cn("flex min-w-0 items-baseline gap-2", up ? "text-danger" : "text-text")}
            >
              <span className="shrink-0 font-mono text-2xl font-semibold tabular-nums">
                {up ? "Time's up" : formatTimerLeft(leftMs)}
              </span>
              {t.timer.label && <span className="min-w-0 truncate text-sm">{t.timer.label}</span>}
              {paused && <span className="shrink-0 text-xs text-sub">Paused</span>}
            </p>
            <div className="flex flex-wrap gap-2">
              {!up &&
                (paused ? (
                  <button type="button" className={BUTTON} onClick={resumeBoardTimer}>
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Resume
                  </button>
                ) : (
                  <button type="button" className={BUTTON} onClick={pauseBoardTimer}>
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    Pause
                  </button>
                ))}
              <button
                type="button"
                className={cn(BUTTON, "font-mono")}
                aria-label={SESSION_TIMER_TAKE_NAME}
                disabled={up}
                onClick={() => nudgeBoardTimer(-SESSION_TIMER_STEP_MS)}
              >
                −1m
              </button>
              <button
                type="button"
                className={cn(BUTTON, "font-mono")}
                aria-label={SESSION_TIMER_ADD_NAME}
                onClick={() => nudgeBoardTimer(SESSION_TIMER_STEP_MS)}
              >
                +1m
              </button>
              <button
                type="button"
                className={cn(BUTTON, "text-danger hover:bg-danger/10")}
                onClick={() => {
                  if (stopBoardTimer()) close();
                }}
              >
                <Square className="h-4 w-4" aria-hidden="true" />
                Stop
              </button>
            </div>
          </div>
        </section>
      )}

      <form onSubmit={start} aria-label={t ? "A new timer" : "Start a timer"} className="space-y-3">
        {t && (
          <h3 className="text-xs font-semibold uppercase tracking-wider text-sub">New timer</h3>
        )}
        <div role="group" aria-label="Length" className="flex flex-wrap gap-2">
          {SESSION_TIMER_PRESETS_MIN.map((min) => {
            const on = sec === min * 60;
            return (
              <button
                key={min}
                type="button"
                aria-pressed={on}
                // What it shows first, then in full (WCAG 2.5.3): "5m" said
                // out loud presses it.
                aria-label={`${min}m, ${min} ${min === 1 ? "minute" : "minutes"}`}
                onClick={() => {
                  setLength(formatClock(min * 60));
                  setInvalid(false);
                }}
                className={cn(
                  BUTTON,
                  PRESET_BUTTON,
                  on && "border-accent bg-accent/20 text-accent hover:bg-accent/20"
                )}
              >
                <PresetDial min={min} />
                {min}m
              </button>
            );
          })}
        </div>
        {/* Side by side where they fit, the label's under the length's where not. */}
        <div className="flex flex-wrap gap-3">
          <div className="w-32 space-y-1">
            <label htmlFor={lengthId} className="block text-xs text-sub">
              Length (m:ss)
            </label>
            <input
              id={lengthId}
              type="text"
              // A phone's number pad has no ":" for m:ss: its own keyboard,
              // which has (the timer object's length field does the same).
              inputMode="text"
              enterKeyHint="go"
              autoComplete="off"
              value={length}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? errorId : undefined}
              onChange={(e) => {
                setLength(e.target.value);
                setInvalid(false);
              }}
              className={cn(FIELD, "font-mono tabular-nums")}
            />
          </div>
          <div className="min-w-40 flex-1 space-y-1">
            <label htmlFor={labelId} className="block text-xs text-sub">
              What it times (optional)
            </label>
            <input
              id={labelId}
              type="text"
              enterKeyHint="go"
              autoComplete="off"
              maxLength={SESSION_TIMER_LABEL_MAX}
              placeholder="Silent writing"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className={FIELD}
            />
          </div>
        </div>
        {invalid && (
          <p id={errorId} role="alert" className="text-xs text-danger">
            Type a length in minutes, like 5 or 4:30.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-semibold text-bg hover:bg-accent/90 focus-visible:outline-2 focus-visible:outline-accent"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            {t ? "Start a new timer" : "Start for everyone"}
          </button>
          <button
            type="button"
            aria-pressed={sound}
            onClick={() => setSound(!sound)}
            className={cn(BUTTON, "border-transparent text-sub hover:text-text")}
          >
            {sound ? (
              <Bell className="h-4 w-4" aria-hidden="true" />
            ) : (
              <BellOff className="h-4 w-4" aria-hidden="true" />
            )}
            Chime when time is up
          </button>
        </div>
      </form>
    </CanvasSheet>
  );
}
