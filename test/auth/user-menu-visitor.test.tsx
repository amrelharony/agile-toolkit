import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AuthContextValue } from "@/lib/auth/types";

/**
 * The header account menu on the public site: anyone who isn't the
 * verified owner gets the visitor menu (browser-only work, clear data,
 * owner sign in), and the owner menu no longer links the dead
 * /account/privacy page.
 */

const h = vi.hoisted(() => ({
  auth: { status: "anonymous", user: null, profile: null } as Partial<AuthContextValue>,
}));

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuth: () => h.auth,
  useAuthOptional: () => h.auth,
}));
const toast = vi.hoisted(() => ({
  info: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  message: vi.fn(),
}));
vi.mock("@/lib/utils/toast", () => ({ toast }));
const loadToolStores = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/sync/load-tool-stores", () => ({ loadToolStores }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/retro",
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
}));

import { UserMenu } from "@/components/auth/user-menu";
import { LlmSettingsDialog } from "@/components/ai/llm-settings-dialog";
import { useLlmUiStore } from "@/lib/stores/llm-ui-store";
import { OWNER_SEEN_KEY } from "@/lib/auth/use-is-owner";
import { OWNER_UNVERIFIED } from "@/lib/auth/owner-check";
import { syncEngine } from "@/lib/sync/engine";
import { useOwnerSyncGateStore } from "@/lib/sync/owner-sync-gate";
import { AMR_OFFLINE } from "@/lib/mascot/pictures/offline";

/** Radix opens the menu on keyboard activation of the trigger. */
function openMenu(name: string | RegExp) {
  const trigger = screen.getByRole("button", { name });
  fireEvent.keyDown(trigger, { key: "Enter" });
}

beforeAll(() => {
  // Radix's popper measures its anchor with ResizeObserver (absent in jsdom).
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  toast.warning.mockClear();
  useOwnerSyncGateStore.setState({ decision: "unchecked", promptOpen: false });
  h.auth = { status: "anonymous", user: null, profile: null };
});

describe("UserMenu for visitors", () => {
  it("offers browser-only actions and an owner sign-in that returns here", () => {
    render(<UserMenu />);
    openMenu("Visitor menu");

    // Not "stays in this browser": a live room or an Ask Amr button sends text out.
    expect(screen.getByText(/Your work is saved only in this browser/)).toBeInTheDocument();
    expect(screen.queryByText(/stays in this browser/)).not.toBeInTheDocument();
    expect(screen.getByText("AI settings (bring your own key)")).toBeInTheDocument();
    expect(screen.getByText("Appearance")).toBeInTheDocument();
    expect(screen.getByText("My history")).toBeInTheDocument();
    expect(screen.getByText("My insights")).toBeInTheDocument();
    expect(screen.getByText("Clear data on this browser…")).toBeInTheDocument();
    expect(screen.getByText("Owner sign in").closest("a")).toHaveAttribute(
      "href",
      "/auth/sign-in?next=%2Fretro"
    );
  });

  it("says 'Sign in to sync' once the owner has used this browser", () => {
    localStorage.setItem(OWNER_SEEN_KEY, "1");
    render(<UserMenu />);
    openMenu("Visitor menu");
    expect(screen.getByText("Sign in to sync")).toBeInTheDocument();
    expect(screen.queryByText("Owner sign in")).not.toBeInTheDocument();
  });

  it("is shown when auth is disabled, without a sign-in item", () => {
    h.auth = { status: "disabled", user: null, profile: null };
    render(<UserMenu />);
    openMenu("Visitor menu");
    expect(screen.getByText("Clear data on this browser…")).toBeInTheDocument();
    expect(screen.queryByText("Owner sign in")).not.toBeInTheDocument();
  });

  it("asks for confirmation before clearing data", () => {
    render(<UserMenu />);
    openMenu("Visitor menu");
    fireEvent.click(screen.getByText("Clear data on this browser…"));
    expect(screen.getByRole("dialog", { name: "Clear data on this browser?" })).toBeVisible();
  });
});

/**
 * A menu closes as one of its items opens a dialog, so the item is gone by
 * the time the dialog closes: focus goes to the menu's button, not <body>
 * (audit V3 S05, review note on the shared focus return). An item still on
 * the page keeps first claim.
 */
