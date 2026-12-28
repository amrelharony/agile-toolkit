/**
 * Shows where the keyboard is after an arrow key or Enter moved it.
 *
 * A row, tab or button wears its focus ring only while it matches
 * `:focus-visible`. When a script moves focus for a key press, Chrome counts
 * that as the keyboard's doing. Safari goes by the last mouse click instead,
 * and so does Firefox once the move comes a moment after the press (Radix's
 * tabs): click into a list, press Arrow Down, and nothing showed which row
 * Enter would open. So each scripted focus after a key press says that it is
 * to be seen, until the next press of a mouse, a pen or a finger.
 *
 * One watch on the document, mounted by DocumentBody. A caller that says
 * `focusVisible` itself is left alone, and a browser that doesn't know the
 * option ignores it.
 */

type VisibleFocus = FocusOptions & { focusVisible?: boolean };

/** Keys that only change what another key or a click does. */
const MODIFIER = /^(Alt|AltGraph|CapsLock|Control|Fn|Meta|Shift)$/;

/** Starts the watch; returns how to stop it. */
export function watchKeyFocus(): () => void {
  let byKey = false;
  const onKeyDown = (e: KeyboardEvent) => {
    if (!MODIFIER.test(e.key)) byKey = true;
  };
  const onPointerDown = () => {
    byKey = false;
  };
  const proto = HTMLElement.prototype;
  const focus = proto.focus;
  const seen = function (this: HTMLElement, options?: VisibleFocus) {
    focus.call(this, byKey ? ({ focusVisible: true, ...options } as VisibleFocus) : options);
  };
  proto.focus = seen;
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("pointerdown", onPointerDown, true);
  return () => {
    byKey = false;
    if (proto.focus === seen) proto.focus = focus;
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("pointerdown", onPointerDown, true);
  };
}
