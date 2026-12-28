/**
 * Small helpers for the tools' draft-then-save forms.
 *
 * The UX contract (plan: tool UX contract, items 1–2) is that nothing is
 * saved until it is valid, a blank input is an error rather than a silent
 * default, and after a failed save the first invalid field gets focus.
 * `useItemForm` (components/shared/item-form) sequences that; these are the
 * pure pieces it and hand-rolled forms share.
 */

import { typedNumber } from "./typed-number";

/** Field → message, for the fields that failed. */
export type FormErrors<K extends string = string> = Partial<Record<K, string>>;

/** A checked draft: the clean values, or why it can't be saved. */
export type Validation<V, K extends string = string> =
  | { ok: true; values: V }
  | { ok: false; errors: FormErrors<K> };

/** True for undefined, null, NaN and strings that are only whitespace. */
export function isBlank(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === "string") return value.trim() === "";
  if (typeof value === "number") return Number.isNaN(value);
  return false;
}

/**
 * The message for every blank field in `values` that has one in `messages`.
 *
 *   requiredErrors({ title, owner }, { title: "Enter a title." })
 *   // → { title: "Enter a title." } when the title is blank
 */
export function requiredErrors<K extends string>(
  values: Partial<Record<K, unknown>>,
  messages: Partial<Record<K, string>>
): FormErrors<K> {
  const errors: FormErrors<K> = {};
  for (const key of Object.keys(messages) as K[]) {
    if (isBlank(values[key])) errors[key] = messages[key];
  }
  return errors;
}

/**
 * A number typed into a text or number input: undefined when blank, NaN when
 * it isn't a number. Never 0 for an empty field — that was the silent default
 * behind "clearing a field writes 0". Commas and Arabic digits are read as
 * everywhere on the site (./typed-number): "2,5" is 2.5 and "1,200" is 1200.
 */
export function parseNumber(raw: string | number | null | undefined): number | undefined {
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw === "number") return raw;
  if (raw.trim() === "") return undefined;
  return typedNumber(raw);
}

export function hasErrors(errors: FormErrors): boolean {
  return Object.values(errors).some(Boolean);
}

/** Room for the page's header (56 px) and for the message beside a box. */
const EDGE_ROOM = 96;

/**
 * Focus `el`, and bring it to the middle when it is close to the screen's
 * edge: focus alone leaves a box that is half off the screen, or under the
 * page's header, where it is, so on a phone the box and its message stayed
 * unseen.
 */
export function focusInView(el: HTMLElement): void {
  const { top, bottom } = el.getBoundingClientRect();
  const toMiddle = top < EDGE_ROOM || bottom > window.innerHeight - EDGE_ROOM;
  // Safari scrolls for the focus a moment later, over any scrolling asked for here.
  el.focus({ preventScroll: toMiddle });
  // jsdom has no scrollIntoView.
  if (toMiddle) el.scrollIntoView?.({ block: "center" });
}

/**
 * Move focus to the first invalid control under `root`: an input marked
 * aria-invalid, or the checked/first option of a scale with an error.
 */
export function focusFirstInvalid(root: HTMLElement | null): void {
  const el = root?.querySelector<HTMLElement>(
    '[aria-invalid="true"], [data-scale-invalid="true"] [role="radio"][tabindex="0"]'
  );
  if (el) focusInView(el);
}

/**
 * The number and date boxes under `root` holding text the browser can't read
 * ("1e", a date with a part missing). Such a box gives "" as its value, the
 * same as an empty one, so a form where the field is optional took it for
 * cleared and dropped what was saved without a word.
 */
export function unreadableInputs(root: ParentNode | null | undefined): HTMLInputElement[] {
  return Array.from(root?.querySelectorAll("input") ?? []).filter(
    (el) => el.validity?.badInput === true
  );
}

/** What to do about a box `unreadableInputs` found. */
export function unreadableMessage(el: Pick<HTMLInputElement, "type">): string {
  if (el.type === "number") return "Enter a number, or clear it.";
  return el.type === "time" ? "Finish the time, or clear it." : "Finish the date, or clear it.";
}
