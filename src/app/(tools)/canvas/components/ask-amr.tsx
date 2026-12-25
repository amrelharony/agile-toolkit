"use client";

import { AMR_PANEL_ID } from "@/components/agent/mascot/panel-ids";
import { MASCOT_SPRITE_URL } from "@/components/agent/mascot/mascot-asset";
import { SHEET } from "@/components/agent/mascot/engine/sprite-poses";
import { useAgentStore } from "@/lib/agent/store";
import { cn } from "@/lib/utils";
import { keepBoardFocus } from "@/lib/whiteboard/keyboard";
import { BAR_BUTTON } from "./bar-parts";

/** His head in the sprite sheet's first cell (standing, facing out), px: its top left, and its width. */
const HEAD = { x: 60.5, y: 22, size: 66 } as const;
/** The head's circle in the button, px. */
const SIZE = 30;
/** The same on a phone's dock, with his name under it. */
const DOCK_SIZE = 24;

/**
 * Amr on a board that is the whole page: his head at the end of the
 * bottom-right bar, or of a phone's dock (`slot`, its classes, with his
 * name under him), which opens his panel. His figure would stand over the
 * bar, so it's out of sight there (globals.css, [data-board-page]) until
 * his panel is open, when he stands by it as on any page.
 */
export function AskAmr({ slot }: { slot?: { button: string; name: string } }) {
  const size = slot ? DOCK_SIZE : SIZE;
  const scale = size / HEAD.size;
  const open = useAgentStore((s) => s.open);
  const toggle = useAgentStore((s) => s.toggleSheet);
  return (
    <button
      type="button"
      onClick={(e) => toggle({ via: e.detail === 0 ? "keyboard" : "pointer" })}
      aria-label="Ask Amr"
      aria-expanded={open}
      aria-controls={open ? AMR_PANEL_ID : undefined}
      title="Ask Amr"
      className={cn(slot?.button ?? BAR_BUTTON, open && "bg-accent/20")}
      onMouseDown={keepBoardFocus}
      data-dock-slot={slot ? "amr" : undefined}
    >
      <span
        aria-hidden="true"
        className="block rounded-full bg-[#dcebe6] bg-no-repeat"
        style={{
          width: size,
          height: size,
          backgroundImage: `url(${MASCOT_SPRITE_URL})`,
          backgroundSize: `${SHEET.columns * SHEET.cellW * scale}px ${SHEET.rows * SHEET.cellH * scale}px`,
          backgroundPosition: `${-HEAD.x * scale}px ${-HEAD.y * scale}px`,
        }}
      />
      {slot && (
        <span aria-hidden="true" className={slot.name}>
          Amr
        </span>
      )}
    </button>
  );
}
