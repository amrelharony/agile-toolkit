"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useBodyScrollLock } from "@/hooks/use-body-scroll-lock";
import { useSwipeToClose } from "@/hooks/use-swipe-to-close";
import { useMascotStore, type MascotCorner } from "@/lib/agent/mascot/store";
import { AMR_SHEET_ATTR, closeAmrSheet } from "@/lib/layout/amr-sheet";
import { useCloseWatcher } from "@/lib/layout/use-close-watcher";
import { keyboardHeight } from "@/lib/layout/use-visible-area";
import { CANVAS_BOARD_ATTR, isTextEntryTarget } from "@/lib/whiteboard/keyboard";
import { BOARD_Z } from "../lib/layers";
import { useBoardPortal } from "./board-portal-host";

/**
 * How much of the board a sheet takes: a peek (a strip over the board,
 * which stays in use), half of it, or all of it under the header.
 */
export type CanvasSheetSize = "peek" | "half" | "full";

/**
 * Where it opens: from the bottom on a compact board in portrait, from the
 * side away from Amr on one in landscape, and as the right-hand panel the
 * drawers have always been on wider screens.
 */
export type CanvasSheetPlacement = "bottom" | "left" | "right" | "panel";

/**
 * The sheet's top edge on a compact board: under the site header and Amr's
 * top band when he is docked there. The bottom one stops above his bottom
 * band (it includes the home indicator), as the trophy case's does
 * (gamification/trophy-case SHEET_BOTTOM), or above the keyboard if that is
 * higher. Without a band (Amr not loaded yet, Save-Data, parked at the
 * other end, or landscape) the header and the safe area alone.
 */
export const SHEET_TOP = "calc(var(--header-h, 56px) + var(--amr-band-top, 0px))";
export const SHEET_BOTTOM = "var(--amr-band-bottom, env(safe-area-inset-bottom, 0px))";
/** Past the app's left rail where there is one (a landscape phone from md). */
const SHEET_LEFT = "var(--app-rail, 0px)";

