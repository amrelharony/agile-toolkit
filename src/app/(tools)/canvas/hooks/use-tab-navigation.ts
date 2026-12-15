"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { fitToRects } from "@/lib/whiteboard/canvas-transform";
import { claimPanelEscape, escapeTakenAbove } from "@/lib/whiteboard/keyboard";
import type { Camera } from "@/lib/geometry/bbox";

type ObjectLike = { id: string; x: number; y: number; w: number; h: number; z: number };

/** The selection's property bar (PropertyPanel's BarFrame). */
const BAR_SELECTOR = "[data-board-bar]";
/** A sticky's dot vote buttons (objects/sticky-dot-vote), while its person places dots. */
const DOT_VOTE_SELECTOR = "[data-dot-vote]";

/**
 * The sticky `id`'s dot buttons, in the board's Tab order: the add button
 * (the one there always is), then "−" if shown. None while it has none.
 */
function dotStops(viewport: HTMLElement, id: string): HTMLElement[] {
  const row = Array.from(viewport.querySelectorAll<HTMLElement>(DOT_VOTE_SELECTOR)).find(
    (el) => el.dataset.dotVote === id
  );
  if (!row) return [];
  const buttons = Array.from(row.querySelectorAll<HTMLElement>("button"));
  const add = buttons.find((b) => b.hasAttribute("data-dot-add"));
  return add ? [add, ...buttons.filter((b) => b !== add)] : buttons;
}

/**
 * Marks a group of controls inside the board (the presence chips, a
 * guest's role card) whose Tab is the browser's, from one control to the
 * next: Tab there used to select the board's next object, so each
 * control was a whole lap of the board away from the one before.
 */
export const BOARD_PANEL_ATTR = "data-board-panel";

/** What Tab lands on in the bar: shown, enabled controls, a radiogroup once. */
export function barTabStops(bar: Element): HTMLElement[] {
  return Array.from(
    bar.querySelectorAll<HTMLElement>("button, input, select, textarea, [tabindex]")
  ).filter((el) => {
    if (el.tabIndex < 0 || (el as HTMLButtonElement).disabled) return false;
    // Hidden by a pointer's class (the touch-only buttons with a mouse).
    for (let node: Element | null = el; node && node !== bar; node = node.parentElement) {
      if (getComputedStyle(node).display === "none") return false;
    }
    return true;
  });
}

/**
 * F6 / Alt+F10: focus into the selection's property bar, on its pressed
 * control or its first. False when there's no bar in view (nothing
 * selected, or a compact board's, hidden there), so the key is the
 * browser's.
 */
export function focusBoardBar(viewport: HTMLElement | null): boolean {
  const bar = viewport?.querySelector<HTMLElement>(BAR_SELECTOR);
  if (!bar || getComputedStyle(bar).display === "none") return false;
  const stops = barTabStops(bar);
  const target =
    stops.find((el) => el.matches('[aria-pressed="true"], [aria-checked="true"]')) ?? stops[0];
  if (!target) return false;
  target.focus();
  return true;
}

