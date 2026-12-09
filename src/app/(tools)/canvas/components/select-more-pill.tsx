"use client";

import { useEffect } from "react";
import { Check } from "lucide-react";
import { CANVAS_BOARD_ATTR, keepBoardFocus } from "@/lib/whiteboard/keyboard";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { announceOnBoard } from "../hooks/use-board-announcer";
import { BOARD_Z } from "../lib/layers";

/** What the board's live region says as Select more turns on. */
export const SELECT_MORE_ANNOUNCEMENT = "Selecting more. Tap objects to add them, then Done.";

/**
 * "Selecting more · Done" on the stage while Select more is on (the
 * board menu turns it on): a finger then adds each object it presses to
 * the selection, the way Shift does for a mouse. Done turns it off.
 *
 * On a touch screen it sits where the empty-board hint does, above the
 * zoom controls (EMPTY_HINT_TOUCH_PLACE); a mouse gets it centred at the
 * bottom. The live region says so once as it turns on.
 */
export function SelectMorePill() {
  const on = useBoardChromeStore((s) => s.selectMore);
  const setSelectMore = useBoardChromeStore((s) => s.setSelectMore);

  useEffect(() => {
    if (on) announceOnBoard(SELECT_MORE_ANNOUNCEMENT);
  }, [on]);

  if (!on) return null;
  return (
    <div
      data-canvas-export-ignore="true"
      data-testid="select-more-pill"
      className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-accent/50 bg-card/95 py-0 pl-3 pr-0 text-xs font-mono text-text shadow-lg backdrop-blur-sm pointer-coarse:bottom-[8.5rem] pointer-coarse:left-[4.5rem] pointer-coarse:translate-x-0 sm:pointer-coarse:bottom-[4.75rem]"
      style={{ zIndex: BOARD_Z.selectMorePill }}
    >
      <span>Selecting more</span>
      <button
        type="button"
        // A click or tap leaves focus on the board, so its keys still work
        // once the pill is gone.
        onMouseDown={keepBoardFocus}
        onClick={(e) => {
          // Pressed from the keyboard (or a screen reader), the button has
          // focus as it goes: hand it to the board, not <body>.
          if (document.activeElement === e.currentTarget) {
            document
              .querySelector<HTMLElement>(`[${CANVAS_BOARD_ATTR}]`)
              ?.focus({ preventScroll: true });
          }
          setSelectMore(false);
        }}
        className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full px-3 font-semibold text-accent hover:bg-accent/10 focus-visible:outline-2 focus-visible:outline-accent"
      >
        <Check aria-hidden="true" className="h-4 w-4" />
        Done
      </button>
    </div>
  );
}
