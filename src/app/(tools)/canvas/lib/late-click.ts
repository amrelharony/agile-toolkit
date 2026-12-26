/**
 * A finger's late click. From a tap's touchend, just after pointerup, the
 * browser makes a mouse press and a click for whatever is under the finger
 * by then. What the tap opened (a sheet's scrim or its Close button, a
 * menu) would take them as a press of its own: it closed again at once,
 * and a field in it lost focus.
 */

/**
 * No mouse press or click follows the lift of the finger that is down now,
 * or lifting now. Only that one: the next press ends the wait and keeps its
 * own. A mouse has no touchend, so its press and click are left as they
 * are. Returns the undo.
 */
export function noClickAfterLift(): () => void {
  const undo = () => {
    window.removeEventListener("touchend", cancel, true);
    window.removeEventListener("pointerdown", undo, true);
  };
  const cancel = (e: TouchEvent) => {
    undo();
    if (e.cancelable) e.preventDefault();
  };
  window.addEventListener("touchend", cancel, { capture: true, passive: false });
  window.addEventListener("pointerdown", undo, true);
  return undo;
}
