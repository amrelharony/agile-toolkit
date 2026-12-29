"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { FINGERS } from "@/lib/ink/drawings/options/canvas-tools";
import type { InkDrawing } from "@/lib/ink/types";
import { BOARD_Z } from "../lib/layers";
import { BOARD_PAPER, DOCK_CORNERS } from "./bar-parts";

/** Set once the tips have shown on this device (cleared by "Clear data"). */
export const TOUCH_TIPS_SEEN_KEY = "agile-toolkit:canvas-touch-tips-seen";

/** How long the tips stay up, once on screen, unless dismissed first. */
export const TOUCH_TIPS_MS = 15_000;

/** They go at the next press on the board, once up this long: read, and in the way. */
export const TOUCH_TIPS_READ_MS = 2_500;

/** Share of the card that must be on screen before it counts as seen. */
const SEEN_RATIO = 0.5;

/**
 * What a compact board's thumb dock holds for whoever is on it: the tools
 * for an editor, the Comment switch for a commenter, none for a viewer.
 */
export type TouchTipsDock = "tools" | "comment" | null;

/**
 * The gestures the board really answers to on a touch screen (the touch
 * model: use-canvas-touch-gestures and the pointer machine). Everyone
 * gets the board's long-press menu; viewers edit nothing, so their copy
 * leaves the double-tap out. A phone's editor gets the three that aren't
 * plain to see there; a commenter's say first what's in their dock.
 */
export function touchTipsCopy(readOnly: boolean, dock: TouchTipsDock = null): string {
  // A phone's editor: what a finger does there that isn't plain to see.
  if (dock === "tools") {
    return "Drag to move around. Tap a note to select it, hold it to pick it up. A two-finger tap undoes.";
  }
  const tips = ["Drag to pan", "Pinch to zoom", "Long-press for more"];
  if (!readOnly) tips.push("Double-tap an item to edit", "Two-finger tap to undo");
  if (dock === "comment") tips.unshift("Comment is in the dock below");
  return tips.join(" · ");
}

/** The gestures of that copy, drawn, in its order. */
function touchTipsPictures(readOnly: boolean, dock: TouchTipsDock): readonly InkDrawing[] {
  const { drag, tap, doubleTap, pickUp, twoTap, pinch, hold } = FINGERS;
  if (dock === "tools") return [drag, tap, pickUp, twoTap];
  return readOnly ? [drag, pinch, hold] : [drag, pinch, hold, doubleTap, twoTap];
}

/**
 * On a compact board: right under its top bar, across the board. Its
 * bottom has the dock, and over that the colours, the board's notes, the
 * frame pager and the zoom, each as it's needed; nothing else comes up
 * there at the top.
 */
export const TOUCH_TIPS_COMPACT = "compact-board:!top-[4.25rem] compact-board:!inset-x-2";

/**
 * While a session timer runs its pill stands at the top centre too, over
 * the tips: they start 8 px under where it ends (SESSION_TIMER_END_VAR),
 * if that is lower than their own place (7.5rem, 4.25rem on a compact board).
 */
export const TOUCH_TIPS_UNDER_TIMER =
  "mt-[max(0px,calc(var(--session-timer-end,0px)-7rem))] compact-board:!mt-[max(0px,calc(var(--session-timer-end,0px)-3.75rem))]";

function rememberSeen() {
  try {
    window.localStorage.setItem(TOUCH_TIPS_SEEN_KEY, "1");
  } catch {
    // Ignore: the tips just show again on the next visit.
  }
}

/**
 * First-visit touch tips, shown inside the board under its top toolbar
 * and the tag filter row — clear of the tool rail, the zoom bar, Amr and
 * the empty-board card, which the old bottom toast covered. The card
 * lets every touch through to the board except on its own dismiss button.
 *
 * On a tablet the board often starts below the fold (the page header and
 * intro come first), so the tips only count as seen — the device flag
 * written and the 15 s countdown started — once the card is actually on
 * screen. Until then they wait. (A compact board is the page: its card is
 * on screen at once.)
 *
 * `paused` (a presentation) puts them out of view and holds the countdown,
 * still open: they come back as it ends, with their full time to read.
 */
