"use client";

import { useEffect, useState } from "react";
import { MASCOT_SPRITE_URL } from "@/components/agent/mascot/mascot-asset";
import { POSES, SHEET } from "@/components/agent/mascot/engine/sprite-poses";
import { AMR_PICTURE_H, type AmrPicture } from "@/lib/mascot/pictures/picture";
import { cn } from "@/lib/utils";

/** How wide Amr stands beside a balloon; the height follows the sheet's cell. */
const WIDTH = 72;
const HEIGHT = Math.round((WIDTH * SHEET.cellH) / SHEET.cellW);

/** How tall a picture stands: beside a balloon, beside a few lines, or in a one-line notice. */
const SIZE = {
  md: "h-24 sm:h-28",
  sm: "h-16 sm:h-20",
  xs: "h-12",
} as const;

interface AmrStillProps {
  /** What he shows (lib/mascot/pictures). Without one he stands waiting. */
  picture?: AmrPicture;
  size?: keyof typeof SIZE;
  /** The words beside him already say it all: a screen reader skips him. */
  decorative?: boolean;
  /**
   * He stands in a bar or card that many pages carry (the example bar, the next
   * step): he steps aside, in editorial.css, while the page has another picture.
   */
  aside?: boolean;
  className?: string;
}

/**
 * Amr, standing still in the page beside a message: a picture that shows what the
 * message is about, or, without one, a frame of him waiting, cut from the sheet the
 * corner figure uses. No animation, and `loading="lazy"` so he never competes with
 * the page. A visitor who asked to save data gets the message without him, the same
 * rule the corner figure follows. If a picture can't load (offline, say) he waits
 * instead.
 */
export function AmrStill({ picture, size = "md", decorative, aside, className }: AmrStillProps) {
  const [saveData, setSaveData] = useState(false);
  const [failed, setFailed] = useState<string>();
  useEffect(() => {
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    setSaveData(Boolean(nav.connection?.saveData));
  }, []);
  if (saveData) return null;

  if (picture && failed !== picture.src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/no-noninteractive-element-interactions -- a small WebP under a hashed name, already at its size; onError is no interaction
      <img
        src={picture.src}
        alt={decorative ? "" : picture.alt}
        width={picture.w}
        height={AMR_PICTURE_H}
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailed(picture.src)}
        data-amr-picture={aside ? "aside" : "message"}
        className={cn("block w-auto max-w-none shrink-0 select-none", SIZE[size], className)}
      />
    );
  }

  const { row, still } = POSES.waiting;
  return (
    <span
      className={cn("relative block shrink-0 overflow-hidden", className)}
      style={{ width: WIDTH, height: HEIGHT }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a crop of a sprite sheet, sized by hand */}
      <img
        src={MASCOT_SPRITE_URL}
        alt={decorative ? "" : "Amr, waiting"}
        loading="lazy"
        decoding="async"
        width={WIDTH * SHEET.columns}
        height={HEIGHT * SHEET.rows}
        style={{
          position: "absolute",
          left: -still * WIDTH,
          top: -row * HEIGHT,
          width: WIDTH * SHEET.columns,
          height: HEIGHT * SHEET.rows,
          maxWidth: "none",
        }}
      />
    </span>
  );
}

/**
 * A message of the page's own that isn't a balloon (a notice, a finished list, a
 * room's waiting line) with Amr beside it, showing what it is about. The words say
 * it all, so a screen reader hears only them.
 */
export function AmrBeside({
  picture,
  size = "sm",
  aside,
  className,
  children,
}: Required<Pick<AmrStillProps, "picture">> &
  Pick<AmrStillProps, "size" | "aside" | "className"> & { children: React.ReactNode }) {
  return (
    <div className={cn("flex items-center gap-3 text-left", className)}>
      <AmrStill picture={picture} size={size} aside={aside} decorative />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
