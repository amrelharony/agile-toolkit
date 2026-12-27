"use client";

import { useEffect, useState, type RefObject } from "react";
import { focusFirstInvalid, hasErrors, requiredErrors, type FormErrors } from "@/lib/utils/form";

/**
 * For an add form that keeps each box in its own state: a save with a
 * required box still empty says what is missing under every such box and
 * goes to the first, and the messages follow the typing. Returning early
 * without a word left people pressing a button that did nothing.
 * `useItemForm` does the same for a form with one draft.
 *
 *   const needs = useRequiredBoxes(formRef, { name }, { name: "Enter a name." });
 *   function add() {
 *     if (!needs.filled()) return;
 *     …
 *   }
 *   <Field label="Name" error={needs.missing.name} …>
 */
export function useRequiredBoxes<K extends string>(
  /** Holds the form's boxes: the first empty one in it gets the focus. */
  root: RefObject<HTMLElement>,
  values: Record<K, unknown>,
  messages: Record<K, string>
) {
  // Saves refused since the last good one; messages show from the first.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (attempt > 0) focusFirstInvalid(root.current);
  }, [attempt, root]);

  const empty = requiredErrors<K>(values, messages);
  const missing: FormErrors<K> = attempt > 0 ? empty : {};
  return {
    /** What to say under each box: nothing before the first refused save. */
    missing,
    /** Call before saving: false when a box is empty, and then the form says which. */
    filled: (): boolean => {
      const ok = !hasErrors(empty);
      setAttempt((n) => (ok ? 0 : n + 1));
      return ok;
    },
    /** Take the messages away, for a form that starts over without a save. */
    reset: () => setAttempt(0),
  };
}
