"use client";

import { useEffect } from "react";
import { flushSync } from "react-dom";
import { resetOnLocalDataReplaced } from "@/lib/utils/local-data-resets";

/** Where the cursor is, or what was typed in, until it is left. */
let held: Element | null = null;

// This browser's data was cleared or a backup put in its place, and the page
// reloads: words saved now would write the old data over the new.
resetOnLocalDataReplaced(() => {
  held = null;
});

/**
 * Tells the field being typed in that it was left, which saves it (see
 * useSaveTypingOnLeave). For what has to come after that as a page goes:
 * the sync's last push.
 */
export function leaveField(): void {
  const field = held;
  held = null;
  if (!field?.isConnected) return;
  flushSync(() => {
    field.dispatchEvent(new FocusEvent("focusout", { bubbles: true, composed: true }));
  });
}

/**
 * Saves the field being typed in when its page goes away around it.
 *
 * Many fields save as they are left (`onBlur`: BlurInput, BlurTextarea and
 * the tools' own), never on each key. Press Back or reload with the cursor
 * still in one and it is never left: React calls no onBlur for a field it
 * takes away, and a closing page sends none. The words went, under a header
 * that says "Saved in this browser". A tab of the tool's own (Radix) swaps
 * its panel as it is pressed, before focus moves: the same.
 *
 * So the field is told it was left, while it is still in place, and its own
 * onBlur does the rest: what it refuses stays refused, a cancelled edit
 * stays cancelled, and a record deleted meanwhile took its field with it,
 * so nothing brings it back. It hears what browsers send as their window
 * loses focus: a focusout to nowhere, focus staying where it is, so a step
 * back that only closes a panel doesn't move the cursor. A field told once
 * (by the browser, say, as another of its tabs was opened) isn't told again
 * until something more is typed.
 *
 * flushSync, as a page on usePersisted writes to storage in an effect: it
 * has to have run before the page is gone.
 *
 * Mounted once for the site, by DocumentBody.
 */
export function useSaveTypingOnLeave(): void {
  useEffect(() => {
    const onHold = (e: Event) => {
      held = e.target instanceof Element ? e.target : null;
    };
    const onLeft = () => {
      held = null;
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") leaveField();
    };
    // A press on a tab takes focus from the field anyway: only sooner.
    const onPress = (e: MouseEvent) => {
      if (e.button !== 0 || !(e.target instanceof Element)) return;
      if (!e.target.closest('[role="tab"]')) return;
      const field = held;
      if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
        flushSync(() => field.blur());
      }
    };

    // popstate and pagehide are sent to the window itself, where Chrome runs
    // listeners in the order they were added, capture or not. The router's,
    // which puts the last page back, comes after this one: effects run from
    // the inside out, and it is around this. A store that has already written
    // as the page hides writes at once from then on (paced-storage).
    window.addEventListener("focusin", onHold, true);
    window.addEventListener("input", onHold, true);
    window.addEventListener("focusout", onLeft, true);
    window.addEventListener("mousedown", onPress, true);
    window.addEventListener("popstate", leaveField, true);
    window.addEventListener("pagehide", leaveField, true);
    window.addEventListener("visibilitychange", onVisibility, true);
    return () => {
      window.removeEventListener("focusin", onHold, true);
      window.removeEventListener("input", onHold, true);
      window.removeEventListener("focusout", onLeft, true);
      window.removeEventListener("mousedown", onPress, true);
      window.removeEventListener("popstate", leaveField, true);
      window.removeEventListener("pagehide", leaveField, true);
      window.removeEventListener("visibilitychange", onVisibility, true);
    };
  }, []);
}