describe("UserMenu: focus after the dialogs it opens close", () => {
  /** Radix moves focus on close in a setTimeout(0) after the box leaves the page. */
  const settle = () => act(() => new Promise((r) => setTimeout(r, 20)));

  /** Opens the menu from the keyboard and picks `item` with Enter. */
  async function pick(item: RegExp) {
    const trigger = screen.getByRole("button", { name: "Visitor menu" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
    // The menu's popper places it after a tick.
    await settle();
    const row = await screen.findByRole("menuitem", { name: item });
    // A Radix item notes its own focus in state.
    act(() => row.focus());
    fireEvent.keyDown(row, { key: "Enter" });
    return trigger;
  }

  async function closeWithEscape(name: string | RegExp) {
    const dialog = await screen.findByRole("dialog", { name });
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    await settle();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name })).toBeNull());
    await settle();
  }

  it("Clear data goes back to the account menu's button", async () => {
    render(<UserMenu />);
    const trigger = await pick(/Clear data on this browser/);
    await closeWithEscape("Clear data on this browser?");
    expect(document.activeElement).toBe(trigger);
  });

  it("AI settings, whose item keeps the menu open under it, goes back to that item", async () => {
    // The item prevents the menu's close on select, and a modal Radix menu
    // ignores focus moving out to the dialog, so the menu is still open
    // when the dialog closes: its item, not the menu's button, takes focus.
    act(() => useLlmUiStore.setState({ settingsOpen: false }));
    render(
      <>
        <UserMenu />
        <LlmSettingsDialog />
      </>
    );
    await pick(/AI settings/);
    await closeWithEscape(/Bring your own AI key/);
    expect(useLlmUiStore.getState().settingsOpen).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: /AI settings/ }));
  });
});

