/**
 * A cold start for a tool page, shared by the early-typing census tests
 * (test/tools/early-typing-*.test.tsx): the server HTML painted with no
 * React behind it, then hydration, then what production runs right after it.
 *
 * Each test file mocks what a tool page needs around it itself (the app
 * shell's wrapper, toasts, next/navigation, next/dynamic), and the sign-in
 * context with ./early-typing-auth.
 */
import { act, type ComponentType, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot, type Root } from "react-dom/client";
import { cleanup, fireEvent } from "@testing-library/react";
import { expect, vi } from "vitest";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { authDouble } from "./early-typing-auth";

/** A tool as the app shell hosts it. */
export function page(Tool: ComponentType): () => ReactElement {
  return function Page() {
    return (
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <Tool />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
  };
}

type EntryField = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/**
 * Every control a person could type into, pick in or tick. Left out: the
 * visually hidden inputs and selects Radix renders beside its own switch,
 * slider and select buttons for native form posts (aria-hidden, nobody
 * reaches them), and anything inside a `hidden` panel.
 */
export function entryFields(c: HTMLElement): EntryField[] {
  return Array.from(
    c.querySelectorAll<EntryField>('input:not([type="hidden"]), textarea, select')
  ).filter((f) => !f.closest('[aria-hidden="true"], [hidden]') && f.style.display !== "none");
}

/** "textarea Notes", for a failing assertion. */
export function nameOf(f: Element): string {
  const id = f.getAttribute("id");
  const label = id ? f.ownerDocument.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
  const name =
    f.getAttribute("aria-label") ||
    label?.textContent ||
    f.getAttribute("placeholder") ||
    f.getAttribute("name") ||
    f.closest("label")?.textContent ||
    "";
  return `${f.tagName.toLowerCase()} ${name.trim()}`.trim();
}

/**
 * Disabled itself, or by a disabled fieldset around it. jsdom's :disabled
 * follows the fieldset rule whole, the first-legend exception included.
 */
const isDisabled = (f: Element) => f.matches(":disabled");

/** The names of the fields in `c` that take typing now. */
export function enabledFields(c: HTMLElement): string[] {
  return entryFields(c)
    .filter((f) => !isDisabled(f))
    .map(nameOf);
}

const mounted: { root: Root | null; container: HTMLElement }[] = [];

/** The server HTML, painted, with no React behind it yet. */
export function serverPaint(ui: () => ReactElement): HTMLElement {
  const container = document.createElement("div");
  container.innerHTML = renderToString(ui());
  document.body.appendChild(container);
  mounted.push({ root: null, container });
  return container;
}

/** The scripts arrive. Returns the console errors that mention hydration. */
export async function hydrate(container: HTMLElement, ui: () => ReactElement) {
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const entry = mounted.find((m) => m.container === container)!;
  try {
    await act(async () => {
      entry.root = hydrateRoot(container, ui(), { onRecoverableError: () => {} });
    });
  } finally {
    errors.mockRestore();
  }
  return errors.mock.calls
    .map((a) => a.map(String).join(" "))
    .filter((l) => /did not match|hydrat|Expected server HTML/i.test(l));
}

/** The app shell's rehydrate of the saved workspace (it runs twice in production). */
export async function rehydrateWorkspace() {
  await act(async () => {
    useWorkspaceStore.persist.rehydrate();
  });
  await act(async () => {
    await Promise.resolve(useWorkspaceStore.persist.rehydrate());
  });
}

/** What runs right after hydration in production: the shell's rehydrates, then auth settling. */
export async function afterHydration() {
  await rehydrateWorkspace();
  await act(async () => {
    authDouble.settle();
  });
}

export function typeInto(field: HTMLInputElement | HTMLTextAreaElement, text: string) {
  field.focus();
  fireEvent.change(field, { target: { value: text } });
}

/**
 * The census: a tool's form takes no typing in the server HTML, and every
 * field the fieldset held is enabled once the page has hydrated, with no
 * hydration error (the fieldset renders the same on both sides).
 */
export async function expectReadyOnlyAfterHydration(ui: () => ReactElement) {
  const container = serverPaint(ui);
  const fields = entryFields(container);
  expect(fields.length, "the server HTML has a form").toBeGreaterThan(0);
  expect(
    fields.filter((f) => !isDisabled(f)).map(nameOf),
    "fields that take typing before hydration"
  ).toEqual([]);
  // A field disabled on its own (a live room's lock, say) stays so.
  const ownDisabled = new Set(fields.filter((f) => f.hasAttribute("disabled")).map(nameOf));

  const hydrationErrors = await hydrate(container, ui);
  expect(hydrationErrors).toEqual([]);
  const after = entryFields(container).filter((f) => !ownDisabled.has(nameOf(f)));
  expect(after.length).toBeGreaterThan(0);
  expect(after.filter(isDisabled).map(nameOf), "fields still disabled after hydration").toEqual([]);
}

/** A fresh workspace and sign-in for each test; call from beforeEach. */
export function resetWorld() {
  authDouble.reset();
  localStorage.clear();
  useWorkspaceStore.setState(useWorkspaceStore.getInitialState(), true);
  localStorage.clear();
}

/** Unmounts every painted page; call from afterEach. */
export function unmountAll() {
  for (const m of mounted.splice(0)) {
    const root = m.root;
    if (root) act(() => root.unmount());
    m.container.remove();
  }
  cleanup();
  localStorage.clear();
}
