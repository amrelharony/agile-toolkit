"use client";

import { useEffect, useState } from "react";
import { MASCOT_WAITING_URL } from "@/components/agent/mascot/mascot-asset";
import { AMR_PICTURE_H, type AmrPicture } from "@/lib/mascot/pictures/picture";
import { cn } from "@/lib/utils";

/**
 * How big he waits beside a balloon: the sheet cell's shape, written out because
 * the app shell shows pictures too, and his geometry stays out of every page.
 */
const WIDTH = 72;
const HEIGHT = 78;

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
 * message is about, or, without one, his waiting frame. Each is a file of its own:
 * the browser can fetch a lazy image that is below the fold, so using the animation
 * sheet here would load it even before the first interaction. No animation. A
 * visitor who asked to save data gets the message without him, the same rule the
 * corner figure follows. If a picture can't load (offline, say) he waits beside a
 * balloon instead, and leaves any other message to its words.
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

  if (picture && decorative) return null;
  return (
    <span
      className={cn("relative block shrink-0 overflow-hidden", className)}
      style={{ width: WIDTH, height: HEIGHT }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- already packed at source resolution */}
      <img
        src={MASCOT_WAITING_URL}
        alt={decorative ? "" : "Amr, waiting"}
        loading="lazy"
        decoding="async"
        width={WIDTH}
        height={HEIGHT}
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
