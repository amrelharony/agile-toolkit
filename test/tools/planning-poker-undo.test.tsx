import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import type { AuthContextValue } from "@/lib/auth/types";

/**
 * Planning Poker: leaving a local-only session (a visitor's) clears its
 * stories, so the confirmed Leave offers Undo, which re-opens the session.
 * A live room's leave stays final.
 */

const undo = vi.hoisted(() => ({
  last: null as null | { label: string; apply: () => void; revert: () => void },
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; apply: () => void; revert: () => void }) => {
    undo.last = a;
    a.apply();
  },
}));

const h = vi.hoisted(() => {
  const makeChannel = () => {
    const channel = {
      on: vi.fn(() => channel),
      // Report SUBSCRIBED straight away so the host's pending session
      // commits (it waits for the room to connect).
      subscribe: vi.fn((cb?: (status: string) => void) => {
        cb?.("SUBSCRIBED");
        return channel;
      }),
      track: vi.fn(async () => "ok"),
      untrack: vi.fn(async () => "ok"),
      unsubscribe: vi.fn(async () => "ok"),
      send: vi.fn(async () => "ok"),
      presenceState: vi.fn(() => ({})),
    };
    return channel;
  };
  return {
    auth: null as Partial<AuthContextValue> | null,
    client: {
      channel: vi.fn<(name: string, opts?: unknown) => ReturnType<typeof makeChannel>>(() =>
        makeChannel()
      ),
      removeChannel: vi.fn(async () => "ok"),
    },
  };
});

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => h.auth,
}));

vi.mock("@/lib/realtime/supabase-client", () => ({
  isRealtimeAvailable: () => true,
  getSupabaseClient: () => h.client,
}));

// Page chrome and the AI prompt menu are irrelevant here and pull in the
// whole app shell.
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

// Render lobby → session swaps synchronously instead of waiting on exit
// animations. Each motion.<tag> keeps its element (the voting deck is
// buttons), minus the animation-only props.
vi.mock("framer-motion", async () => {
  const React = await import("react");
  const motionProps = new Set([
    "initial",
    "animate",
    "exit",
    "transition",
    "layout",
    "whileHover",
    "whileTap",
  ]);
  const strip = (props: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(props).filter(([key]) => !motionProps.has(key)));
  const cache = new Map<string, unknown>();
  const component = (tag: string) => {
    if (!cache.has(tag)) {
      const C = React.forwardRef<HTMLElement, Record<string, unknown>>((props, ref) =>
        React.createElement(tag, { ...strip(props), ref })
      );
      C.displayName = `Motion(${tag})`;
      cache.set(tag, C);
    }
    return cache.get(tag);
  };
  return {
    AnimatePresence: ({ children }: { children: ReactNode }) => children,
    motion: new Proxy({}, { get: (_target, tag: string) => component(tag) }),
  };
});

import { PlanningPokerClient } from "@/app/(tools)/planning-poker/planning-poker-client";
import { LOCAL_SESSION_KEY, QUEUED_IDS_KEY } from "@/app/(tools)/planning-poker/local-session";
import { collectBackup } from "@/lib/data/backup";
import {
  reportStorageWriteSuccess,
  unsavedStorageValues,
  useStorageHealth,
} from "@/lib/stores/storage-health";
import type { Session } from "@/app/(tools)/planning-poker/types";

const owner = { id: "owner-1", email: "owner@example.com" } as AuthContextValue["user"];

beforeEach(() => {
  undo.last = null;
  h.auth = null;
  h.client.channel.mockClear();
  window.localStorage.clear();
  // Each test is a page of its own: nothing is held from the one before.
  Array.from(unsavedStorageValues().keys()).forEach(reportStorageWriteSuccess);
});

function addStory(title: string) {
  fireEvent.change(screen.getByPlaceholderText("Story title…"), { target: { value: title } });
  fireEvent.click(screen.getByRole("button", { name: "Add story" }));
}