export function CanvasTouchTips({
  enabled,
  readOnly,
  canComment = false,
  paused = false,
}: {
  enabled: boolean;
  readOnly: boolean;
  /** A commenter is on the board (their dock has Comment). */
  canComment?: boolean;
  /** Out of view for now, the countdown held (while presenting). */
  paused?: boolean;
}) {
  const compact = useCompactBoard();
  const dock: TouchTipsDock = !compact ? null : !readOnly ? "tools" : canComment ? "comment" : null;
  const [open, setOpen] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enabled) return;
    try {
      if (window.localStorage.getItem(TOUCH_TIPS_SEEN_KEY) === "1") return;
    } catch {
      // Storage blocked (private mode): skip the tips rather than show
      // them on every visit.
      return;
    }
    setOpen(true);
  }, [enabled]);

  // Wait for the card to be on screen before it counts as seen.
  useEffect(() => {
    if (!open || onScreen || paused) return;
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setOnScreen(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        // A hair under the threshold: browsers can report 0.4999 as
        // the card crosses it.
        const seen = entries.some(
          (entry) => entry.isIntersecting && entry.intersectionRatio >= SEEN_RATIO - 0.01
        );
        if (seen) setOnScreen(true);
      },
      { threshold: SEEN_RATIO }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [open, onScreen, paused]);

  // Seen: remember it for this device and start the countdown (again,
  // from the top, as a pause ends).
  useEffect(() => {
    if (!open || !onScreen || paused) return;
    rememberSeen();
    const timer = window.setTimeout(() => setOpen(false), TOUCH_TIPS_MS);
    return () => window.clearTimeout(timer);
  }, [open, onScreen, paused]);

  // The next press on the board, once they've been up a moment, puts them
  // away: they never stand over what a finger is working on.
  useEffect(() => {
    const board = cardRef.current?.closest("[data-canvas-board]");
    if (!open || !onScreen || paused || !board) return;
    const since = performance.now();
    const onPress = (e: Event) => {
      if (performance.now() - since < TOUCH_TIPS_READ_MS) return;
      if (e.target instanceof Node && cardRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    board.addEventListener("pointerdown", onPress, true);
    return () => board.removeEventListener("pointerdown", onPress, true);
  }, [open, onScreen, paused]);

  if (!open || paused) return null;
  return (
    <div
      role="note"
      aria-label="Touch tips"
      data-canvas-export-ignore="true"
      // 7.5rem starts below the top bars and the tag filter row
      // (shown on tagged boards), so neither covers the card or its
      // dismiss button. On touch that row starts at 68-72 px and is up
      // to 46 px tall (its 44 px clear-filter button), so it ends by
      // 118 px. A compact board has them right under its bar (TOUCH_TIPS_COMPACT).
      className={`pointer-events-none absolute top-[7.5rem] left-3 right-3 ${BOARD_Z.touchTips} flex justify-center ${TOUCH_TIPS_COMPACT}`}
    >
      <div
        ref={cardRef}
        className={`flex max-w-sm items-start pl-3 ${TOUCH_TIPS_UNDER_TIMER} ${DOCK_CORNERS} ${BOARD_PAPER}`}
      >
        <div className="min-w-0 py-3">
          <div
            className="mb-1.5 flex flex-wrap gap-x-3 [@media(max-height:479px)]:hidden"
            aria-hidden="true"
          >
            {touchTipsPictures(readOnly, dock).map((drawing) => (
              <InkArt key={drawing.name} drawing={drawing} still className="h-11 w-11" />
            ))}
          </div>
          <p className="text-xs text-text">{touchTipsCopy(readOnly, dock)}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            rememberSeen();
            setOpen(false);
          }}
          aria-label="Dismiss touch tips"
          className="pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-sub hover:text-text"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
