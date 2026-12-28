import { pressedByKeyboard } from "./focus-soon";

/**
 * Removing a row from a list with the button on it: the button goes with the
 * row, and focus would fall to <body>. Focus goes to the same button on the
 * row that took its place, else on the row before it, else to `fallback`
 * (the box that adds the next one, say) once the list is empty.
 *
 *   <button data-remove-row onClick={(e) => removeFocusedRow(e.currentTarget, onRemove, () => box.current)}>
 *
 * The rows are the <li>s of one list or the <tr>s of a table's body, each with the control to go to marked
 * `data-remove-row`: that button, or the row's own line where it is folded away.
 *
 * `fallback` can be a screen away. The page goes there for a keyboard only:
 * after a tap or a click it stays by what was pressed. Unless it's a text box:
 * nobody should type in one that can't be seen.
 */
export function removeFocusedRow(
  button: HTMLElement,
  remove: () => void,
  fallback: () => HTMLElement | null | undefined
): void {
  const byKeyboard = pressedByKeyboard();
  const row = button.closest("li, tr");
  const list = row?.parentElement;
  const at = row && list ? Array.from(list.children).indexOf(row) : 0;
  remove();
  // Once React has re-rendered. An emptied list has left the page, rows and all.
  setTimeout(() => {
    const rows = list?.isConnected ? Array.from(list.children) : [];
    const next = rows[Math.min(at, rows.length - 1)];
    const beside = next?.querySelector<HTMLElement>("[data-remove-row]");
    if (beside) return beside.focus();
    const far = fallback();
    far?.focus({ preventScroll: !byKeyboard && !far.matches("input, select, textarea") });
  }, 0);
}
