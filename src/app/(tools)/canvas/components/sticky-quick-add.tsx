"use client";

import { memo } from "react";
import { Plus } from "lucide-react";
import type { Rect } from "@/lib/geometry/bbox";
import { BOARD_Z } from "../lib/layers";
import { HANDLE_REACH_COARSE } from "../lib/handle-subset";
import type { NextStickyDir } from "../lib/next-sticky";

/** A mouse's + button, px. */
export const QUICK_ADD_FINE = 20;
/** A finger's, px: a full touch target. */
export const QUICK_ADD_COARSE = 44;
/** Room kept between a + button and the handles' reach, px. */
const QUICK_ADD_GAP = 4;
/**
 * How far a mouse's + button's centre stands out of the selection's
 * edge, where the 8 px handle's centre is: 24 px, so these two targets,
 * both under 24 px, keep WCAG 2.5.8's spacing (a 24 px circle round
 * each doesn't meet the other's). A press that overshoots the handle
 * by a few px doesn't land on the +.
 */
export const QUICK_ADD_OUT_FINE = 24;
/** Under this zoom the note is too small on screen for them. */
export const QUICK_ADD_MIN_ZOOM = 0.5;

/** A + button's box on screen (the viewport's px) and the way it chains. */
export interface QuickAddButton {
  dir: NextStickyDir;
  x: number;
  y: number;
  size: number;
}

/**
 * The + buttons beside one selected sticky, `box` its box on screen.
 * A mouse's: three 20 px buttons, right, below and left; none above,
 * where the rotation knob and the property bar are, and none below
 * while the property bar has come down there (`barBelow`, its span).
 * A finger's: one 44 px button below, past the handles' reach (and the
 * rotation knob's, when it hangs under: `knobUnder`), and past the bar.
 */
export function quickAddButtons(
  box: Rect,
  opts: { coarse: boolean; knobUnder?: boolean; barBelow?: { top: number; bottom: number } | null }
): QuickAddButton[] {
  const midX = box.x + box.w / 2;
  const bottom = box.y + box.h;
  const bar = opts.barBelow && opts.barBelow.top >= bottom ? opts.barBelow : null;
  if (opts.coarse) {
    const size = QUICK_ADD_COARSE;
    const reach = opts.knobUnder ? HANDLE_REACH_COARSE.above : HANDLE_REACH_COARSE.below;
    let top = bottom + reach + QUICK_ADD_GAP;
    if (bar && bar.bottom + QUICK_ADD_GAP > top && bar.top < top + size) {
      top = bar.bottom + QUICK_ADD_GAP;
    }
    return [{ dir: "below", x: midX - size / 2, y: top, size }];
  }
  const size = QUICK_ADD_FINE;
  const out = QUICK_ADD_OUT_FINE;
  const midY = box.y + box.h / 2;
  const at = (dir: NextStickyDir, cx: number, cy: number): QuickAddButton => ({
    dir,
    x: cx - size / 2,
    y: cy - size / 2,
    size,
  });
  const buttons = [at("right", box.x + box.w + out, midY)];
  const below = at("below", midX, bottom + out);
  if (!bar || bar.top >= below.y + size + QUICK_ADD_GAP) buttons.push(below);
  buttons.push(at("left", box.x - out, midY));
  return buttons;
}

const NAMES: Record<NextStickyDir, string> = {
  right: "Add sticky to the right",
  below: "Add sticky below",
  left: "Add sticky to the left",
};

/**
 * The + buttons of one selected sticky (quickAddButtons): each places
 * the next sticky that way, the same colour and size, and opens it for
 * its text, as Tab in its editor does. Out of the Tab order, as the
 * resize handles are: the keyboard's way is Enter, then Tab. WhiteboardCanvas
 * shows them only for one unlocked sticky, the Select tool on, nothing
 * being dragged, resized or rotated, and the board at 50% or closer.
 */
function StickyQuickAddImpl({
  box,
  coarse,
  knobUnder,
  barBelow,
  onAdd,
}: {
  /** The sticky's box on screen, the viewport's px. */
  box: Rect;
  coarse: boolean;
  knobUnder?: boolean;
  barBelow?: { top: number; bottom: number } | null;
  onAdd: (dir: NextStickyDir) => void;
}) {
  return (
    <>
      {quickAddButtons(box, { coarse, knobUnder, barBelow }).map((b) => (
        <button
          key={b.dir}
          type="button"
          tabIndex={-1}
          aria-label={NAMES[b.dir]}
          title={NAMES[b.dir]}
          data-quick-add={b.dir}
          data-canvas-export-ignore="true"
          // The board's own press (a marquee, clearing the selection) stays out of it.
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={() => onAdd(b.dir)}
          className="absolute flex items-center justify-center rounded-full border border-accent bg-surface text-accent shadow-sm hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          style={{
            left: b.x,
            top: b.y,
            width: b.size,
            height: b.size,
            zIndex: BOARD_Z.handles,
            touchAction: "none",
          }}
        >
          <Plus className={coarse ? "h-5 w-5" : "h-3 w-3"} aria-hidden="true" />
        </button>
      ))}
    </>
  );
}

export const StickyQuickAdd = memo(StickyQuickAddImpl);
