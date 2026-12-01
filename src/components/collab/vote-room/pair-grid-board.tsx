"use client";

/**
 * The picture behind a "Pin on a picture" round's grid, and the picture
 * with its grid alone (`PairGridBoard`), for the host to put on the shared
 * screen while phones answer.
 *
 * A built-in picture is one of Quick Vote's ink drawings
 * (lib/quick-vote/backdrops), in the theme's ink, faint behind the grid.
 * The host's own picture (`own`) is a `blob:` address only the host's tab
 * has (`usePairGridPicture`, or `pictureUrl` here): on a phone, or once the
 * page has let it go, nothing is drawn.
 *
 * Loads with the grid views, never with a tool page.
 */

import { backdropById } from "@/lib/quick-vote/backdrops";
import { OWN_PICTURE } from "@/lib/realtime/vote-room/pair-layout";
import { cn } from "@/lib/utils";
import { usePairGridPicture } from "./pair-grid-picture";

/** What a screen reader hears about the picture, or null with none to describe. */
export function backdropDescription(backdrop: string, ownShown: boolean): string | null {
  if (backdrop === OWN_PICTURE) return ownShown ? "The host's own picture." : null;
  const drawing = backdropById(backdrop);
  return drawing ? `${drawing.name}: ${drawing.description}` : null;
}

/** The picture itself, filling its positioned parent. Decorative: say what it is elsewhere. */
export function PairGridBackdrop({
  backdrop,
  pictureUrl,
}: {
  backdrop: string;
  /** The host's own picture, when not from the page's provider. */
  pictureUrl?: string | null;
}) {
  const fromPage = usePairGridPicture();
  if (backdrop === OWN_PICTURE) {
    const url = pictureUrl ?? fromPage;
    if (!url) return null;
    return (
      // A blob: address in this tab only: next/image can't take it.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        className="pointer-events-none absolute inset-0 h-full w-full rounded-md object-contain"
      />
    );
  }
  const drawing = backdropById(backdrop);
  if (!drawing) return null;
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none absolute inset-0 h-full w-full text-sub opacity-70"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {drawing.paths.map((d, i) => (
        <path key={i} d={d} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

export interface PairGridBoardProps {
  /** A drawing's id, or `own`. */
  backdrop: string;
  /** Steps each way (a pin round's 5). */
  points?: number;
  /** The host's own picture, when not from the page's provider. */
  pictureUrl?: string | null;
  className?: string;
}

/**
 * The picture with its grid and the column and row numbers people name a
 * spot by ("row 2, column 4"), with nothing picked: what phones tap on.
 */
export function PairGridBoard({ backdrop, points = 5, pictureUrl, className }: PairGridBoardProps) {
  const fromPage = usePairGridPicture();
  const ownShown = backdrop === OWN_PICTURE && Boolean(pictureUrl ?? fromPage);
  const description = backdropDescription(backdrop, ownShown) ?? "A grid with nothing drawn on it.";
  const steps = Array.from({ length: points }, (_, i) => i + 1);
  return (
    <figure className={cn("w-full max-w-xs space-y-1", className)}>
      <div
        aria-hidden="true"
        className="grid pl-6 text-center text-xs text-sub"
        style={{ gridTemplateColumns: `repeat(${points}, minmax(0, 1fr))` }}
      >
        {steps.map((n) => (
          <span key={n}>{n}</span>
        ))}
      </div>
      <div className="flex gap-1">
        <div
          aria-hidden="true"
          className="grid w-5 shrink-0 text-right text-xs text-sub"
          style={{ gridTemplateRows: `repeat(${points}, minmax(0, 1fr))` }}
        >
          {steps.map((n) => (
            <span key={n} className="self-center">
              {n}
            </span>
          ))}
        </div>
        <div
          role="img"
          aria-label={description}
          className="relative aspect-square min-w-0 flex-1 overflow-hidden rounded-md border border-border bg-card"
        >
          <PairGridBackdrop backdrop={backdrop} pictureUrl={pictureUrl} />
          <div
            aria-hidden="true"
            className="absolute inset-0 grid"
            style={{
              gridTemplateColumns: `repeat(${points}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${points}, minmax(0, 1fr))`,
            }}
          >
            {Array.from({ length: points * points }, (_, i) => (
              <span key={i} className="border border-border" />
            ))}
          </div>
        </div>
      </div>
      <figcaption className="text-xs text-sub">
        Columns count from the left, rows from the top.
      </figcaption>
    </figure>
  );
}
