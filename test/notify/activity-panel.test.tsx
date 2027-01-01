import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

/**
 * The Activity panel and its entry points: rows grouped by day, the
 * progress card, read-on-close, "Gamification off" hiding gamification
 * rows, the Trophies footer, the avatar dot and the user-menu rows.
 * Phone vs desktop is picked by stubbing matchMedia.
 */

const h = vi.hoisted(() => ({
  phone: false,
  auth: { status: "anonymous", user: null, profile: null } as Record<string, unknown>,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuth: () => h.auth,
  useAuthOptional: () => h.auth,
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

import { ActivityPanel } from "@/components/notify/activity-panel";
import { ActivityDot } from "@/components/notify/activity-dot";
import { UserMenu } from "@/components/auth/user-menu";
import { XpBar } from "@/components/gamification/xp-bar";
import { useInboxStore } from "@/lib/notify/inbox-store";
import { AMR_NOTHING_YET } from "@/lib/mascot/pictures/nothing-yet";
import { useActivityUiStore } from "@/lib/stores/activity-ui-store";
import { useNotificationPrefsStore } from "@/lib/stores/notification-prefs-store";
import { useVDnaStore } from "@/lib/stores/vdna-store";
import { PHONE_MEDIA_QUERY } from "@/lib/layout/breakpoints";
import type { InboxInput } from "@/lib/notify/inbox";
import { cssPx } from "../layout/css-px";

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

function add(input: Partial<InboxInput> & { title: string }) {
  act(() => {
    useInboxStore.getState().add({ kind: "achievement", icon: "Award", ...input });
  });
}

function openPanel() {
  act(() => useActivityUiStore.getState().openActivity());
}

beforeEach(() => {
  localStorage.clear();
  h.phone = false;
  act(() => {
    useInboxStore.setState({ items: [], seeded: true });
    useActivityUiStore.setState({ activityOpen: false, trophyOpen: false });
    useNotificationPrefsStore.setState(useNotificationPrefsStore.getInitialState(), true);
    useVDnaStore.setState({ xp: 0, prestige: 0, dailyChallenges: [] });
  });
});

describe("ActivityPanel", () => {
  it("shows an empty state and the progress card", () => {
    render(<ActivityPanel />);
    openPanel();
    const empty = screen.getByText(/Nothing yet/);
    expect(empty).toBeInTheDocument();
    // Amr by an empty mailbox beside it, silent for a screen reader.
    const items = screen.getByRole("region", { name: "Activity items" });
    expect(items.querySelector("img")).toHaveAttribute("src", AMR_NOTHING_YET.src);
    expect(within(items).queryByRole("img")).toBeNull();
    const progress = screen.getByRole("region", { name: "Your progress" });
    expect(within(progress).getByText("Level 1")).toBeInTheDocument();
    expect(within(progress).getByText(/XP to Level 2 · Today 0\/300/)).toBeInTheDocument();
  });

  it("groups rows Today / This week / Earlier, with XP and children", () => {
    const now = Date.now();
    add({ title: "Retro Regular", xp: 50, gamification: true });
    add({
      title: "Level 8",
      kind: "level-up",
      at: new Date(now - 2 * 86_400_000).toISOString(),
      children: [{ title: "Retro Regular" }],
    });
    add({ title: "Old one", at: new Date(now - 10 * 86_400_000).toISOString() });
    render(<ActivityPanel />);
    openPanel();
    expect(screen.getByText("Today")).toBeInTheDocument();
    expect(screen.getByText("This week")).toBeInTheDocument();
    expect(screen.getByText("Earlier")).toBeInTheDocument();
    expect(screen.getByText("+50 XP")).toBeInTheDocument();
    expect(screen.getAllByTestId("activity-row")).toHaveLength(3);
  });

  it("marks what it showed as read when it closes (desktop popover, Escape)", () => {
    add({ title: "A" });
    add({ title: "B" });
    render(<ActivityPanel />);
    openPanel();
    expect(screen.getByTestId("activity-popover")).toBeInTheDocument();
    expect(useInboxStore.getState().items.every((i) => !i.read)).toBe(true);
    fireEvent.keyDown(screen.getByTestId("activity-popover"), { key: "Escape" });
    expect(useActivityUiStore.getState().activityOpen).toBe(false);
    expect(useInboxStore.getState().items.every((i) => i.read)).toBe(true);
  });

  it("on phones is a bottom sheet that stops at Amr's band; closing marks read", () => {
    h.phone = true;
    add({ title: "A" });
    render(<ActivityPanel />);
    openPanel();
    const sheet = screen.getByTestId("activity-sheet");
    const bottom = "var(--amr-band-bottom, env(safe-area-inset-bottom, 0px))";
    expect(sheet.style.bottom).toBe(bottom);
    expect(screen.getByTestId("activity-overlay").style.bottom).toBe(bottom);
    const tall = (vars: Record<string, string>, vh = 667) =>
      cssPx(sheet.style.maxHeight, { vh, vars });
    // 80% of the screen, or what Amr's bands leave of it.
    expect(tall({})).toBeCloseTo(533.6);
    expect(tall({ "--amr-band-bottom": "200px" })).toBe(667 - 200 - 16);
    // Below the app's notices and the header they push down.
    expect(tall({ "--below-header": "390px" })).toBe(667 - 390 - 16);
    // But for the 9rem it keeps where they leave less, on any screen it has.
    expect(tall({ "--below-header": "600px" })).toBe(144);
    expect(tall({ "--below-header": "260px", "--amr-band-bottom": "250px" }, 375)).toBe(109);
    fireEvent.click(screen.getByRole("button", { name: "Close Activity" }));
    expect(useInboxStore.getState().items[0].read).toBe(true);
  });

  it("on larger screens hangs from where the header ends, and follows it", () => {
    add({ title: "A" });
    render(<ActivityPanel />);
    openPanel();
    const line = screen.getByTestId("activity-anchor");
    // From the screen's top down to there: a popover is placed again when what
    // it hangs from changes size, not when a point only moves.
    expect(line).toHaveClass("fixed", "top-0", "w-0");
    const end = (vars: Record<string, string>, vh = 768) =>
      cssPx(line.style.height, { vh, vars: { "--header-h": "56px", ...vars } });
    expect(end({})).toBe(56);
    expect(end({ "--amr-band-top": "101px" })).toBe(56 + 101);
    expect(end({ "--below-header": "222px" })).toBe(222);
    // Large text's notices leave the panel a readable part of the screen.
    expect(end({ "--below-header": "700px" })).toBe(768 - 144);
  });

  it("keeps rows unread while it stays open; Mark all read works", () => {
    add({ title: "A" });
    render(<ActivityPanel />);
    openPanel();
    expect(useInboxStore.getState().items[0].read).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: /Mark all read/ }));
    expect(useInboxStore.getState().items[0].read).toBe(true);
  });

  it("Mark all read covers only the rows shown when gamification is off", () => {
    add({ title: "Badge row", gamification: true });
    act(() => useNotificationPrefsStore.getState().setGamificationEnabled(false));
    render(<ActivityPanel />);
    openPanel();
    expect(screen.getByRole("button", { name: /Mark all read/ })).toBeDisabled();
    add({ title: "Plain note", kind: "note" });
    fireEvent.click(screen.getByRole("button", { name: /Mark all read/ }));
    const byTitle = Object.fromEntries(
      useInboxStore.getState().items.map((i) => [i.title, i.read])
    );
    expect(byTitle).toEqual({ "Badge row": false, "Plain note": true });
  });

  it("following a row link marks what it showed as read", () => {
    add({ title: "Kudos", kind: "kudos", href: "/kudos" });
    add({ title: "B" });
    render(<ActivityPanel />);
    openPanel();
    fireEvent.click(screen.getByRole("link", { name: /Kudos/ }));
    expect(useActivityUiStore.getState().activityOpen).toBe(false);
    expect(useInboxStore.getState().items.every((i) => i.read)).toBe(true);
  });

  it("the XP bar closes the panel it opened (desktop)", () => {
    add({ title: "A" });
    render(
      <>
        <XpBar />
        <ActivityPanel />
      </>
    );
    const bar = screen.getByRole("button", { name: /Open Activity/ });
    fireEvent.click(bar);
    expect(screen.getByTestId("activity-popover")).toBeInTheDocument();
    fireEvent.pointerDown(bar);
    expect(useActivityUiStore.getState().activityOpen).toBe(true);
    fireEvent.click(bar);
    expect(useActivityUiStore.getState().activityOpen).toBe(false);
    expect(useInboxStore.getState().items[0].read).toBe(true);
  });

  it("'Gamification off' hides gamification rows and the progress card", () => {
    add({ title: "Badge row", gamification: true });
    add({ title: "Plain note", kind: "note" });
    act(() => useNotificationPrefsStore.getState().setGamificationEnabled(false));
    render(<ActivityPanel />);
    openPanel();
    expect(screen.queryByText("Badge row")).not.toBeInTheDocument();
    expect(screen.getByText("Plain note")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Your progress" })).not.toBeInTheDocument();
  });

  it("the Trophies footer swaps the panel for the trophy case, marking rows read", () => {
    add({ title: "A" });
    render(<ActivityPanel />);
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: /Trophies & challenges/ }));
    expect(useActivityUiStore.getState()).toMatchObject({ activityOpen: false, trophyOpen: true });
    expect(useInboxStore.getState().items[0].read).toBe(true);
  });
});

