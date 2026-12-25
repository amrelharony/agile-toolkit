/**
 * Keeping a keyboard user's place. Opening or closing an editor in place, or
 * deleting a row, takes the pressed control off the page, and focus would
 * otherwise drop to <body>.
 */

/** Focus what `find` returns once React has re-rendered. */
export function focusSoon(find: () => HTMLElement | null | undefined): void {
  requestAnimationFrame(() => find()?.focus());
}

/**
 * Call as the row `row` is deleted: focus goes to the first control of the
 * row after it, else of the one before it, else to what `empty` returns.
 */
export function focusBeside(
  row: Element | null | undefined,
  empty: () => HTMLElement | null | undefined
): void {
  const near = row?.nextElementSibling ?? row?.previousElementSibling;
  focusSoon(() => near?.querySelector<HTMLElement>("button, a[href]") ?? empty());
}
