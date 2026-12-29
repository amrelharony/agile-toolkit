"use client";

import { InkArt } from "@/components/ink/ink-art";
import { Button } from "@/components/ui/button";
import { cheer } from "@/lib/celebrate/cheer";
import { cn } from "@/lib/utils";
import {
  SOUNDBOARD_LABEL,
  SOUNDBOARD_SOUNDS,
  playSoundboard,
  type SoundboardSound,
} from "@/lib/facilitator-timers/sounds";
import { CHEER, DESK_BELL, GONG, SNARE } from "@/lib/ink/drawings/options/soundboard";
import { CLAPPING } from "@/lib/ink/drawings/options/stickers";
import type { InkDrawing } from "@/lib/ink/types";

/** The tool the soundboard belongs to: Amr's cheer is announced as its moment. */
export const SOUNDBOARD_TOOL = "facilitator-timers";

const ART: Record<SoundboardSound, InkDrawing> = {
  drumroll: SNARE,
  gong: GONG,
  applause: CLAPPING,
  ding: DESK_BELL,
};

/** What a press played, for the caller's own status line. */
export type SoundboardPress = SoundboardSound | "cheer";

/**
 * The soundboard: a drumroll, a gong, applause and a ding, all made in the
 * browser (lib/facilitator-timers/sounds), and a cheer from Amr (his own
 * reaction, with his sound when the visitor's sound settings allow it).
 * Sound only: nothing is drawn over the page.
 */
export function SoundboardButtons({
  onPlayed,
  compact = false,
  className,
}: {
  onPlayed?: (press: SoundboardPress) => void;
  /** Icon buttons (the presenting dock) instead of labelled ones. */
  compact?: boolean;
  className?: string;
}) {
  const press = (sound: SoundboardSound) => {
    playSoundboard(sound);
    onPlayed?.(sound);
  };
  const amr = () => {
    cheer(SOUNDBOARD_TOOL, "result", { sound: true });
    onPlayed?.("cheer");
  };
  const size = compact ? "icon" : "sm";
  return (
    <div
      className={cn(
        compact ? "flex flex-wrap gap-2" : "grid max-w-xl grid-cols-6 gap-2 @[29rem]:grid-cols-5",
        className
      )}
      role="group"
      aria-label="Soundboard"
    >
      {SOUNDBOARD_SOUNDS.map((sound) => {
        return (
          <Button
            key={sound}
            type="button"
            variant="outline"
            size={size}
            className={
              compact
                ? "p-1 [&_svg]:size-7"
                : "col-span-3 h-auto min-w-0 flex-col gap-1 whitespace-normal px-1 py-2 md-fine:h-auto [&_svg]:size-11 [&:nth-child(n+3)]:col-span-2 @[29rem]:!col-span-1"
            }
            onClick={() => press(sound)}
            aria-label={compact ? `Play ${SOUNDBOARD_LABEL[sound].toLowerCase()}` : undefined}
            title={compact ? SOUNDBOARD_LABEL[sound] : undefined}
          >
            <InkArt drawing={ART[sound]} still />
            {!compact && SOUNDBOARD_LABEL[sound]}
          </Button>
        );
      })}
      <Button
        type="button"
        variant="outline"
        size={size}
        className={
          compact
            ? "p-1 [&_svg]:size-7"
            : "col-span-2 h-auto min-w-0 flex-col gap-1 whitespace-normal px-1 py-2 md-fine:h-auto [&_svg]:size-11 @[29rem]:col-span-1"
        }
        onClick={amr}
        aria-label={compact ? "Ask Amr to cheer" : undefined}
        title={compact ? "Amr cheer" : undefined}
      >
        <InkArt drawing={CHEER} still />
        {!compact && "Amr cheer"}
      </Button>
    </div>
  );
}
