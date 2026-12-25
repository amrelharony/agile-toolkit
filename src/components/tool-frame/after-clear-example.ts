/**
 * Where keyboard focus goes after "Clear example". The notice and its
 * button go with the example, so focus would fall to <body> and a keyboard
 * or screen-reader user would start again from the top of the page.
 *
 * Once React has re-rendered: the empty state's "Load an example" when the
 * page is empty again, else the page's heading (made focusable for this).
 */

/** LoadExampleButton's default label, which the empty states use. */
const LOAD_EXAMPLE = "Load an example";

export function focusAfterClearingExample(): void {
  setTimeout(() => {
    if (typeof document === "undefined") return;
    placeOnEmptiedPage()?.focus();
  }, 0);
}

/**
 * The place itself, for a reset too: its confirm hands focus back to a Reset
 * button that is disabled by then, as there is nothing left to reset.
 */
export function placeOnEmptiedPage(): HTMLElement | null {
  // A tab kept in the page, hidden, may have the same button: it can't take focus.
  const load = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
    (b) => b.textContent?.trim() === LOAD_EXAMPLE && !b.closest("[hidden]")
  );
  if (load) return load;
  const heading = document.querySelector<HTMLElement>("h1");
  if (heading && !heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
  return heading;
}

/**
 * Run `place` once the tool has re-rendered and put focus where it wants it
 * itself, and only if focus has fallen to <body>: the pressed button left the
 * page and nothing took over.
 */
function ifFocusLost(place: () => void): void {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (typeof document === "undefined") return;
      const held = document.activeElement;
      if (!held || held === document.body) place();
    })
  );
}

/** What `selector` finds that isn't in a hidden tab, which can't take focus. */
const shown = (selector: string): HTMLElement[] =>
  Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => !el.closest("[hidden]")
  );

/**
 * For the shared notice, called as "Clear example" is pressed; a tool that
 * places focus itself keeps the say. Focus moves to the example button that
 * came back in the notice's place: a page can hold two examples (a board's,
 * and further down its workflow's). With none, it moves to the page's own
 * button or heading, and the page stays where it is scrolled to.
 */
export function keepFocusAfterClearing(): void {
  const before = shown("[data-load-example]");
  ifFocusLost(() => {
    const back = shown("[data-load-example]").find((el) => !before.includes(el));
    if (back) back.focus();
    else placeOnEmptiedPage()?.focus({ preventScroll: true });
  });
}

/**
 * For the shared "Load an example", called as it is pressed: it goes with the
 * empty state, so focus moves to the notice of the example just loaded (else
 * the page's heading) and the next Tab goes on from there. The page stays
 * where it is scrolled to. Some tools fetch their example's code first, so it
 * waits for the pressed `button` to leave the page.
 */
export function keepFocusAfterLoading(button: HTMLElement): void {
  const before = shown("[data-example-notice]");
  const place = () => {
    const notices = shown("[data-example-notice]");
    const to =
      notices.find((el) => !before.includes(el)) ??
      notices[0] ??
      document.querySelector<HTMLElement>("h1");
    if (!to) return;
    if (!to.hasAttribute("tabindex")) to.setAttribute("tabindex", "-1");
    to.focus({ preventScroll: true });
  };
  const watch = new MutationObserver(() => {
    if (button.isConnected) return;
    watch.disconnect();
    ifFocusLost(place);
  });
  watch.observe(document.body, { childList: true, subtree: true });
}