/**
 * Where focus goes when the panel closes (audit V3 S05 class, review note on
 * the trophy case fix). The popover has no trigger of its own, and the phone
 * sheet skipped the shared dialog's focus return, so closing either dropped
 * focus to <body> and the next Tab started again at "Skip to content". Now
 * the sheet goes back to what opened it (an account menu item hands it to the
 * menu's button), and either goes to what opens Activity when that has gone:
 * the XP bar, or the account menu's button where no XP bar shows.
 */
describe("ActivityPanel: focus after closing", () => {
  /** The header's right cluster: the XP bar (not on phones) and the account menu. */
  function Page({ xpBar }: { xpBar: boolean }) {
    return (
      <>
        <a href="#main">Skip to content</a>
        {xpBar && <XpBar />}
        <UserMenu />
        <p>Page text</p>
        <ActivityPanel />
      </>
    );
  }

  /** Radix moves focus on close in a setTimeout(0) after the panel leaves the page. */
  const settle = () => act(() => new Promise((r) => setTimeout(r, 20)));
  const accountTrigger = () => screen.getByRole("button", { name: /^Visitor menu/ });
  const xpBarButton = () => screen.getByRole("button", { name: /Open Activity/ });
  const panel = () => screen.getByRole("dialog", { name: "Activity" });

  /** Opens the account menu from the keyboard and picks an item with Enter. */
  async function pickFromAccountMenu(item: RegExp) {
    const trigger = accountTrigger();
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
    await settle();
    const row = await screen.findByRole("menuitem", { name: item });
    act(() => row.focus());
    fireEvent.keyDown(row, { key: "Enter" });
  }

  async function focusInPanel() {
    await screen.findByRole("dialog", { name: "Activity" });
    await waitFor(() => expect(panel()).toContainElement(document.activeElement as HTMLElement));
    await settle();
  }

  async function closeWithEscape() {
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Activity" })).toBeNull());
    await settle();
  }

  it("larger screens: opened from the XP bar, goes back to the bar", async () => {
    render(<Page xpBar />);
    const bar = xpBarButton();
    bar.focus();
    fireEvent.click(bar, { detail: 0 });
    await focusInPanel();
    expect(screen.getByTestId("activity-popover")).toBeInTheDocument();
    await closeWithEscape();
    expect(document.activeElement).toBe(xpBarButton());
  });

  it("larger screens: opened by something that has gone (a moment chip), goes to the XP bar", async () => {
    render(<Page xpBar />);
    openPanel();
    await focusInPanel();
    await closeWithEscape();
    expect(document.activeElement).toBe(xpBarButton());
  });

  it("larger screens with the XP bar off: goes to the account menu's button", async () => {
    act(() => useNotificationPrefsStore.setState({ showXpBar: false }));
    render(<Page xpBar />);
    expect(screen.queryByRole("button", { name: /Open Activity/ })).toBeNull();
    await pickFromAccountMenu(/^Activity/);
    await screen.findByTestId("activity-popover");
    await settle();
    // The menu's close hands focus to its button; Tab back into the panel.
    act(() => within(panel()).getByRole("link", { name: "Notification settings" }).focus());
    await closeWithEscape();
    expect(document.activeElement).toBe(accountTrigger());
  });

  it("larger screens: a press outside keeps focus where it put it, as Radix does", async () => {
    render(<Page xpBar />);
    const bar = xpBarButton();
    bar.focus();
    fireEvent.click(bar, { detail: 0 });
    await focusInPanel();
    fireEvent.pointerDown(screen.getByText("Page text"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Activity" })).toBeNull());
    await settle();
    // Plain text takes no focus, so the press leaves it on <body>, not on the bar.
    expect(document.activeElement).toBe(document.body);
  });

  it("phones: opened from the account menu, goes back to the menu's button", async () => {
    h.phone = true;
    render(<Page xpBar={false} />);
    await pickFromAccountMenu(/^Activity/);
    await focusInPanel();
    expect(screen.getByTestId("activity-sheet")).toBeInTheDocument();
    await closeWithEscape();
    expect(document.activeElement).toBe(accountTrigger());
  });

  it("phones: opened by something that has gone, goes to the account menu's button", async () => {
    h.phone = true;
    render(<Page xpBar={false} />);
    openPanel();
    await focusInPanel();
    fireEvent.click(screen.getByRole("button", { name: "Close Activity" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Activity" })).toBeNull());
    await settle();
    expect(document.activeElement).toBe(accountTrigger());
  });
});

describe("ActivityDot", () => {
  it("shows for unread rows only", () => {
    render(<ActivityDot />);
    expect(screen.queryByTestId("activity-dot")).not.toBeInTheDocument();
    add({ title: "A" });
    expect(screen.getByTestId("activity-dot")).toBeInTheDocument();
    act(() => useInboxStore.getState().markAllRead());
    expect(screen.queryByTestId("activity-dot")).not.toBeInTheDocument();
  });

  it("ignores gamification rows when gamification is off", () => {
    act(() => useNotificationPrefsStore.getState().setGamificationEnabled(false));
    render(<ActivityDot />);
    add({ title: "A", gamification: true });
    expect(screen.queryByTestId("activity-dot")).not.toBeInTheDocument();
  });
});

describe("entry points", () => {
  it("the XP bar opens Activity and names the unread count", () => {
    add({ title: "A", gamification: true });
    render(<XpBar />);
    expect(screen.getByRole("button", { name: /1 new in Activity/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Open Activity/ }));
    expect(useActivityUiStore.getState().activityOpen).toBe(true);
  });

  it("the user menu has progress, Activity with a count, Trophies and Pause celebrations", () => {
    add({ title: "A" });
    add({ title: "B" });
    render(<UserMenu />);
    const trigger = screen.getByRole("button", { name: "Visitor menu, 2 new in Activity" });
    expect(within(trigger).getByTestId("activity-dot")).toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(screen.getByTestId("menu-progress")).toHaveTextContent("Level 1");
    expect(screen.getByRole("menuitem", { name: /Activity\s*2 unread/ })).toBeInTheDocument();
    fireEvent.click(screen.getByText("Activity"));
    expect(useActivityUiStore.getState().activityOpen).toBe(true);

    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.click(screen.getByText("Pause celebrations · 1 h"));
    expect(useNotificationPrefsStore.getState().celebrationsPausedUntil).toBeGreaterThan(
      Date.now()
    );
    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.click(screen.getByText("Resume celebrations"));
    expect(useNotificationPrefsStore.getState().celebrationsPausedUntil).toBeNull();

    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.click(screen.getByText("Trophies & challenges"));
    expect(useActivityUiStore.getState().trophyOpen).toBe(true);
  });
});
