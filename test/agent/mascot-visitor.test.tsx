import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

/**
 * What Amr's panel shows: the tool finder, the same for a visitor, the owner
 * and a sign-in still loading. No chat, and no request to any server.
 */

const h = vi.hoisted(() => ({
  auth: null as { status: string; user: { id: string } | null; error?: string } | null,
  pathname: "/",
}));

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => h.auth,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => h.pathname,
}));
vi.mock("@/components/agent/mascot/mascot-sprite", () => ({
  default: () => <div data-testid="mascot-sprite" />,
}));

import { MascotAssistant } from "@/components/agent/mascot/mascot-assistant";
import { VISITOR_BODY_LOADING } from "@/components/agent/mascot/lazy-visitor-body";
import { useAgentStore } from "@/lib/agent/store";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { OWNER_UNVERIFIED } from "@/lib/auth/owner-check";
import { useLlmUiStore } from "@/lib/stores/llm-ui-store";

const OWNER = { status: "authenticated", user: { id: "u1" } };

function stubPhoneWidth(isPhone: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: isPhone && query === "(max-width: 767px)",
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }));
}

/**
 * Amr, with his panel open when the store says so. The tool finder is a chunk
 * of its own (lazy-visitor-body), so this waits until it has replaced the
 * panel's loading placeholder.
 */
async function renderAmr() {
  const view = render(<MascotAssistant />);
  await waitFor(() => expect(screen.queryByText(VISITOR_BODY_LOADING)).toBeNull());
  return view;
}

