import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

/**
 * Focus in Amr's panel has one owner, use-panel-focus (design §1.3 item 10;
 * audit panel-focus-order, autofocus-raises-keyboard). A keyboard open waits
 * on the name plate, so focus never sits on <body> while the tool finder
 * loads; a pointer open leaves focus where it is; a touch screen never gets a
 * text field focused for it. Closing brings focus back to the opener (or Amr's button),
 * except after a link. While the panel is open, focus that falls from inside
 * it to the page goes to the plate, unless a click put it there.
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
import { useAgentStore } from "@/lib/agent/store";
import { closeAmrSheet } from "@/lib/layout/amr-sheet";
import { DockedTimer } from "@/components/timer/docked-timer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useDockTimer } from "@/lib/timer/dock-timer";

const OWNER = { status: "authenticated", user: { id: "owner-1" } };
const VISITOR = { status: "anonymous", user: null };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A fine pointer (a mouse), or a touch screen. */
function stubPointer(coarse: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: coarse && query === "(pointer: coarse)",
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
}

const amr = () => screen.getByRole("button", { name: "Ask Amr" });
const plate = () => screen.getByRole("heading", { name: "Amr" });
const search = () => screen.getByLabelText("What do you need to do?");

/** Enter or Space on Amr (a click with detail 0), or a mouse or finger on him. */
function pressAmr(via: "keyboard" | "pointer") {
  fireEvent.click(amr(), { detail: via === "keyboard" ? 0 : 1 });
}

/** The tool finder has replaced the panel's loading placeholder. */
async function guideLoaded() {
  await waitFor(() => expect(screen.queryByText(VISITOR_BODY_LOADING)).toBeNull());
  return screen.getByTestId("mascot-visitor-guide");
}

/** A control on the page, outside the panel, holding focus. */
function pageButton(name: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = name;
  document.body.appendChild(button);
  return button;
}

/** A stand-in for the header's opener: open-only, and a key press clicks with detail 0. */
function headerOpener(): HTMLButtonElement {
  const button = pageButton("Open help");
  button.addEventListener("click", (e) =>
    useAgentStore.getState().openSheet({ via: e.detail === 0 ? "keyboard" : "pointer" })
  );
  return button;
}

function typesText(el: Element | null): boolean {
  return el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement;
}

const originalCloseSheet = useAgentStore.getState().closeSheet;

beforeEach(() => {
  h.auth = VISITOR;
  stubPointer(false);
  useAgentStore.getState().closeSheet();
});

