/**
 * Vote rounds and results (Canvas round 2, PR 11). The ambiguous Hide and
 * Reset are gone: a round runs Reveal, then "New round", on the widget, on
 * the desktop bar, and in the phone's Style and More sheets, a locked vote
 * included (using it, not editing it). Before the reveal the widget says
 * who has voted; after it, any tie, the average and median for a numeric
 * scale, and a Consensus badge. A scale is a preset or a comma list; a
 * change that clears votes offers an Undo, which brings them back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { stickyFixture, votingFixture } from "./object-fixtures";
import { stubBoardLayout } from "./touch-harness";

const undo = vi.hoisted(() => ({
  last: null as null | { label: string; revert: () => void },
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; apply: () => void; revert: () => void }) => {
    undo.last = a;
    a.apply();
    return "undo-toast";
  },
}));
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

import { VotingObject } from "@/app/(tools)/canvas/components/objects/voting-object";
import { PropertyPanel } from "@/app/(tools)/canvas/components/property-panel";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { BAR_BUDGET } from "@/app/(tools)/canvas/components/property-sections";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { BoardBottomRow } from "@/app/(tools)/canvas/components/thumb-dock";
import { BottomRowBar } from "@/app/(tools)/canvas/components/selection-action-bar";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { NO_SELECTION_ACTIONS } from "@/app/(tools)/canvas/hooks/use-selection-actions";
import { useBoardPeopleStore } from "@/app/(tools)/canvas/lib/board-people";
import { dismissBoardNote, getBoardNote } from "@/app/(tools)/canvas/lib/board-note";
import { NEW_ROUND_TOO_SOON_NOTE } from "@/app/(tools)/canvas/hooks/use-new-round-guard";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { toast } from "@/lib/utils/toast";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";
import type { WhiteboardObject, WhiteboardVoting } from "@/lib/stores/workspace-types";

const BOARD = "board-votes";
const FIB = ["1", "2", "3", "5", "8", "13", "?", "☕"];

afterEach(() => {
  cleanup();
  dismissBoardNote();
  useBoardPeopleStore.setState({ people: new Map(), key: "" });
});

/** The board's notes are said as the task ends (lib/board-note). */
const flushNotes = () =>
  act(async () => {
    await Promise.resolve();
  });

