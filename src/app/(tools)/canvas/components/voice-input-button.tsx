"use client";

/**
 * The mic on the board (Phase 33): tap to dictate a sticky note, tap
 * again (or Esc) to commit it. Views of the board's one dictation, which
 * canvas-client owns (hooks/use-voice-input): the recognizer, the
 * transcript, the sticky it makes and its Escape all live there, so these
 * only show that state.
 *
 * Two parts, so the trigger can sit where each layout wants it while
 * what an open mic shows stays mounted in one place:
 *  - VoiceTrigger, the mic button: in the session's card on wider
 *    screens, in the top bar on a compact board. One per layout.
 *  - VoiceStatus, rendered once by the page: the live region, the
 *    Listening pill and the error notice.
 */

import {
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type RefObject,
} from "react";
import { Mic, MicOff } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import { MICROPHONE } from "@/lib/ink/drawings/options/canvas-people";
import { cn } from "@/lib/utils";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { AMR_SHEET_ATTR, isAmrSheetOpen } from "@/lib/layout/amr-sheet";
import { readHeaderBottom } from "@/lib/layout/use-visible-area";
import { useBoardSessionStore } from "@/lib/whiteboard/session-store";
import { useVoiceInputState, type VoiceInput } from "../hooks/use-voice-input";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { measureChromeInsets } from "../hooks/use-stage-chrome-insets";
import { BOARD_Z } from "../lib/layers";
import { BOARD_PAPER, PILL_CORNERS } from "./bar-parts";
import { BoardSurface } from "./board-portal-host";
import { SESSION_TIMER_PILL_ATTR } from "./session-timer-pill";

/** Sound coming in from both sides. */
const SOUND = nib(
  "M8.6 9.6Q5 15.4 8.4 21.6M2.6 5.6Q-3 15.4 2.4 25.4M39.6 9.4Q43.2 15.2 39.8 21.4M45.6 5.4Q51.2 15.2 45.8 25.2",
  3.2,
  4
);

/** Not a sound yet: a ring clear of the mic, which spreads while it opens. */
const OPENING = ring(24, 22, 23, 23, -0.6, 1.3);

interface Props {
  /** The board's dictation (useVoiceInput in canvas-client). */
  voice: VoiceInput;
}

