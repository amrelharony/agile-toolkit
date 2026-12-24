"use client";

import { useEffect, useId, useState } from "react";
import { Music, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SoundboardButtons } from "@/components/soundboard/soundboard-buttons";
import { hydrateFacilitatorSettings, useFacilitatorSettings } from "@/lib/facilitator-timers/store";

/**
 * The soundboard while presenting, on any tool: a small button at the
 * right edge that opens the drumroll, gong, applause, ding and Amr's cheer
 * (components/soundboard). Only when the facilitator turned it on in
 * Facilitator Timers ("Show the soundboard while presenting"); off by
 * default. Present mode mounts it (presentation-mode.tsx). Sound only:
 * nothing is drawn over the page.
 */
export function SoundboardDock() {
  const on = useFacilitatorSettings((s) => s.soundboardWhilePresenting === true);
  const [open, setOpen] = useState(false);
  const panelId = useId();
  useEffect(() => hydrateFacilitatorSettings(), []);
  if (!on) return null;
  return (
    // Halfway down the room under the storage banner (layout/shell-notices),
    // clear of the Exit button, which stands under it too. Reversed, so where
    // that room is too short what doesn't fit goes up over the banner, never
    // off the foot of the screen. On a screen too short for all of it the
    // sounds scroll, and the button that closes them stays.
    <div
      data-soundboard-dock
      className="pointer-events-none fixed bottom-0 right-3 top-[min(var(--shell-notice-h,0px),50vh)] z-[95] flex flex-col-reverse"
    >
      <div className="pointer-events-auto my-auto flex max-h-[100dvh] flex-col items-end gap-2">
        <Button
          type="button"
          size="icon"
          variant="outline"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={open ? "Close the soundboard" : "Open the soundboard"}
          title="Soundboard"
          onClick={() => setOpen((v) => !v)}
          className="shrink-0 bg-card/90 backdrop-blur"
        >
          {open ? <X aria-hidden="true" /> : <Music aria-hidden="true" />}
        </Button>
        {open && (
          <div
            id={panelId}
            className="overflow-y-auto rounded-lg border border-border bg-card/95 p-1.5 shadow-lg backdrop-blur"
          >
            <SoundboardButtons compact className="flex-col" />
          </div>
        )}
      </div>
    </div>
  );
}