describe("MascotAssistant: the tool finder", () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    h.auth = null;
    h.pathname = "/";
    fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    stubPhoneWidth(false);
    useAgentStore.setState({ open: true });
    useLlmUiStore.setState({ settingsOpen: false });
  });

  afterEach(() => {
    useAgentStore.setState({ open: false });
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  describe.each([
    ["a visitor", { status: "anonymous", user: null }],
    ["the owner", OWNER],
    ["a page with no auth at all", null],
    ["a sign-in still loading", { status: "loading", user: null }],
    [
      "an owner whose check is unanswered",
      { status: "error", user: null, error: OWNER_UNVERIFIED },
    ],
  ])("for %s", (_who, auth) => {
    // The flag is for the tools' own Ask Amr buttons: the panel is the same with it.
    it.each(["", "1"])(
      "opens on the tool finder and offers no chat, with the flag %j",
      async (flag) => {
        vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", flag);
        h.auth = auth;
        h.pathname = "/retro";
        await renderAmr();

        const panel = within(screen.getByRole("dialog", { name: "Amr" }));
        expect(panel.getByTestId("mascot-visitor-guide")).toBeInTheDocument();
        // A search that finds nothing offers nobody to ask.
        fireEvent.change(panel.getByLabelText("What do you need to do?"), {
          target: { value: "zzqx" },
        });
        expect(panel.getByText(/^No tools match/)).toBeInTheDocument();
        expect(panel.queryByRole("button", { name: /chat|ask amr|history/i })).toBeNull();
        expect(panel.queryByRole("textbox")).toBeNull();
        expect(panel.queryByRole("log")).toBeNull();
        expect(
          panel.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)
        ).toEqual(["Amr's scenes", "More", "Enlarge panel", "Close panel", "AI settings"]);
        expect(fetchSpy).not.toHaveBeenCalled();
      }
    );
  });

  it("keeps the panel and its search as auth settles", async () => {
    h.auth = { status: "loading", user: null };
    const { rerender } = await renderAmr();
    const search = screen.getByLabelText("What do you need to do?");
    fireEvent.change(search, { target: { value: "retro" } });
    h.auth = OWNER;
    rerender(<MascotAssistant />);
    expect(screen.getByLabelText("What do you need to do?")).toBe(search);
    expect(search).toHaveValue("retro");
  });

  it("links visitors to AI settings, and leaves signing in to the account menu", async () => {
    h.auth = null; // no AuthProvider at all reads as a visitor too
    h.pathname = "/kudos";
    await renderAmr();

    // A sign-in a visitor can't use has no place in Amr's help panel; the
    // owner signs in from the header's account menu.
    const guide = screen.getByTestId("mascot-visitor-guide");
    expect(within(guide).queryByRole("link", { name: /sign in/i })).toBeNull();
    expect(within(guide).queryByText(/Owner sign in/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "AI settings" }));
    expect(useLlmUiStore.getState().settingsOpen).toBe(true);
    expect(useAgentStore.getState().open).toBe(false);
  });

  it("lets a visitor find a tool from the panel", async () => {
    h.auth = { status: "anonymous", user: null };
    await renderAmr();

    fireEvent.change(screen.getByLabelText("What do you need to do?"), {
      target: { value: "retrospective" },
    });
    const results = screen.getByRole("list", { name: "Matching tools" });
    expect(within(results).getAllByRole("link")[0]).toHaveAttribute("href", "/retro");
  });

  it("shows a visitor how to run the tool they're on", async () => {
    h.auth = { status: "anonymous", user: null };
    h.pathname = "/wsjf";
    await renderAmr();

    const tool = screen.getByRole("region", { name: "This tool" });
    const howTo = await within(tool).findByText(/^How to run it \(\d+ steps\)$/);
    // The steps wait in a closed disclosure: the page's own guide has them too.
    expect(howTo.tagName).toBe("SUMMARY");
    expect(howTo.closest("details")).not.toHaveAttribute("open");
    expect(within(tool).getByText(/WSJF = cost of delay ÷ job size/)).toBeInTheDocument();
  });

  it("puts the tool search before the current tool's guide", async () => {
    h.auth = { status: "anonymous", user: null };
    h.pathname = "/wsjf";
    await renderAmr();

    const search = screen.getByLabelText("What do you need to do?");
    const tool = screen.getByRole("region", { name: "This tool" });
    const howTo = await within(tool).findByText(/^How to run it/);
    const popular = screen.getByRole("list", { name: "Popular tasks" });
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    // Search first (a phone shows ~360 px of the panel), then the tool's
    // card, then the common jobs.
    expect(follows(search, howTo)).toBe(true);
    expect(follows(tool, popular)).toBe(true);

    // Results show right under the field, above the tool's card.
    fireEvent.change(search, { target: { value: "retrospective" } });
    const results = screen.getByRole("list", { name: "Matching tools" });
    expect(follows(search, results)).toBe(true);
    expect(follows(results, tool)).toBe(true);
    expect(screen.queryByRole("list", { name: "Popular tasks" })).toBeNull();
  });

  it("gives the quiet AI settings footer a 44 px target on touch", async () => {
    h.auth = { status: "anonymous", user: null };
    await renderAmr();

    const settings = screen.getByRole("button", { name: "AI settings" });
    expect(settings).toHaveClass("pointer-coarse:min-h-11");
    // A ghost button: the own-key settings are no longer the loudest control.
    expect(settings).toHaveAttribute("data-variant", "ghost");
  });

  it("hides the Ctrl J hint on touch screens", async () => {
    h.auth = { status: "anonymous", user: null };
    await renderAmr();
    const header = screen
      .getByRole("dialog", { name: "Amr" })
      .querySelector<HTMLElement>("[data-panel-header]")!;
    // Move Amr keeps the More menu up for everyone, so the hint is its last
    // line, not a tail on the subtitle.
    expect(within(header).queryByText(/Ctrl J/)).toBeNull();
    expect(screen.getByText("Find the right tool")).not.toHaveClass("pointer-coarse:hidden");

    fireEvent.keyDown(within(header).getByRole("button", { name: "More" }), { key: "Enter" });
    // jsdom is no Mac, so Ctrl; a Mac shows ⌘J (panel-header's shortcutLabel).
    const hint = within(screen.getByRole("menu")).getByText(/opens and closes Amr$/);
    expect(hint.textContent).toBe("Ctrl J opens and closes Amr");
    expect(hint).toHaveClass("pointer-coarse:hidden");
  });

  it("keeps the tilt switch, labelled, in the header's More menu on a phone that can send its tilt", async () => {
    h.auth = { status: "anonymous", user: null };
    // Android still needs the visitor's permission before starting.
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(pointer: coarse)",
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));
    const w = window as unknown as Record<string, unknown>;
    w.DeviceOrientationEvent = class {};
    useMascotStore.setState({ feelPhone: null });
    try {
      await renderAmr();
      const header = screen
        .getByRole("dialog", { name: "Amr" })
        .querySelector<HTMLElement>("[data-panel-header]")!;
      // No bare phone icon among the panel's controls any more.
      expect(within(header).queryByRole("button", { name: /feel your phone/i })).toBeNull();
      // The shortcut moved into the menu with it (where a touch screen hides it).
      expect(within(header).queryByText(/Ctrl J/)).toBeNull();

      fireEvent.keyDown(within(header).getByRole("button", { name: "More" }), { key: "Enter" });
      const menu = screen.getByRole("menu");
      const tilt = within(menu).getByRole("menuitemcheckbox", {
        name: "Let Amr feel your phone's tilt",
      });
      expect(tilt).toHaveAttribute("aria-checked", "false");
      fireEvent.click(tilt);
      await waitFor(() => expect(tilt).toHaveAttribute("aria-checked", "true"));
      // Move Amr comes first, ruled off from the switch.
      const move = within(menu).getByRole("group", { name: "Move Amr" });
      expect(Boolean(move.compareDocumentPosition(tilt) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(
        true
      );
      // In the page, but no Ctrl/⌘ key on this touch screen: hidden, like the subtitle's hint.
      const shortcut = within(menu).getByText(/opens and closes Amr$/);
      expect(shortcut.textContent).toBe("Ctrl J opens and closes Amr");
      expect(shortcut).toHaveClass("pointer-coarse:hidden");
      const rules = within(menu).getAllByRole("separator");
      expect(rules).toHaveLength(2);
      expect(rules[0]).not.toHaveClass("pointer-coarse:hidden");
      expect(rules[1]).toHaveClass("pointer-coarse:hidden");

      fireEvent.click(tilt);
      await waitFor(() => expect(useMascotStore.getState().feelPhone).toBe(false));
      expect(tilt).toHaveAttribute("aria-checked", "false");
      expect(useAgentStore.getState().open).toBe(true);
    } finally {
      delete w.DeviceOrientationEvent;
      useMascotStore.setState({ feelPhone: null });
    }
  });

  it("is named by Amr's plate, and gives every header button a 44 px target on touch", async () => {
    await renderAmr();
    const panel = screen.getByRole("dialog", { name: "Amr" });
    const header = panel.querySelector<HTMLElement>("[data-panel-header]")!;
    expect(within(header).getByRole("heading", { level: 2, name: "Amr" })).toHaveAttribute(
      "id",
      panel.getAttribute("aria-labelledby")
    );
    for (const name of ["Amr's scenes", "More", "Close panel"]) {
      expect(within(header).getByRole("button", { name })).toHaveClass(
        "pointer-coarse:min-h-[44px]",
        "pointer-coarse:min-w-[44px]",
        "inline-flex",
        "items-center",
        "justify-center"
      );
    }
  });
});

