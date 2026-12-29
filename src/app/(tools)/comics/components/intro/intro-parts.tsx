import type { CSSProperties, ReactNode } from "react";
import {
  MASCOT_SPRITE_URL,
  MASCOT_WAVE,
  MASCOT_WAVE_URL,
} from "@/components/agent/mascot/mascot-asset";
import { POSES, SHEET, type SpritePose } from "@/components/agent/mascot/engine/sprite-poses";
import { panelImageUrl } from "@/lib/comics/images";
import type { IntroKind } from "@/lib/comics/intro";
import type { StoryCover } from "@/lib/comics/types";
import { cn } from "@/lib/utils";

/**
 * What every intro is built from: the overlay with its Skip button, Amr's frames
 * and windows onto real panels and covers. No art is drawn here: the scenes
 * animate the stories' own art and Amr's sprite sheet, and letter the rest in
 * the comic's hand.
 *
 * None of these is a client component: the server episode page renders them, and
 * the overlay is in the HTML from the start, so the head script's attribute can
 * show it before any script loads (see lib/comics/intro.ts).
 */

/**
 * The full-screen overlay. Hidden unless <html> carries this kind (globals.css),
 * so it costs nothing on a later visit.
 *
 * Render it outside ToolPageWrapper: the wrapper's entrance leaves a transform on
 * it, and a fixed overlay inside one would cover the wrapper, not the screen.
 *
 * `className` must give the overlay exactly one animation, the scene's exit: its
 * end is what ends the intro, so an entrance on the overlay itself would end it
 * early. Animate children for everything else, and don't set `display`.
 */
export function IntroOverlay({
  kind,
  label,
  className,
  children,
}: {
  kind: IntroKind;
  /** The dialog's name for screen readers. */
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-intro-overlay={kind}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      data-nosnippet=""
      className={cn("intro-overlay", className)}
    >
      {children}
      <button
        type="button"
        data-intro-skip=""
        className="intro-skip min-h-11 rounded-full border-2 border-border bg-card px-4 text-sm font-semibold text-text shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        Skip intro
      </button>
    </div>
  );
}

/**
 * Where a pose's frames are. The wave, which /comics opens with, is a small file
 * of its own that a phone has in time (MASCOT_WAVE_URL); the rest are rows of
 * the live sheet.
 */
function framesOf(pose: SpritePose) {
  if (pose === "waving")
    return { url: MASCOT_WAVE_URL, columns: 2, rows: 1, row: 0, ...MASCOT_WAVE };
  const { row, frames, fps } = POSES[pose];
  return { url: MASCOT_SPRITE_URL, columns: SHEET.columns, rows: SHEET.rows, row, frames, fps };
}

/**
 * Amr playing one of his poses, `width` wide: px, or any CSS length, such as one
 * worked out from the screen's size. The frames step by CSS. To move him,
 * animate a wrapper: this element's own animation is his frames.
 */
export function IntroAmr({
  pose,
  width,
  className,
  style,
}: {
  pose: SpritePose;
  width: number | string;
  className?: string;
  style?: CSSProperties;
}) {
  const { url, columns, rows, row, frames, fps } = framesOf(pose);
  const across = typeof width === "number" ? `${width}px` : width;
  const down =
    typeof width === "number"
      ? `${Math.round((width * SHEET.cellH) / SHEET.cellW)}px`
      : `calc(${width} * ${SHEET.cellH / SHEET.cellW})`;
  return (
    <span
      aria-hidden="true"
      data-amr-pose={pose}
      className={cn("intro-amr", className)}
      style={
        {
          width: across,
          height: down,
          backgroundImage: `url(${url})`,
          backgroundSize: `calc(${across} * ${columns}) calc(${down} * ${rows})`,
          backgroundPosition: `0 calc(${down} * ${-row})`,
          "--cell-w": across,
          "--frames": frames,
          "--loop": `${frames / fps}s`,
          ...style,
        } as CSSProperties
      }
    />
  );
}

/**
 * A window onto one real panel or a story's 768 × 403 cover: the 768 px file the
 * page underneath loads too, so the intro and the page share one download. The
 * poster intro shows the episode's own panels; the book and VIP intros show
 * the cover that the gallery's or the hub's story card shows (its first panel
 * when it has no cover). Lazy by default, so a hidden overlay on a later visit
 * loads nothing; `eager` is for a scene whose windows open within the first
 * second and whose page shows the same panels anyway.
 * Decorative: the page underneath carries the panel's description or the
 * story's title, and the dialog hides the page only while the intro plays.
 */
export function IntroPanel({
  panel,
  className,
  style,
  loading = "lazy",
}: {
  panel: StoryCover;
  className?: string;
  style?: CSSProperties;
  loading?: "lazy" | "eager";
}) {
  return (
    <span className={cn("intro-window panel", className)} style={style}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the same plain file the page shows (see ComicPanels and ComicCover) */}
      <img
        src={panelImageUrl(panel.pathSmall)}
        width={panel.width}
        height={panel.height}
        alt=""
        loading={loading}
        decoding="async"
      />
    </span>
  );
}
