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
 */
export function removeFocusedRow(
  button: HTMLElement,
  remove: () => void,
  fallback: () => HTMLElement | null | undefined
): void {
  const row = button.closest("li, tr");
  const list = row?.parentElement;
  const at = row && list ? Array.from(list.children).indexOf(row) : 0;
  remove();
  // Once React has re-rendered. An emptied list has left the page, rows and all.
  setTimeout(() => {
    const rows = list?.isConnected ? Array.from(list.children) : [];
    const next = rows[Math.min(at, rows.length - 1)];
    (next?.querySelector<HTMLElement>("[data-remove-row]") ?? fallback())?.focus();
  }, 0);
}