/** The sheet's bottom edge with `kb` px of keyboard up. */
export function sheetBottom(kb: number): string {
  return `max(${SHEET_BOTTOM}, ${Math.max(0, Math.round(kb))}px)`;
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Amr and what he opens: they stay in reach while a sheet is open. */
const AMR_SELECTOR = "[data-amr-button], [data-agent-sheet-root]";

/** The placement for a board of this kind, with Amr parked in `amrCorner`. */
export function sheetPlacement(
  compact: boolean,
  landscape: boolean,
  amrCorner: MascotCorner
): CanvasSheetPlacement {
  if (!compact) return "panel";
  if (!landscape) return "bottom";
  return amrCorner === "topRight" || amrCorner === "bottomRight" ? "left" : "right";
}

/** The box's position and size, as inline style (the edges are calc()s). */
function sheetStyle(
  placement: CanvasSheetPlacement,
  size: CanvasSheetSize,
  kb: number
): CSSProperties | undefined {
  if (placement === "panel") return undefined;
  const bottom = sheetBottom(kb);
  const room = `calc(100dvh - ${SHEET_TOP} - ${bottom})`;
  if (placement === "bottom") {
    const base: CSSProperties = { left: SHEET_LEFT, right: 0, bottom };
    if (size === "full") return { ...base, top: SHEET_TOP };
    if (size === "half") return { ...base, height: `min(50dvh, ${room})` };
    return { ...base, maxHeight: `min(45dvh, ${room})` };
  }
  const width =
    size === "full"
      ? "min(28rem, 70vw)"
      : size === "half"
        ? "min(22rem, 50vw)"
        : "min(18rem, 45vw)";
  const edge = placement === "left" ? { left: SHEET_LEFT } : { right: 0 };
  return { ...edge, top: SHEET_TOP, bottom, width };
}

const PLACEMENT_CLASS: Record<CanvasSheetPlacement, string> = {
  bottom:
    "rounded-t-xl border-t border-border pl-safe pr-safe motion-safe:animate-in motion-safe:slide-in-from-bottom",
  left: "rounded-r-xl border-r border-y border-border pl-safe motion-safe:animate-in motion-safe:slide-in-from-left",
  right:
    "rounded-l-xl border-l border-y border-border pr-safe motion-safe:animate-in motion-safe:slide-in-from-right",
  // The drawers' box on wider screens, as before.
  panel:
    "right-3 top-20 bottom-3 w-[min(20rem,calc(100vw-1.5rem))] rounded-lg border border-border pr-safe pb-safe motion-safe:animate-in motion-safe:fade-in-0",
};

const SWIPE: Record<Exclude<CanvasSheetPlacement, "panel">, "down" | "left" | "right"> = {
  bottom: "down",
  left: "left",
  right: "right",
};

/**
 * The 44 px handle and the header: the only part a swipe closes the sheet
 * from, in the sheet's own direction. Bound here, not on the whole sheet,
 * so a scroll in the body never reads as a swipe; a pointercancel (the
 * browser taking a gesture over) never closes it either. A component of
 * its own so the swipe binds once the portalled sheet is in the page.
 */
function SheetGrab({
  direction,
  onClose,
  children,
}: {
  direction: "down" | "left" | "right";
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useSwipeToClose(ref, { direction, onClose, closeOnCancel: false });
  return (
    <div ref={ref} data-sheet-grab="" className="shrink-0 touch-none select-none">
      <div aria-hidden="true" className="flex h-11 items-center justify-center">
        <span className="h-1.5 w-10 rounded-full bg-sub/40" />
      </div>
      {children}
    </div>
  );
}

/** The keyboard's height while `active`, px (0 for none, or none that can be told). */
function useKeyboardInset(active: boolean): number {
  const [kb, setKb] = useState(0);
  useEffect(() => {
    const vv = active ? window.visualViewport : null;
    if (!vv) {
      setKb(0);
      return;
    }
    const read = () =>
      setKb(keyboardHeight(document.documentElement.clientHeight || window.innerHeight, vv));
    read();
    vv.addEventListener("resize", read);
    vv.addEventListener("scroll", read);
    return () => {
      vv.removeEventListener("resize", read);
      vv.removeEventListener("scroll", read);
    };
  }, [active]);
  return kb;
}

export interface CanvasSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The visible title, and the sheet's name unless `label` gives one. */
  title: ReactNode;
  /**
   * The sheet's accessible name, where the visible title says less or more
   * ("Thread" and a badge, "Activity" and a count): read in its place.
   */
  label?: string;
  /** Read with the title; not shown. */
  description?: string;
  /** The close button's name ("Close thread"). */
  closeLabel: string;
  size: CanvasSheetSize;
  /**
   * A half or full sheet is modal unless this is false: a scrim (a tap on it
   * closes), focus kept inside and the page held still. Never aria-modal and
   * never inert outside, so Amr stays in reach. A peek is never modal, and
   * nor are the panels on wider screens.
   */
  modal?: boolean;
  /** Buttons beside the title. */
  headerExtra?: ReactNode;
  /** Pinned under the scrolling body (a reply field). */
  footer?: ReactNode;
  children: ReactNode;
  /** Move focus into the sheet as it opens (default). False leaves it where it is. */
  autoFocus?: boolean;
  /** Classes for the panel on wider screens (its width, top and bottom). */
  panelClassName?: string;
  /** An Escape the sheet may leave alone: preventDefault keeps it open. */
  onEscapeKeyDown?: (e: KeyboardEvent) => void;
  /** The scrolling body's own classes (padding, spacing). */
  bodyClassName?: string;
  "data-testid"?: string;
}

/**
 * The board's sheet: the one surface its drawers, panels and phone sheets
 * open in. Non-modal Radix dialog (modal={false}) with its own scrim, focus
 * trap and scroll lock, so nothing outside is hidden from screen readers or
 * made inert: Amr is never aria-hidden and stays tappable over the scrim.
 *
 * - Outside presses and focus never dismiss it (a board tap can't close a
 *   peek); a half or full sheet closes from its scrim instead.
 * - Escape: Radix closes it and marks the key handled, so the board's own
 *   Escape (clear the selection) and the panels' Escape closers stand down
 *   (escapeTakenAbove); a field being typed in on the board keeps its own.
 *   Back closes it too (a CloseWatcher).
 * - Amr: opening it closes his phone sheet, and his sheet opening closes it
 *   (one sheet at a time, his included), leaving focus to him.
 * - Focus goes back to what opened it, or to the board when that is gone.
 * - It portals into the board's host (board dark tokens, the input floor),
 *   or renders in place where there is none.
 */
export function CanvasSheet({
  open,
  onOpenChange,
  title,
  label,
  description,
  closeLabel,
  size,
  modal: modalProp,
  headerExtra,
  footer,
  children,
  autoFocus = true,
  panelClassName,
  onEscapeKeyDown,
  bodyClassName,
  "data-testid": testId,
}: CanvasSheetProps) {
  const host = useBoardPortal();
  const compact = useCompactBoard();
  const landscape = useMediaQuery("(orientation: landscape)");
  const amrCorner = useMascotStore((s) => s.corner);
  const placement = sheetPlacement(compact, landscape, amrCorner);
  const modal = placement !== "panel" && size !== "peek" && modalProp !== false;
  const kb = useKeyboardInset(open && placement !== "panel");

  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const close = () => onOpenChangeRef.current(false);

  // What had focus as it opened, to give it back. A layout effect, so it's
  // read before the sheet's own autofocus (an effect) moves focus in.
  const triggerRef = useRef<HTMLElement | null>(null);
  useIsomorphicLayoutEffect(() => {
    if (open) triggerRef.current = document.activeElement as HTMLElement | null;
  }, [open]);

  // One sheet at a time, Amr's included.
  const closedForAmrRef = useRef(false);
  useEffect(() => {
    if (!open) return;
    closedForAmrRef.current = false;
    closeAmrSheet();
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      if (!root.hasAttribute(AMR_SHEET_ATTR)) return;
      closedForAmrRef.current = true;
      onOpenChangeRef.current(false);
    });
    observer.observe(root, { attributes: true, attributeFilter: [AMR_SHEET_ATTR] });
    return () => observer.disconnect();
  }, [open]);

  useCloseWatcher(open, close);
  useBodyScrollLock(open && modal);

  // The focus trap's memory: the last thing focused inside.
  const contentRef = useRef<HTMLDivElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  const scrim =
    open && modal ? (
      // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
      <div
        aria-hidden="true"
        data-testid="canvas-sheet-scrim"
        data-canvas-export-ignore="true"
        className={cn(
          "fixed inset-0 bg-black/40 motion-safe:animate-in motion-safe:fade-in-0",
          BOARD_Z.boardScrim
        )}
        onClick={close}
      />
    ) : null;

  const content = (
    <DialogPrimitive.Content
      ref={contentRef}
      data-testid={testId}
      data-sheet-size={size}
      data-sheet-placement={placement}
      data-canvas-export-ignore="true"
      // Radix links a Description when there is one; none, no link.
      {...(description ? {} : { "aria-describedby": undefined })}
      // A label of its own replaces the title as the name.
      {...(label ? { "aria-label": label, "aria-labelledby": undefined } : {})}
      className={cn(
        "fixed flex flex-col bg-surface shadow-xl outline-none",
        BOARD_Z.boardSheet,
        PLACEMENT_CLASS[placement],
        placement === "panel" && panelClassName
      )}
      style={sheetStyle(placement, size, kb)}
      onFocusCapture={(e) => {
        lastFocusedRef.current = e.target as HTMLElement;
      }}
      onOpenAutoFocus={(e) => {
        if (!autoFocus) e.preventDefault();
      }}
      onCloseAutoFocus={(e) => {
        e.preventDefault();
        // Amr's sheet took over: focus is his to place.
        if (closedForAmrRef.current) return;
        // Focus already went somewhere (another sheet, a control the
        // person moved to): leave it there.
        const active = document.activeElement;
        if (active && active !== document.body) return;
        const trigger = triggerRef.current;
        const target =
          trigger && trigger.isConnected && trigger !== document.body
            ? trigger
            : document.querySelector<HTMLElement>(`[${CANVAS_BOARD_ATTR}]`);
        target?.focus({ preventScroll: true });
      }}
      onEscapeKeyDown={(e) => {
        // A field outside the sheet (a sticky being edited on the board)
        // keeps its Escape: it ends the edit, and the sheet stays open.
        if (isTextEntryTarget(e.target) && !contentRef.current?.contains(e.target as Node)) {
          e.preventDefault();
          return;
        }
        onEscapeKeyDown?.(e);
      }}
      // Outside presses and focus never dismiss it: a board tap leaves a
      // peek open, and a half or full sheet closes from its scrim.
      onPointerDownOutside={(e) => e.preventDefault()}
      onInteractOutside={(e) => e.preventDefault()}
      onFocusOutside={(e) => {
        e.preventDefault();
        if (!modal) return;
        // The trap: focus that leaves comes back, unless it went to Amr.
        const to = e.detail.originalEvent.target as Element | null;
        if (to?.closest?.(AMR_SELECTOR)) return;
        const box = contentRef.current;
        const last = lastFocusedRef.current;
        const back = last && box?.contains(last) ? last : box;
        back?.focus({ preventScroll: true });
      }}
    >
      {placement === "panel" ? (
        <SheetHeader title={title} closeLabel={closeLabel} extra={headerExtra} />
      ) : (
        <SheetGrab direction={SWIPE[placement]} onClose={close}>
          <SheetHeader title={title} closeLabel={closeLabel} extra={headerExtra} />
        </SheetGrab>
      )}
      {description && (
        <DialogPrimitive.Description className="sr-only">{description}</DialogPrimitive.Description>
      )}
      <div
        data-sheet-body=""
        className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain-strict", bodyClassName)}
      >
        {children}
      </div>
      {footer}
    </DialogPrimitive.Content>
  );

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} modal={false}>
      {host ? (
        <>
          {scrim && createPortal(scrim, host)}
          <DialogPrimitive.Portal container={host}>{content}</DialogPrimitive.Portal>
        </>
      ) : (
        <>
          {scrim}
          {open && content}
        </>
      )}
    </DialogPrimitive.Root>
  );
}

function SheetHeader({
  title,
  closeLabel,
  extra,
}: {
  title: ReactNode;
  closeLabel: string;
  extra?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 border-b border-border px-3 py-2">
      <DialogPrimitive.Title className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold text-text">
        {title}
      </DialogPrimitive.Title>
      {extra}
      <DialogPrimitive.Close
        aria-label={closeLabel}
        className="min-touch-coarse inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-sub hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </DialogPrimitive.Close>
    </div>
  );
}
