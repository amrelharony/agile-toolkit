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
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useBodyScrollLock } from "@/hooks/use-body-scroll-lock";
import { useSwipeToClose } from "@/hooks/use-swipe-to-close";
import { AMR_SHEET_ATTR, closeAmrSheet } from "@/lib/layout/amr-sheet";
import { AMR_PASS_ATTR } from "@/components/agent/mascot/mascot-nudge";
import { SHELL_NOTICE_VAR } from "@/lib/layout/shell-notices";
import { useCloseWatcher } from "@/lib/layout/use-close-watcher";
import { keyboardHeight } from "@/lib/layout/use-visible-area";
import {
  CANVAS_BOARD_ATTR,
  claimPanelEscape,
  escapeTakenAbove,
  isTextEntryTarget,
} from "@/lib/whiteboard/keyboard";
import { noClickAfterLift } from "../lib/late-click";
import { BOARD_Z } from "../lib/layers";
import { useBackdropClose } from "@/hooks/use-backdrop-close";
import { TOASTS } from "@/hooks/use-focus-trap";
import { KEYBOARD_PROXY_SELECTOR } from "../hooks/use-edit-on-touch";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useBoardPortalState } from "./board-portal-host";

/**
 * How much of the board a sheet takes: a peek (a strip over the board,
 * which stays in use), half of it, or all of it under the header.
 */
export type CanvasSheetSize = "peek" | "half" | "full";

/**
 * Where it opens: from the bottom on a compact board in portrait, from the
 * right on one in landscape (its dock is a column on the left), and as the
 * right-hand panel the drawers have always been on wider screens.
 */
export type CanvasSheetPlacement = "bottom" | "right" | "panel";

/**
 * The open sheets that stand beside the board, by their placement: the
 * panels on wider screens (a session's, AI insights, a comment thread,
 * Activity) and a landscape phone's side sheets. A bottom sheet or a
 * dialog is over the board, not beside it. What stands over the board's
 * top or side (the Find bar, the session timer's pill) keeps clear of them.
 */
export const SIDE_SHEET_SELECTOR = ["panel", "right"]
  .map((p) => `[data-sheet-placement="${p}"]`)
  .join(", ");

/**
 * The sheet's edges on a compact board: under the status bar (a compact
 * board has the page to itself: --header-h is only that there), and under
 * the app's notices while there are any, and down to the home indicator, or
 * the keyboard if that is higher. Amr's bands are nothing there
 * (globals.css), as he's a button on the dock.
 */
export const SHEET_TOP =
  "calc(var(--shell-notice-h, 0px) + var(--header-h, 56px) + var(--amr-band-top, 0px))";
export const SHEET_BOTTOM = "var(--amr-band-bottom, env(safe-area-inset-bottom, 0px))";

/**
 * A side sheet's width at each size: at most this, and this share of the
 * screen. A share of a screen held upright cuts their rows off (they open
 * from the side there where the app's notices, or a split screen, leave the
 * board wider than it is tall). So a half one has 17.5rem where the dock's
 * column still shows beside it, and a full one 20rem, the whole of a small
 * phone's width: the Board menu's zoom row is that wide. Exported for tests.
 */
export const SIDE_SHEET_WIDTH: Readonly<Record<CanvasSheetSize, string>> = {
  full: "min(28rem, max(70vw, min(20rem, 100vw)))",
  half: "min(22rem, max(50vw, min(17.5rem, 100vw - 4rem)))",
  peek: "min(18rem, 45vw)",
};

const NOTICES = "var(--shell-notice-h, 0px)";
/** Where a panel's room starts: under the app's notices and the site's header. */
const PANEL_FROM = `${NOTICES} + var(--header-h, 3.5rem)`;

/**
 * A panel's gap to one end of its room, `bar` to clear the board's bar there.
 * With a notice up in a short window, or at a large text size, that left the
 * panel its title and nothing under it. So where it would be under 10rem tall
 * the gap closes, by no more than the notices take, down to 0.5rem, and the
 * panel stands over the bar: over the top one first. `other` is the gap at the
 * other end by then. (Under a notice slimmer than the bar the top one is still
 * more than that, and the panel a little under 10rem.)
 */
function panelGap(bar: string, other: string): string {
  return `max(0.5rem, ${bar} - ${NOTICES}, min(${bar}, 100% - (${PANEL_FROM}) - ${other} - 10rem))`;
}

