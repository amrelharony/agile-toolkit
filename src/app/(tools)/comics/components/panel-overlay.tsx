"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { useBodyScrollLock } from "@/hooks/use-body-scroll-lock";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { useInertSiblings } from "@/hooks/use-inert-siblings";
import { panelImageUrl } from "@/lib/comics/images";
import type { Panel } from "@/lib/comics/types";
import { cn } from "@/lib/utils";
import { PanelTranscript } from "./panel-transcript";
import { useSwipe } from "./use-swipe";

/** In a strip, only panels this wide or wider fill an upright phone's height and pan (16:9 singles, old 3:2). */
const PAN_FROM = 1.3;

interface PanelOverlayProps {
  panels: readonly Panel[];
  index: number;
  title: string;
  /** A weekly strip's: its square and tall panels fit the screen instead of panning. */
  fitNarrow?: boolean;
  onClose: () => void;
  onMove: (index: number) => void;
}

/**
 * One panel at its full size, over everything. That is the 1536 px file for the
 * book's posters, the older stories and any weekly panel drawn wider than 768 px
 * (the wide singles, and a single square drawn at strip size), the only place it
 * is loaded; a narrower one, as in most 2 x 2 and paired strips, is stored once,
 * at its own size, so this shows the file the page already has. Zoom is the
 * browser's own pinch: the page stays zoomable, and touch-action below keeps the
 * gesture ours to give. No JS zoom and no Fullscreen API, which iPhones don't
 * have anyway.
 *
 * On a phone held upright a wide panel fitted to the width is barely bigger than
 * the one in the page, so there it fills the height instead and pans sideways.
 * The posters do too: they're 1536 px squares. A strip's square or tall panel
 * (`fitNarrow`) fits the screen instead, at no more than its own size: filling
 * the height would only blow a small file up. A sideways swipe moves between
 * panels once the panel has been panned to that edge (a fitted one is at both
 * edges), and only at the page's own size, so it never fights a pinch.
 */
export function PanelOverlay({
  panels,
  index,
  title,
  fitNarrow = false,
  onClose,
  onMove,
}: PanelOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const panel = panels[index];
  const hasPrevious = index > 0;
  const hasNext = index < panels.length - 1;
  const pans = !fitNarrow || (panel.height > 0 && panel.width / panel.height >= PAN_FROM);

  const moveBy = (step: -1 | 1) => {
    const to = index + step;
    if (to >= 0 && to < panels.length) onMove(to);
  };

  const swipe = useSwipe(moveBy, () => {
    const el = scrollerRef.current;
    if (!el) return { back: true, on: true };
    return {
      back: el.scrollLeft <= 1,
      on: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
    };
  });

  useBodyScrollLock(true);
  useInertSiblings(overlayRef, true);
  useFocusTrap(overlayRef, { active: true, initialFocusRef: closeRef });

  // Each panel starts at its beginning, where its first words are, before it
  // paints.
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollLeft = 0;
    el.scrollTop = 0;
  }, [index]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && index > 0) onMove(index - 1);
      else if (e.key === "ArrowRight" && index < panels.length - 1) onMove(index + 1);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [index, panels.length, onClose, onMove]);

  return createPortal(
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${title}: panel ${index + 1} of ${panels.length}`}
      className="fixed inset-0 z-[200] flex flex-col bg-surface-deep pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border p-2">
        <p className="px-2 text-sm text-sub">
          Panel {index + 1} of {panels.length}
        </p>
        <div className="flex items-center gap-1">
          {/* aria-disabled, not disabled: pressing Next up to the last panel
              must leave focus on the button, not drop it out of the dialog. */}
          <IconButton
            label="Previous panel"
            icon={<ChevronLeft aria-hidden="true" />}
            tooltip={false}
            aria-disabled={!hasPrevious}
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            onClick={() => moveBy(-1)}
          />
          <IconButton
            label="Next panel"
            icon={<ChevronRight aria-hidden="true" />}
            tooltip={false}
            aria-disabled={!hasNext}
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            onClick={() => moveBy(1)}
          />
          <IconButton
            ref={closeRef}
            label="Close"
            icon={<X aria-hidden="true" />}
            tooltip={false}
            onClick={onClose}
          />
        </div>
      </div>
      <div
        ref={scrollerRef}
        className="flex min-h-0 flex-1 overflow-auto"
        style={{ touchAction: "pan-x pan-y pinch-zoom" }}
        {...swipe}
      >
        {/* m-auto centres the panel while it fits and, unlike centring the
            row, lets a wider one scroll from its left edge instead of cutting
            that edge off. Upright phones: a panning panel's height filled,
            its width free. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={panel.pathFull}
          src={panelImageUrl(panel.pathFull)}
          width={panel.width}
          height={panel.height}
          alt={panel.alt}
          decoding="async"
          className={cn(
            "m-auto h-auto max-h-full w-auto max-w-full object-contain",
            pans && "max-sm:portrait:h-full max-sm:portrait:max-w-none max-sm:portrait:shrink-0"
          )}
        />
      </div>
      {/* The page behind is inert while this is open, so the words come along. */}
      <div className="sr-only">
        <PanelTranscript panel={panel} />
      </div>
    </div>,
    document.body
  );
}
