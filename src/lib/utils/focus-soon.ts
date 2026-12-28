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
 * Whether the button being pressed was reached by keyboard. After a tap,
 * focus in a text box would open the phone's keyboard over the page.
 */
export const pressedByKeyboard = (): boolean =>
  document.activeElement?.matches(":focus-visible") ?? false;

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

/**
 * Call as `button` is pressed, when that may grey it out or take it away for
 * good ("Save round" becomes "Round saved"): focus then goes to the button
 * beside it, else to what `alone` returns. One that stays, as nothing was
 * saved, keeps its focus.
 */
export function focusPastDisabled(
  button: HTMLButtonElement,
  alone?: () => HTMLElement | null | undefined
): void {
  const beside = button.parentElement;
  focusSoon(() =>
    button.disabled || !button.isConnected
      ? (beside?.querySelector<HTMLElement>("button:enabled") ?? alone?.())
      : null
  );
}
