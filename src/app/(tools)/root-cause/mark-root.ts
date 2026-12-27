import { focusSoon } from "../sprint-goal/focus";

/**
 * "Mark as root cause" goes once its words are the root cause, and focus
 * would fall to <body>: it moves to the "Root cause" mark that takes the
 * button's place in the same row (`data-root-mark`).
 */
export function markRootFrom(button: HTMLElement, mark: () => void): void {
  const row = button.closest("li, p");
  mark();
  focusSoon(() => row?.querySelector<HTMLElement>("[data-root-mark]"));
}
