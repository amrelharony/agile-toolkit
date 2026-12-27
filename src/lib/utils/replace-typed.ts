import { undoable } from "@/lib/utils/undoable";

/** A form that saves on a button, as "New" and "Open" see it: all it holds, at this moment. */
export interface TypedForm<F> {
  read: () => F;
  /** Whether it holds something typed or moved that isn't saved. */
  unsaved: () => boolean;
  show: (held: F) => void;
}

/**
 * Call before the form shows something else: how an Undo brings back what it
 * holds now, or null when that is all saved. Words typed between the two
 * aren't mixed into them: they give way whole, with an Undo of their own.
 */
export function keepTyped<F>(form: TypedForm<F>): (() => void) | null {
  if (!form.unsaved()) return null;
  const was = form.read();
  return () =>
    replaceTyped(form, was, "Brought back what was in the form", "What came after wasn't saved.");
}

/**
 * Show `next` in a form in place of what it holds ("New test", "Open"). Words
 * nobody saved went without a trace: when there are any, it has an Undo.
 *
 *   replaceTyped(form, emptyForms(), "Started a new test");
 */
export function replaceTyped<F>(
  form: TypedForm<F>,
  next: F,
  label: string,
  description = "What was in the form wasn't saved."
): void {
  const revert = keepTyped(form);
  if (!revert) form.show(next);
  else undoable({ label, description, apply: () => form.show(next), revert });
}
