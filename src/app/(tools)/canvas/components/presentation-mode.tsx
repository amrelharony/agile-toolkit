"use client";

/**
 * Presentation mode — frame-by-frame walkthrough.
 *
 * Enters when `presentationFrameIndex !== null`, and takes the whole
 * screen (hooks/use-present-full-screen). Renders an overlay that shades
 * everything but the frame and a control bar at the bottom for Previous /
 * Next / Notes / Exit, which goes while the mouse rests. Arrow keys + Esc
 * are wired at the canvas level so the keyboard works without focus inside
 * this component.
 *
 * The actual camera pan happens at the canvas level via fitToRects
 * around the current frame's bbox. This component is the lightbox, the
 * controls and, on a touch screen, the swipe and the edge taps that step
 * through the frames (usePresentationSwipe).
 *
 * The control bar and the speaker notes keep to the board's bottom row
 * box (--board-row-left / -right / -bottom, useBoardBottomRow): on a
 * compact board that stops at Amr's reserve on his side, so Exit is never
 * under him whichever corner he's parked in; elsewhere it's the board's
 * width less 0.5rem, and the bar is centred where it always was.
 */

import { memo, useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { useGesture } from "@use-gesture/react";
import { ChevronLeft, ChevronRight, NotebookPen, PlayCircle, WandSparkles, X } from "lucide-react";
import type { Rect } from "@/lib/geometry/bbox";
import type { WhiteboardFrame } from "@/lib/stores/workspace-types";
import { controlOwnsKey } from "@/lib/whiteboard/keyboard";
import { cn } from "@/lib/utils";
import { BOARD_Z } from "../lib/layers";
import { usePresentIdle } from "../hooks/use-present-full-screen";
import { DRAG_SLOP_PX } from "../lib/gesture-constants";
import { ignoresTouch } from "../lib/palm-rejection";

/** How far a finger travels sideways for a swipe to change the frame, px. */
export const PRESENT_SWIPE_PX = 48;

/**
 * The frame a swipe moves to, from how far it went (px): +1 the next (a
 * swipe to the left, as a page turns), -1 the previous, 0 none. Short or
 * mostly up-and-down movements are no swipe.
 */
export function presentationSwipeStep(mx: number, my: number): -1 | 0 | 1 {
  if (Math.abs(mx) < PRESENT_SWIPE_PX) return 0;
  if (Math.abs(mx) < 1.5 * Math.abs(my)) return 0;
  return mx < 0 ? 1 : -1;
}

/** Marks the edge zones a tap steps from: "prev" on the left, "next" on the right. */
export const PRESENT_EDGE_ATTR = "data-presentation-edge";

/** A press in progress, as the swipe recognizer sees it. */
interface SwipeMemo {
  /** Not a swipe or a tap of ours: a mouse, a palm, or a pinch's fingers. */
  skip: boolean;
  /** The finger may swipe (a pen only taps the edges). */
  swipes: boolean;
  /** The edge zone it began on, as a step. */
  edge: -1 | 0 | 1;
}

/**
 * The presentation's touch gestures, bound to the board viewport (the
 * pointer machine holds the camera still while presenting, so a finger's
 * drag there is free to mean this): a finger swiping left goes to the next
 * frame, right to the previous; a tap (finger or pen) on an edge zone
 * (PRESENT_EDGE_ATTR) steps that way. A mouse is left alone, its look and
 * keys as they were; a palm under a pen and a pinch's fingers do nothing.
 * Nor does a press with the Laser on (`laserOn`): it points, and the bar's
 * arrows step.
 */
export function usePresentationSwipe(
  viewportRef: RefObject<HTMLElement | null> | undefined,
  onPrev: () => void,
  onNext: () => void,
  laserOn = false
) {
  const steps = useRef({ onPrev, onNext, laserOn });
  steps.current = { onPrev, onNext, laserOn };
  // A stand-in ref while there's no viewport: binds to nothing.
  const none = useRef<HTMLElement | null>(null);
  useGesture(
    {
      onDrag: ({ last, tap, movement: [mx, my], touches, event, target, memo }) => {
        let m = memo as SwipeMemo | undefined;
        if (!m) {
          const pointerType = (event as PointerEvent | undefined)?.pointerType ?? "";
          const zone =
            target instanceof Element
              ? target.closest(`[${PRESENT_EDGE_ATTR}]`)?.getAttribute(PRESENT_EDGE_ATTR)
              : null;
          m = {
            skip:
              pointerType === "mouse" ||
              pointerType === "" ||
              ignoresTouch(pointerType) ||
              steps.current.laserOn,
            swipes: pointerType === "touch",
            edge: zone === "prev" ? -1 : zone === "next" ? 1 : 0,
          };
        }
        if (touches > 1) m.skip = true;
        // A tap's one frame comes at the lift (filterTaps), and isn't `last`.
        if (!(last || tap) || m.skip) return m;
        const step = tap ? m.edge : m.swipes ? presentationSwipeStep(mx, my) : 0;
        if (step === 1) steps.current.onNext();
        else if (step === -1) steps.current.onPrev();
        return m;
      },
    },
    {
      target: (viewportRef ?? none) as unknown as RefObject<EventTarget>,
      // A finger's tap stays a tap within the board's touch slop.
      drag: { filterTaps: true, tapsThreshold: DRAG_SLOP_PX.touch },
    }
  );
}

/**
 * A tap target down each side of the board on a touch screen, with a
 * faint chevron where there's a frame to go to. Not a control of its own
 * for assistive tech: Previous and Next are those. The right-hand one
 * starts under the presence chips' row (canvas-overlays' PresenceChips,
 * top-3 and about 26 px tall, a layer under this one), so Follow, Bring
 * all and Spotlight still take their taps while presenting.
 */
function EdgeZone({ edge, can }: { edge: "prev" | "next"; can: boolean }) {
  const Icon = edge === "prev" ? ChevronLeft : ChevronRight;
  return (
    <div
      {...{ [PRESENT_EDGE_ATTR]: edge }}
      // The board's long-press and double-tap leave it be.
      data-board-control=""
      aria-hidden="true"
      data-testid={`presentation-edge-${edge}`}
      className={cn(
        "pointer-events-auto absolute bottom-0 hidden w-[max(2.75rem,12%)] items-center pointer-coarse:flex",
        edge === "prev"
          ? "top-0 left-0 justify-start pl-1"
          : "top-[3.25rem] right-0 justify-end pr-1"
      )}
    >
      {can && <Icon className="h-6 w-6 text-sub opacity-60" />}
    </div>
  );
}

interface PresentationModeProps {
  frames: readonly WhiteboardFrame[];
  index: number;
  /** The frame's box on screen, the viewport's px: the rest of the board is shaded. */
  slide?: Rect;
  /** With no frame to present, arms the Frame tool; none for a viewer. */
  onDrawFrame?: () => void;
  onPrev: () => void;
  onNext: () => void;
  onExit: () => void;
  /** The board viewport, where a finger's swipe and edge taps are read. */
  viewportRef?: RefObject<HTMLElement | null>;
  /**
   * The Laser is on (an editor's board; left out, the bar has no Laser):
   * the bar's toggle shows it pressed, and `onLaserToggle` turns it on or off.
   */
  laserOn?: boolean;
  onLaserToggle?: () => void;
}

/**
 * The bar's buttons: 32 px for a mouse, as they always were; 44 px on a
 * touch screen, the icons a size up.
 */
const BAR_BUTTON =
  "min-touch-coarse w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-deep";
const BAR_ICON = "w-4 h-4 pointer-coarse:w-5 pointer-coarse:h-5";

/**
 * The bar's and the notes' box: the board's bottom row (see the file's
 * comment), standing on its bottom edge or 16 px up, whichever is higher.
 * A column: the speaker notes over the bar, 8 px up, at its left. It is
 * the width container BAR_LABEL reads.
 */
const BAR_BOX =
  "@container pointer-events-none absolute left-[var(--board-row-left,0.75rem)] right-[var(--board-row-right,0.75rem)] bottom-[max(16px,var(--board-row-bottom,16px))] flex flex-col items-center gap-2";

/**
 * The frame's name and place sit in the bar between Next and Previous
 * where the box is 20rem wide or more. In a narrower one (a phone's row,
 * which stops at Amr's reserve) the buttons alone take up most of it, so
 * they stand on a line of their own over the bar instead (`chip`), the
 * name cut short before the place is.
 */
export const BAR_LABEL = {
  inBar: "hidden @[20rem]:flex",
  chip: "flex @[20rem]:hidden",
} as const;

/** The notes' inset in the box: 16 px from the board's side, as they always were. */
const NOTES_INSET = "max(0px, calc(16px - var(--board-row-left, 0.75rem)))";

/** The bar's look, and the label chip's over a narrow one. */
const BAR_SURFACE: CSSProperties = {
  background: "rgba(11,15,23,0.95)",
  border: "1px solid #475569",
  borderRadius: 999,
  pointerEvents: "auto",
  boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
  fontFamily: "ui-sans-serif, system-ui, sans-serif",
};

/** The frame's name: cut short with an ellipsis where there's no room. */
function FrameName({ label }: { label: string }) {
  return (
    <span
      className="min-w-0 max-w-full truncate"
      style={{ fontSize: 13, color: "#e5e7eb", fontWeight: 600 }}
    >
      {label}
    </span>
  );
}

/** Where the frame is, "n / N": never cut or wrapped (the name gives way first). */
function FramePlace({ index, count }: { index: number; count: number }) {
  return (
    <span
      className="shrink-0 whitespace-nowrap"
      style={{ fontSize: 10, color: "#94a3b8", fontFamily: "ui-monospace, monospace" }}
    >
      {index + 1} / {count}
    </span>
  );
}

function PresentationModeImpl({
  frames,
  index,
  slide,
  onDrawFrame,
  onPrev,
  onNext,
  onExit,
  viewportRef,
  laserOn = false,
  onLaserToggle,
}: PresentationModeProps) {
  // No frames, nothing to step through.
  usePresentationSwipe(frames.length > 0 ? viewportRef : undefined, onPrev, onNext, laserOn);

  // Everyone watching the screen would read the speaker's notes, so they
  // show only when asked for.
  const [notesShown, setNotesShown] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const idle = usePresentIdle(barRef, notesShown);

  // Window-level keys are handled in whiteboard-canvas.tsx; here we
  // also handle them as a safety net in case focus is inside the
  // presentation control bar.
  //
  // INPUT/TEXTAREA/contentEditable guard: Space + ArrowKeys are valid
  // text-input keys. Without this, hitting Space inside a sticky's
  // inline editor (which can remain open if the user entered
  // presentation mode mid-edit) would advance the slide instead of
  // typing a space. Esc is treated similarly so editing can dismiss
  // normally before presentation handles the key.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      // R5: WhiteboardCanvas also binds these keys at the window level
      // (it mounts before PresentationMode does, so its handler runs
      // first and calls `e.preventDefault()` + `stopPropagation()` —
      // but `stopPropagation` doesn't stop sibling window listeners).
      // Bail when defaultPrevented so the same ArrowRight doesn't
      // advance the frame TWICE.
      if (e.defaultPrevented) return;
      // Space on a focused button presses it rather than advancing.
      if (e.key === " " && controlOwnsKey(t, e.key)) return;
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        onNext();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        onPrev();
      } else if (e.key === "Escape") {
        e.preventDefault();
        onExit();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPrev, onNext, onExit]);

  if (frames.length === 0) {
    return (
      <div
        // R11-fix: empty-state IS actually modal (overlays the whole
        // canvas with backdrop-blur, intercepting pointer events via
        // the bg-bg/95 backdrop). Keep dialog role but add aria-modal
        // so screen readers correctly describe it as modal. The
        // non-empty branch below is NOT modal (pointerEvents: none),
        // so it's been demoted to role="region".
        role="dialog"
        aria-modal="true"
        aria-label="Presentation mode"
        data-canvas-export-ignore="true"
        className={`absolute inset-0 ${BOARD_Z.presentationEmpty} bg-bg/95 backdrop-blur-sm flex items-center justify-center`}
      >
        <div className="bg-surface border border-border rounded-lg p-6 max-w-md text-center">
          <PlayCircle className="w-10 h-10 text-accent mx-auto mb-3" />
          <h3 className="text-text font-semibold mb-2">No frames to present</h3>
          <p className="text-sm text-sub mb-4">
            Each frame is a slide. Draw one round each part of the board you want to walk through,
            then press Present again.
          </p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={onExit}
              className="min-touch-coarse rounded border border-border px-4 py-1.5 text-sm text-text hover:bg-surface-deep"
            >
              {onDrawFrame ? "Not now" : "Close"}
            </button>
            {onDrawFrame && (
              <button
                type="button"
                onClick={onDrawFrame}
                className="min-touch-coarse rounded bg-accent px-4 py-1.5 text-sm font-medium text-bg hover:bg-accent/80"
              >
                Draw a frame
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
  const cur = frames[Math.min(index, frames.length - 1)];

  return (
    <div
      // R11-fix: this branch is NOT modal — pointerEvents: "none" on
      // the outer wrapper means the canvas behind stays interactive
      // (multiplayer follow-me / peer activity continues). Using
      // role="dialog" without aria-modal misled SR users to expect
      // a focus trap that doesn't exist (WCAG 4.1.2). role="region"
      // accurately names this as a labelled landmark peer to the
      // canvas, not a dialog.
      role="region"
      aria-label={`Presentation mode — frame ${index + 1} of ${frames.length}: ${cur.label}`}
      data-canvas-export-ignore="true"
      style={{
        position: "absolute",
        inset: 0,
        zIndex: BOARD_Z.presentation,
        pointerEvents: "none",
        overflow: "hidden",
      }}
    >
      {/* The rest of the board, shaded: a shadow all round the frame's box. */}
      {slide && (
        <div
          aria-hidden="true"
          data-testid="presentation-shade"
          style={{
            position: "absolute",
            left: slide.x,
            top: slide.y,
            width: slide.w,
            height: slide.h,
            borderRadius: 4,
            boxShadow: "0 0 0 200vmax rgba(6, 10, 16, 0.92)",
          }}
        />
      )}
      {/* A finger's way to step, beside the swipe: a tap down either side.
          Not while the Laser is on: a finger there points, as it does
          anywhere on the board (the strips would take its press, and step
          nothing either), and the bar's arrows step. */}
      {!laserOn && (
        <>
          <EdgeZone edge="prev" can={index > 0} />
          <EdgeZone edge="next" can={index < frames.length - 1} />
        </>
      )}

      {/* Control bar at the bottom-centre, clear of Amr (BAR_BOX) */}
      <div
        ref={barRef}
        className={cn(BAR_BOX, "transition-opacity duration-200", idle && "opacity-0")}
        data-testid="presentation-bar-box"
      >
        {/* Presenter notes pane — only renders when the current slide
            has notes set and they're asked for. Over the bar at its left, 16 px in from the
            board's side. pointerEvents:auto so the notes can scroll if
            they're long. */}
        {notesShown && cur.presenterNotes && (
          <div
            data-testid="presentation-notes"
            style={{
              alignSelf: "flex-start",
              marginLeft: NOTES_INSET,
              maxWidth: `min(360px, calc(100% - ${NOTES_INSET}))`,
              maxHeight: 200,
              overflow: "auto",
              overscrollBehavior: "contain",
              background: "rgba(11,15,23,0.95)",
              border: "1px solid #475569",
              borderRadius: 8,
              padding: "10px 12px",
              pointerEvents: "auto",
              boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
              fontFamily: "ui-sans-serif, system-ui, sans-serif",
              fontSize: 12,
              color: "#e5e7eb",
              lineHeight: 1.45,
              whiteSpace: "pre-wrap",
            }}
          >
            <div
              style={{
                fontSize: 9,
                color: "#94a3b8",
                textTransform: "uppercase",
                letterSpacing: 1,
                marginBottom: 4,
                fontFamily: "ui-monospace, monospace",
              }}
            >
              Speaker notes
            </div>
            {cur.presenterNotes}
          </div>
        )}
        {/* The frame's name and place over the bar, in a box too narrow
            for them in it (BAR_LABEL). */}
        <div
          data-testid="presentation-label-chip"
          className={cn(
            "pointer-events-auto min-w-0 max-w-full items-baseline gap-2",
            BAR_LABEL.chip
          )}
          style={{ ...BAR_SURFACE, padding: "4px 12px" }}
        >
          <FrameName label={cur.label || `Frame ${index + 1}`} />
          <FramePlace index={index} count={frames.length} />
        </div>
        <div
          data-testid="presentation-bar"
          style={{
            ...BAR_SURFACE,
            display: "flex",
            alignItems: "center",
            gap: 6,
            maxWidth: "100%",
            minWidth: 0,
            padding: "6px 10px",
          }}
        >
          <button
            type="button"
            onClick={onPrev}
            disabled={index === 0}
            aria-label="Previous frame"
            className={cn(
              BAR_BUTTON,
              "text-text disabled:opacity-30 disabled:hover:bg-transparent"
            )}
          >
            <ChevronLeft className={BAR_ICON} />
          </button>
          <div
            data-testid="presentation-label"
            className={cn(
              "min-w-0 flex-auto flex-col items-center overflow-hidden",
              BAR_LABEL.inBar
            )}
            style={{ padding: "0 12px" }}
          >
            <FrameName label={cur.label || `Frame ${index + 1}`} />
            <FramePlace index={index} count={frames.length} />
          </div>
          <button
            type="button"
            onClick={onNext}
            disabled={index >= frames.length - 1}
            aria-label="Next frame"
            className={cn(
              BAR_BUTTON,
              "text-text disabled:opacity-30 disabled:hover:bg-transparent"
            )}
          >
            <ChevronRight className={BAR_ICON} />
          </button>
          {frames.some((f) => f.presenterNotes) && (
            <button
              type="button"
              onClick={() => setNotesShown((on) => !on)}
              aria-label="Speaker notes"
              aria-pressed={notesShown}
              title="Speaker notes: anyone who sees this screen sees them"
              className={cn(
                BAR_BUTTON,
                notesShown ? "bg-accent/20 text-accent" : "text-sub hover:text-text"
              )}
            >
              <NotebookPen className={BAR_ICON} />
            </button>
          )}
          {onLaserToggle && (
            <button
              type="button"
              onClick={onLaserToggle}
              aria-label="Laser pointer"
              aria-pressed={laserOn}
              title="Laser pointer (X): point, and everyone sees a fading trail"
              className={cn(
                BAR_BUTTON,
                laserOn ? "bg-accent/20 text-accent" : "text-sub hover:text-text"
              )}
            >
              <WandSparkles className={BAR_ICON} />
            </button>
          )}
          <div style={{ width: 1, height: 18, background: "#475569", margin: "0 4px" }} />
          <button
            type="button"
            onClick={onExit}
            aria-label="Exit presentation"
            title="Exit (Esc)"
            className={cn(BAR_BUTTON, "text-sub hover:text-text")}
          >
            <X className={BAR_ICON} />
          </button>
        </div>
      </div>
    </div>
  );
}

export const PresentationMode = memo(PresentationModeImpl);
