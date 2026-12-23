"use client";

import { useEffect, useRef, type RefObject } from "react";
import { CANVAS_BOARD_ATTR, claimPanelEscape, escapeTakenAbove } from "@/lib/whiteboard/keyboard";

/**
 * Layers focus may go to while the dialog is open (the site's header,
 * Amr, a picker's popover, a toast's Undo): not pulled back from them.
 */
const FOCUS_LEFT_TO = [
  '[data-chrome="header"]',
  "[data-amr-button]",
  "[data-agent-sheet-root]",
  '[role="menu"]',
  '[role="listbox"]',
  "[data-radix-popper-content-wrapper]",
  "[data-sonner-toaster]",
].join(", ");

const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]';

/**
 * A wider screen's dialog focus: in on `firstRef` as it opens, kept
 * in (Tab wraps; focus that a closing menu hands back to its trigger or the
 * board comes back, as a Radix menu restores it after the row that opened
 * this has run), and back on the board as it closes, as its menu or the
 * bar's ⋯ may be gone by then. A compact board's sheet has its own.
 */
export function useDialogFocus(
  boxRef: RefObject<HTMLDivElement>,
  firstRef: RefObject<HTMLElement>,
  active: boolean
) {
  useEffect(() => {
    if (!active) return;
    const box = boxRef.current;
    if (!box) return;
    let last: HTMLElement | null = null;
    const focusIn = () => (last && box.contains(last) ? last : (firstRef.current ?? box));
    const raf = requestAnimationFrame(() => focusIn().focus({ preventScroll: true }));
    const onFocusIn = (e: FocusEvent) => {
      const to = e.target;
      if (!(to instanceof HTMLElement)) return;
      if (box.contains(to)) {
        last = to;
        return;
      }
      if (to.closest(FOCUS_LEFT_TO)) return;
      focusIn().focus({ preventScroll: true });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey) return;
      const at = document.activeElement;
      // On a layer focus may go to (Amr's panel, the header, a toast), Tab
      // moves on through it as ever; only the page under the dialog is
      // kept out.
      if (at instanceof Element && !box.contains(at) && at.closest(FOCUS_LEFT_TO)) return;
      const all = Array.from(box.querySelectorAll<HTMLElement>(TABBABLE)).filter(
        // One stop per radio group: its checked radio (the browser's own),
        // a scale's roving option (tabIndex 0).
        (el) =>
          el.tabIndex >= 0 &&
          !(el instanceof HTMLInputElement && el.type === "radio" && !el.checked)
      );
      if (all.length === 0) return;
      const first = all[0];
      const end = all[all.length - 1];
      if (e.shiftKey ? at === first || !box.contains(at) : at === end || !box.contains(at)) {
        e.preventDefault();
        (e.shiftKey ? end : first).focus();
      }
    };
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("keydown", onKeyDown, true);
      const at = document.activeElement;
      if (!at || at === document.body || box.contains(at)) {
        document
          .querySelector<HTMLElement>(`[${CANVAS_BOARD_ATTR}]`)
          ?.focus({ preventScroll: true });
      }
    };
  }, [active, boxRef, firstRef]);
}

/**
 * Escape closes a wider screen's dialog, as the board's others do; a
 * compact board's sheet takes its own (`active` false there).
 */
export function useDialogEscape(onClose: () => void, active: boolean) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      if (escapeTakenAbove(e)) return;
      claimPanelEscape(e);
      onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active]);
}
