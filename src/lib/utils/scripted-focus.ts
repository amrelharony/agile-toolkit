/**
 * Two things about a focus that a script moves, where the browsers differ.
 *
 * Its ring, after an arrow key or Enter. A row, tab or button wears it only
 * while it matches `:focus-visible`. When a script moves focus for a key
 * press, Chrome counts that as the keyboard's doing. Safari goes by the last
 * mouse click instead, and so does Firefox once the move comes a moment after
 * the press (Radix's tabs): click into a list, press Arrow Down, and nothing
 * showed which row Enter would open. So each scripted focus after a key press
 * says that it is to be seen, until the next press of a mouse, a pen or a
 * finger.
 *
 * Its place on the page. "Edit" in a list sends focus to a form above it.
 * Chrome and Firefox bring a box that was out of sight to the middle; Safari
 * scrolls only until its line of writing is clear of the page's header, with
 * the box's top edge and its name still behind it. So a box out of sight goes
 * to the middle everywhere, once what the press changed (a deleted card, an
 * opened form) is on the page. `preventScroll` leaves the page where it is.
 * Two are left to the browser: a box in a shadow tree (the online chat), whose
 * surroundings can't be told from here, and one that only gets back the focus
 * it had, when React moves the row it is in.
 *
 * One watch on the document, mounted by DocumentBody. A caller that says
 * `focusVisible` itself is left alone, and a browser that doesn't know the
 * option ignores it.
 */

type VisibleFocus = FocusOptions & { focusVisible?: boolean };

/** Keys that only change what another key or a click does. */
const MODIFIER = /^(Alt|AltGraph|CapsLock|Control|Fn|Meta|Shift)$/;

/** The page's header stays on top of what scrolls under it (px). */
const HEADER = 56;

/** Whether some of a box is out of sight, and scrolling the page would bring it back. */
function outOfSight(el: HTMLElement): boolean {
  const { top, bottom, height } = el.getBoundingClientRect();
  // One taller than the screen has no middle to show; the browser finds its line.
  if (height === 0 || height > window.innerHeight - HEADER) return false;
  if (top >= HEADER && bottom <= window.innerHeight) return false;
  // The Canvas holds its page still.
  if (el.closest("[data-board-page]")) return false;
  // In a dialog, the header or the chat, which stay put while the page scrolls.
  for (let at: Element | null = el; at; at = at.parentElement) {
    const { position } = getComputedStyle(at);
    if (position === "fixed" || position === "sticky") return false;
  }
  return true;
}

/** Starts the watch; returns how to stop it. */
export function watchScriptedFocus(): () => void {
  let byKey = false;
  /** What has the focus, or lost it in this very moment: a row being moved. */
  let held: EventTarget | null = null;
  const onFocusIn = (e: FocusEvent) => {
    held = e.target;
  };
  const onFocusOut = (e: FocusEvent) => {
    queueMicrotask(() => {
      if (held === e.target && document.activeElement !== held) held = null;
    });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!MODIFIER.test(e.key)) byKey = true;
  };
  const onPointerDown = () => {
    byKey = false;
  };
  const proto = HTMLElement.prototype;
  const focus = proto.focus;
  const seen = function (this: HTMLElement, options?: VisibleFocus) {
    const how = byKey ? ({ focusVisible: true, ...options } as VisibleFocus) : options;
    // One that has the focus already stays where the person has scrolled it to.
    const place =
      !options?.preventScroll &&
      this !== document.activeElement &&
      this !== held &&
      this.getRootNode() === document &&
      this.matches("input, select, textarea");
    // Safari's own scrolling comes a moment after the focus, over any asked for here.
    focus.call(this, place && outOfSight(this) ? { ...how, preventScroll: true } : how);
    if (!place) return;
    requestAnimationFrame(() => {
      if (this !== document.activeElement || !outOfSight(this)) return;
      // jsdom has no scrollIntoView.
      this.scrollIntoView?.({ block: "center" });
    });
  };
  proto.focus = seen;
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("focusin", onFocusIn, true);
  window.addEventListener("focusout", onFocusOut, true);
  return () => {
    byKey = false;
    if (proto.focus === seen) proto.focus = focus;
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("pointerdown", onPointerDown, true);
    window.removeEventListener("focusin", onFocusIn, true);
    window.removeEventListener("focusout", onFocusOut, true);
  };
}
