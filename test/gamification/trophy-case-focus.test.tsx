import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * Where focus goes when the trophy case closes (audit V3 S05, review note on
 * the shared focus return). Nothing that opens the case outlives it: the
 * account menu's "Trophies & challenges" item closes with its menu, and the
 * Activity panel's Trophies button closes with the panel. So focus fell to
 * <body> on every path, and on phones the sheet skipped the shared focus
 * return as well. Now a menu item hands focus to its menu's trigger, and a
 * button in the Activity panel to the header's XP bar, or to the account menu
 * where there is no XP bar (phones, or the bar turned off). The real XP bar,
 * account menu, Activity panel and trophy case run here on their stores.
 */

const h = vi.hoisted(() => ({ phone: false }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/auth/auth-provider", () => {
  const auth = { status: "anonymous", user: null, profile: null };
  return { useAuth: () => auth, useAuthOptional: () => auth };
});
vi.mock("@/lib/gamification/supabase-sync", () => ({
  scheduleProfileSync: vi.fn(),
  cancelProfileSync: vi.fn(),
  fetchLeaderboard: vi.fn(async () => []),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), {
    info: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    message: vi.fn(),
  }),
}));

import { TrophyCase } from "@/components/gamification/trophy-case";
import { ActivityPanel } from "@/components/notify/activity-panel";
import { UserMenu } from "@/components/auth/user-menu";
import { XpBar } from "@/components/gamification/xp-bar";
import { useActivityUiStore } from "@/lib/stores/activity-ui-store";
import { useInboxStore } from "@/lib/notify/inbox-store";
import { useNotificationPrefsStore } from "@/lib/stores/notification-prefs-store";
import { useVDnaStore } from "@/lib/stores/vdna-store";
import { PHONE_MEDIA_QUERY } from "@/lib/layout/breakpoints";

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === PHONE_MEDIA_QUERY ? h.phone : false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
});

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  cleanup();
  localStorage.clear();
  h.phone = false;
  act(() => {
    useInboxStore.setState({ items: [], seeded: true });
    useActivityUiStore.setState({ activityOpen: false, trophyOpen: false });
    useNotificationPrefsStore.setState(useNotificationPrefsStore.getInitialState(), true);
    useVDnaStore.setState({ xp: 0, prestige: 0, dailyChallenges: [], weeklyChallenges: [] });
  });
});

/** The trophy case as the shell mounts it, on the Activity UI store. */
function ShellTrophyCase() {
  const open = useActivityUiStore((s) => s.trophyOpen);
  const setOpen = useActivityUiStore((s) => s.setTrophyOpen);
  return <TrophyCase open={open} onOpenChange={setOpen} />;
}

/** The header's right cluster: the XP bar (not on phones) and the account menu. */
function Page({ xpBar }: { xpBar: boolean }) {
  return (
    <>
      <a href="#main">Skip to content</a>
      {xpBar && <XpBar />}
      <UserMenu />
      <ActivityPanel />
      <ShellTrophyCase />
    </>
  );
}

/** Radix moves focus on close in a setTimeout(0) after the box leaves the page. */
const settle = () => act(() => new Promise((r) => setTimeout(r, 20)));

const accountTrigger = () => screen.getByRole("button", { name: /^Visitor menu/ });
const xpBarButton = () => screen.getByRole("button", { name: /Open Activity/ });

/** Opens the account menu from the keyboard and picks an item with Enter. */
async function pickFromAccountMenu(item: RegExp) {
  const trigger = accountTrigger();
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "Enter" });
  // The menu's popper places it after a tick.
  await settle();
  const row = await screen.findByRole("menuitem", { name: item });
  // A Radix item notes its own focus in state.
  act(() => row.focus());
  fireEvent.keyDown(row, { key: "Enter" });
}

/** The Activity panel's footer button, pressed from the keyboard. */
async function trophiesFromActivity() {
  const footer = await screen.findByRole("button", { name: /Trophies & challenges/ });
  footer.focus();
  fireEvent.click(footer, { detail: 0 });
}

async function trophyCaseOpen() {
  await screen.findByRole("dialog", { name: /Trophy Case/ });
  await waitFor(() =>
    expect(screen.getByRole("dialog", { name: /Trophy Case/ })).toContainElement(
      document.activeElement as HTMLElement
    )
  );
  expect(useActivityUiStore.getState().activityOpen).toBe(false);
  await settle();
}

async function closeWithEscape() {
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog", { name: /Trophy Case/ })).toBeNull());
  await settle();
}

describe("trophy case: focus after closing, larger screens", () => {
  it("opened from the account menu, goes back to the menu's trigger", async () => {
    render(<Page xpBar />);
    await pickFromAccountMenu(/Trophies & challenges/);
    await trophyCaseOpen();
    expect(screen.getByTestId("trophy-dialog")).toBeInTheDocument();
    await closeWithEscape();
    expect(document.activeElement).toBe(accountTrigger());
  });

  it("opened from the Activity panel, goes back to the XP bar that opens Activity", async () => {
    render(<Page xpBar />);
    const bar = xpBarButton();
    bar.focus();
    fireEvent.click(bar, { detail: 0 });
    await trophiesFromActivity();
    await trophyCaseOpen();
    await closeWithEscape();
    expect(document.activeElement).toBe(xpBarButton());
  });

  it("opened from the Activity panel with the XP bar off, goes back to the account menu", async () => {
    act(() => useNotificationPrefsStore.setState({ showXpBar: false }));
    render(<Page xpBar />);
    expect(screen.queryByRole("button", { name: /Open Activity/ })).toBeNull();
    await pickFromAccountMenu(/^Activity/);
    await trophiesFromActivity();
    await trophyCaseOpen();
    await closeWithEscape();
    expect(document.activeElement).toBe(accountTrigger());
  });
});

describe("trophy case: focus after closing, phones", () => {
  it("opened from the account menu, goes back to the menu's trigger", async () => {
    h.phone = true;
    render(<Page xpBar={false} />);
    await pickFromAccountMenu(/Trophies & challenges/);
    await trophyCaseOpen();
    expect(screen.getByTestId("trophy-sheet")).toBeInTheDocument();
    await closeWithEscape();
    expect(document.activeElement).toBe(accountTrigger());
  });

  it("opened from the Activity sheet, goes back to the account menu it opened from", async () => {
    h.phone = true;
    render(<Page xpBar={false} />);
    await pickFromAccountMenu(/^Activity/);
    expect(await screen.findByTestId("activity-sheet")).toBeInTheDocument();
    await trophiesFromActivity();
    await trophyCaseOpen();
    expect(screen.getByTestId("trophy-sheet")).toBeInTheDocument();
    await closeWithEscape();
    expect(document.activeElement).toBe(accountTrigger());
  });

  it("the sheet's close button also hands focus back", async () => {
    h.phone = true;
    render(<Page xpBar={false} />);
    await pickFromAccountMenu(/Trophies & challenges/);
    await trophyCaseOpen();
    fireEvent.click(screen.getByRole("button", { name: "Close Trophy Case" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Trophy Case/ })).toBeNull());
    await settle();
    expect(document.activeElement).toBe(accountTrigger());
  });
});
