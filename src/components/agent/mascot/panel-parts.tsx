"use client";

/**
 * What Amr's panel and his corner show while a part of him isn't there
 * (design §1.2 "Amr himself"):
 *
 *   PanelLoading   the panel's body while its code is on its way: a pen
 *                  scribbling, and a line for screen readers. It fills the
 *                  body's place, so the panel keeps its size and nothing jumps
 *                  when the body arrives.
 *   PanelFailed    the panel's body after it crashed, or after its code
 *                  couldn't load: a narration caption saying so in the third
 *                  person, with Reload page. The header stays, so Close and
 *                  Move Amr still work.
 *   FigureFailed   his figure crashed, or its code couldn't load: it tells the
 *                  shell, which turns his button into the "Ask Amr" launcher
 *                  plate in his spot. The same button, so he is still dragged,
 *                  moved by Move Amr and the arrow keys, and tapped open; the
 *                  shell tries his figure again from there.
 *
 * Never AmrStill and never a new likeness of him: where his figure can't be,
 * the plate says his name in lettering (decision 3), and the panel's own lines
 * are the narrator's, never his (decision 6).
 *
 * Small on purpose: it ships in Amr's chunk, which every page loads.
 */

import { useEffect, useRef } from "react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { Narration } from "@/components/agent/comic/comic-parts";
import { InkScribble } from "@/components/ink/ink-scribble";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DOCK_END } from "./panel-context";

/** What the launcher plate says, and its button's name: the same words, so the name is what's seen. */
export const LAUNCHER_LABEL = "Ask Amr";

export interface PanelLoadingProps {
  /** What screen readers hear in its place. */
  label: string;
  /** Sizing for a parent that isn't a flex column (it fills one by default). */
  className?: string;
}

/** The panel's body, on its way: a pen scribbling in its place. */
export function PanelLoading({ label, className }: PanelLoadingProps) {
  return (
    <div
      className={cn("flex min-h-0 flex-1 items-center justify-center p-4", className)}
      aria-busy="true"
      data-panel-loading=""
    >
      {/* Decorative (InkArt is aria-hidden); drawn still under reduced motion. */}
      <InkScribble />
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Narration over a crashed panel body: what happened, in the third person. */
export const PANEL_FAILED_NOTE = "Amr's panel ran into a problem. Reload the page to try again.";

export interface PanelFailedProps {
  /** Reloads the page. Tests pass their own (jsdom can't reload). */
  onReload?: () => void;
}

const reloadPage = () => window.location.reload();

/**
 * The panel's body crashed. A narration caption takes its place, inside the
 * panel. It takes focus when the crash took focus with it (the search went
 * with the body), so a screen reader reads it; with focus kept elsewhere (the
 * header, the page), it is announced instead, once and assertively, as an
 * error. Not a live region itself.
 */
export function PanelFailed({ onReload = reloadPage }: PanelFailedProps) {
  const noteRef = useRef<HTMLDivElement>(null);
  const announce = useAnnounce();

  // Once, as it appears.
  useEffect(() => {
    const at = document.activeElement;
    if (!at || at === document.body) noteRef.current?.focus({ preventScroll: true });
    else announce(PANEL_FAILED_NOTE, "assertive");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3", DOCK_END)}
      data-panel-failed=""
      data-amr-scroll=""
    >
      {/* Takes focus from code only (tabIndex -1), so it never joins the tab order. */}
      <div ref={noteRef} tabIndex={-1} className="focus:outline-none">
        <Narration
          tone="error"
          actions={
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="pointer-coarse:min-h-11"
              onClick={onReload}
            >
              Reload page
            </Button>
          }
        >
          {PANEL_FAILED_NOTE}
        </Narration>
      </div>
    </div>
  );
}

/**
 * His figure's boundary fallback. It draws nothing itself: it tells the shell
 * once it has rendered (the shell's state changes then, never while
 * rendering), and the shell turns his button into the launcher plate.
 */
export function FigureFailed({ onFailed }: { onFailed: () => void }) {
  const told = useRef(false);
  useEffect(() => {
    if (told.current) return;
    told.current = true;
    onFailed();
  }, [onFailed]);
  return null;
}
