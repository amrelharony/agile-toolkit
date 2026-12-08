"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/**
 * iOS Safari zooms the page in when a text field under 16 px takes focus,
 * and leaves it zoomed. globals.css floors fields at 16 px up to 768 px
 * wide; /canvas also had maximum-scale=1, which stopped that zoom on a
 * landscape phone (812-932 px) or a tablet too. With that lock gone the
 * board's fields (a sticky being edited, Find, comments, card details)
 * and its dialogs get the same floor on every touch screen, or a zoom
 * there would stick: the board is touch-none and keeps a pinch for
 * itself, so the page can't be pinched back out over it.
 *
 * A field marked data-own-font already sets 16 px or more itself (a large
 * shape's label while it's edited), so it keeps its own size. An object's
 * text editor is a contenteditable (a sticky's, a text box's): it counts as
 * a field here, and sets itself at 16 px or more on touch anyway, scaled
 * back down to the object's own size (lib/touch-text).
 */
export const TOUCH_INPUT_FONT_FLOOR =
  "pointer-coarse:[&_:is(textarea,select,input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),[contenteditable]:not([contenteditable=false])):not([data-own-font])]:![font-size:max(16px,1rem)]";

/** Marks the host element (tests and devtools find it by this). */
export const BOARD_PORTAL_HOST_ATTR = "data-board-portal-host";

/** A host around the board, and its element once it's in the page (null till then). */
const BoardPortalContext = createContext<{ host: HTMLElement | null } | null>(null);

/**
 * Where the board's surfaces go: its sheets, drawers and dialogs, and the
 * menus and popovers its chrome opens. Rendered once by each page with a
 * board (/canvas and the guest board) around everything that opens them.
 *
 * The host is an element at the end of <body> with no box of its own
 * (`contents`), carrying the board's theme (`board-stage`: on the comic's
 * paper the board's surfaces stay dark, like the board) and the touch
 * input-size floor. At body level its sheets sit over the whole page, the
 * board's chrome included, yet under Amr and the site header (their layers
 * are above BOARD_Z.boardSheet), and its menus keep their high layer over
 * everything, as they had portalled to <body>. Inside the board they would
 * be held in the viewport's own stacking context (see lib/layers.ts).
 */
export function BoardPortalHost({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [mounted, setMounted] = useState(false);
  // createPortal needs document: the host goes in once the page has mounted.
  useEffect(() => setMounted(true), []);
  const value = useMemo(() => ({ host }), [host]);
  return (
    <BoardPortalContext.Provider value={value}>
      {children}
      {mounted &&
        createPortal(
          <div
            ref={setHost}
            data-board-portal-host=""
            className={cn("contents board-stage", TOUCH_INPUT_FONT_FLOOR)}
          />,
          document.body
        )}
    </BoardPortalContext.Provider>
  );
}

/**
 * The board's portal host, or null where none is mounted (before the page
 * mounts, or a board rendered on its own in a test): callers then render
 * in place, as BoardSurface does. Pass it to a Radix Portal's `container`
 * as is (null and undefined both mean <body> there, so prefer the inline
 * fallback for anything that must keep the board's theme).
 */
export function useBoardPortal(): HTMLElement | null {
  return useContext(BoardPortalContext)?.host ?? null;
}

/**
 * The host, and whether a surface must wait for it: there is a host
 * around the board, but it isn't in the page yet (the page's first
 * render). A surface open from the start (the AI panel restored on load)
 * renders nothing until then, rather than in place and then again in the
 * host: mounted twice, and its first copy's leaving would move focus.
 */
export function useBoardPortalState(): { host: HTMLElement | null; waiting: boolean } {
  const ctx = useContext(BoardPortalContext);
  return { host: ctx?.host ?? null, waiting: ctx !== null && ctx.host === null };
}

/**
 * Renders a board surface into the portal host, out of the board viewport
 * (an isolated stacking context that would keep it under the board's
 * chrome). The surface stays the board's in React: its state and handlers
 * live where it's rendered. In place when no host is mounted; nothing
 * while the host is on its way (useBoardPortalState).
 */
export function BoardSurface({ children }: { children: ReactNode }) {
  const { host, waiting } = useBoardPortalState();
  if (waiting) return null;
  return host ? createPortal(children, host) : <>{children}</>;
}