/** The panel's top and bottom (PLACEMENT_CLASS has the bars' heights). Exported for tests. */
export const PANEL_EDGES: Readonly<{ top: string; bottom: string }> = {
  top: `calc(${PANEL_FROM} + ${panelGap("var(--bar-above)", "var(--bar-below)")})`,
  bottom: panelGap("var(--bar-below)", "0.5rem"),
};

/** The sheet's bottom edge with `kb` px of keyboard up. */
export function sheetBottom(kb: number): string {
  return `max(${SHEET_BOTTOM}, ${Math.max(0, Math.round(kb))}px)`;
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

/** The placement for a board of this kind. */
export function sheetPlacement(compact: boolean, landscape: boolean): CanvasSheetPlacement {
  if (!compact) return "panel";
  return landscape ? "right" : "bottom";
}

/** The box's position and size, as inline style (the edges are calc()s). */
function sheetStyle(
  placement: CanvasSheetPlacement,
  size: CanvasSheetSize,
  kb: number
): CSSProperties {
  if (placement === "panel") return PANEL_EDGES;
  const bottom = sheetBottom(kb);
  if (placement === "bottom") {
    const room = `calc(100dvh - ${SHEET_TOP} - ${bottom})`;
    const base: CSSProperties = { left: 0, right: 0, bottom };
    if (size === "full") return { ...base, top: SHEET_TOP };
    if (size === "half") return { ...base, height: `min(50dvh, ${room})` };
    return { ...base, maxHeight: `min(45dvh, ${room})` };
  }
  return { right: 0, top: SHEET_TOP, bottom, width: SIDE_SHEET_WIDTH[size] };
}

const PLACEMENT_CLASS: Record<CanvasSheetPlacement, string> = {
  bottom:
    "rounded-t-xl border-t border-border pl-safe pr-safe motion-safe:animate-in motion-safe:slide-in-from-bottom",
  right:
    "rounded-l-xl border-l border-y border-border pr-safe motion-safe:animate-in motion-safe:slide-in-from-right",
  // On wider screens, down the right between the top bars and the bottom one
  // (PANEL_EDGES), which are taller for a finger.
  panel:
    "right-3 [--bar-above:4.5rem] [--bar-below:4.25rem] pointer-coarse:[--bar-above:5rem] pointer-coarse:[--bar-below:4.75rem] w-[min(20rem,calc(100vw-1.5rem))] rounded-lg border border-border pr-safe pb-safe motion-safe:animate-in motion-safe:fade-in-0",
};

const SWIPE: Record<Exclude<CanvasSheetPlacement, "panel">, "down" | "right"> = {
  bottom: "down",
  right: "right",
};

/**
 * The header, under a handle on a bottom sheet: together the only part a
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
  direction: "down" | "right";
  handle: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useSwipeToClose(ref, { direction, onClose, closeOnCancel: false });
  return (
    <div ref={ref} data-sheet-grab="" className="shrink-0 touch-none select-none">
      {handle && (
        <div aria-hidden="true" className="flex h-5 items-center justify-center pt-1.5">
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

/**
 * The least a body takes over a pinned footer, rem: its own padding (p-3), less
 * the footer's, which may go under the sheet's edge. With less, the feet of the
 * footer's buttons do too. With the keyboard up they may, so a reply typed in
 * the footer keeps them in view.
 */
const BODY_LEAST_REM = 0.75;
/**
 * And while the app's notices take some of the sheet's room: a line of it too.
 * A version's picture was seen through a strip less than that.
 */
const BODY_LEAST_UNDER_NOTICES_REM = 2.5;

/**
 * Whether the sheet has room for its footer pinned under a body `leastRem`
 * tall (more under the app's notices, unless it asks for none). Where it hasn't (a panel in a short window, or large text), the
 * footer's buttons were below the screen and nothing scrolled to them: the two
 * scroll as one there. True until there is a layout to measure.
 */
function useFooterFits(
  scrollRef: RefObject<HTMLElement>,
  footerRef: RefObject<HTMLElement>,
  active: boolean,
  leastRem: number
): boolean {
  const [fits, setFits] = useState(true);
  useIsomorphicLayoutEffect(() => {
    const scroll = scrollRef.current;
    const footer = footerRef.current;
    if (!active || !scroll || !footer) {
      setFits(true);
      return;
    }
    const read = () => {
      const root = getComputedStyle(document.documentElement);
      const rem = parseFloat(root.fontSize) || 16;
      const noticed = leastRem > 0 && parseFloat(root.getPropertyValue(SHELL_NOTICE_VAR)) > 0;
      const least = noticed ? BODY_LEAST_UNDER_NOTICES_REM : leastRem;
      const room = scroll.clientHeight;
      setFits(room === 0 || room - footer.offsetHeight >= least * rem);
    };
    read();
    if (typeof ResizeObserver !== "function") return;
    const sizes = new ResizeObserver(read);
    sizes.observe(scroll);
    sizes.observe(footer);
    return () => sizes.disconnect();
  }, [scrollRef, footerRef, active, leastRem]);
  return fits;
}

/**
 * Keeps a sheet's place when its other box takes over the scrolling (below):
 * that one starts at its top, so a row just ticked, or gone back to, went out
 * of sight.
 */
function useKeepsPlace(scroller: RefObject<HTMLElement>) {
  const last = useRef(scroller);
  // Read before the change reaches the page: a box that no longer scrolls is
  // at its top.
  const place = last.current === scroller ? null : (last.current.current?.scrollTop ?? null);
  useIsomorphicLayoutEffect(() => {
    last.current = scroller;
    if (place !== null && scroller.current) scroller.current.scrollTop = place;
  }, [scroller, place]);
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
  /** Classes for the panel on wider screens (its width). */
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
  const placement = sheetPlacement(compact, landscape);
  const modal = placement !== "panel" && size !== "peek" && modalProp !== false;
  const kb = useKeyboardInset(open && placement !== "panel");
  const side = placement === "right";
  // The footer stays in view while there's room for it (useFooterFits). On a
  // side sheet with the keyboard up there isn't. There it scrolls with the body.
  const scrollRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const footerFits = useFooterFits(
    scrollRef,
    footerRef,
    open && !!footer,
    kb > 0 ? 0 : BODY_LEAST_REM
  );
  const footerPinned = footerFits && (!side || kb === 0);
  const scrollsAsOne = side || !footerFits;
  useKeepsPlace(scrollsAsOne ? scrollRef : bodyRef);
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

  // Opened under a finger (the Comment tool's thread, as it lands): that
  // finger lifting is no press on the scrim or a button here, and takes no
  // focus from the sheet. One that opened by itself leaves a tap be.
  useIsomorphicLayoutEffect(() => {
    if (open && optionsRef.current.autoFocus) return noClickAfterLift();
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

  // Its footer stops being pinned (the keyboard up on a side sheet, or no
  // room for it), so the field being typed in is brought back into the
  // sheet's view.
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
      // The keyboard may go to a toast (Alt+T) for its Undo. A tap on one
      // needs no focus there, and gives it back.
      if (to.closest(TOASTS) && to.matches(":focus-visible")) return;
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

  const scrim = modal ? <SheetScrim onClose={close} /> : null;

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
        ...sheetStyle(placement, size, kb),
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
          phone, short, and shorter with the keyboard up), and in any with no
          room for both, the body and the footer scroll as one, the footer
          pinned at the bottom (over the body's own pinned headings) while it
          fits: a reply field and its buttons can always be reached. One shape
          at every placement, so turning the phone keeps both. */}
      <div
        ref={scrollRef}
        data-sheet-scroll=""
        className={cn(
          "flex min-h-0 flex-1 flex-col",
          scrollsAsOne && "overflow-y-auto overscroll-contain-strict"
        )}
      >
        <div
          ref={bodyRef}
          data-sheet-body=""
          className={cn(
            "flex-1",
            !scrollsAsOne && "min-h-0 overflow-y-auto overscroll-contain-strict",
            bodyClassName
          )}
        >
          {children}
        </div>
        {footer && (
          // What hangs over the footer (a thread's list of teammates) hangs
          // from this box. Not where the footer scrolls with a panel's or a
          // bottom sheet's body: that would cut it off, so it hangs from the
          // sheet's own foot. A side sheet is short, and can scroll to it.
          <div
            ref={footerRef}
            data-sheet-footer=""
            className={cn(
              "shrink-0",
              (side || footerPinned) && "relative",
              side && footerPinned && "sticky bottom-0 z-20 bg-surface"
            )}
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

/** Closes the sheet at a tap of its own (hooks/use-backdrop-close). */
function SheetScrim({ onClose }: { onClose: () => void }) {
  const closing = useBackdropClose(onClose);
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      aria-hidden="true"
      data-testid="canvas-sheet-scrim"
      data-canvas-export-ignore="true"
      className={cn(
        "fixed inset-0 bg-black/40 motion-safe:animate-in motion-safe:fade-in-0",
        BOARD_Z.boardScrim
      )}
      {...closing}
    />
  );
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
    <div className="flex items-center gap-2 border-b border-border px-3 py-1">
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