function confirmLeave() {
  fireEvent.click(screen.getByRole("button", { name: "Leave Session" }));
  const dialog = screen.getByRole("dialog", { name: "Leave this session?" });
  expect(dialog).toHaveTextContent(/2 stories/);
  expect(dialog).not.toHaveTextContent(/can't be undone/);
  fireEvent.click(within(dialog).getByRole("button", { name: "Leave session" }));
}

describe("Planning Poker leave", () => {
  it("lets a visitor undo leaving, with the stories intact", () => {
    h.auth = { status: "anonymous", user: null };
    render(<PlanningPokerClient />);
    fireEvent.click(screen.getByRole("button", { name: "Start Session" }));
    addStory("Checkout flow");
    addStory("Search filters");
    confirmLeave();

    expect(screen.getByRole("button", { name: "Start Session" })).toBeInTheDocument();
    expect(window.localStorage.getItem(LOCAL_SESSION_KEY)).toBeNull();
    expect(undo.last!.label).toBe("Left “Sprint Planning”");

    act(() => undo.last!.revert());
    expect(screen.queryByRole("button", { name: "Start Session" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Checkout flow" })).toBeInTheDocument();
    expect(screen.getByText("Search filters")).toBeInTheDocument();
    expect(window.localStorage.getItem(LOCAL_SESSION_KEY)).toContain("Search filters");
  });

  it("does not re-open the old session over a newer one", () => {
    h.auth = { status: "anonymous", user: null };
    render(<PlanningPokerClient />);
    fireEvent.click(screen.getByRole("button", { name: "Start Session" }));
    addStory("Checkout flow");
    addStory("Search filters");
    confirmLeave();

    fireEvent.click(screen.getByRole("button", { name: "Start Session" }));
    addStory("Fresh story");
    act(() => undo.last!.revert());
    expect(screen.getByRole("heading", { name: "Fresh story" })).toBeInTheDocument();
    expect(screen.queryByText("Checkout flow")).toBeNull();
  });

  it("leaves the owner's live room for good", () => {
    h.auth = { status: "authenticated", user: owner };
    render(<PlanningPokerClient />);
    fireEvent.click(screen.getByRole("button", { name: "Start Session" }));
    addStory("Checkout flow");
    fireEvent.click(screen.getByRole("button", { name: "Leave Session" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave session" }));

    expect(screen.getByRole("button", { name: "Start Session" })).toBeInTheDocument();
    expect(undo.last).toBeNull();
  });
});

/**
 * The same local session open in two tabs. The older tab knew nothing of the
 * stories and estimates added in the other, and its next click saved its own
 * copy over them. The other tab is played as the browser shows it to this
 * one: the key is rewritten in localStorage, then a `storage` event fires.
 */
describe("Planning Poker in two tabs", () => {
  let page: ReturnType<typeof render>;
  const stored = () => JSON.parse(localStorage.getItem(LOCAL_SESSION_KEY)!) as Session;
  const titles = () => stored().stories.map((st) => st.title);
  /** The other tab sets `key` (null: removes it). */
  const otherTabSets = (key: string, newValue: string | null) => {
    const oldValue = localStorage.getItem(key);
    if (newValue === null) localStorage.removeItem(key);
    else localStorage.setItem(key, newValue);
    fireEvent(
      window,
      new StorageEvent("storage", { key, oldValue, newValue, storageArea: localStorage })
    );
  };
  const withStory = (s: Session, title: string, estimate?: string): Session => ({
    ...s,
    stories: [
      ...s.stories,
      { ...s.stories[0], id: title, title, ...(estimate ? { finalEstimate: estimate } : {}) },
    ],
  });

  beforeEach(() => {
    h.auth = { status: "anonymous", user: null };
    page = render(<PlanningPokerClient />);
    fireEvent.click(screen.getByRole("button", { name: "Start Session" }));
    addStory("Checkout flow");
  });

  it("keeps the stories and estimates added in the other tab", () => {
    const writes = vi.spyOn(Storage.prototype, "setItem");
    otherTabSets(
      LOCAL_SESSION_KEY,
      JSON.stringify(withStory(stored(), "Added in the other tab", "8"))
    );
    expect(screen.getAllByText("Added in the other tab").length).toBeGreaterThan(0);
    // The one write is the other tab's own: nothing is written back.
    expect(writes).toHaveBeenCalledTimes(1);
    writes.mockRestore();

    addStory("Added here");
    expect(titles()).toEqual(["Checkout flow", "Added in the other tab", "Added here"]);
    expect(stored().stories[1].finalEstimate).toBe("8");
  });

  it("keeps the other tab's note of which stories came from the queue", () => {
    otherTabSets(LOCAL_SESSION_KEY, JSON.stringify(withStory(stored(), "queued")));
    otherTabSets(QUEUED_IDS_KEY, JSON.stringify(["queued"]));
    addStory("Added here");
    expect(JSON.parse(localStorage.getItem(QUEUED_IDS_KEY)!)).toEqual(["queued"]);
  });

  it("goes back to the lobby when the session is left there, and leaves its Undo working", () => {
    const left = localStorage.getItem(LOCAL_SESSION_KEY)!;
    otherTabSets(LOCAL_SESSION_KEY, null);
    expect(screen.getByRole("button", { name: "Start Session" })).toBeInTheDocument();
    expect(localStorage.getItem(LOCAL_SESSION_KEY)).toBeNull();

    otherTabSets(LOCAL_SESSION_KEY, left);
    expect(localStorage.getItem(LOCAL_SESSION_KEY)).toBe(left);
  });

  it("stores the session again when it is left here and put back by Undo", () => {
    otherTabSets(LOCAL_SESSION_KEY, JSON.stringify(withStory(stored(), "There")));
    confirmLeave();
    expect(localStorage.getItem(LOCAL_SESSION_KEY)).toBeNull();
    act(() => undo.last!.revert());
    expect(titles()).toEqual(["Checkout flow", "There"]);
  });

  it("CONTROL: stays on its own session when the other tab runs another one", () => {
    const other = withStory({ ...stored(), roomCode: "OTHER1" }, "Not this session's");
    otherTabSets(LOCAL_SESSION_KEY, JSON.stringify(other));
    expect(screen.queryByText("Not this session's")).toBeNull();
    // That one ending isn't this one being left.
    otherTabSets(LOCAL_SESSION_KEY, null);
    expect(screen.getByRole("heading", { name: "Checkout flow" })).toBeInTheDocument();
  });

  it("CONTROL: keeps the owner's example when a live room elsewhere drops the stored copy", () => {
    page.unmount();
    localStorage.clear();
    h.auth = { status: "authenticated", user: owner };
    render(<PlanningPokerClient />);
    fireEvent.click(screen.getByRole("button", { name: /example/i }));
    expect(stored().stories.length).toBeGreaterThan(0);
    otherTabSets(LOCAL_SESSION_KEY, null);
    expect(screen.queryByRole("button", { name: "Start Session" })).toBeNull();
  });

  it("CONTROL: keeps its own stories when its last save didn't fit", () => {
    const before = stored();
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    addStory("Only here");
    full.mockRestore();
    otherTabSets(LOCAL_SESSION_KEY, JSON.stringify(withStory(before, "There")));
    expect(screen.getAllByText("Only here").length).toBeGreaterThan(0);
  });
});

/** The banner's promise (storage-health): lost on a close or a reload, not on a trip to another tool. */
describe("Planning Poker with the storage full", () => {
  let page: ReturnType<typeof render>;
  let full: { mockRestore: () => void };
  const titles = () =>
    (JSON.parse(localStorage.getItem(LOCAL_SESSION_KEY)!) as Session).stories.map((s) => s.title);
  const anotherToolAndBack = () => {
    page.unmount();
    page = render(<PlanningPokerClient />);
  };

  beforeEach(() => {
    h.auth = { status: "anonymous", user: null };
    page = render(<PlanningPokerClient />);
    fireEvent.click(screen.getByRole("button", { name: "Start Session" }));
    addStory("Checkout flow");
    full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    addStory("Didn't fit");
  });
  afterEach(() => full.mockRestore());

  it("warns, and still holds the story after a trip to another tool", () => {
    expect(titles()).toEqual(["Checkout flow"]);
    expect(useStorageHealth.getState().writeFailed).toBe(true);
    expect(collectBackup().keys[LOCAL_SESSION_KEY]).toContain("Didn't fit");
    anotherToolAndBack();
    expect(screen.getAllByText("Didn't fit").length).toBeGreaterThan(0);

    // Room again: the next change saves it all, and the warning goes.
    full.mockRestore();
    addStory("Last");
    expect(titles()).toEqual(["Checkout flow", "Didn't fit", "Last"]);
    expect(useStorageHealth.getState().writeFailed).toBe(false);
  });

  it("doesn't bring the session back once it is left", () => {
    confirmLeave();
    anotherToolAndBack();
    expect(screen.getByRole("button", { name: "Start Session" })).toBeInTheDocument();
  });
});
