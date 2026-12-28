/**
 * The one owner of focus in Amr's panel (design §1.3 item 10). The view in it
 * never calls focus() as it mounts: this hook decides where focus goes.
 *
 * Opening:
 *   - A keyboard open (Enter or Space on Amr, the header's opener, Ctrl/Cmd+J)
 *     puts focus on the name plate (an h2 with tabIndex -1) at once, so while
 *     the lazy view loads it never sits on <body>.
 *   - A pointer or touch open leaves focus where it is, so a tap never raises
 *     a phone's keyboard.
 *   - The dialog is never focused.
 *
 * Asked again: a key press on the header's opener while the panel is already
 * open (the store's focusRequest) brings focus in, to the plate. Focus already
 * inside stays. That opener becomes the one closing returns to. A pointer
 * press asks nothing: focus stays where the press put it.
 *
 * Closing (closePanel(reason) in mascot-assistant, which says why first):
 *   - "navigate": nothing comes back; the next page takes focus.
 *   - "outside": nothing comes back either; the surface opening over the
 *     phone's sheet (the sidebar, search, Activity) takes focus.
 *   - Any other reason: when focus was left inside the panel (and so falls to
 *     <body> as it goes) it returns to the opener, the element that held it
 *     when the panel opened, or to Amr's button when there was none or it has
 *     gone. Focus already elsewhere (Amr's own button after a toggle, a page
 *     field) stays. Never into a text field on a touch screen, where it would
 *     raise the keyboard: Amr's button instead.
 *
 * Safety net: while the panel is open, focus that falls from inside it to
 * <body> (a control that removed itself, say) goes to the plate, unless a
 * pointer put it there (a click on nothing, inside the panel or out). Chrome
 * reports the fall as a focusout; Firefox, Safari and jsdom report nothing,
 * so a removal is also caught from the panel's own DOM changes. Focus that
 * falls inside a custom element still standing (the online chat turns its Send
 * off as it sends) goes to that element's own resting place instead, so the
 * answer comes where the visitor is.
 *
 * React and the DOM only, so the mascot chunk carries it at no cost.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import type { PanelOpenVia } from "@/lib/agent/store";

/** Why the panel closed, said to the focus owner before it does. */
export type PanelCloseReason =
  /** Escape, once nothing inside the panel took it. */
  | "escape"
  /** The panel's own Close button. */
  | "close-button"
  /** Amr's button pressed again. */
  | "toggle"
  /** Ctrl/Cmd+J. */
  | "shortcut"
  /** A link or a tool was followed: the next page takes focus, nothing is restored. */
  | "navigate"
  /**
   * Another surface opening over the phone's sheet closed it (lib/layout/
   * amr-sheet): that surface takes focus, nothing is restored.
   */
  | "outside"
  /** The phone's Back, on the full-height sheet. */
  | "back"
  /** A scene picked in the Scenes tab: the panel steps aside so he's in view. */
  | "scene";

export interface PanelFocusOptions {
  /** Whether the panel is open (the store's `open`). */
  open: boolean;
  /** How the latest open came (the store's `openedVia`); null when no opener said. */
  openedVia: PanelOpenVia | null;
  /** The store's `focusRequest`: each change while open brings focus into the panel. */
  focusRequest: number;
  /** The panel's dialog element. */
  rootRef: RefObject<HTMLElement | null>;
  /** The id of the name plate (the dialog's title, tabIndex -1). */
  plateId: string;
  /** Where focus returns without an opener: Amr's own button. */
  fallbackRef: RefObject<HTMLElement | null>;
}

export interface PanelFocus {
  /** Says why the panel is about to close; call it just before the store closes. */
  willClose(reason: PanelCloseReason): void;
}

/** A layout effect in the browser, a plain one on the server (no SSR warning). */
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function onTouchScreen(): boolean {
  return window.matchMedia?.("(pointer: coarse)").matches === true;
}

/** Input types that raise no keyboard when they take focus. */
const KEYLESS_INPUTS = /^(?:button|checkbox|color|file|image|radio|range|reset|submit)$/;

/** A field that raises a phone's keyboard when it takes focus. */
function typesText(el: HTMLElement): boolean {
  if (el.isContentEditable || el.tagName === "TEXTAREA") return true;
  return el.tagName === "INPUT" && !KEYLESS_INPUTS.test((el as HTMLInputElement).type);
}

/** Focus fell to the page: nothing (or <body>) holds it. */
function onPage(el: Element | null): boolean {
  return !el || el === document.body;
}

interface FocusState {
  /** Open and watched: the listeners are on. */
  live: boolean;
  /** What held focus when the panel opened (never inside it, never <body>). */
  opener: HTMLElement | null;
  /** Why the panel is closing, said by closePanel just before. */
  reason: PanelCloseReason | null;
  /** A pointer went down in this task: a focus loss now is the visitor's click. */
  pointerNow: boolean;
  /** Focus is inside the panel, as far as the events said. */
  inside: boolean;
  /** What held it there last. */
  last: Element | null;
}

