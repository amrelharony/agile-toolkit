"use client";

import { AMR_PANEL_ID } from "@/components/agent/mascot/panel-ids";
import { MASCOT_SPRITE_URL } from "@/components/agent/mascot/mascot-asset";
import { SHEET } from "@/components/agent/mascot/engine/sprite-poses";
import { useAgentStore } from "@/lib/agent/store";
import { cn } from "@/lib/utils";
import { BAR_BUTTON } from "./bar-parts";

/** His head in the sprite sheet's first cell (standing, facing out), px: its top left, and its width. */
const HEAD = { x: 60.5, y: 22, size: 66 } as const;
/** The head's circle in the button, px. */
const SIZE = 30;
const SCALE = SIZE / HEAD.size;

/**
 * Amr on a board that is the whole page: his head at the end of the
 * bottom-right bar, which opens his chat. His figure would stand over the
 * bar, so it's out of sight there (globals.css, [data-board-page]) until
 * his chat is open, when he stands by it as on any page.
 */
export function AskAmr() {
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
      className={cn(BAR_BUTTON, open && "bg-accent/20")}
    >
      <span
        aria-hidden="true"
        className="block rounded-full bg-[#dcebe6] bg-no-repeat"
        style={{
          width: SIZE,
          height: SIZE,
          backgroundImage: `url(${MASCOT_SPRITE_URL})`,
          backgroundSize: `${SHEET.columns * SHEET.cellW * SCALE}px ${SHEET.rows * SHEET.cellH * SCALE}px`,
          backgroundPosition: `${-HEAD.x * SCALE}px ${-HEAD.y * SCALE}px`,
        }}
      />
    </button>
  );
}