/**
 * Tab / Shift+Tab to cycle through objects in z-order (a11y).
 *
 * Without this, keyboard-only users can't navigate the board at all —
 * every object is mouse-pointer driven. Tab moves selection to the
 * next object in z-order; Shift+Tab moves backwards. After cycling,
 * the camera pans to keep the new selection visible (zoom is only
 * reduced, never increased — so a Tab through small distant objects
 * doesn't zoom the whole board out repeatedly).
 *
 * Only while focus is inside the board viewport: the handler used to sit on
 * `window` and cancel every Tab on the page once the board had one object,
 * trapping keyboard users away from the toolbars, header and sidebar
 * (WCAG 2.1.2). Tabbing past the last object (or Shift+Tab before the
 * first) clears the selection and lets focus leave the board normally.
 *
 * In the selection's property bar (reached with F6 or Alt+F10, or a
 * click), Tab and Shift+Tab go round its controls instead, as a dialog's
 * do: they used to select the next object, which swapped the bar for
 * another. Escape there takes focus back to the board, selection kept.
 * In a board panel (BOARD_PANEL_ATTR) they are the browser's.
 *
 * In a dot vote, while this person places dots, a sticky's dot buttons
 * are a stop of their own in that order: Tab on a selected sticky with
 * dot buttons goes to its add button, then its "−"; Tab from there selects
 * the next object as above and goes on to its add button if it has one
 * (else the board), so the selection always follows focus; Shift+Tab
 * walks back the same way. Escape there takes focus back to the board,
 * selection kept. The buttons are out of the page's own Tab order: the
 * browser's would walk them in z order, past the board's edge, and
 * scrolling one into view would scroll the board itself. As a last guard,
 * the board's viewport never stays scrolled: it draws by its camera,
 * never by a scroll.
 *
 * The listener is bound once and reads the board through a ref when Tab
 * is pressed: it used to be bound again on every drag frame, pan and
 * zoom, and to sort the whole board on every press.
 */
