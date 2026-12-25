/**
 * Where keyboard focus goes when a press on a retro card takes the card, or
 * its button, away. Focus would fall to <body>, and someone on the keyboard
 * or a screen reader would start again from the top of the page. A card that
 * goes fades out for a moment with its buttons still on it, so the place is
 * picked by the card, never by "what's still there".
 */

import { focusSoon } from "../sprint-goal/focus";

const cardsWith = (id: string) =>
  Array.from(document.querySelectorAll<HTMLElement>("[data-card-id]")).filter(
    (el) => el.dataset.cardId === id
  );

/** Cards fading out after a delete: still on the page for a moment, never the place to go. */
const leaving = new WeakSet<Element>();

/**
 * Delete a card with its Delete button (`data-card-delete`): focus goes to
 * the next card's Delete in the column, else the one before's, else to the
 * column's Add button. `withGroup`: the cards grouped under it go too.
 */
export function deleteCardFrom(button: HTMLElement, withGroup: boolean, remove: () => void): void {
  const column = button.closest<HTMLElement>("[data-retro-column]");
  const group = button.closest("[data-card-group]");
  if (withGroup && group) leaving.add(group);
  const all = Array.from(column?.querySelectorAll<HTMLElement>("[data-card-delete]") ?? []);
  const at = all.indexOf(button);
  const stays = (el: HTMLElement) => {
    const its = el.closest("[data-card-group]");
    return el !== button && !(its && leaving.has(its));
  };
  const next =
    all.slice(at + 1).find(stays) ??
    all.slice(0, Math.max(at, 0)).reverse().find(stays) ??
    column?.querySelector<HTMLElement>("form button[type=submit]");
  remove();
  focusSoon(() => next);
}

/**
 * After "Group with another card" moved a card under `parentId`, or back to
 * the top (null): focus goes to that select on the card in its new place.
 */
export function focusGroupedCard(id: string, parentId: string | null): void {
  // Later than the closing select, which hands focus to the copy that fades out.
  setTimeout(
    () =>
      focusSoon(() => {
        const cards = cardsWith(id);
        const card = parentId
          ? cards.find((el) =>
              cardsWith(parentId).some((p) => p.parentElement === el.parentElement)
            )
          : cards[cards.length - 1];
        return card?.querySelector<HTMLElement>("[data-group-select]");
      }),
    0
  );
}
