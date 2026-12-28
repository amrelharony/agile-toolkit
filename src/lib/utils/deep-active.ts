/**
 * Focus and typing inside a custom element (Amr's online chat, `ask-amr-chat`).
 * What stands in its shadow tree is hidden from the page: there
 * `document.activeElement` and an event's `target` are the element itself, so
 * a text box in it reads as no text box at all. These look inside, as far as
 * an open shadow tree lets them.
 */

/** What has focus, inside a custom element too. */
export function deepActiveElement(): Element | null {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

/** Where an event started, inside a custom element too. Read it while the event is on its way. */
export function eventOrigin(e: Event): EventTarget | null {
  return e.composedPath?.()[0] ?? e.target;
}