describe("the vote widget", () => {
  const people = () =>
    useBoardPeopleStore.setState({
      key: "test",
      people: new Map([
        ["me", { id: "me", name: "Mo", color: "#00f0ff" }],
        ["ana", { id: "ana", name: "Ana", color: "#a78bfa" }],
        ["sam", { id: "sam", name: "Sam", color: "#34d399" }],
      ]),
    });

  function widget(v: WhiteboardVoting) {
    const onUse = vi.fn();
    render(<VotingObject object={v} selected={false} selfId="me" onUse={onUse} />);
    return onUse;
  }

  it("has Reveal, and no Hide or Reset", () => {
    const onUse = widget(votingFixture({ options: FIB }));
    expect(screen.queryByRole("button", { name: /Hide/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reset votes" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New round" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reveal votes" }));
    expect(onUse).toHaveBeenCalledWith({ revealed: true });
  });

  it("once revealed, has New round: the next round, no ballots, hidden", () => {
    const onUse = widget(
      votingFixture({ options: FIB, revealed: true, round: 2, votes: { ana: "3" } })
    );
    expect(screen.queryByRole("button", { name: "Reveal votes" })).toBeNull();
    const next = screen.getByRole("button", { name: "New round" });
    expect(next).toHaveAttribute("data-board-control");
    expect(next).toHaveClass("min-touch-coarse");
    fireEvent.click(next);
    expect(onUse).toHaveBeenCalledWith({ votes: {}, revealed: false, round: 3 });
    // The round is the room's sync, never a counter: an undo moves it on too.
    expect(screen.queryByText(/Round \d/)).toBeNull();
  });

  it("a second press as Reveal turns into New round (a double-click) clears nothing, and says so", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(50_000);
    try {
      const onUse = vi.fn();
      const v = votingFixture({ options: FIB, votes: { ana: "3" } });
      const { rerender } = render(
        <VotingObject object={v} selected={false} selfId="me" onUse={onUse} />
      );
      fireEvent.click(screen.getByRole("button", { name: "Reveal votes" }));
      // Revealed here (or by a teammate): the same place is New round now.
      rerender(
        <VotingObject
          object={{ ...v, revealed: true }}
          selected={false}
          selfId="me"
          onUse={onUse}
        />
      );
      await flushNotes();
      expect(getBoardNote()).toBeNull();
      now.mockReturnValue(50_300);
      fireEvent.click(screen.getByRole("button", { name: "New round" }));
      expect(onUse).toHaveBeenCalledTimes(1);
      // Never dropped without a word (PR 17): the board says why, and
      // never to press New round again (this press was meant for Reveal).
      await flushNotes();
      expect(getBoardNote()?.text).toBe(NEW_ROUND_TOO_SOON_NOTE);
      expect(NEW_ROUND_TOO_SOON_NOTE).toBe("No new round: votes just revealed");
      dismissBoardNote();
      // A second on, it's a New round meant as one, with no note.
      now.mockReturnValue(51_100);
      fireEvent.click(screen.getByRole("button", { name: "New round" }));
      expect(onUse).toHaveBeenLastCalledWith({ votes: {}, revealed: false, round: 1 });
      await flushNotes();
      expect(getBoardNote()).toBeNull();
    } finally {
      now.mockRestore();
    }
  });

  it("before the reveal: who has voted, by face; never what, nor who hasn't", () => {
    people();
    widget(votingFixture({ options: FIB, votes: { ana: "3", sam: "13" } }));
    const footer = document.querySelector("[data-vote-footer]") as HTMLElement;
    expect(footer).toHaveTextContent("2 voted");
    expect(footer).not.toHaveTextContent("13");
    // Mo is in the room but may be a viewer, who can't vote: no face.
    expect(footer.querySelectorAll("[data-voter]")).toHaveLength(2);
    expect(within(footer).getByRole("img")).toHaveAccessibleName("Voted: Ana, Sam");
  });

  it("reads out the count and the results, never the faces as people come and go", () => {
    people();
    widget(votingFixture({ options: FIB, votes: { ana: "3" } }));
    const live = document.querySelector("[data-vote-footer] [aria-live]") as HTMLElement;
    expect(live).toHaveTextContent("1 voted");
    expect(within(live).queryByRole("img")).toBeNull();
    const said = live.innerHTML;
    act(() =>
      useBoardPeopleStore.setState({
        key: "joined",
        people: new Map([
          ["ana", { id: "ana", name: "Ana B", color: "#a78bfa" }],
          ["lee", { id: "lee", name: "Lee", color: "#f59e0b" }],
        ]),
      })
    );
    expect(live.innerHTML).toBe(said);
  });

  it("after the reveal: a tie, the average and the median", () => {
    widget(
      votingFixture({
        options: FIB,
        revealed: true,
        votes: { a: "3", b: "13", c: "3", d: "13", e: "?" },
      })
    );
    const footer = document.querySelector("[data-vote-footer]") as HTMLElement;
    expect(footer).toHaveTextContent("5 votes · Tie: 3, 13 · avg 8 · median 8");
    // A tie singles nobody out.
    for (const n of ["3", "13"]) {
      expect(
        screen.getByRole("button", { name: `Vote ${n} (2 votes)` }).style.background
      ).not.toContain("52, 211, 153");
    }
  });

  it("a consensus gets its badge", () => {
    widget(votingFixture({ options: FIB, revealed: true, votes: { a: "5", b: "5" } }));
    expect(document.querySelector("[data-vote-consensus]")).toHaveTextContent("Consensus: 5");
  });

  it("an old dot-vote scale's widget still takes and shows votes", () => {
    people();
    const onUse = widget(votingFixture({ options: ["+1", "+2", "+3"], votes: { ana: "+2" } }));
    for (const opt of ["+1", "+2", "+3"]) {
      expect(screen.getByRole("button", { name: `Vote ${opt}` })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("button", { name: "Vote +3" }));
    expect(onUse).toHaveBeenCalledWith({ votes: { ana: "+2", me: "+3" } });
  });
});

function renderBar(selection: WhiteboardObject[], lockedIds?: ReadonlySet<string>) {
  const onPatch = vi.fn();
  render(
    <BoardPortalHost>
      <PropertyPanel
        selection={selection}
        selectionBbox={{ x: 100, y: 200, w: 280, h: 180 }}
        camera={{ x: 0, y: 0, zoom: 1 }}
        viewportHeight={900}
        onPatch={onPatch}
        objectActions={{ ...NO_SELECTION_ACTIONS, toggleLock: vi.fn(), deleteSelected: vi.fn() }}
        lockedIds={lockedIds}
      />
    </BoardPortalHost>
  );
  return onPatch;
}

const tabStops = (root: HTMLElement) =>
  Array.from(
    root.querySelectorAll<HTMLElement>("button, input, select, textarea, [tabindex]")
  ).filter((el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled);

describe("the desktop bar (1440 x 900)", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
  });

  const bar = () => screen.getByRole("toolbar", { name: "Object properties" });

  it("Reveal votes, then New round, as one button that says what it does", () => {
    const v = votingFixture({ id: "v", options: FIB, votes: { a: "3" } });
    const onPatch = renderBar([v]);
    fireEvent.click(within(bar()).getByRole("button", { name: "Reveal votes" }));
    expect(onPatch).toHaveBeenLastCalledWith([{ id: "v", patch: { revealed: true } }]);
    cleanup();
    const shown = renderBar([{ ...v, revealed: true, round: 4 } as WhiteboardVoting]);
    fireEvent.click(within(bar()).getByRole("button", { name: "New round" }));
    expect(shown).toHaveBeenLastCalledWith([
      { id: "v", patch: { votes: {}, revealed: false, round: 5 } },
    ]);
  });

  it("Enter pressed twice on Reveal votes doesn't start a new round, and says so", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(50_000);
    try {
      const onPatch = vi.fn();
      const v = votingFixture({ id: "v", options: FIB, votes: { a: "3" } });
      const bar = (selection: WhiteboardObject[]) => (
        <BoardPortalHost>
          <PropertyPanel
            selection={selection}
            selectionBbox={{ x: 100, y: 200, w: 280, h: 180 }}
            camera={{ x: 0, y: 0, zoom: 1 }}
            viewportHeight={900}
            onPatch={onPatch}
            objectActions={{
              ...NO_SELECTION_ACTIONS,
              toggleLock: vi.fn(),
              deleteSelected: vi.fn(),
            }}
          />
        </BoardPortalHost>
      );
      const { rerender } = render(bar([v]));
      fireEvent.click(screen.getByRole("button", { name: "Reveal votes" }));
      rerender(bar([{ ...v, revealed: true } as WhiteboardVoting]));
      now.mockReturnValue(50_200);
      fireEvent.click(screen.getByRole("button", { name: "New round" }));
      expect(onPatch).toHaveBeenCalledTimes(1);
      expect(onPatch).toHaveBeenLastCalledWith([{ id: "v", patch: { revealed: true } }]);
      await flushNotes();
      expect(getBoardNote()?.text).toBe(NEW_ROUND_TOO_SOON_NOTE);
    } finally {
      now.mockRestore();
    }
  });

  it("New round on a revealed vote picked after a hidden one starts it straight away", () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(50_000);
    try {
      const onPatch = vi.fn();
      const a = votingFixture({ id: "a", options: FIB, votes: { x: "3" } });
      const b = votingFixture({ id: "b", options: FIB, votes: { y: "5" }, revealed: true });
      const bar = (selection: WhiteboardObject[]) => (
        <BoardPortalHost>
          <PropertyPanel
            selection={selection}
            selectionBbox={{ x: 100, y: 200, w: 280, h: 180 }}
            camera={{ x: 0, y: 0, zoom: 1 }}
            viewportHeight={900}
            onPatch={onPatch}
            objectActions={{
              ...NO_SELECTION_ACTIONS,
              toggleLock: vi.fn(),
              deleteSelected: vi.fn(),
            }}
          />
        </BoardPortalHost>
      );
      const { rerender } = render(bar([a]));
      expect(screen.getByRole("button", { name: "Reveal votes" })).toBeInTheDocument();
      // The same button, now B's New round: picked, not just revealed.
      rerender(bar([b]));
      now.mockReturnValue(50_300);
      fireEvent.click(screen.getByRole("button", { name: "New round" }));
      expect(onPatch).toHaveBeenLastCalledWith([
        { id: "b", patch: { votes: {}, revealed: false, round: 1 } },
      ]);
    } finally {
      now.mockRestore();
    }
  });

  it("keeps to its tab stops, the scale folded into one chip", () => {
    renderBar([votingFixture({ options: FIB })]);
    expect(tabStops(bar()).length).toBeLessThanOrEqual(BAR_BUDGET.voting);
    const chip = within(bar()).getByRole("button", { name: "Voting scale: Fib" });
    expect(chip).toBeVisible();
    // Named by what it shows, so "click Fib" finds it; the full name is its title.
    expect(chip).toHaveTextContent("Fib");
    expect(chip).toHaveAttribute("title", "Voting scale: Fibonacci scale");
  });

  it("keeps a vote made on the old Dot vote scale as its own options (PR 15)", async () => {
    // The scale's preset went with the board's dot vote on the stickies:
    // a vote that has its +1, +2, +3 says Custom and offers no Dot vote.
    renderBar([votingFixture({ options: ["+1", "+2", "+3"] })]);
    const chip = within(bar()).getByRole("button", { name: "Voting scale: Custom" });
    expect(chip).toHaveTextContent("Custom");
    fireEvent.click(chip);
    const pop = await screen.findByTestId("voting-scale-popover");
    expect(within(pop).queryByRole("button", { name: "Dot vote" })).toBeNull();
    expect(within(pop).getByRole("textbox", { name: /^Vote options/ })).toHaveValue("+1, +2, +3");
  });

  it("a preset or a comma list starts the next round with no votes", async () => {
    // Its default size, which holds either scale: only the options change.
    const box = { w: 280, h: 180 };
    const v = votingFixture({ id: "v", options: FIB, round: 1, votes: { a: "3" }, ...box });
    const onPatch = renderBar([v]);
    fireEvent.click(within(bar()).getByRole("button", { name: "Voting scale: Fib" }));
    const pop = await screen.findByTestId("voting-scale-popover");
    expect(within(pop).getByRole("button", { name: "Fibonacci scale" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    fireEvent.click(within(pop).getByRole("button", { name: "T-shirt sizes" }));
    expect(onPatch).toHaveBeenLastCalledWith([
      {
        id: "v",
        patch: { options: ["XS", "S", "M", "L", "XL"], votes: {}, revealed: false, round: 2 },
      },
    ]);
    fireEvent.click(within(bar()).getByRole("button", { name: "Voting scale: Fib" }));
    const field = within(await screen.findByTestId("voting-scale-popover")).getByRole("textbox", {
      name: "Vote options, separated by commas",
    });
    expect(field).toHaveValue(FIB.join(", "));
    fireEvent.change(field, { target: { value: "0, ½, 1, 2, , 1" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onPatch).toHaveBeenLastCalledWith([
      { id: "v", patch: { options: ["0", "½", "1", "2"], votes: {}, revealed: false, round: 2 } },
    ]);
  });

  it("Escape in the comma list sets nothing", async () => {
    const onPatch = renderBar([votingFixture({ id: "v", options: FIB })]);
    fireEvent.click(within(bar()).getByRole("button", { name: "Voting scale: Fib" }));
    const field = within(await screen.findByTestId("voting-scale-popover")).getByRole("textbox");
    field.focus();
    fireEvent.change(field, { target: { value: "yes, no" } });
    fireEvent.keyDown(field, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("voting-scale-popover")).toBeNull());
    expect(onPatch).not.toHaveBeenCalled();
  });

  it("a locked vote keeps its scale but still reveals and starts rounds", () => {
    const v = votingFixture({ id: "v", options: FIB, locked: true });
    const onPatch = renderBar([v], new Set(["v"]));
    expect(within(bar()).getByRole("group", { name: "Locked" })).toBeVisible();
    expect(within(bar()).queryByRole("button", { name: /^Voting scale/ })).toBeNull();
    fireEvent.click(within(bar()).getByRole("button", { name: "Reveal votes" }));
    expect(onPatch).toHaveBeenLastCalledWith([{ id: "v", patch: { revealed: true } }]);
  });
});

describe("on the board", () => {
  let restoreLayout: () => void;
  const vote = votingFixture({
    id: "v",
    boardId: BOARD,
    x: 100,
    y: 100,
    w: 280,
    h: 180,
    z: 1,
    options: FIB,
    votes: { ana: "3", sam: "5" },
  });
  const note = stickyFixture({ id: "s", boardId: BOARD, x: 500, y: 100, z: 2 });

  function setBoard(objects: WhiteboardObject[], selection: string[] = []) {
    useWorkspaceStore.setState({ whiteboardObjects: objects });
    useCanvasStore.setState({
      activeBoardId: BOARD,
      selection,
      tool: "select",
      editingObjectId: null,
      camera: { x: 0, y: 0, zoom: 1 },
      drag: null,
      resize: null,
      rotation: null,
      marquee: null,
      drawing: null,
      presentationFrameIndex: null,
    });
  }

  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    localStorage.clear();
    undo.last = null;
    vi.mocked(toast.info).mockClear();
    dismissBoardNote();
    useBoardChromeStore.setState({ sheet: null, selectMore: false });
  });

  afterEach(() => {
    cleanup();
    restoreLayout();
    localStorage.clear();
    document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
    useBoardChromeStore.setState({ sheet: null });
  });

  const objects = () =>
    (useWorkspaceStore.getState().whiteboardObjects ?? []).filter((o) => o.boardId === BOARD);
  const find = (id: string) => objects().find((o) => o.id === id);

  function renderBoard() {
    return render(
      <BoardPortalHost>
        <WhiteboardCanvas boardId={BOARD} />
        {/* A compact board's bottom row, as the canvas page mounts it. */}
        <BoardBottomRow side="right">
          <BottomRowBar role="editor" />
        </BoardBottomRow>
      </BoardPortalHost>
    );
  }

  it("a new scale that clears votes offers an Undo, which brings them back", async () => {
    setBoard([vote, note], ["v"]);
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Voting scale: Fib" }));
    const pop = await screen.findByTestId("voting-scale-popover");
    fireEvent.click(within(pop).getByRole("button", { name: "T-shirt sizes" }));
    expect(find("v")).toMatchObject({ options: ["XS", "S", "M", "L", "XL"], votes: {}, round: 1 });
    expect(undo.last?.label).toBe("New scale, 2 votes cleared");
    await act(async () => {
      undo.last!.revert();
      await Promise.resolve();
    });
    // The scale and the votes back, in the next round, so every peer takes it.
    expect(find("v")).toMatchObject({ options: FIB, votes: { ana: "3", sam: "5" }, round: 2 });
    // Said on the board, in its status slot, never as a toast.
    expect(toast.info).not.toHaveBeenCalled();
    const slot = screen.getByTestId("board-status-slot");
    expect(slot).toHaveAttribute("data-status", "note");
    expect(slot.firstElementChild).toHaveTextContent(/^Undone: changed a vote$/);
  });

  it("New round on the vote offers an Undo, which brings the round's votes back", () => {
    setBoard([{ ...vote, revealed: true }, note]);
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "New round" }));
    expect(find("v")).toMatchObject({ votes: {}, revealed: false, round: 1 });
    expect(undo.last?.label).toBe("New round, 2 votes cleared");
    act(() => undo.last!.revert());
    expect(find("v")).toMatchObject({ votes: { ana: "3", sam: "5" }, revealed: true, round: 2 });
  });

  it("a scale picked with no votes in offers nothing to undo in a toast", async () => {
    setBoard([{ ...vote, votes: {} }], ["v"]);
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: "Voting scale: Fib" }));
    const pop = await screen.findByTestId("voting-scale-popover");
    fireEvent.click(within(pop).getByRole("button", { name: "T-shirt sizes" }));
    expect(undo.last).toBeNull();
  });

  describe("on a phone (375 x 812)", () => {
    beforeEach(() => {
      localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
      Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
      Object.defineProperty(window, "innerHeight", { configurable: true, value: 812 });
    });

    const openMore = () =>
      fireEvent.click(
        within(screen.getByRole("toolbar", { name: "Selection" })).getByRole("button", {
          name: "More",
        })
      );

    it("the More sheet has the round's action, at 44 px", () => {
      let t = 50_000;
      const now = vi.spyOn(Date, "now").mockImplementation(() => t);
      try {
        setBoard([vote], ["v"]);
        renderBoard();
        openMore();
        const more = screen.getByTestId("more-sheet");
        const section = within(more).getByRole("region", { name: "Vote" });
        const reveal = within(section).getByRole("button", { name: "Reveal votes" });
        expect(reveal.className).toMatch(/min-h-11|h-11/);
        fireEvent.click(reveal);
        expect(find("v")).toMatchObject({ revealed: true });
        // Closed as it acts; opened again a moment on, the round's next action.
        t += 2_000;
        openMore();
        fireEvent.click(
          within(screen.getByTestId("more-sheet")).getByRole("button", { name: "New round" })
        );
        expect(find("v")).toMatchObject({ revealed: false, votes: {}, round: 1 });
      } finally {
        now.mockRestore();
      }
    });

    it("New round in the More sheet waits out a teammate's reveal landing under the thumb, and says so", async () => {
      let t = 50_000;
      const now = vi.spyOn(Date, "now").mockImplementation(() => t);
      try {
        setBoard([vote], ["v"]);
        renderBoard();
        openMore();
        expect(
          within(screen.getByTestId("more-sheet")).getByRole("button", { name: "Reveal votes" })
        ).toBeInTheDocument();
        // A co-facilitator's Reveal lands first: the tile is New round now.
        act(() => useWorkspaceStore.setState({ whiteboardObjects: [{ ...vote, revealed: true }] }));
        t += 300;
        fireEvent.click(
          within(screen.getByTestId("more-sheet")).getByRole("button", { name: "New round" })
        );
        // Taken as the Reveal it was meant for: the round stays, to be read.
        expect(find("v")).toMatchObject({ revealed: true, votes: { ana: "3", sam: "5" } });
        expect(undo.last).toBeNull();
        // The sheet closed on it, and the board's slot says why (PR 17).
        await flushNotes();
        expect(screen.getByTestId("board-status-slot")).toHaveTextContent(NEW_ROUND_TOO_SOON_NOTE);
        // A second on, New round is meant as one.
        t += 1_000;
        openMore();
        fireEvent.click(
          within(screen.getByTestId("more-sheet")).getByRole("button", { name: "New round" })
        );
        expect(find("v")).toMatchObject({ revealed: false, votes: {}, round: 1 });
      } finally {
        now.mockRestore();
      }
    });

    it("the Style sheet has the round and the scale as titled rows, 44 px, beside Amr", () => {
      setBoard([vote], ["v"]);
      renderBoard();
      act(() => useBoardChromeStore.getState().openSheet("style"));
      const sheet = screen.getByRole("dialog", { name: "Style" });
      // A bottom sheet, kept clear of Amr wherever he stands (canvas-sheet's data-amr-pass).
      expect(sheet).toHaveAttribute("data-sheet-placement", "bottom");
      expect(sheet).toHaveAttribute("data-amr-pass");
      const round = within(sheet).getByRole("region", { name: "Round" });
      expect(within(round).getByRole("button", { name: "Reveal votes" })).toHaveClass("min-h-11");
      const scale = within(sheet).getByRole("region", { name: "Scale" });
      for (const b of within(scale).getAllByRole("button")) expect(b).toHaveClass("min-h-11");
      const field = within(scale).getByRole("textbox", {
        name: "Vote options, separated by commas",
      });
      expect(field).toHaveClass("min-h-11", "w-full");
    });
  });
});
