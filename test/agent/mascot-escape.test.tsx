import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * Escape and Ctrl/Cmd+J belong to Amr's panel only when they are meant for it
 * (design §1.3 item 10; audit escape-handling, critic2-4,
 * shortcut-and-header-polish). Escape goes in one order, wherever the panel
 * takes it:
 *   0. an input method composing keeps it;
 *   1. a field that used it keeps it (the tool finder's search clears);
 *   2. the panel closes.
 * Every step the panel takes calls preventDefault (fireEvent returns false).
 * Outside the panel it answers only with nothing focused or on Amr; a page
 * field's Escape stays the page's. Ctrl/Cmd+J closes the panel from anywhere
 * inside it, its search field too.
 */

const h = vi.hoisted(() => ({
  auth: null as { status: string; user: { id: string } | null } | null,
}));

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => h.auth,
  useAuth: () => ({ user: h.auth?.user ?? null }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/retro" }));
vi.mock("@/components/agent/mascot/mascot-sprite", () => ({
  default: () => <div data-testid="mascot-sprite" />,
}));

import { MascotAssistant } from "@/components/agent/mascot/mascot-assistant";
import { VISITOR_BODY_LOADING } from "@/components/agent/mascot/lazy-visitor-body";
import { AMR_PANEL_ID } from "@/components/agent/mascot/panel-ids";
import { useAgentStore } from "@/lib/agent/store";

const OWNER = { status: "authenticated", user: { id: "owner-1" } };
const VISITOR = { status: "anonymous", user: null };

const amr = () => screen.getByRole("button", { name: "Ask Amr" });
const plate = () => screen.getByRole("heading", { name: "Amr" });
const dialog = () => screen.queryByRole("dialog", { name: "Amr" });
const search = () => screen.getByLabelText("What do you need to do?");
const isOpen = () => useAgentStore.getState().open;

/** Escape on `el`; true when nothing prevented it (fireEvent's own return). */
const escape = (el: Element | Document, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(el, { key: "Escape", ...init });
/** Ctrl+J (or Cmd+J with `meta`) on `el`; true when nothing prevented it. */
const ctrlJ = (el: Element | Document, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(el, { key: "j", ctrlKey: true, ...init });

/** Opened with a key, so focus is on the plate; the same panel for everyone. */
async function openToolFinder(who: typeof OWNER | typeof VISITOR = VISITOR): Promise<void> {
  h.auth = who;
  render(<MascotAssistant />);
  fireEvent.click(amr(), { detail: 0 });
  await waitFor(() => expect(screen.queryByText(VISITOR_BODY_LOADING)).toBeNull());
  await screen.findByTestId("mascot-visitor-guide");
}

/** A field on the tool page, outside the panel. */
function pageField(): HTMLInputElement {
  const field = document.createElement("input");
  field.setAttribute("aria-label", "Page field");
  document.body.appendChild(field);
  return field;
}

beforeEach(() => {
  h.auth = VISITOR;
  useAgentStore.getState().closeSheet();
});

afterEach(() => {
  cleanup();
  useAgentStore.getState().closeSheet();
  document.body.replaceChildren();
});

describe("Escape, in order", () => {
  it("is left to an input method that is composing", async () => {
    await openToolFinder();
    fireEvent.change(search(), { target: { value: "retro" } });
    expect(escape(search(), { isComposing: true })).toBe(true);
    // Older browsers say "composing" with keyCode 229 instead.
    expect(escape(search(), { keyCode: 229 })).toBe(true);
    expect(search()).toHaveValue("retro");
    expect(isOpen()).toBe(true);
  });

  it.each([
    ["the owner", OWNER],
    ["a visitor", VISITOR],
  ])("clears %s's search first, then closes the panel", async (_who, auth) => {
    await openToolFinder(auth);
    fireEvent.change(search(), { target: { value: "retro" } });

    expect(escape(search())).toBe(false);
    expect(search()).toHaveValue("");
    expect(isOpen()).toBe(true);
    expect(dialog()).toBeInTheDocument();

    expect(escape(search())).toBe(false);
    expect(isOpen()).toBe(false);
    expect(dialog()).toBeNull();
  });

  it("closes the panel last, from the plate", async () => {
    await openToolFinder();
    expect(plate()).toHaveFocus();
    expect(escape(plate())).toBe(false);
    expect(isOpen()).toBe(false);
  });

  it("in the header's More menu closes only the menu, then takes its usual order", async () => {
    // Everyone's panel has the menu: Move Amr is its first group.
    await openToolFinder();
    // Held: while the menu is open the rest of the page is out of the
    // accessibility tree.
    const more = screen.getByRole("button", { name: "More" });
    fireEvent.keyDown(more, { key: "Enter" });
    const item = screen.getByRole("menuitemradio", { name: "Top left" });
    await waitFor(() => expect(item).toHaveFocus());

    // 1. The menu's own: it shuts, prevents the default, and nothing else moves.
    expect(escape(item)).toBe(false);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(isOpen()).toBe(true);
    await waitFor(() => expect(more).toHaveFocus());

    // 2. Then the panel.
    expect(escape(more)).toBe(false);
    expect(isOpen()).toBe(false);
  });
});

describe("Escape outside the panel", () => {
  it("is the panel's with nothing focused, and on Amr himself", async () => {
    await openToolFinder();
    (document.activeElement as HTMLElement).blur();
    expect(document.body).toHaveFocus();
    expect(escape(document.body)).toBe(false);
    expect(isOpen()).toBe(false);

    // From code: a second tap this soon would be play, not an open.
    act(() => useAgentStore.getState().openSheet());
    expect(isOpen()).toBe(true);
    amr().focus();
    expect(escape(amr())).toBe(false);
    expect(isOpen()).toBe(false);
    // Focus stays on Amr, where it was.
    expect(amr()).toHaveFocus();
  });

  it("is the panel's on the header's opener, which names it in aria-controls", async () => {
    await openToolFinder();
    const opener = document.createElement("button");
    opener.textContent = "Ask Amr: find a tool or get help";
    opener.setAttribute("aria-controls", AMR_PANEL_ID);
    document.body.appendChild(opener);
    opener.focus();
    expect(escape(opener)).toBe(false);
    expect(isOpen()).toBe(false);
  });

  it("stays a page field's: the panel stays open", async () => {
    await openToolFinder();
    const field = pageField();
    field.focus();
    expect(escape(field)).toBe(true);
    expect(isOpen()).toBe(true);
  });

  it("is a page's own once the panel is closed", async () => {
    h.auth = VISITOR;
    render(<MascotAssistant />);
    expect(escape(document.body)).toBe(true);
    expect(isOpen()).toBe(false);
  });
});

describe("Ctrl/Cmd+J", () => {
  it("closes the panel from its search field, keeping the browser's own Ctrl+J away", async () => {
    await openToolFinder();
    expect(ctrlJ(search())).toBe(false);
    expect(isOpen()).toBe(false);
    expect(dialog()).toBeNull();
  });

  it("closes it with Cmd+J, whatever is typed in the search", async () => {
    await openToolFinder(OWNER);
    fireEvent.change(search(), { target: { value: "retro" } });
    expect(fireEvent.keyDown(search(), { key: "J", metaKey: true })).toBe(false);
    expect(isOpen()).toBe(false);
  });

  it("is an input method's while it composes", async () => {
    await openToolFinder();
    expect(ctrlJ(search(), { isComposing: true })).toBe(true);
    expect(ctrlJ(search(), { keyCode: 229 })).toBe(true);
    expect(isOpen()).toBe(true);
  });

  it("still leaves a field on the page alone, open or closed", async () => {
    await openToolFinder();
    const field = pageField();
    field.focus();
    expect(ctrlJ(field)).toBe(true);
    expect(isOpen()).toBe(true);

    expect(ctrlJ(search())).toBe(false);
    expect(isOpen()).toBe(false);
    field.focus();
    expect(ctrlJ(field)).toBe(true);
    expect(isOpen()).toBe(false);
  });

  it("toggles once when held down", async () => {
    await openToolFinder();
    expect(ctrlJ(search(), { repeat: true })).toBe(false);
    expect(isOpen()).toBe(true);
  });
});