/** A box on the screen, px. */
interface Box {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** The pill's and the notice's height kept free for them, px (44 px Stop on touch, padded). */
const SPOT_H = 52;
/** The narrowest room inside the stage worth taking, px; less, and the foot it is. */
export const SPOT_MIN_W = 160;

/**
 * Where the pill and the error notice stand on a board that isn't compact:
 * inside its stage, centred under its top chrome (the toolbar and the tag
 * row: `insets.top`, from measureChromeInsets) and past the rail on its
 * left (`insets.left`), clear of what stands over the board's top there
 * (`avoid`: the board's open panel, the Find bar, Amr's figure) on the
 * side each is on. Never over the site's header (`headerBottom`, its
 * bottom edge on screen, 0 out of sight): with the page scrolled so the
 * board's top is under it, they stand 8 px under the header, and the room
 * and what's in the way are reckoned there. Under what already stands at
 * the stage's top centre (`under`: the session timer's pill), 8 px down,
 * so its countdown and its controls stay in sight while the mic is open.
 * Null where the stage has no such room on screen (scrolled off, or too
 * narrow): they stay at the screen's foot then (AT_FOOT).
 */
export function voiceSpotInStage(
  stage: Box,
  insets: Readonly<{ top: number; left: number }>,
  avoid: readonly Box[],
  screenH: number,
  headerBottom = 0,
  under: readonly Box[] = []
): { top: number; left: number; maxWidth: number } | null {
  let top = Math.round(Math.max(stage.top + insets.top + 8, headerBottom + 8));
  for (const u of under) {
    if (u.right <= stage.left || u.left >= stage.right) continue;
    if (u.bottom <= top || u.top >= top + SPOT_H) continue;
    top = Math.round(u.bottom + 8);
  }
  if (top + SPOT_H > Math.min(stage.bottom, screenH)) return null;
  let left = stage.left + insets.left + 8;
  let right = stage.right - 8;
  const middle = (stage.left + stage.right) / 2;
  for (const a of avoid) {
    if (a.bottom <= top || a.top >= top + SPOT_H) continue;
    if (a.right <= left || a.left >= right) continue;
    if ((a.left + a.right) / 2 >= middle) right = Math.min(right, a.left - 8);
    else left = Math.max(left, a.right + 8);
  }
  if (right - left < SPOT_MIN_W) return null;
  return { top, left: Math.round((left + right) / 2), maxWidth: Math.floor(right - left) };
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** What a board's top stands under: its open panel, the Find bar, and Amr. */
const SPOT_AVOID = `[data-sheet-placement="panel"], [data-find-bar], [data-mascot-hit]`;

/**
 * The pill's spot in the stage while `on` (voiceSpotInStage), as inline
 * style, kept current as the page scrolls or resizes, the stage changes
 * size or what it avoids comes and goes (`deps`); null for the foot.
 */
function useStageSpot(
  stageRef: RefObject<HTMLElement | null> | undefined,
  on: boolean,
  deps: readonly unknown[]
): CSSProperties | null {
  const [spot, setSpot] = useState<CSSProperties | null>(null);
  useIsomorphicLayoutEffect(() => {
    const stage = stageRef?.current;
    if (!on || !stage) {
      setSpot(null);
      return;
    }
    let frame = 0;
    const measure = () => {
      frame = 0;
      const avoid = Array.from(document.querySelectorAll<HTMLElement>(SPOT_AVOID)).map((el) =>
        el.getBoundingClientRect()
      );
      const under = Array.from(
        document.querySelectorAll<HTMLElement>(`[${SESSION_TIMER_PILL_ATTR}]`)
      ).map((el) => el.getBoundingClientRect());
      const at = voiceSpotInStage(
        stage.getBoundingClientRect(),
        measureChromeInsets(stage),
        avoid,
        window.innerHeight,
        readHeaderBottom(),
        under
      );
      setSpot((prev) => {
        if (!at) return null;
        const next = {
          top: `${at.top}px`,
          left: `${at.left}px`,
          maxWidth: `${at.maxWidth}px`,
        };
        return prev &&
          prev.top === next.top &&
          prev.left === next.left &&
          prev.maxWidth === next.maxWidth
          ? prev
          : next;
      });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    // Once more after what it avoids has placed itself (the Find bar
    // measures its own top as it opens).
    schedule();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
    ro?.observe(stage);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      ro?.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageRef, on, ...deps]);
  return on ? spot : null;
}

/** The mic button. `className` sizes it for the bar it sits in. */
export function VoiceTrigger({
  voice,
  className = "w-8 h-8",
}: Props & {
  className?: string;
}) {
  const { supported, readOnly, start, stop } = voice;
  const { connecting, listening, active } = useVoiceInputState(voice);

  if (!supported) {
    return (
      <button
        type="button"
        disabled
        title="Voice input is not supported in this browser (try Chrome, Edge, or Safari)."
        className={cn(
          "min-touch-coarse inline-flex items-center justify-center rounded text-sub cursor-not-allowed",
          className
        )}
        aria-label="Voice input (not supported)"
        data-canvas-export-ignore="true"
      >
        <MicOff className="w-4 h-4" aria-hidden="true" />
      </button>
    );
  }

  if (readOnly) {
    return (
      <button
        type="button"
        disabled
        title="View-only — voice input disabled."
        className={cn(
          "min-touch-coarse inline-flex items-center justify-center rounded text-sub cursor-not-allowed",
          className
        )}
        aria-label="Voice input (view-only)"
        data-canvas-export-ignore="true"
      >
        <Mic className="w-4 h-4" aria-hidden="true" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => (active ? stop() : start())}
      title={
        connecting
          ? "Opening microphone…"
          : listening
            ? "Stop dictating — Esc also commits"
            : "Dictate a sticky note"
      }
      aria-label={active ? "Stop voice input" : "Start voice input"}
      aria-pressed={active}
      aria-busy={connecting}
      className={cn(
        "min-touch-coarse inline-flex items-center justify-center rounded transition-colors",
        className,
        listening
          ? "bg-danger/20 text-danger ring-2 ring-danger motion-safe:animate-pulse"
          : connecting
            ? "bg-warning/20 text-warning ring-2 ring-warning"
            : "text-sub hover:text-text hover:bg-surface-deep"
      )}
      data-canvas-export-ignore="true"
    >
      <Mic className="w-4 h-4" aria-hidden="true" />
    </button>
  );
}

function subscribeAmrSheet(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [AMR_SHEET_ATTR],
  });
  return () => observer.disconnect();
}

/**
 * Where the pill and the error notice stand: centred at the foot of the
 * screen, and on a phone above Amr's band (`--amr-band-bottom`, which
 * counts the home indicator), as the toasts sit, so a pill over a sheet
 * never reaches his corner. On a compact board, right above its bottom
 * row (the dock, the pill and the status slot: `--board-chrome-bottom`,
 * from the screen's bottom, which the board publishes while it's up).
 * Without either, as it always was.
 */
const AT_FOOT = cn(
  "bottom-[max(1.5rem,calc(0.75rem+var(--amr-band-bottom,env(safe-area-inset-bottom,0px))),calc(0.5rem+var(--board-chrome-bottom,0px)))]",
  BOARD_Z.voiceListening
);

/**
 * While Amr's phone sheet is open: it covers the page, foot included, and
 * he docks in its bottom corner, so they go where the toasts go over it
 * (layout/app-toaster's SHEET_OFFSET, `--amr-toast-top`): at the top, over
 * the site header's row, on a layer over his sheet. The same while one of
 * a compact board's own sheets is open: it rises from the foot too.
 */
const OVER_AMR_SHEET = cn(
  "top-[var(--amr-toast-top,max(8px,env(safe-area-inset-top,0px)))]",
  BOARD_Z.voiceOverAmrSheet
);

/**
 * What an open mic shows: its live region, the Listening pill with Stop,
 * and why the last dictation failed. Rendered once, wherever the trigger
 * is. On a compact board the board's status slot shows Listening and
 * Stop instead of the pill (lib/pick-status), and the top bar's mic shows
 * it's on. A sheet over the board (one of its own, or Amr's) covers both,
 * so while one is open the pill shows there too: an open mic is never out
 * of sight.
 *
 * It renders into the board's portal host, beside the sheets. In the page
 * it would be held in the tool page's own stacking context (its root is
 * `isolate`) under every sheet whatever its layer, and in `main`, which
 * Amr's phone sheet makes inert. An open mic is sensitive state: one
 * hidden behind a sheet is one people forget is still recording.
 *
 * On a board that isn't compact (a tablet, a desktop) they stand inside
 * the board's stage (`stageRef`), under its toolbar and the session
 * timer's pill, clear of the rail, an open panel, the Find bar and Amr
 * (voiceSpotInStage), not at the screen's foot over the zoom bar and the
 * page; still in the host, positioned from the stage's box. Where the
 * stage has no room on screen, the foot as before.
 */
export function VoiceStatus({
  voice,
  stageRef,
}: Props & {
  /** The board's stage, which the pill stands in on a board that isn't compact. */
  stageRef?: RefObject<HTMLElement | null>;
}) {
  const { stop, dismissError } = voice;
  const { connecting, listening, active, liveText, interim, error } = useVoiceInputState(voice);
  const sheet = useBoardChromeStore((s) => s.sheet);
  const findOpen = useBoardChromeStore((s) => s.findOpen);
  // The session timer's pill coming and going (it stands under it).
  const timerOn = useBoardSessionStore((s) => s.session?.timer !== undefined);
  const boardSheetOpen = sheet !== null;
  const amrSheetOpen = useSyncExternalStore(subscribeAmrSheet, isAmrSheetOpen, () => false);
  const compact = useCompactBoard();
  const covered = boardSheetOpen || amrSheetOpen;
  const inStage = useStageSpot(stageRef, !compact && !amrSheetOpen && (active || !!error), [
    sheet,
    findOpen,
    timerOn,
  ]);
  const spot = inStage
    ? BOARD_Z.voiceListening
    : amrSheetOpen || (compact && boardSheetOpen)
      ? OVER_AMR_SHEET
      : AT_FOOT;

  return (
    <BoardSurface>
      {/* aria-live region announces transcript progress for screen readers. */}
      <span className="sr-only" role="status" aria-live="polite">
        {connecting
          ? "Opening microphone."
          : listening
            ? `Listening: ${liveText}${interim ? " " + interim : ""}`
            : ""}
      </span>
      {active && (
        <div
          className={cn(
            "fixed left-1/2 -translate-x-1/2 px-4 py-2 flex items-center gap-2 max-w-[80vw]",
            BOARD_PAPER,
            PILL_CORNERS,
            spot,
            !covered && "compact-board:hidden"
          )}
          style={inStage ?? undefined}
          data-voice-spot={inStage ? "stage" : undefined}
          data-canvas-export-ignore="true"
          data-testid="voice-listening-pill"
        >
          {/* Distinct picture and animation per state so users can tell at a
              glance whether the mic is actively listening (sound reaching it,
              a steady pulse) vs. still opening the mic (a ping ripple). */}
          <span className="relative -my-1 h-8 w-8 shrink-0" aria-hidden="true">
            <InkArt drawing={MICROPHONE} still className="h-full w-full" />
            <svg
              viewBox="0 0 48 48"
              // R11-fix: gate animations on prefers-reduced-motion. Plain
              // `animate-pulse` runs `infinite` indefinitely; the global
              // motion-reduce CSS clamps duration but keeps infinite
              // iterations — producing a high-frequency near-zero-duration
              // strobe (WCAG 2.3.1 risk). `motion-safe:` opts the animation
              // OUT for users with the preference set.
              className={cn(
                "absolute inset-0 h-full w-full overflow-visible",
                listening ? "motion-safe:animate-pulse" : "motion-safe:animate-ping"
              )}
              focusable="false"
            >
              {listening ? (
                <path d={SOUND} fill="var(--danger)" />
              ) : (
                <path d={OPENING} fill="none" stroke="var(--warning)" strokeWidth={2.4} />
              )}
            </svg>
          </span>
          <span className="text-xs font-semibold text-danger">
            {connecting ? "Opening mic" : "Listening"}
          </span>
          <span className="text-xs text-text truncate max-w-[60vw]">
            {liveText}
            {interim && <span className="text-sub italic"> {interim}</span>}
          </span>
          <button
            type="button"
            onClick={stop}
            className="text-xs font-semibold text-sub hover:text-text ml-1 min-touch-coarse"
          >
            Stop
          </button>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className={cn(
            "fixed left-1/2 flex w-max max-w-[80vw] -translate-x-1/2 items-center gap-2 px-4 py-2",
            BOARD_PAPER,
            PILL_CORNERS,
            spot
          )}
          // Under the pill while both are up.
          style={
            inStage
              ? { ...inStage, top: active ? `calc(${inStage.top} + ${SPOT_H}px)` : inStage.top }
              : undefined
          }
          data-canvas-export-ignore="true"
        >
          <span className="text-xs text-warning">{error}</span>
          <button
            type="button"
            onClick={dismissError}
            className="shrink-0 text-xs font-semibold text-sub hover:text-text min-touch-coarse"
          >
            Dismiss
          </button>
        </div>
      )}
    </BoardSurface>
  );
}
