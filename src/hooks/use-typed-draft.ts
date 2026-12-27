"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";

// useLayoutEffect warns when React renders on the server (the prerender).
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const words = (text: string) => text.trim().replace(/\s+/g, " ");

/** True when `typed` is what is stored but for its tidying: spaces, or "05" kept as 5. */
function reads(typed: string, stored: string): boolean {
  const [a, b] = [words(typed), words(stored)];
  return a === b || (a !== "" && b !== "" && Number(a) === Number(b));
}

/**
 * True while the cursor is still in `box`. A window that isn't the one in use
 * has left its box already, and leaving saved it.
 */
function typingIn(box: Element | null): boolean {
  return (
    (box instanceof HTMLInputElement || box instanceof HTMLTextAreaElement) &&
    box === document.activeElement &&
    document.hasFocus()
  );
}

/**
 * What a box holds while it is typed in, for a box that saves as it is left
 * (`onBlur`). It follows the stored value, so an Undo, an agent or another
 * device shows here. Words being typed when that happens stay, and are saved
 * as the box is left.
 *
 * Only for a box that stays with one record. Give it a `key` where another
 * record can take its place, or the words would be saved into that one.
 */
export function useTypedDraft(stored: string): [string, Dispatch<SetStateAction<string>>] {
  const [draft, setText] = useState(stored);
  const shown = useRef(stored);
  // The box the draft was typed in: another one may show the same words.
  const box = useRef<Element | null>(null);
  const setDraft = useCallback((text: SetStateAction<string>) => {
    box.current = document.activeElement;
    setText(text);
  }, []);
  // Before the page is painted: a box left at that moment would save its old
  // words over the change.
  useIsomorphicLayoutEffect(() => {
    const typed = draft !== shown.current && !reads(draft, stored);
    shown.current = stored;
    if (!typed || !typingIn(box.current)) setText(stored);
    // Only when what is stored changes: `draft` is what was typed by then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stored]);
  return [draft, setDraft];
}
