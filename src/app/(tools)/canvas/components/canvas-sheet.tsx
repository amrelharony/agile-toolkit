"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useBodyScrollLock } from "@/hooks/use-body-scroll-lock";
import { useSwipeToClose } from "@/hooks/use-swipe-to-close";
import { useMascotStore, type MascotCorner } from "@/lib/agent/mascot/store";
import { AMR_SHEET_ATTR, closeAmrSheet } from "@/lib/layout/amr-sheet";
import { AMR_PASS_ATTR } from "@/components/agent/mascot/mascot-nudge";
import { useCloseWatcher } from "@/lib/layout/use-close-watcher";
import { keyboardHeight } from "@/lib/layout/use-visible-area";
import {
  CANVAS_BOARD_ATTR,
  claimPanelEscape,
  escapeTakenAbove,
  isTextEntryTarget,
} from "@/lib/whiteboard/keyboard";
import { BOARD_Z } from "../lib/layers";
import { KEYBOARD_PROXY_SELECTOR } from "../hooks/use-edit-on-touch";
import { DOCK_SHEET_LEFT_VAR, DOCK_SHEET_RIGHT_VAR } from "../hooks/use-board-bottom-row";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useBoardPortalState } from "./board-portal-host";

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
 * The open sheets that stand beside the board, by their placement: the
 * panels on wider screens (a session's, AI insights, a comment thread,
 * Activity) and a landscape phone's side sheets. A bottom sheet or a
 * dialog is over the board, not beside it. What stands over the board's
 * top or side (the Find bar, the session timer's pill) keeps clear of them.
 */
export const SIDE_SHEET_SELECTOR = ["panel", "left", "right"]
  .map((p) => `[data-sheet-placement="${p}"]`)
  .join(", ");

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

/** The room a side sheet keeps past the dock's column on its side, as CSS (0px with none). */
function dockRoom(placement: "left" | "right"): string {
  return `var(${placement === "left" ? DOCK_SHEET_LEFT_VAR : DOCK_SHEET_RIGHT_VAR}, 0px)`;
}

/**
 * A side sheet's edges and corners on the screen's side: flush with it,
 * past the app's rail, or, while the dock is a column on that side (a
 * landscape board: use-board-bottom-row's DOCK_SHEET_*_VAR), 8 px past
 * the column, so it stays in view and in reach. Off the edge, the sheet
 * gets the border and the rounded corners it has on its inner side
 * (min() makes them nothing while the variable is unset), and pads its
 * content clear of the notch only by what of the notch it doesn't already
 * clear (the column stands past it): its placement class's `pl-safe` /
 * `pr-safe`, as much as is left.
 */
export function sideSheetEdge(placement: "left" | "right"): CSSProperties {
  const dock = dockRoom(placement);
  const round = `min(0.75rem, ${dock})`;
  if (placement === "left") {
    return {
      left: `max(${SHEET_LEFT}, ${dock})`,
      borderLeftWidth: `min(1px, ${dock})`,
      borderTopLeftRadius: round,
      borderBottomLeftRadius: round,
      paddingLeft: `max(0px, calc(env(safe-area-inset-left, 0px) - ${dock}))`,
    };
  }
  return {
    right: dock,
    borderRightWidth: `min(1px, ${dock})`,
    borderTopRightRadius: round,
    borderBottomRightRadius: round,
    paddingRight: `max(0px, calc(env(safe-area-inset-right, 0px) - ${dock}))`,
  };
}

/** A side sheet's width at each size: at most this, and this share of the screen. */
const SIDE_SHEET_WIDTH: Readonly<Record<CanvasSheetSize, readonly [string, string]>> = {
  full: ["28rem", "70vw"],
  half: ["22rem", "50vw"],
  peek: ["18rem", "45vw"],
};

/**
 * A side sheet's width: its share of the screen less the room it keeps
 * past the dock's column (sideSheetEdge). Side sheets open on the side
 * away from Amr, so moved in past the column at their old width they'd
 * reach that much further towards him (under his figure at 640 px wide):
 * this way the far edge comes no further in than a sheet flush with the
 * screen's edge did.
 */
export function sideSheetWidth(placement: "left" | "right", size: CanvasSheetSize): string {
  const [cap, share] = SIDE_SHEET_WIDTH[size];
  return `min(${cap}, calc(${share} - ${dockRoom(placement)}))`;
}

/**
 * The sheet's bottom edge with `kb` px of keyboard up, and Amr stepped
 * `amrLift` px up from his bottom corner (mascot-nudge: he moves aside
 * for a page control under him). His band (SHEET_BOTTOM) is where he
 * stands at rest; lifted, he stands that much higher, and a bottom
 * sheet's edge goes up with him so no row of it is ever under him.
 */
export function sheetBottom(kb: number, amrLift = 0): string {
  const lift = Math.max(0, Math.round(amrLift));
  const band = lift > 0 ? `calc(${SHEET_BOTTOM} + ${lift}px)` : SHEET_BOTTOM;
  return `max(${band}, ${Math.max(0, Math.round(kb))}px)`;
}

/** sheetBottom in px, his band `band` px (what the mascot sets --amr-band-bottom to). */
export function sheetBottomPx(band: number, kb: number, amrLift = 0): number {
  return Math.max(band + Math.max(0, Math.round(amrLift)), Math.max(0, Math.round(kb)));
}

/** The sheet's top edge, Amr stepped `amrLift` px down from his top corner (as sheetBottom). */
export function sheetTop(amrLift = 0): string {
  const lift = Math.max(0, Math.round(amrLift));
  return lift > 0 ? `calc(${SHEET_TOP} + ${lift}px)` : SHEET_TOP;
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Amr and what he opens: they stay in reach while a sheet is open. */
const AMR_SELECTOR = "[data-amr-button], [data-agent-sheet-root]";

/**
 * Where a modal sheet's trap leaves focus be: Amr, the site header (a
 * layer above the scrim, still in reach) and another layer opened over
 * the sheet (a menu, a popover, a dialog). Pulling focus back from one of
 * those would fight its own focus handling: a modal menu's trap and ours
 * would bounce focus between them, and a popover would close as it opens.
 * And the board's keyboard proxy, which takes focus as a sheet's action
 * opens an editor on a touch screen (a mind map's Add child, in More), to
 * hold the keyboard up while the sheet closes (hooks/use-edit-on-touch).
 */
const FOCUS_LEFT_TO = [
  AMR_SELECTOR,
  KEYBOARD_PROXY_SELECTOR,
  '[data-chrome="header"]',
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[role="menu"]',
  '[role="listbox"]',
  "[data-radix-popper-content-wrapper]",
].join(", ");

const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex], [contenteditable]:not([contenteditable="false"])';

/** Hidden by CSS, up to (not including) `box`. */
function isHidden(el: HTMLElement, box: HTMLElement): boolean {
  if (getComputedStyle(el).visibility === "hidden") return true;
  for (let node: HTMLElement | null = el; node && node !== box; node = node.parentElement) {
    if (getComputedStyle(node).display === "none") return true;
  }
  return false;
}

/** The first and last control Tab reaches in `box` (null for none). */
function tabEdges(box: HTMLElement): [HTMLElement | null, HTMLElement | null] {
  const all = Array.from(box.querySelectorAll<HTMLElement>(TABBABLE)).filter(
    (el) => el.tabIndex >= 0 && !el.closest("[hidden], [inert]")
  );
  const first = all.find((el) => !isHidden(el, box)) ?? null;
  const last = [...all].reverse().find((el) => !isHidden(el, box)) ?? null;
  return [first, last];
}

/**
 * Focus into an open sheet, `box`: its first control, as it opens. For a
 * modal menu whose row opened it: the sheet's own move came while the
 * menu still held focus, and the menu's trap took it back.
 */
export function focusSheetStart(box: HTMLElement): void {
  (tabEdges(box)[0] ?? box).focus({ preventScroll: true });
}

/**
 * A text field, or one that was: an editor that committed on this very key
 * and unmounted before the key reached the document (a sticky's rich-text
 * editor) is out of the page, where isContentEditable reads false, but it
 * still carries its attribute.
 */
function inTextField(target: EventTarget | null): boolean {
  if (isTextEntryTarget(target)) return true;
  return (
    target instanceof Element &&
    target.closest('[contenteditable]:not([contenteditable="false"])') !== null
  );
}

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

/** Where Amr is drawn, as the mascot store has it: his edge, and how far he's stepped off it. */
interface AmrStand {
  edge: "top" | "bottom";
  lift: number;
}

/**
 * The box's position and size, as inline style (the edges are calc()s).
 * A bottom sheet keeps clear of Amr wherever he stands (sheetBottom,
 * sheetTop); a side sheet opens on the side away from him.
 */
function sheetStyle(
  placement: CanvasSheetPlacement,
  size: CanvasSheetSize,
  kb: number,
  amr: AmrStand = { edge: "bottom", lift: 0 }
): CSSProperties | undefined {
  if (placement === "panel") return undefined;
  if (placement === "bottom") {
    const bottom = sheetBottom(kb, amr.edge === "bottom" ? amr.lift : 0);
    const top = sheetTop(amr.edge === "top" ? amr.lift : 0);
    const room = `calc(100dvh - ${top} - ${bottom})`;
    const base: CSSProperties = { left: SHEET_LEFT, right: 0, bottom };
    if (size === "full") return { ...base, top };
    if (size === "half") return { ...base, height: `min(50dvh, ${room})` };
    return { ...base, maxHeight: `min(45dvh, ${room})` };
  }
  const bottom = sheetBottom(kb);
  return {
    ...sideSheetEdge(placement),
    top: SHEET_TOP,
    bottom,
    width: sideSheetWidth(placement, size),
  };
}

const PLACEMENT_CLASS: Record<CanvasSheetPlacement, string> = {
  bottom:
    "rounded-t-xl border-t border-border pl-safe pr-safe motion-safe:animate-in motion-safe:slide-in-from-bottom",
  left: "rounded-r-xl border-r border-y border-border pl-safe motion-safe:animate-in motion-safe:slide-in-from-left",
  right:
    "rounded-l-xl border-l border-y border-border pr-safe motion-safe:animate-in motion-safe:slide-in-from-right",
  // On wider screens, down the right between the top bars and the bottom one.
  panel:
    "right-3 top-[calc(var(--header-h,3.5rem)+4.5rem)] bottom-[4.25rem] pointer-coarse:top-[calc(var(--header-h,3.5rem)+5rem)] pointer-coarse:bottom-[4.75rem] w-[min(20rem,calc(100vw-1.5rem))] rounded-lg border border-border pr-safe pb-safe motion-safe:animate-in motion-safe:fade-in-0",
};

const SWIPE: Record<Exclude<CanvasSheetPlacement, "panel">, "down" | "left" | "right"> = {
  bottom: "down",
  left: "left",
  right: "right",
};

/**
 * The header, under a 44 px handle on a bottom sheet: the only part a
 * swipe closes the sheet from, in the sheet's own direction. Bound here,
 * not on the whole sheet, so a scroll in the body never reads as a swipe;
 * a pointercancel (the browser taking a gesture over) never closes it
 * either. A side sheet has no handle row: a landscape phone is short, and
 * its header takes the swipe. A component of its own so the swipe binds
 * once the portalled sheet is in the page.
 */
function SheetGrab({
  direction,
  handle,
  onClose,
  children,
}: {
  direction: "down" | "left" | "right";
  handle: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useSwipeToClose(ref, { direction, onClose, closeOnCancel: false });
  return (
    <div ref={ref} data-sheet-grab="" className="shrink-0 touch-none select-none">
      {handle && (
        <div aria-hidden="true" className="flex h-11 items-center justify-center">
          <span className="h-1.5 w-10 rounded-full bg-sub/40" />
        </div>
      )}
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
  /**
   * Inline styles for the panel on wider screens, for a place measured
   * from the page (the board's own edge) that a class can't name.
   */
  panelStyle?: CSSProperties;
  /**
   * Escape closes it wherever focus is, not only from inside it: what the
   * drawers (a comment thread, Activity) always did. A sheet that isn't
   * modal and stays open beside the board (the AI insights) leaves an
   * Escape from outside it to the board, which cancels a gesture or clears
   * the selection with it. A modal sheet keeps focus inside, so it closes
   * either way.
   */
  escapeAnywhere?: boolean;
  /** The scrolling body's own classes (padding, spacing). */
  bodyClassName?: string;
  /**
   * The board's fits and reveals keep clear of it, as of its own chrome
   * (lib/board-safe-rect): for a peek the board stays in use under (the
   * selection's Style), so what it is about isn't left under it.
   */
  boardChrome?: boolean;
  "data-testid"?: string;
}

/**
 * The board's sheet: the one surface its drawers, panels and phone sheets
 * open in. A dialog of its own (role="dialog", never aria-modal) with its
 * own scrim, focus trap and scroll lock, so nothing outside is hidden from
 * screen readers or made inert: Amr is never aria-hidden and stays
 * tappable over the scrim. Not a Radix dialog: Radix takes every Escape on
 * the page for its topmost layer, ahead of everything else, and loops Tab
 * inside a panel that isn't modal.
 *
 * - Outside presses and focus never dismiss it (a board tap can't close a
 *   peek); a half or full sheet closes from its scrim instead.
 * - Escape, as the drawers always took it: from document, after the
 *   layers above it (a menu, a popover, Amr's panel, a field's own
 *   handler) and ahead of the board's. Anything above that used it wins
 *   (escapeTakenAbove); a text field, in the sheet or on the board, keeps
 *   it (it ends an edit, clears a field, closes the browser's own
 *   autocomplete) and the sheet stays open; otherwise it closes and marks
 *   the key a panel's (claimPanelEscape), so the board's Escape (clear the
 *   selection) stands down and the other panels still close on it. From
 *   outside the sheet only with `escapeAnywhere` or a modal sheet.
 *   Back closes it too (a CloseWatcher).
 * - Tab: a modal sheet keeps it inside, wrapping at the ends; a panel lets
 *   it out, to the board, or back to what opened it on Shift+Tab.
 * - Amr: opening it closes his phone sheet, and his sheet opening closes it
 *   (one sheet at a time, his included), leaving focus to him.
 * - Focus goes back to what opened it, or to the board when that is gone.
 * - It portals into the board's host (board dark tokens, the input floor),
 *   or renders in place where there is none.
 */
export function CanvasSheet({
  open: openProp,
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
  panelStyle,
  escapeAnywhere = false,
  bodyClassName,
  boardChrome = false,
  "data-testid": testId,
}: CanvasSheetProps) {
  const portal = useBoardPortalState();
  const host = portal.host;
  // Open, and in the page: a sheet open as the page first renders waits
  // for the board's host rather than rendering in place first.
  const open = openProp && !portal.waiting;
  const compact = useCompactBoard();
  // Held sideways: the screen says so, or the board's dock is a column
  // (use-board-bottom-row decides that by the board's own shape, which a
  // split screen's half can make wider than tall while the screen is not).
  // Either way the sheet opens beside the column, not over it.
  const orientationLandscape = useMediaQuery("(orientation: landscape)");
  const dockColumn = useBoardChromeStore((s) => s.dockColumn);
  const landscape = orientationLandscape || dockColumn;
  const amrCorner = useMascotStore((s) => s.corner);
  const placement = sheetPlacement(compact, landscape, amrCorner);
  // Where he's drawn, which a bottom sheet keeps clear of (sheetStyle).
  const amrEdge = useMascotStore((s) => s.placed.edge);
  const amrLift = useMascotStore((s) => s.lift);
  const modal = placement !== "panel" && size !== "peek" && modalProp !== false;
  const kb = useKeyboardInset(open && placement !== "panel");
  const side = placement === "left" || placement === "right";
  // A side sheet's footer stays in view while there's room for it; with
  // the keyboard up there isn't, and it scrolls with the body.
  const footerPinned = !side || kb === 0;
  const titleId = useId();
  const descriptionId = useId();

  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const close = () => onOpenChangeRef.current(false);
  // Read when a key or focus event comes, so a change doesn't re-add listeners.
  const optionsRef = useRef({ modal, escapeAnywhere, autoFocus });
  optionsRef.current = { modal, escapeAnywhere, autoFocus };

  const contentRef = useRef<HTMLDivElement>(null);
  // What had focus as it opened, to give it back. A layout effect, so it's
  // read before the sheet's own autofocus (an effect) moves focus in.
  const triggerRef = useRef<HTMLElement | null>(null);
  useIsomorphicLayoutEffect(() => {
    if (!open) return;
    const active = document.activeElement as HTMLElement | null;
    // Not the sheet's own control: a rerun of this effect (StrictMode) comes
    // after focus has moved in, and the opener is still the one to go back to.
    if (active && contentRef.current?.contains(active)) return;
    triggerRef.current = active;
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
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  // Whether focus was in the sheet (it moved in, and not on to another
  // control since): only then does closing hand it back. A sheet that
  // opened by itself and was never used leaves focus be as it goes.
  const hadFocusRef = useRef(false);

  // The keyboard up on a side sheet: its footer stops being pinned, so the
  // field being typed in is brought back into the sheet's view.
  useEffect(() => {
    if (footerPinned) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && contentRef.current?.contains(active)) {
      active.scrollIntoView?.({ block: "nearest" });
    }
  }, [footerPinned]);

  // Focus in as it opens; back to what opened it (or the board) as it
  // closes, once the sheet has left the page.
  useEffect(() => {
    if (!open) return;
    hadFocusRef.current = false;
    const box = contentRef.current;
    if (optionsRef.current.autoFocus && box && !box.contains(document.activeElement)) {
      focusSheetStart(box);
    }
    // Focus is inside now, moved here or already here: a second run of this
    // effect (React's StrictMode runs it, its cleanup, then it again) finds
    // it inside and moves nothing, and must still hand it back.
    if (box?.contains(document.activeElement)) hadFocusRef.current = true;
    return () => {
      // Amr's sheet took over: focus is his to place.
      if (closedForAmrRef.current || !hadFocusRef.current) return;
      // Focus already went somewhere (another sheet, a control the person
      // moved to): leave it there.
      const active = document.activeElement;
      if (active && active !== document.body) return;
      const trigger = triggerRef.current;
      const target =
        trigger && trigger.isConnected && trigger !== document.body
          ? trigger
          : document.querySelector<HTMLElement>(`[${CANVAS_BOARD_ATTR}]`);
      target?.focus({ preventScroll: true });
    };
  }, [open]);

  // Escape (see above). On document, in the bubble phase: after React's
  // handlers (Amr's panel, the Tags popover; the app's React root is
  // document, so they run first), and ahead of the board's window listener.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || e.keyCode === 229) return;
      if (escapeTakenAbove(e)) return;
      if (inTextField(e.target)) {
        // The field's, and the sheet stays open. Marked, as a panel's, so
        // the browser doesn't take an Escape nothing used for a close
        // request (the CloseWatcher would close the sheet) while the other
        // panels' closers still see it as theirs to act on.
        claimPanelEscape(e);
        return;
      }
      const inside = e.target instanceof Node && !!contentRef.current?.contains(e.target);
      const { modal: isModal, escapeAnywhere: anywhere } = optionsRef.current;
      if (!inside && !isModal && !anywhere) return;
      claimPanelEscape(e);
      onOpenChangeRef.current(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // The trap of a modal sheet: focus that lands on the page under the
  // scrim comes back. Not focus that goes to a layer above it.
  useEffect(() => {
    if (!open || !modal) return;
    const onFocusIn = (e: FocusEvent) => {
      const box = contentRef.current;
      const to = e.target;
      if (!box || !(to instanceof Element) || box.contains(to)) return;
      if (to.closest(FOCUS_LEFT_TO)) return;
      const last = lastFocusedRef.current;
      (last && box.contains(last) ? last : box).focus({ preventScroll: true });
    };
    document.addEventListener("focusin", onFocusIn, true);
    return () => document.removeEventListener("focusin", onFocusIn, true);
  }, [open, modal]);

  /** Where Tab goes out of a panel: the board, or back to what opened it. */
  const exitFocus = (back: boolean): HTMLElement | null => {
    const box = contentRef.current;
    const board = document.querySelector<HTMLElement>(`[${CANVAS_BOARD_ATTR}]`);
    const t = triggerRef.current;
    const trigger = t && t.isConnected && t !== document.body && !box?.contains(t) ? t : null;
    return back ? (trigger ?? board) : (board ?? trigger);
  };

  const onContentKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey) return;
    const box = contentRef.current;
    if (!box) return;
    const [first, last] = tabEdges(box);
    const active = document.activeElement;
    const atEdge = e.shiftKey
      ? !first || active === first || active === box
      : !last || active === last;
    if (!atEdge) return;
    if (modal) {
      // Kept inside: round to the other end.
      e.preventDefault();
      ((e.shiftKey ? last : first) ?? box).focus();
      return;
    }
    const out = exitFocus(e.shiftKey);
    if (!out) return;
    e.preventDefault();
    out.focus();
  };

  if (!open) return null;

  const scrim = modal ? (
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

  const header = (
    <SheetHeader
      titleId={titleId}
      title={title}
      closeLabel={closeLabel}
      extra={headerExtra}
      onClose={close}
    />
  );

  const content = (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      ref={contentRef}
      role="dialog"
      tabIndex={-1}
      aria-labelledby={label ? undefined : titleId}
      aria-label={label}
      aria-describedby={description ? descriptionId : undefined}
      data-testid={testId}
      data-sheet-size={size}
      data-sheet-placement={placement}
      data-board-chrome={boardChrome && placement !== "panel" ? placement : undefined}
      // A bottom sheet keeps clear of Amr wherever he stands (sheetStyle),
      // so he never steps aside for it: as it slides up its rows pass his
      // spot, and stepping up from them landed him on its lower rows,
      // over the controls there, once it had settled.
      {...(placement === "bottom" ? { [AMR_PASS_ATTR]: "" } : {})}
      data-canvas-export-ignore="true"
      className={cn(
        "fixed flex flex-col bg-surface shadow-xl outline-none",
        BOARD_Z.boardSheet,
        PLACEMENT_CLASS[placement],
        placement === "panel" && panelClassName
      )}
      style={{
        ...sheetStyle(placement, size, kb, { edge: amrEdge, lift: amrLift }),
        ...(placement === "panel" ? panelStyle : undefined),
      }}
      onFocus={(e) => {
        lastFocusedRef.current = e.target as HTMLElement;
        hadFocusRef.current = true;
      }}
      onBlur={(e) => {
        // On to another control outside: no longer the sheet's to give back.
        const to = e.relatedTarget;
        if (to instanceof Node && to.isConnected && !contentRef.current?.contains(to)) {
          hadFocusRef.current = false;
        }
      }}
      onKeyDown={onContentKeyDown}
    >
      {placement === "panel" ? (
        header
      ) : (
        <SheetGrab direction={SWIPE[placement]} handle={!side} onClose={close}>
          {header}
        </SheetGrab>
      )}
      {description && (
        <p id={descriptionId} className="sr-only">
          {description}
        </p>
      )}
      {/* The body scrolls, under its footer. On a side sheet (a landscape
          phone, short, and shorter with the keyboard up) the body and the
          footer scroll as one, the footer pinned at the bottom while it
          fits: a reply field and its buttons can always be reached. One
          shape at every placement, so turning the phone keeps both. */}
      <div
        data-sheet-scroll=""
        className={cn(
          "flex min-h-0 flex-1 flex-col",
          side && "overflow-y-auto overscroll-contain-strict"
        )}
      >
        <div
          data-sheet-body=""
          className={cn(
            "flex-1",
            !side && "min-h-0 overflow-y-auto overscroll-contain-strict",
            bodyClassName
          )}
        >
          {children}
        </div>
        {footer && (
          <div
            data-sheet-footer=""
            className={cn("shrink-0", side && footerPinned && "sticky bottom-0 bg-surface")}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  const nodes = (
    <>
      {scrim}
      {content}
    </>
  );
  return host ? createPortal(nodes, host) : nodes;
}

function SheetHeader({
  titleId,
  title,
  closeLabel,
  extra,
  onClose,
}: {
  titleId: string;
  title: ReactNode;
  closeLabel: string;
  extra?: ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="flex items-center gap-2 border-b border-border px-3 py-2">
      <h2
        id={titleId}
        className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold text-text"
      >
        {title}
      </h2>
      {extra}
      <button
        type="button"
        aria-label={closeLabel}
        onClick={onClose}
        className="min-touch-coarse inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-sub hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
