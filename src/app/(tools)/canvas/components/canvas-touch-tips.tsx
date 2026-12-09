"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { BOARD_Z } from "../lib/layers";

/** Set once the tips have shown on this device (cleared by "Clear data"). */
export const TOUCH_TIPS_SEEN_KEY = "agile-toolkit:canvas-touch-tips-seen";

/** How long the tips stay up, once on screen, unless dismissed first. */
export const TOUCH_TIPS_MS = 15_000;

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
 * leaves the double-tap out. On a compact board the tips stand over the
 * thumb dock, and say first what's in it.
 */
export function touchTipsCopy(readOnly: boolean, dock: TouchTipsDock = null): string {
  const tips = ["Drag to pan", "Pinch to zoom", "Long-press for more"];
  if (!readOnly) tips.push("Double-tap an item to edit");
  if (dock === "tools") tips.unshift("Tools are in the dock below");
  if (dock === "comment") tips.unshift("Comment is in the dock below");
  return tips.join(" · ");
}

/**
 * On a compact board: right over its bottom row (the dock, the utility
 * pill and the status slot, whose room the stage publishes as
 * --board-chrome-bottom), pointing to the dock. There is no tool rail
 * there, and the top bar has the top. As wide as the row (its box,
 * --board-row-left / -right), not the board: a one-line row (a commenter's
 * or a viewer's) is lower than Amr's figure, and a card across the board
 * would reach into his corner, its Dismiss button under him. Above a
 * page's note at the bottom too (the guest board's local-only alert,
 * --board-bottom-note).
 */
export const TOUCH_TIPS_COMPACT =
  "compact-board:!top-auto compact-board:!bottom-[calc(var(--board-chrome-bottom,0px)+var(--board-bottom-note,0px)+0.5rem)] compact-board:!left-[var(--board-row-left,0.5rem)] compact-board:!right-[var(--board-row-right,0.5rem)]";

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

  if (!open || paused) return null;
  return (
    <div
      role="note"
      aria-label="Touch tips"
      data-canvas-export-ignore="true"
      // 7.5rem starts below the board toolbar and the tag filter row
      // (shown on tagged boards), so neither covers the card or its
      // dismiss button. On touch that row starts at 68-72 px and is up
      // to 46 px tall (its 44 px clear-filter button), so it ends by
      // 118 px. A compact board has them over its dock (TOUCH_TIPS_COMPACT).
      className={`pointer-events-none absolute top-[7.5rem] left-3 right-3 ${BOARD_Z.touchTips} flex justify-center ${TOUCH_TIPS_COMPACT}`}
    >
      <div
        ref={cardRef}
        className="flex max-w-sm items-start rounded-lg border border-border bg-surface/95 pl-3 shadow-lg backdrop-blur-sm"
      >
        <p className="py-3 text-xs text-text">{touchTipsCopy(readOnly, dock)}</p>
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
