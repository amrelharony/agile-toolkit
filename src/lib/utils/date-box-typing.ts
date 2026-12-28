/**
 * Keeps a date half typed in Firefox.
 *
 * React writes a field's value into its `value` attribute too, each time it
 * changes. A date with one part cleared (the month, to type another) reads as
 * "", and Firefox takes that attribute for a new, empty date: the day and the
 * year went as well, and leaving the box then deleted the saved date without a
 * word, since nothing half typed was left to warn about. React itself holds
 * the attribute back for a number box while the cursor is in it; here the same
 * goes for a date or a time, and for as long as only a part of it is there.
 *
 * One watch on the document, mounted by DocumentBody, serves every tool's boxes.
 */

const IN_PARTS = /^(date|time|datetime-local|month|week)$/;

/** Starts the watch; returns how to stop it. */
export function watchDateBoxes(): () => void {
  const onFocus = (e: FocusEvent) => {
    const box = e.target;
    if (!(box instanceof HTMLInputElement) || !IN_PARTS.test(box.type)) return;
    if (Object.prototype.hasOwnProperty.call(box, "defaultValue")) return;
    Object.defineProperty(box, "defaultValue", {
      configurable: true,
      get: () => box.getAttribute("value") ?? "",
      set: (value: string) => {
        if (document.activeElement === box || box.validity.badInput) return;
        box.setAttribute("value", value);
      },
    });
  };
  document.addEventListener("focusin", onFocus, true);
  return () => document.removeEventListener("focusin", onFocus, true);
}