describe("MascotAssistant: Escape", () => {
  beforeEach(() => {
    h.auth = { status: "anonymous", user: null };
    h.pathname = "/";
    vi.stubGlobal("fetch", vi.fn());
    stubPhoneWidth(false);
    useAgentStore.setState({ open: true });
  });

  afterEach(() => {
    useAgentStore.setState({ open: false });
    vi.unstubAllGlobals();
  });

  const search = () => screen.getByLabelText("What do you need to do?");

  it("closes the panel", async () => {
    await renderAmr();
    fireEvent.keyDown(search(), { key: "Escape" });
    expect(useAgentStore.getState().open).toBe(false);
    expect(screen.queryByRole("dialog", { name: "Amr" })).toBeNull();
  });

  it("leaves the panel open when a field inside it already used the Escape", async () => {
    await renderAmr();
    const field = search();
    // The field's own Escape (the guide's search clearing itself) runs first.
    const own = (e: KeyboardEvent) => {
      if (e.key === "Escape") e.preventDefault();
    };
    field.addEventListener("keydown", own);

    fireEvent.keyDown(field, { key: "Escape" });
    expect(useAgentStore.getState().open).toBe(true);

    // Once the field lets it through, the next Escape closes.
    field.removeEventListener("keydown", own);
    fireEvent.keyDown(field, { key: "Escape" });
    expect(useAgentStore.getState().open).toBe(false);
  });

  it("clears the tool finder's search on the first Escape, and closes on the next", async () => {
    await renderAmr();
    fireEvent.change(search(), { target: { value: "retro" } });

    fireEvent.keyDown(search(), { key: "Escape" });
    expect(search()).toHaveValue("");
    expect(useAgentStore.getState().open).toBe(true);
    expect(screen.getByRole("dialog", { name: "Amr" })).toBeInTheDocument();

    fireEvent.keyDown(search(), { key: "Escape" });
    expect(useAgentStore.getState().open).toBe(false);
  });

  it("ignores an Escape that ends an input method's composition", async () => {
    await renderAmr();
    fireEvent.keyDown(search(), { key: "Escape", isComposing: true });
    expect(useAgentStore.getState().open).toBe(true);
    // Older browsers say "composing" with keyCode 229 instead.
    fireEvent.keyDown(search(), { key: "Escape", keyCode: 229 });
    expect(useAgentStore.getState().open).toBe(true);
    expect(screen.getByRole("dialog", { name: "Amr" })).toBeInTheDocument();
  });
});

describe("MascotAssistant: comic reader", () => {
  beforeEach(() => {
    h.auth = null;
    useAgentStore.setState({ open: false });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ["another page on a phone", "/kudos", true],
    ["another page on a wide screen", "/kudos", false],
    // A character stays visible for everyone, the comics included: only the
    // comics' full-screen panel covers it.
    ["the comics on a phone", "/comics", true],
    ["the comics on a wide screen", "/comics", false],
  ])("keeps the mascot on %s", async (_label, pathname, isPhone) => {
    stubPhoneWidth(isPhone);
    h.pathname = pathname;
    await renderAmr();
    expect(screen.getByRole("button", { name: "Ask Amr" })).toBeInTheDocument();
    // The figure waits for the first interaction (or a few seconds after
    // load), so it never competes with the page becoming usable.
    expect(screen.queryByTestId("mascot-sprite")).toBeNull();
    fireEvent.pointerDown(window);
    await waitFor(() => expect(screen.getByTestId("mascot-sprite")).toBeInTheDocument());
  });
});