export function useTabNavigation(params: {
  /** The board's objects in z order (WhiteboardCanvas's memoised sortedObjects). */
  objects: readonly ObjectLike[];
  selection: readonly string[];
  size: { w: number; h: number };
  camera: Camera;
  setSelection: (ids: string[]) => void;
  setCamera: (cam: Camera) => void;
  /** The focusable board element (role="application"). */
  viewportRef: RefObject<HTMLElement | null>;
  /**
   * The stickies with this person's dot buttons (a dot vote, while they
   * place dots: use-dot-vote's view.mine); null or unset while none have.
   */
  dotsOn?: ReadonlyMap<string, unknown> | null;
}) {
  const { viewportRef } = params;
  const latestRef = useRef(params);
  latestRef.current = params;
  // A sticky Tab selected whose dot buttons weren't drawn yet (off the
  // board until the pan): focus goes to them on the render that draws the
  // selection, if focus is still on the board. One try only: a landing
  // kept for later (no vote yet, zoomed too far out for the buttons) would
  // move focus long after the Tab, with no key pressed, onto buttons where
  // Delete and the arrows do nothing and Enter casts a dot.
  const pendingDotsRef = useRef<{ id: string; last: boolean } | null>(null);
  useLayoutEffect(() => {
    const pending = pendingDotsRef.current;
    if (!pending) return;
    pendingDotsRef.current = null;
    const viewport = viewportRef.current;
    if (!viewport || document.activeElement !== viewport) return;
    const { selection } = latestRef.current;
    if (selection.length !== 1 || selection[0] !== pending.id) return;
    const stops = dotStops(viewport, pending.id);
    const land = pending.last ? stops[stops.length - 1] : stops[0];
    land?.focus({ preventScroll: true });
  });

  // The viewport is overflow-hidden but can still be scrolled, by focus
  // moving to something drawn past its edge: everything would then be
  // drawn off from where the camera and the pointer maths put it.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onScroll = () => {
      if (viewport.scrollLeft !== 0) viewport.scrollLeft = 0;
      if (viewport.scrollTop !== 0) viewport.scrollTop = 0;
    };
    viewport.addEventListener("scroll", onScroll);
    return () => viewport.removeEventListener("scroll", onScroll);
  }, [viewportRef]);

  useEffect(() => {
    // Document, ahead of the board's window keymap, so its Escape (clear
    // the selection) stands down for this one.
    const onBarEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || escapeTakenAbove(e)) return;
      const viewport = viewportRef.current;
      const t = e.target as Element | null;
      const inBar = t?.closest?.(BAR_SELECTOR) ?? t?.closest?.(DOT_VOTE_SELECTOR);
      if (!viewport || !t || !inBar || !viewport.contains(t)) return;
      claimPanelEscape(e);
      viewport.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", onBarEscape);
    return () => document.removeEventListener("keydown", onBarEscape);
  }, [viewportRef]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A Tab an editor used (a sticky's: its next sticky) is the editor's.
      if (e.key !== "Tab" || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      const bar = t?.closest?.(BAR_SELECTOR);
      if (bar && viewportRef.current?.contains(bar)) {
        const stops = barTabStops(bar);
        if (stops.length === 0) return;
        e.preventDefault();
        const at = stops.findIndex((el) => el === t || el.contains(t));
        const next = e.shiftKey
          ? stops[at <= 0 ? stops.length - 1 : at - 1]
          : stops[at < 0 || at === stops.length - 1 ? 0 : at + 1];
        next.focus();
        return;
      }
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (t?.closest?.(`[${BOARD_PANEL_ATTR}]`)) return;
      const viewport = viewportRef.current;
      if (!viewport || !t || !viewport.contains(t)) return;
      // A sticky's dot buttons: the next of them, else on from that sticky
      // (the selection may be another, picked before a click on these).
      const row = t.closest<HTMLElement>(DOT_VOTE_SELECTOR);
      const rowId = row?.dataset.dotVote ?? null;
      if (rowId !== null) {
        const stops = dotStops(viewport, rowId);
        const at = stops.findIndex((el) => el === t || el.contains(t));
        const step = at < 0 ? null : stops[e.shiftKey ? at - 1 : at + 1];
        if (step) {
          e.preventDefault();
          step.focus({ preventScroll: true });
          return;
        }
      }
      // A selected sticky's dot buttons first.
      const one = latestRef.current.selection;
      if (!e.shiftKey && one.length === 1 && t === viewport) {
        const first = dotStops(viewport, one[0])[0];
        if (first) {
          e.preventDefault();
          first.focus({ preventScroll: true });
          return;
        }
      }
      const {
        objects: ordered,
        selection,
        size,
        camera,
        setSelection,
        setCamera,
      } = latestRef.current;
      if (ordered.length === 0) return;
      const from = rowId ?? (selection.length === 1 ? selection[0] : null);
      const currentIdx = from === null ? -1 : ordered.findIndex((o) => o.id === from);
      // Past either end: let the browser move focus out of the board.
      const atEnd = e.shiftKey ? currentIdx === 0 : currentIdx === ordered.length - 1;
      if (atEnd) {
        setSelection([]);
        // From the board, not a dot button the browser would go on from.
        if (rowId !== null) viewport.focus({ preventScroll: true });
        return;
      }
      e.preventDefault();
      let nextIdx: number;
      if (e.shiftKey) {
        nextIdx = currentIdx <= 0 ? ordered.length - 1 : currentIdx - 1;
      } else {
        nextIdx = currentIdx + 1;
      }
      const next = ordered[nextIdx];
      if (!next) return;
      setSelection([next.id]);
      // Into the next sticky's dot buttons, where it has them (its first
      // going forward, its last going back); else the board keeps focus.
      // Not drawn yet (off the board until the pan below): once it is,
      // only where this person has dots to place on it.
      const stops = dotStops(viewport, next.id);
      const land = e.shiftKey ? stops[stops.length - 1] : stops[0];
      if (land) land.focus({ preventScroll: true });
      else {
        if (rowId !== null) viewport.focus({ preventScroll: true });
        if (latestRef.current.dotsOn?.has(next.id)) {
          pendingDotsRef.current = { id: next.id, last: e.shiftKey };
        }
      }
      // Pan to keep the selection visible (10% margin around the
      // object's bbox). Don't override zoom unless we're way off.
      if (size.w > 0) {
        const cam = fitToRects(
          [{ x: next.x, y: next.y, w: next.w, h: next.h }],
          size.w,
          size.h,
          1.0
        );
        if (cam) setCamera({ x: cam.x, y: cam.y, zoom: Math.min(cam.zoom, camera.zoom) });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewportRef]);
}
