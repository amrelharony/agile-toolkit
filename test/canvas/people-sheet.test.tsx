/**
 * A compact board's People sheet (from the top bar's presence stack):
 * each peer's Follow button, and (PR 13) the board's facilitators starred,
 * with the owner's Make / Remove co-facilitator.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import { PeopleSheet } from "@/app/(tools)/canvas/components/people-sheet";
import { PresenceChips } from "@/app/(tools)/canvas/components/canvas-overlays";
import { usePublishBoardPresence } from "@/app/(tools)/canvas/hooks/use-board-presence";
import { defaultSession } from "@/lib/whiteboard/session";
import {
  closeBoardSession,
  openBoardSession,
  receiveBoardSession,
  useBoardSessionStore,
} from "@/lib/whiteboard/session-store";

afterEach(cleanup);

const MEMBERS = [
  { id: "me", name: "Me", color: "#111" },
  { id: "sam", name: "Sam", color: "#f80" },
];

function publish(followUserId: string | null, setFollowUserId = vi.fn()) {
  renderHook(() =>
    usePublishBoardPresence({
      members: MEMBERS,
      selfId: "me",
      followUserId,
      setFollowUserId,
      camera: { x: 0, y: 0, zoom: 1 },
      size: { w: 800, h: 600 },
      broadcastFocus: vi.fn(),
      selectionBbox: null,
      selection: [],
      logActivity: vi.fn(),
    })
  );
  return setFollowUserId;
}

describe("the People sheet's Follow button", () => {
  it("is named for what it does next, with no pressed state to contradict it", () => {
    publish(null);
    render(<PeopleSheet open onClose={() => {}} />);
    const follow = screen.getByRole("button", { name: "Follow Sam" });
    expect(follow).not.toHaveAttribute("aria-pressed");
    expect(follow).toHaveTextContent("Follow");
  });

  it("while following, says Stop following, and stops on a press", () => {
    const setFollow = publish("sam");
    render(<PeopleSheet open onClose={() => {}} />);
    const stop = screen.getByRole("button", { name: "Stop following Sam" });
    // Not "Stop following Sam, toggle button, pressed".
    expect(stop).not.toHaveAttribute("aria-pressed");
    expect(stop).toHaveTextContent("Stop");
    fireEvent.click(stop);
    expect(setFollow).toHaveBeenCalledWith(null);
  });
});

describe("the People sheet's co-facilitators (the board session)", () => {
  const PEOPLE = [
    { id: "me", name: "Me", color: "#111" },
    { id: "sam", name: "Sam", color: "#f80", roomId: "sam-room" },
    { id: "olu", name: "Olu", color: "#0af", roomId: "owner" },
  ];

  function publishPeople() {
    renderHook(() =>
      usePublishBoardPresence({
        members: PEOPLE,
        selfId: "me",
        followUserId: null,
        setFollowUserId: vi.fn(),
        camera: { x: 0, y: 0, zoom: 1 },
        size: { w: 800, h: 600 },
        broadcastFocus: vi.fn(),
        selectionBbox: null,
        selection: [],
        logActivity: vi.fn(),
      })
    );
  }

  afterEach(() => closeBoardSession("b"));

  it("the owner makes and removes a co-facilitator from their row, by room id, at 44 px", () => {
    openBoardSession({ boardId: "b", selfId: "me", anchorOwnerId: "me" });
    publishPeople();
    render(<PeopleSheet open onClose={() => {}} />);
    const make = screen.getByRole("button", { name: "Make co-facilitator: Sam" });
    expect(make).toHaveClass("min-h-11", "min-w-11", "text-xs", "font-medium");
    // Its words on the button, for a finger: a title never shows to one.
    expect(make).toHaveTextContent(/^Make co-facilitator$/);
    expect(make).not.toHaveAttribute("title");
    // On a narrow phone the row's buttons go under the name, not over it.
    const row = make.closest("li")!;
    expect(row).toHaveClass("flex-wrap");
    expect(within(row).getByText("Sam").parentElement).toHaveClass("min-w-[5rem]", "flex-1");
    fireEvent.click(make);
    expect(useBoardSessionStore.getState().session?.facilitators).toEqual(["sam-room"]);
    expect(
      screen.getByRole("img", { name: "co-facilitator" }).querySelector("[data-facilitator-star]")
    ).not.toBeNull();
    const remove = screen.getByRole("button", { name: "Remove co-facilitator: Sam" });
    expect(remove).toHaveTextContent(/^Remove$/);
    fireEvent.click(remove);
    expect(useBoardSessionStore.getState().session?.facilitators).toEqual([]);
    expect(screen.queryByRole("img", { name: "co-facilitator" })).toBeNull();
  });

  it("a guest sees who runs the board, starred, and no controls", () => {
    openBoardSession({ boardId: "b", selfId: "me", anchorOwnerId: "owner" });
    act(() => {
      receiveBoardSession(
        { ...defaultSession("b", "owner"), epoch: 1, facilitators: ["sam-room"] },
        "owner"
      );
    });
    publishPeople();
    render(<PeopleSheet open onClose={() => {}} />);
    expect(screen.getByRole("img", { name: "facilitator" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "co-facilitator" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /co-facilitator/ })).toBeNull();
  });
});

describe("the presence chips' co-facilitators (desktop, 1440 x 900)", () => {
  const PEOPLE = [
    { id: "me", name: "Me", color: "#111" },
    { id: "sam", name: "Sam", color: "#f80", roomId: "sam-room" },
  ];

  function chips(setFollowUserId = vi.fn()) {
    render(
      <PresenceChips
        members={PEOPLE}
        selfId="me"
        followUserId={null}
        setFollowUserId={setFollowUserId}
        camera={{ x: 0, y: 0, zoom: 1 }}
        size={{ w: 1440, h: 900 }}
        broadcastFocus={vi.fn()}
        selectionBbox={null}
        selection={[]}
        logActivity={vi.fn()}
      />
    );
    return setFollowUserId;
  }

  afterEach(() => closeBoardSession("b"));

  it("for the owner, a chip opens Follow and Make co-facilitator; the star and its name follow", () => {
    openBoardSession({ boardId: "b", selfId: "me", anchorOwnerId: "me" });
    const setFollow = chips();
    const open = (name: string) =>
      fireEvent.pointerDown(screen.getByRole("button", { name }), {
        button: 0,
        pointerType: "mouse",
      });
    open("Sam");
    act(() => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Make co-facilitator" }));
    });
    expect(useBoardSessionStore.getState().session?.facilitators).toEqual(["sam-room"]);
    open("Sam, co-facilitator");
    expect(screen.getByRole("menuitem", { name: "Remove co-facilitator" })).toBeInTheDocument();
    act(() => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Follow Sam" }));
    });
    expect(setFollow).toHaveBeenCalledWith("sam");
  });

  it("for anyone else, a chip follows, its facilitator named in it", () => {
    openBoardSession({ boardId: "b", selfId: "me", anchorOwnerId: "owner" });
    act(() => {
      receiveBoardSession(
        { ...defaultSession("b", "owner"), epoch: 1, facilitators: ["sam-room"] },
        "owner"
      );
    });
    const setFollow = chips();
    const chip = screen.getByRole("button", { name: "Follow Sam, co-facilitator" });
    expect(chip.querySelector("[data-facilitator-star]")).not.toBeNull();
    fireEvent.click(chip);
    expect(setFollow).toHaveBeenCalledWith("sam");
    expect(screen.queryByRole("menuitem")).toBeNull();
  });
});
