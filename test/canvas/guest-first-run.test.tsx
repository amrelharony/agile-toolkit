/**
 * A guest's first run (Canvas round 2, PR 13). The guest board used to
 * be empty, with a pan tip, for up to 10 s, until the owner's heartbeat.
 * Now it joins as it connects and says so: "Syncing board…" in the middle
 * of the board until the board comes (a peer's answer), "Waiting for the
 * host…" after 6 s with nobody to answer, and it asks again as someone
 * shows up. A board state, never a toast, and never over the guest's own
 * notes. And a role card, once per board and role: what this guest can
 * do ("You're an editor: add stickies, vote and react"), "Follow
 * facilitator" (or that none is here yet) and "Got it": a card at the
 * bottom centre with a mouse (1440 x 900), over the status slot, that
 * keyboard and screen-reader users meet as it comes; a peek sheet on a
 * phone (375 x 812), the touch tips held while it is up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { stubBoardLayout } from "./touch-harness";
import { stickyFixture } from "./object-fixtures";

const wire = vi.hoisted(() => ({ room: null as unknown }));
vi.mock("@/lib/realtime/use-room", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/realtime/use-room")>();
  type UseRoom = typeof actual.useRoom;
  const useRoom = ((...args: Parameters<UseRoom>) =>
    (wire.room as ReturnType<UseRoom> | null) ?? actual.useRoom(...args)) as UseRoom;
  return { ...actual, useRoom };
});
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), {
    info: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
    dismiss: vi.fn(),
  }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import {
  GuestRoleCard,
  GuestSyncState,
  NO_FACILITATOR_YET,
  ROLE_CARD,
  WAITING_FOR_HOST_MS,
  roleCardKey,
} from "@/app/(tools)/canvas/components/guest-first-run";
import { TOUCH_TIPS_SEEN_KEY } from "@/app/(tools)/canvas/components/canvas-touch-tips";
import { CONNECTOR_BANNER_PLACE } from "@/app/(tools)/canvas/components/canvas-overlays";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { dismissBoardNote } from "@/app/(tools)/canvas/lib/board-note";
import { toast } from "@/lib/utils/toast";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { defaultSession } from "@/lib/whiteboard/session";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";
import { FakeChannel, SessionPeer, fakeRoom } from "./room-harness";

const BOARD = "board-guest";
const notes = (n: number) =>
  Array.from(
    { length: n },
    (_, i) => stickyFixture({ id: `s${i}`, boardId: BOARD, x: i * 220, y: 0 }) as WhiteboardObject
  );

let restoreLayout: () => void;
const peers: SessionPeer[] = [];

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  dismissBoardNote();
  useBoardChromeStore.setState({ sheet: null });
  useWorkspaceStore.setState({
    whiteboardObjects: [],
    whiteboards: [
      { id: BOARD, name: "Shared board", createdAt: "2026-12-01", updatedAt: "2026-12-01" },
    ],
  });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    presentationFrameIndex: null,
    followUserId: null,
  });
});

afterEach(() => {
  cleanup();
  peers.splice(0).forEach((p) => p.stop());
  wire.room = null;
  restoreLayout();
  localStorage.clear();
  document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Lets the room's timers run, `ms` in 10 ms steps, delivering what's sent at each. */
async function run(channel: FakeChannel, ms = 400) {
  for (let t = 0; t < ms; t += 10) {
    await act(() => new Promise((r) => setTimeout(r, 10)));
    channel.deliver();
  }
  await act(async () => {});
}

function guestBoard(role: "editor" | "commenter" | "viewer" = "viewer") {
  return render(
    <BoardPortalHost>
      <WhiteboardCanvas
        boardId={BOARD}
        isGuest
        ownerId="owner"
        readOnly={role !== "editor"}
        canComment={role !== "viewer"}
      />
    </BoardPortalHost>
  );
}

/** The guest board on a live room: the real canvas room on a fake wire, as "gus". */
function liveGuest() {
  vi.stubGlobal("requestAnimationFrame", undefined);
  const channel = new FakeChannel();
  wire.room = fakeRoom(channel, "gus");
  return channel;
}

function owner(channel: FakeChannel, initial: WhiteboardObject[]) {
  const p = new SessionPeer("owner", channel, {
    boardId: BOARD,
    initial,
    session: defaultSession(BOARD, "owner"),
    anchor: "owner",
  });
  peers.push(p);
  return p;
}