describe("UserMenu for the owner", () => {
  it("drops the dead privacy link and confirms sign-out with a keep-a-copy option", () => {
    h.auth = {
      status: "authenticated",
      user: { id: "owner-1", email: "owner@example.com" } as AuthContextValue["user"],
      profile: null,
    };
    render(<UserMenu />);
    openMenu(/Account menu for/);
    expect(screen.queryByText(/Privacy/)).not.toBeInTheDocument();
    expect(screen.getByText("Access tokens")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Sign out…"));
    expect(screen.getByRole("dialog", { name: "Sign out" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /Keep a copy on this browser/ })).not.toBeChecked();
  });
});

describe("UserMenu while the owner check is unanswered", () => {
  it("says the session is signed in and offers to sign it out, not visitor copy", () => {
    h.auth = { status: "error", user: null, profile: null, error: OWNER_UNVERIFIED };
    localStorage.setItem(OWNER_SEEN_KEY, "1");
    render(<UserMenu />);
    const trigger = screen.getByRole("button", { name: "Account menu" });
    expect(trigger).toHaveAttribute("title", "Signed in — checking owner access");
    openMenu("Account menu");

    expect(screen.getByText(/Checking owner access/)).toBeInTheDocument();
    expect(screen.queryByText(/Your work is saved only in this browser/)).not.toBeInTheDocument();
    expect(screen.queryByText("Sign in to sync")).not.toBeInTheDocument();
    expect(screen.queryByText("Owner sign in")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Sign out…"));
    expect(screen.getByRole("dialog", { name: "Sign out" })).toBeVisible();
    // Sync is paused in this state, so clearing would lose unsynced work.
    expect(screen.getByText(/owner access hasn't been confirmed yet/)).toBeInTheDocument();
  });
});

describe("SignOutDialog", () => {
  const owner = { id: "owner-1", email: "owner@example.com" } as AuthContextValue["user"];

  function openSignOut() {
    render(<UserMenu />);
    openMenu(/Account menu for/);
    fireEvent.click(screen.getByText("Sign out…"));
  }

  it("keeps the browser's data and says so when the session couldn't be removed", async () => {
    const signOut = vi.fn(async () => ({ revoked: false, signedOutHere: false }));
    h.auth = { status: "authenticated", user: owner, profile: null, signOut };
    localStorage.setItem("agile-toolkit:retro-board", "{}");
    openSignOut();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    });
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent(/still signed in on this browser/);
    // Not cleared: a reload would only restore the live session.
    expect(localStorage.getItem("agile-toolkit:retro-board")).toBe("{}");
    expect(screen.getByRole("button", { name: "Sign out" })).toBeEnabled();
  });

  it("clears the data when signed out here, and tells the next page the server wasn't reached", async () => {
    const signOut = vi.fn(async () => ({ revoked: false, signedOutHere: true }));
    h.auth = { status: "authenticated", user: owner, profile: null, signOut };
    localStorage.setItem("agile-toolkit:retro-board", "{}");
    // jsdom can't reload; it reports navigation as not implemented.
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    openSignOut();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    });
    expect(localStorage.getItem("agile-toolkit:retro-board")).toBeNull();
    expect(sessionStorage.getItem("agile-toolkit:sign-out-unrevoked")).toBe("1");
    consoleError.mockRestore();

    // The next page (as a visitor) shows the notice once.
    h.auth = { status: "anonymous", user: null, profile: null };
    render(<UserMenu />);
    await waitFor(() => expect(toast.warning).toHaveBeenCalledTimes(1));
    expect(toast.warning.mock.calls[0][0]).toMatch(/other devices may still be signed in/);
    expect(sessionStorage.getItem("agile-toolkit:sign-out-unrevoked")).toBeNull();
  });

  describe("sends unsent work first", () => {
    const order: string[] = [];
    const signOut = vi.fn(async () => {
      order.push("signed out");
      // Stay on the page: jsdom can't reload.
      return { revoked: false, signedOutHere: false };
    });
    const confirm = () => fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    beforeEach(() => {
      order.length = 0;
      signOut.mockClear();
      loadToolStores.mockReset().mockImplementation(async () => void order.push("stores loaded"));
      vi.spyOn(syncEngine, "isRunning").mockReturnValue(true);
      vi.spyOn(syncEngine, "firstPullsDone").mockImplementation(
        async () => void order.push("pulled")
      );
      vi.spyOn(syncEngine, "flushAllNow").mockImplementation(async () => void order.push("sent"));
      h.auth = { status: "authenticated", user: owner, profile: null, signOut };
    });
    afterEach(() => vi.restoreAllMocks());

    it("from the tools not opened since signing in too", async () => {
      openSignOut();
      confirm();
      await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
      expect(order).toEqual(["sent", "stores loaded", "pulled", "sent", "signed out"]);
    });

    it("from the stores already syncing, to the end, when the others won't load", async () => {
      let landed = () => {};
      loadToolStores.mockRejectedValue(new Error("no connection"));
      vi.spyOn(syncEngine, "flushAllNow").mockImplementation(
        () => new Promise<void>((resolve) => (landed = resolve))
      );
      openSignOut();
      confirm();
      await act(() => new Promise<void>((r) => setTimeout(r, 20)));
      expect(signOut).not.toHaveBeenCalled();
      landed();
      await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
    });

    it("but loads nothing when sync isn't running", async () => {
      vi.spyOn(syncEngine, "isRunning").mockReturnValue(false);
      openSignOut();
      confirm();
      await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
      expect(order).toEqual(["signed out"]);
    });
  });

  it("shows the pulled plug with no connection, from a picture loaded while there was one", () => {
    vi.useFakeTimers();
    const preload = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    h.auth = { status: "authenticated", user: owner, profile: null };
    try {
      const online = render(<UserMenu />);
      vi.advanceTimersByTime(5000);
      expect(preload.mock.calls).toEqual([[AMR_OFFLINE.src]]);
      online.unmount();

      // Nothing can be fetched by now, so nothing is asked for.
      onLine.mockReturnValue(false);
      const offline = render(<UserMenu />);
      vi.advanceTimersByTime(5000);
      expect(preload).toHaveBeenCalledTimes(1);
      offline.unmount();

      openSignOut();
      const warning = screen.getByText(/^You're offline/);
      expect(warning).toHaveAttribute("role", "status");
      const amr = warning.parentElement!.querySelector("img");
      expect(amr).toHaveAttribute("src", AMR_OFFLINE.src);
      expect(amr).toHaveAttribute("alt", "");
    } finally {
      preload.mockRestore();
      onLine.mockRestore();
      vi.useRealTimers();
    }
  });

  it("warns that sync is paused while a merge-or-discard answer is outstanding", () => {
    h.auth = { status: "authenticated", user: owner, profile: null };
    useOwnerSyncGateStore.setState({ decision: "pending", promptOpen: false });
    openSignOut();
    expect(screen.getByText(/Cloud sync is paused until you choose/)).toBeInTheDocument();
    expect(
      screen.queryByText(/Your work is saved in your cloud workspace/)
    ).not.toBeInTheDocument();
  });
});