afterEach(() => {
  cleanup();
  useAgentStore.setState({ closeSheet: originalCloseSheet });
  useAgentStore.getState().closeSheet();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("a keyboard open", () => {
  it.each([
    ["the owner", OWNER],
    ["a visitor", VISITOR],
  ])("puts %s on the name plate at once, and leaves them there", async (_who, auth) => {
    h.auth = auth;
    render(<MascotAssistant />);
    const fell = vi.fn();
    const watch = (e: FocusEvent) => {
      if (!e.relatedTarget) fell();
    };
    document.addEventListener("focusout", watch);
    try {
      pressAmr("keyboard");
      // At once, before the tool finder has loaded: the plate, the dialog's title.
      expect(plate()).toHaveFocus();
      expect(plate()).toHaveAttribute("tabindex", "-1");
      await guideLoaded();
      await act(() => sleep(20));
      expect(plate()).toHaveFocus();
      // It never fell to the page, nor sat on the dialog itself.
      expect(fell).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog", { name: "Amr" })).not.toHaveFocus();
      // The search would raise a phone's keyboard: never on open.
      expect(search()).not.toHaveFocus();
    } finally {
      document.removeEventListener("focusout", watch);
    }
  });

  it("from Ctrl/Cmd+J focuses the plate too", async () => {
    const opener = pageButton("Somewhere");
    opener.focus();
    render(<MascotAssistant />);
    fireEvent.keyDown(opener, { key: "j", ctrlKey: true });
    expect(plate()).toHaveFocus();
    await guideLoaded();
    expect(plate()).toHaveFocus();
  });

  it("on a touch screen goes to the plate, never into a text field", async () => {
    stubPointer(true);
    render(<MascotAssistant />);
    pressAmr("keyboard");
    await guideLoaded();
    await act(() => sleep(20));
    expect(search()).not.toHaveFocus();
    expect(plate()).toHaveFocus();
  });
});

describe("a pointer open", () => {
  it("on a touch screen never puts focus in a text field", async () => {
    stubPointer(true);
    render(<MascotAssistant />);
    amr().focus();
    pressAmr("pointer");
    await guideLoaded();
    await act(() => sleep(20));
    expect(typesText(document.activeElement)).toBe(false);
    // Focus stays where the tap left it.
    expect(amr()).toHaveFocus();
  });

  it("of the tool finder leaves focus where it was", async () => {
    render(<MascotAssistant />);
    amr().focus();
    pressAmr("pointer");
    await guideLoaded();
    await act(() => sleep(20));
    expect(amr()).toHaveFocus();
    expect(plate()).not.toHaveFocus();
  });

  it("doesn't take focus back from a page field the visitor moved to while it loaded", async () => {
    const field = document.createElement("input");
    field.setAttribute("aria-label", "Page field");
    document.body.appendChild(field);
    render(<MascotAssistant />);
    amr().focus();
    pressAmr("pointer");
    field.focus();
    await guideLoaded();
    await act(() => sleep(20));
    expect(field).toHaveFocus();
  });
});

/**
 * The header's opener only opens, and says aria-expanded="true" while the
 * panel is open. A key press on it then must still do something: it brings
 * focus into the panel, and closing returns there.
 */
describe("the header's opener pressed while the panel is open", () => {
  it("with a key brings focus to the plate of the tool finder, and closing returns to it", async () => {
    const opener = headerOpener();
    render(<MascotAssistant />);
    pressAmr("pointer");
    await guideLoaded();
    opener.focus();

    fireEvent.click(opener, { detail: 0 });
    expect(useAgentStore.getState().open).toBe(true);
    expect(plate()).toHaveFocus();

    fireEvent.keyDown(plate(), { key: "Escape" });
    expect(useAgentStore.getState().open).toBe(false);
    expect(opener).toHaveFocus();
  });

  it("with a key on a touch screen goes to the plate, never into a text field", async () => {
    stubPointer(true);
    const opener = headerOpener();
    render(<MascotAssistant />);
    pressAmr("pointer");
    await guideLoaded();
    opener.focus();

    fireEvent.click(opener, { detail: 0 });
    expect(typesText(document.activeElement)).toBe(false);
    expect(plate()).toHaveFocus();
  });

  it("with a pointer leaves focus where the press put it", async () => {
    const opener = headerOpener();
    render(<MascotAssistant />);
    pressAmr("pointer");
    await guideLoaded();
    opener.focus();

    fireEvent.click(opener, { detail: 1 });
    await act(() => sleep(20));
    expect(useAgentStore.getState().open).toBe(true);
    expect(opener).toHaveFocus();
  });

  it("with a key leaves focus that is already inside the panel alone", async () => {
    render(<MascotAssistant />);
    pressAmr("pointer");
    await guideLoaded();
    search().focus();

    act(() => useAgentStore.getState().openSheet({ via: "keyboard" }));
    expect(search()).toHaveFocus();
  });
});

describe("closing", () => {
  it("with the Close button brings focus back to the opener", async () => {
    const opener = pageButton("Somewhere");
    opener.focus();
    render(<MascotAssistant />);
    fireEvent.keyDown(opener, { key: "j", ctrlKey: true });
    await guideLoaded();
    expect(plate()).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
    expect(screen.queryByRole("dialog", { name: "Amr" })).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("with Escape brings focus back to the opener", async () => {
    const opener = pageButton("Somewhere");
    opener.focus();
    render(<MascotAssistant />);
    fireEvent.keyDown(opener, { key: "J", metaKey: true });
    await guideLoaded();

    fireEvent.keyDown(plate(), { key: "Escape" });
    expect(useAgentStore.getState().open).toBe(false);
    expect(opener).toHaveFocus();
  });

  it("with Ctrl/Cmd+J from inside the panel brings focus back to the opener", async () => {
    const opener = pageButton("Somewhere");
    opener.focus();
    render(<MascotAssistant />);
    fireEvent.keyDown(opener, { key: "j", ctrlKey: true });
    await guideLoaded();

    fireEvent.keyDown(plate(), { key: "j", ctrlKey: true });
    expect(useAgentStore.getState().open).toBe(false);
    expect(opener).toHaveFocus();
  });

  it("in the phone's sheet, lets the page go before focus comes back to the opener in it", async () => {
    // A phone held upright: the panel is the full-height sheet, and the page's
    // main (where the opener is) is inert behind it.
    window.innerWidth = 375;
    window.innerHeight = 812;
    try {
      const main = document.createElement("main");
      main.id = "main-content";
      document.body.appendChild(main);
      const opener = document.createElement("button");
      opener.type = "button";
      opener.textContent = "Somewhere";
      main.appendChild(opener);
      const inertWhenFocused: boolean[] = [];
      opener.addEventListener("focus", () => {
        inertWhenFocused.push(main.hasAttribute("inert"));
      });
      opener.focus();
      inertWhenFocused.length = 0;
      render(<MascotAssistant />);
      fireEvent.keyDown(opener, { key: "j", ctrlKey: true });
      await guideLoaded();
      expect(screen.getByRole("dialog", { name: "Amr" })).toHaveAttribute(
        "data-amr-layout",
        "sheet"
      );
      expect(main).toHaveAttribute("inert");
      expect(document.documentElement).toHaveAttribute("data-amr-sheet");

      fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
      expect(opener).toHaveFocus();
      // Focus came back once, to a live page: inert was already gone.
      expect(inertWhenFocused).toEqual([false]);
      expect(document.documentElement).not.toHaveAttribute("data-amr-sheet");
    } finally {
      window.innerWidth = 1024;
      window.innerHeight = 768;
    }
  });

  it("in the phone's sheet, makes the docked timer inert too, and lets it go before focus comes back to it", async () => {
    // The docked timer sits outside main (bottom left, under the sheet):
    // behind the sheet it has no Tab or screen-reader stop either.
    window.innerWidth = 375;
    window.innerHeight = 812;
    try {
      const main = document.createElement("main");
      main.id = "main-content";
      document.body.appendChild(main);
      useDockTimer.getState().publish({
        label: "Standup",
        href: "/ceremony-timer",
        totalSeconds: 900,
        endsAt: Date.now() + 120_000,
        pausedRemaining: 120,
      });
      render(
        <TooltipProvider>
          <DockedTimer />
          <MascotAssistant />
        </TooltipProvider>
      );
      const opener = screen.getByRole("button", { name: "Pause the timer" });
      const pill = opener.closest<HTMLElement>("[data-vt-hold='dock-timer']")!;
      const inertWhenFocused: boolean[] = [];
      opener.addEventListener("focus", () => inertWhenFocused.push(pill.hasAttribute("inert")));
      opener.focus();
      inertWhenFocused.length = 0;
      fireEvent.keyDown(opener, { key: "j", ctrlKey: true });
      await guideLoaded();
      expect(screen.getByRole("dialog", { name: "Amr" })).toHaveAttribute(
        "data-amr-layout",
        "sheet"
      );
      expect(main).toHaveAttribute("inert");
      expect(pill).toHaveAttribute("inert");

      fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
      expect(opener).toHaveFocus();
      // Focus came back once, to a live timer: its inert was already gone.
      expect(inertWhenFocused).toEqual([false]);
      expect(pill).not.toHaveAttribute("inert");
      expect(main).not.toHaveAttribute("inert");
    } finally {
      act(() => useDockTimer.getState().stop());
      window.innerWidth = 1024;
      window.innerHeight = 768;
    }
  });

  it("in the phone's sheet, closed by a surface opening over it, leaves focus to that surface", async () => {
    // The sidebar, search or Activity opening over the sheet closes it first
    // (lib/layout/amr-sheet): the page is let go, and nothing is focused for
    // it, since the surface that is opening takes focus itself.
    window.innerWidth = 375;
    window.innerHeight = 812;
    try {
      const main = document.createElement("main");
      main.id = "main-content";
      document.body.appendChild(main);
      const opener = document.createElement("button");
      opener.type = "button";
      opener.textContent = "Somewhere";
      main.appendChild(opener);
      const focused: Element[] = [];
      opener.addEventListener("focus", () => focused.push(opener));
      opener.focus();
      focused.length = 0;
      render(<MascotAssistant />);
      fireEvent.keyDown(opener, { key: "j", ctrlKey: true });
      await guideLoaded();
      expect(plate()).toHaveFocus();
      expect(main).toHaveAttribute("inert");

      act(() => closeAmrSheet());
      expect(useAgentStore.getState().open).toBe(false);
      expect(screen.queryByRole("dialog", { name: "Amr" })).toBeNull();
      expect(main).not.toHaveAttribute("inert");
      expect(document.documentElement).not.toHaveAttribute("data-amr-sheet");
      // Not handed back to the opener, nor to Amr's button.
      expect(focused).toEqual([]);
      expect(amr()).not.toHaveFocus();
    } finally {
      window.innerWidth = 1024;
      window.innerHeight = 768;
    }
  });

  it("outside the phone's sheet, a surface opening leaves the floating panel open", async () => {
    render(<MascotAssistant />);
    pressAmr("pointer");
    await guideLoaded();
    expect(screen.getByRole("dialog", { name: "Amr" })).toHaveAttribute("data-amr-layout", "float");
    expect(document.documentElement).not.toHaveAttribute("data-amr-sheet");

    act(() => closeAmrSheet());
    expect(useAgentStore.getState().open).toBe(true);
  });

  it("falls back to Amr's button when nothing held focus at the open", async () => {
    render(<MascotAssistant />);
    expect(document.body).toHaveFocus();
    fireEvent.keyDown(document.body, { key: "j", ctrlKey: true });
    await guideLoaded();
    expect(plate()).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
    expect(amr()).toHaveFocus();
  });

  it("falls back to Amr's button when the opener has gone", async () => {
    const opener = pageButton("Somewhere");
    opener.focus();
    render(<MascotAssistant />);
    fireEvent.keyDown(opener, { key: "j", ctrlKey: true });
    await guideLoaded();
    opener.remove();

    fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
    expect(amr()).toHaveFocus();
  });

  it("on a touch screen never brings focus back into a text field: Amr's button instead", async () => {
    stubPointer(true);
    const field = document.createElement("input");
    field.setAttribute("aria-label", "Page field");
    document.body.appendChild(field);
    field.focus();
    render(<MascotAssistant />);
    // Opened from code while the field held focus (Ctrl/Cmd+J skips fields).
    act(() => useAgentStore.getState().openSheet({ via: "keyboard" }));
    await guideLoaded();
    expect(plate()).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
    expect(field).not.toHaveFocus();
    expect(amr()).toHaveFocus();
  });

  it("leaves focus where the visitor has since put it", async () => {
    const opener = pageButton("Somewhere");
    const elsewhere = pageButton("Elsewhere");
    opener.focus();
    render(<MascotAssistant />);
    fireEvent.keyDown(opener, { key: "j", ctrlKey: true });
    await guideLoaded();
    elsewhere.focus();

    fireEvent.keyDown(elsewhere, { key: "j", ctrlKey: true });
    expect(useAgentStore.getState().open).toBe(false);
    expect(elsewhere).toHaveFocus();
  });

  it("by following a link brings nothing back", async () => {
    const opener = pageButton("Somewhere");
    opener.focus();
    render(<MascotAssistant />);
    fireEvent.keyDown(opener, { key: "j", ctrlKey: true });
    await guideLoaded();
    fireEvent.change(search(), {
      target: { value: "retro" },
    });
    const link = within(screen.getByRole("list", { name: "Matching tools" })).getAllByRole(
      "link"
    )[0];
    link.focus();
    // jsdom can't follow a link to another page, so the click stops short of it.
    const stay = (e: Event) => e.preventDefault();
    document.addEventListener("click", stay);
    try {
      fireEvent.click(link);
    } finally {
      document.removeEventListener("click", stay);
    }
    expect(useAgentStore.getState().open).toBe(false);
    // The next page takes focus: none goes back to the opener or to Amr.
    expect(opener).not.toHaveFocus();
    expect(amr()).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  it("goes through closeSheet once, however many closes arrive at once", async () => {
    const closeSheet = vi.fn(originalCloseSheet);
    useAgentStore.setState({ closeSheet });
    render(<MascotAssistant />);
    fireEvent.keyDown(document.body, { key: "j", ctrlKey: true });
    await guideLoaded();
    fireEvent.change(search(), {
      target: { value: "retro" },
    });
    const link = within(screen.getByRole("list", { name: "Matching tools" })).getAllByRole(
      "link"
    )[0];

    // jsdom can't follow a link to another page, so the click stops short of it.
    const stay = (e: Event) => e.preventDefault();
    document.addEventListener("click", stay);
    try {
      // The Close button, then a tool link (closePanel("navigate"), with no
      // check of its own), then Escape, before the panel has gone from the page.
      act(() => {
        screen.getByRole("button", { name: "Close panel" }).click();
        link.click();
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
    } finally {
      document.removeEventListener("click", stay);
    }
    expect(closeSheet).toHaveBeenCalledTimes(1);
    expect(useAgentStore.getState().open).toBe(false);
    // The first reason wins: the Close button brings focus back, where a
    // "navigate" that overwrote it would have skipped the restore.
    expect(amr()).toHaveFocus();
  });
});

describe("the safety net", () => {
  it("puts focus that falls from inside the panel to the page on the plate", async () => {
    render(<MascotAssistant />);
    pressAmr("pointer");
    const guide = await guideLoaded();
    // A control inside the panel that takes focus and then removes itself.
    const gone = document.createElement("button");
    gone.textContent = "Gone soon";
    guide.appendChild(gone);
    gone.focus();
    gone.remove();
    expect(document.body).toHaveFocus();
    await waitFor(() => expect(plate()).toHaveFocus());
  });

  it("leaves focus that falls inside a custom element with that element", async () => {
    render(<MascotAssistant />);
    pressAmr("pointer");
    const guide = await guideLoaded();
    // As the online chat does: its Send turns itself off, in its own shadow tree.
    const chat = document.createElement("div");
    const root = chat.attachShadow({ mode: "open" });
    root.innerHTML = `<section tabindex="-1"><button>Send</button></section>`;
    guide.appendChild(chat);
    const send = root.querySelector("button")!;
    send.focus();
    expect(chat).toHaveFocus();
    send.blur();
    await waitFor(() => expect(root.activeElement).toBe(root.querySelector("section")));
    expect(plate()).not.toHaveFocus();
    // It goes, and focus with it: the plate, as for any other control.
    chat.remove();
    await waitFor(() => expect(plate()).toHaveFocus());
  });

  it("leaves focus on the page after a click on nothing", async () => {
    render(<MascotAssistant />);
    pressAmr("pointer");
    await guideLoaded();
    search().focus();
    // A press on the panel's plain text: the browser takes focus off the
    // field (jsdom doesn't, so the blur stands in for it).
    fireEvent.pointerDown(screen.getByRole("dialog", { name: "Amr" }));
    fireEvent.mouseDown(screen.getByRole("dialog", { name: "Amr" }));
    search().blur();
    await act(() => sleep(20));
    expect(document.body).toHaveFocus();
    expect(plate()).not.toHaveFocus();
  });

  it("forgets a click away once the visitor is back in the panel", async () => {
    render(<MascotAssistant />);
    pressAmr("pointer");
    const guide = await guideLoaded();
    // A click on the page's plain text, away from the panel.
    fireEvent.pointerDown(document.body);
    fireEvent.mouseDown(document.body);
    await act(() => sleep(0));
    // Then Tab back in, to a control that goes as it is pressed.
    const gone = document.createElement("button");
    gone.textContent = "Gone soon";
    guide.appendChild(gone);
    gone.focus();
    gone.remove();
    expect(document.body).toHaveFocus();
    await waitFor(() => expect(plate()).toHaveFocus());
  });
});

describe("Amr's scenes", () => {
  const scenes = () => screen.getByRole("button", { name: "Amr's scenes" });

  it("keep focus on their button when it brings the tool finder back", async () => {
    render(<MascotAssistant />);
    pressAmr("pointer");
    await guideLoaded();

    scenes().focus();
    fireEvent.click(scenes());
    await screen.findByTestId("mascot-scenes");
    fireEvent.click(scenes());
    expect(screen.queryByTestId("mascot-scenes")).toBeNull();
    await act(() => sleep(20));
    // The tool finder is back, and focus someone placed stays put.
    expect(screen.getByTestId("mascot-visitor-guide")).toBeInTheDocument();
    expect(scenes()).toHaveFocus();
  });
});