describe("the guest board while it syncs", () => {
  it("says Syncing board… in the middle of the board, not a pan tip, until the board comes", async () => {
    const channel = liveGuest();
    owner(channel, notes(3));
    guestBoard();
    const state = screen.getByTestId("guest-sync-state");
    expect(state).toHaveAttribute("role", "status");
    expect(state).toHaveTextContent("Syncing board…");
    expect(state).toHaveClass("pointer-events-none", "absolute", "inset-0", "items-center");
    expect(screen.queryByText(/drag to pan/)).toBeNull();
    await run(channel);
    expect(screen.queryByTestId("guest-sync-state")).toBeNull();
    expect((useWorkspaceStore.getState().whiteboardObjects ?? []).map((o) => o.id).sort()).toEqual([
      "s0",
      "s1",
      "s2",
    ]);
    // A board state, never a toast.
    expect(toast).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("asks again as the host shows up, and the board comes", async () => {
    const channel = liveGuest();
    const asked: unknown[] = [];
    channel.subscribe("spy", "whiteboard:request", (r) => asked.push(r));
    guestBoard();
    await run(channel, 50);
    expect(asked).toEqual([{ ids: [], by: "gus", all: true }]);
    expect(screen.getByTestId("guest-sync-state")).toBeInTheDocument();
    // The host arrives a while later; its heartbeat says someone is here.
    const t = Date.now() + 4_000;
    vi.spyOn(Date, "now").mockImplementation(() => t);
    const host = owner(channel, notes(2));
    host.heartbeat();
    await run(channel);
    // A second join. (The heartbeat may also bring a drift request for
    // the host's objects, 0-400 ms on, unless the join's answer came
    // first: an old host answers only that.)
    expect(asked.filter((r) => (r as { all?: boolean }).all)).toEqual([
      { ids: [], by: "gus", all: true },
      { ids: [], by: "gus", all: true },
    ]);
    expect(screen.queryByTestId("guest-sync-state")).toBeNull();
  });

  it("says Waiting for the host… after 6 s with nobody to answer, and goes once synced", () => {
    vi.useFakeTimers();
    const { rerender } = render(<GuestSyncState synced={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("Syncing board…");
    act(() => {
      vi.advanceTimersByTime(WAITING_FOR_HOST_MS - 1);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Syncing board…");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Waiting for the host…");
    rerender(<GuestSyncState synced />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("goes once the guest's own notes are on the board: an editor who came before the host", async () => {
    const channel = liveGuest();
    guestBoard("editor");
    await run(channel, 50);
    expect(screen.getByTestId("guest-sync-state")).toBeInTheDocument();
    // Nobody answered; the guest writes on.
    act(() => useWorkspaceStore.getState().upsertWhiteboardObjects(notes(1)));
    expect(screen.queryByTestId("guest-sync-state")).toBeNull();
  });

  it("isn't shown without a live room (the guest page says realtime is off)", () => {
    guestBoard();
    expect(screen.queryByTestId("guest-sync-state")).toBeNull();
  });
});

describe("the guest's role card", () => {
  describe("with a mouse (1440 x 900)", () => {
    beforeEach(() => {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
      Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
    });

    it("says what each role can do, in a line", () => {
      expect(ROLE_CARD.editor).toEqual({
        title: "You're an editor",
        body: "Add stickies, vote and react.",
      });
      expect(ROLE_CARD.commenter.title).toBe("You're a commenter");
      expect(ROLE_CARD.viewer.title).toBe("You're a viewer");
      for (const role of ["editor", "commenter", "viewer"] as const) {
        const { unmount } = render(
          <GuestRoleCard boardId={BOARD} role={role} compact={false} onFollow={null} />
        );
        const card = screen.getByTestId("guest-role-card");
        expect(within(card).getByRole("heading", { name: ROLE_CARD[role].title })).toBeVisible();
        expect(card).toHaveTextContent(ROLE_CARD[role].body);
        unmount();
      }
    });

    it("sits at the board's bottom centre, over the status slot, clear of the corners", () => {
      guestBoard("commenter");
      const card = screen.getByTestId("guest-role-card");
      expect(card.tagName).toBe("SECTION");
      expect(card).toHaveClass("absolute", "left-1/2", "-translate-x-1/2");
      // Over the slot's line (CONNECTOR_BANNER_PLACE: 0.75rem up, 44 px tall)
      // and over a page's note there, with a mouse and on a touch screen.
      expect(CONNECTOR_BANNER_PLACE).toContain(
        "bottom-[calc(0.75rem+var(--board-bottom-note,0px))]"
      );
      expect(card).toHaveClass(
        "bottom-[calc(4rem+var(--board-bottom-note,0px))]",
        "pointer-coarse:bottom-[calc(8rem+var(--board-bottom-note,0px))]",
        "w-[min(22rem,calc(100%-2rem))]"
      );
      expect(within(card).getByRole("heading")).toHaveTextContent("You're a commenter");
      expect(within(card).getByRole("button", { name: "Got it" })).toHaveClass("min-h-11");
    });

    it("Follow facilitator waits for one on the board, saying so, then follows them", () => {
      const onFollow = vi.fn();
      const { rerender } = render(
        <GuestRoleCard boardId={BOARD} role="viewer" compact={false} onFollow={null} />
      );
      // Said on the card, not in a disabled button's title a finger never sees.
      expect(screen.queryByRole("button", { name: "Follow facilitator" })).toBeNull();
      expect(screen.getByTestId("no-facilitator")).toHaveTextContent(NO_FACILITATOR_YET);
      expect(screen.getByTestId("no-facilitator")).toHaveClass("text-xs", "text-sub");
      rerender(<GuestRoleCard boardId={BOARD} role="viewer" compact={false} onFollow={onFollow} />);
      expect(screen.queryByTestId("no-facilitator")).toBeNull();
      const follow = screen.getByRole("button", { name: "Follow facilitator" });
      expect(follow).toHaveClass("min-h-11");
      fireEvent.click(follow);
      expect(onFollow).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId("guest-role-card")).toBeNull();
    });

    it("is a dialog that takes the board's focus as it comes, with its words, and Tab goes its own way", () => {
      useWorkspaceStore.setState({ whiteboardObjects: notes(3) });
      guestBoard("editor");
      const card = screen.getByRole("dialog", { name: ROLE_CARD.editor.title });
      expect(card).toBe(screen.getByTestId("guest-role-card"));
      expect(card).toHaveAttribute("aria-modal", "false");
      expect(card).toHaveAccessibleDescription(ROLE_CARD.editor.body);
      const gotIt = within(card).getByRole("button", { name: "Got it" });
      expect(gotIt).toHaveFocus();
      // Tab from it is the browser's: it used to select the board's next sticky.
      const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
      gotIt.dispatchEvent(tab);
      expect(tab.defaultPrevented).toBe(false);
      expect(useCanvasStore.getState().selection).toEqual([]);
    });

    it("Escape puts it away for good, and the board has the focus back", () => {
      guestBoard("viewer");
      const gotIt = screen.getByRole("button", { name: "Got it" });
      expect(gotIt).toHaveFocus();
      fireEvent.keyDown(gotIt, { key: "Escape" });
      expect(screen.queryByTestId("guest-role-card")).toBeNull();
      expect(localStorage.getItem(roleCardKey(BOARD, "viewer"))).toBe("1");
      expect(screen.getByRole("application")).toHaveFocus();
    });

    it("shows once per board and role", () => {
      const { unmount } = guestBoard("editor");
      fireEvent.click(screen.getByRole("button", { name: "Got it" }));
      expect(screen.queryByTestId("guest-role-card")).toBeNull();
      expect(localStorage.getItem(roleCardKey(BOARD, "editor"))).toBe("1");
      unmount();
      guestBoard("editor");
      expect(screen.queryByTestId("guest-role-card")).toBeNull();
      cleanup();
      // Another role on the same board is new to them.
      guestBoard("viewer");
      expect(screen.getByTestId("guest-role-card")).toHaveTextContent("You're a viewer");
    });
  });

  describe("on a phone (375 x 812)", () => {
    beforeEach(() => {
      localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
      Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
      Object.defineProperty(window, "innerHeight", { configurable: true, value: 812 });
    });

    it("is a peek sheet from the bottom, above Amr's band, its button at 44 px", () => {
      guestBoard("viewer");
      const sheet = screen.getByTestId("guest-role-card");
      expect(sheet).toHaveAttribute("role", "dialog");
      expect(sheet).toHaveAttribute("data-sheet-size", "peek");
      expect(sheet).toHaveAttribute("data-sheet-placement", "bottom");
      expect(sheet).toHaveTextContent("You're a viewer");
      // Nobody to follow yet: the sheet says so, where a finger reads it.
      expect(within(sheet).getByTestId("no-facilitator")).toHaveTextContent(NO_FACILITATOR_YET);
      expect(within(sheet).getByRole("button", { name: "Got it" })).toHaveClass("min-h-11");
      fireEvent.click(within(sheet).getByRole("button", { name: "Got it" }));
      expect(screen.queryByTestId("guest-role-card")).toBeNull();
      expect(localStorage.getItem(roleCardKey(BOARD, "viewer"))).toBe("1");
    });

    it("holds a first visit's touch tips while it is up, over the same band", () => {
      // A touch screen: the tips are for one.
      vi.stubGlobal(
        "matchMedia",
        (query: string) =>
          ({
            matches: query === "(pointer: coarse)",
            media: query,
            addEventListener: () => {},
            removeEventListener: () => {},
            addListener: () => {},
            removeListener: () => {},
          }) as unknown as MediaQueryList
      );
      useWorkspaceStore.setState({ whiteboardObjects: notes(2) });
      guestBoard("editor");
      expect(screen.getByTestId("guest-role-card")).toBeInTheDocument();
      expect(screen.queryByRole("note", { name: "Touch tips" })).toBeNull();
      // Not counted as seen under the card.
      expect(localStorage.getItem(TOUCH_TIPS_SEEN_KEY)).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Got it" }));
      expect(screen.getByRole("note", { name: "Touch tips" })).toBeInTheDocument();
    });
  });
});