export function usePanelFocus(options: PanelFocusOptions): PanelFocus {
  const latest = useRef(options);
  latest.current = options;
  const state = useRef<FocusState>({
    live: false,
    opener: null,
    reason: null,
    pointerNow: false,
    inside: false,
    last: null,
  });

  // What the effects call, made once: everything reads refs.
  const api = useMemo(() => {
    const s = state.current;

    const root = () => latest.current.rootRef.current;
    /** Focus on the name plate, if the panel has it. */
    const toPlate = () => {
      const panel = root();
      const el = document.getElementById(latest.current.plateId);
      if (panel && el && panel.contains(el)) el.focus({ preventScroll: true });
    };

    /** Focus is on something inside the panel. */
    const heldInside = () => root()?.contains(document.activeElement) === true;

    /** A keyboard open: focus comes in, unless it is in there already. */
    const enter = () => {
      if (latest.current.openedVia === "keyboard" && !heldInside()) toPlate();
    };

    /** A key press on an opener while the panel is open: bring focus in. */
    const summon = () => {
      const now = document.activeElement;
      if (!s.live || heldInside()) return;
      // Closing comes back to the control that asked.
      if (now instanceof HTMLElement && !onPage(now)) s.opener = now;
      toPlate();
    };

    /** The safety net: focus fell from inside the panel to the page. */
    const rescue = () => {
      if (!s.live || !s.inside || !onPage(document.activeElement)) return;
      if (s.last?.isConnected) {
        s.last.shadowRoot
          ?.querySelector<HTMLElement>('[tabindex="-1"]')
          ?.focus({ preventScroll: true });
        if (!onPage(document.activeElement)) return;
      }
      toPlate();
    };

    /**
     * On close: back to the opener, or Amr's button, unless focus is already
     * somewhere, or what closed it takes focus itself (a page, a surface).
     */
    const restore = (reason: PanelCloseReason | null) => {
      if (reason === "navigate" || reason === "outside" || !onPage(document.activeElement)) return;
      const touch = onTouchScreen();
      for (const el of [s.opener, latest.current.fallbackRef.current]) {
        if (!el || !el.isConnected || (touch && typesText(el))) continue;
        el.focus({ preventScroll: true });
        if (document.activeElement === el) return;
      }
    };

    return {
      enter,
      summon,
      rescue,
      restore,
      willClose(reason: PanelCloseReason) {
        s.reason = reason;
      },
    };
  }, []);

  const { open } = options;
  const wasOpen = useRef(false);
  useIsomorphicLayoutEffect(() => {
    const s = state.current;
    if (!open) {
      // Runs after the panel has left the page, so focus that was inside it
      // has already fallen to <body>.
      if (!wasOpen.current) return;
      wasOpen.current = false;
      const reason = s.reason;
      s.reason = null;
      api.restore(reason);
      return;
    }
    wasOpen.current = true;
    const root = latest.current.rootRef.current;
    if (!root) return;

    const held = document.activeElement;
    s.live = true;
    s.opener = held instanceof HTMLElement && !onPage(held) && !root.contains(held) ? held : null;
    s.reason = null;
    s.pointerNow = false;
    s.inside = false;
    s.last = null;

    let rescueTimer: number | undefined;
    let pointerTimer: number | undefined;
    const rescueSoon = () => {
      // After React's own effects, which may place focus themselves (a caption
      // that focuses its note); rescue() checks again before it moves anything.
      if (rescueTimer === undefined)
        rescueTimer = window.setTimeout(() => {
          rescueTimer = undefined;
          api.rescue();
        }, 0);
    };

    const onPointer = () => {
      // A click moves focus during its own pointerdown or mousedown (a touch's
      // comes after the finger lifts, with its mousedown), so the flag lasts
      // to the end of this task only.
      s.pointerNow = true;
      window.clearTimeout(pointerTimer);
      pointerTimer = window.setTimeout(() => {
        s.pointerNow = false;
      }, 0);
    };
    const onFocusIn = (e: FocusEvent) => {
      s.inside = e.target instanceof Element && root.contains(e.target);
      if (s.inside) s.last = e.target as Element;
    };
    const onFocusOut = (e: FocusEvent) => {
      if (e.relatedTarget) return; // to another element: its focusin says where
      if (s.pointerNow && e.target instanceof Node && e.target.isConnected) {
        // A click on nothing, inside the panel or out: the visitor put focus
        // on the page, and it stays there.
        s.inside = false;
        return;
      }
      // The focused control went (Chrome says so), code blurred it, or the
      // window lost focus (then it is still on its element, and rescue() leaves it).
      rescueSoon();
    };
    const observer =
      typeof MutationObserver === "function"
        ? new MutationObserver(() => {
            if (s.live && s.inside && onPage(document.activeElement)) rescueSoon();
          })
        : null;

    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("mousedown", onPointer, true);
    document.addEventListener("focusin", onFocusIn, true);
    root.addEventListener("focusout", onFocusOut);
    observer?.observe(root, { childList: true, subtree: true });

    api.enter();

    return () => {
      s.live = false;
      s.last = null;
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("mousedown", onPointer, true);
      document.removeEventListener("focusin", onFocusIn, true);
      root.removeEventListener("focusout", onFocusOut);
      observer?.disconnect();
      window.clearTimeout(rescueTimer);
      window.clearTimeout(pointerTimer);
    };
  }, [open, api]);

  // Asked again while open (after the effect above, so the panel is live).
  const { focusRequest } = options;
  const lastRequest = useRef(focusRequest);
  useIsomorphicLayoutEffect(() => {
    if (focusRequest === lastRequest.current) return;
    lastRequest.current = focusRequest;
    api.summon();
  }, [focusRequest, api]);

  return useMemo(() => ({ willClose: api.willClose }), [api]);
}
