/**
 * Keeps the keys that steer an input method away from the page's own.
 *
 * Japanese, Chinese and Korean are typed as a suggestion under the cursor:
 * the arrows pick it, Return accepts it, Escape drops it. Those presses reach
 * the page too, where Enter adds the item and Escape closes the form, so a
 * name went in half typed. Safari on a Mac makes it harder: it ends the
 * composition first and sends its Return after, `isComposing` false already,
 * and only `keyCode` 229 still tells.
 *
 * One watch on the window for the page's text boxes, mounted by DocumentBody,
 * ahead of every handler of the page. The browser and the input method get the
 * key as before. The Canvas's text editor, no box of a form, looks for itself.
 */

const STEERING = new Set(["Enter", "Escape", "ArrowUp", "ArrowDown"]);

/** What the browsers call every key the input method has taken. */
const TAKEN_BY_INPUT_METHOD = 229;

function onKeyDown(e: KeyboardEvent) {
  if (!STEERING.has(e.key)) return;
  if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) return;
  if (e.isComposing || e.keyCode === TAKEN_BY_INPUT_METHOD) e.stopPropagation();
}

/** Starts the watch; returns how to stop it. */
export function watchComposingKeys(): () => void {
  window.addEventListener("keydown", onKeyDown, true);
  return () => window.removeEventListener("keydown", onKeyDown, true);
}
