/**
 * What a vote is for: an estimate, a yes or no, or a pick from a list. A
 * vote just placed asks; its question and options follow the answer, and
 * its question opens to be typed over. The kind shows in the options
 * alone, so every client agrees on it.
 */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { makeVote } from "@/app/(tools)/canvas/lib/create-object";
import {
  CHOICE_DEFAULT_OPTIONS,
  VOTE_KINDS,
  voteHeight,
  voteKindOf,
  voteKindPatch,
  voteOptionsPatch,
} from "@/app/(tools)/canvas/lib/vote-kinds";
import { parseVoteOptions } from "@/app/(tools)/canvas/lib/vote-stats";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardVoting } from "@/lib/stores/workspace-types";

const BOARD = "board-kinds";
let restore: () => void = () => {};
beforeEach(() => {
  restore = stubBoardLayout();
  localStorage.clear();
  useBoardChromeStore.setState({ voteSetupId: null, keepToolLocked: false, sheet: null });
  useWorkspaceStore.setState({ whiteboardObjects: [] });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "voting",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
  });
});
afterEach(() => {
  cleanup();
  restore();
});

const vote = () =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
    (o): o is WhiteboardVoting => o.type === "voting"
  )!;
const board = () => screen.getByRole("application");
function place() {
  render(
    <BoardPortalHost>
      <WhiteboardCanvas boardId={BOARD} />
    </BoardPortalHost>
  );
  fireEvent(board(), pointerAt("pointerdown", "mouse", 400, 300));
  fireEvent(board(), pointerAt("pointerup", "mouse", 400, 300));
}
const chooser = () => screen.queryByRole("group", { name: "What kind of vote?" });

describe("a new vote", () => {
  it("asks what kind it is, and opens its question once that's picked", () => {
    place();
    // On every other screen it's a vote already: an estimate.
    expect(voteKindOf(vote().options)).toBe("estimate");
    const kinds = within(chooser()!).getAllByRole("button");
    expect(kinds.map((b) => b.textContent)).toEqual([
      expect.stringMatching(/^Estimate/),
      expect.stringMatching(/^Yes or no/),
      expect.stringMatching(/^Pick one/),
    ]);
    expect(screen.queryByRole("button", { name: "Vote 5" })).toBeNull();
    fireEvent.click(kinds[1]);
    expect(vote()).toMatchObject({ options: ["Yes", "No"], question: "Do we agree?" });
    expect(chooser()).toBeNull();
    expect(screen.getByRole("textbox", { name: "Vote question" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Vote Yes" }));
    expect(Object.values(vote().votes)).toEqual(["Yes"]);
  });

  it("still asks after the finger's tap that places it, whose click lands on its middle", () => {
    place();
    const yesNo = within(chooser()!).getByRole("button", { name: /^Yes or no/ });
    fireEvent.click(yesNo, { detail: 1 });
    expect(chooser()).not.toBeNull();
    expect(voteKindOf(vote().options)).toBe("estimate");
    // A press of its own picks.
    fireEvent(yesNo, pointerAt("pointerdown", "touch", 400, 300));
    fireEvent(yesNo, pointerAt("pointerup", "touch", 400, 300));
    fireEvent.click(yesNo, { detail: 1 });
    expect(vote().options).toEqual(["Yes", "No"]);
  });

  it("stays the estimate it is when it's left without an answer", () => {
    place();
    act(() => useCanvasStore.getState().setSelection([]));
    expect(chooser()).toBeNull();
    expect(screen.getByRole("button", { name: "Vote 5" })).toBeInTheDocument();
    // Picked up again, it doesn't ask again.
    act(() => useCanvasStore.getState().setSelection([vote().id]));
    expect(chooser()).toBeNull();
  });

  it("becomes a list from the bar, its options one a line, commas and all", async () => {
    place();
    fireEvent.click(within(chooser()!).getByRole("button", { name: /^Pick one/ }));
    act(() => useCanvasStore.setState({ editingObjectId: null }));
    fireEvent.click(screen.getByRole("button", { name: "Vote: Pick one" }));
    const field = await screen.findByRole("textbox", { name: "Vote options, one a line" });
    expect(field).toHaveValue(CHOICE_DEFAULT_OPTIONS.join("\n"));
    fireEvent.change(field, { target: { value: "Cairo, in March\nOnline\n\nLater\nNever" } });
    fireEvent.keyDown(field, { key: "Enter", ctrlKey: true });
    expect(vote().options).toEqual(["Cairo, in March", "Online", "Later", "Never"]);
    // As tall as four rows need.
    expect(vote().h).toBe(voteHeight(vote().options, vote().w));
  });

  it("shows a list's results as each row's share", () => {
    const v = makeVote(
      { boardId: BOARD, z: 1, id: "v" },
      { x: 200, y: 200 },
      {
        options: ["Cairo office", "Online"],
      }
    );
    useWorkspaceStore.setState({
      whiteboardObjects: [
        {
          ...v,
          revealed: true,
          votes: { a: "Online", b: "Online", c: "Online", d: "Cairo office" },
        },
      ],
    });
    useCanvasStore.setState({ tool: "select" });
    render(<WhiteboardCanvas boardId={BOARD} />);
    expect(screen.getByRole("button", { name: "Vote Online (3 votes)" })).toHaveTextContent(
      "3 · 75%"
    );
    expect(screen.getByRole("button", { name: "Vote Cairo office (1 vote)" })).toHaveTextContent(
      "1 · 25%"
    );
  });

  it("cuts a long question, option and result to the lines the vote has room for", () => {
    const options = ["The long idea nobody could shorten ".repeat(3).trim(), "B", "C"];
    const question =
      "Which of these ideas should we try first in the next sprint, and why? ".repeat(3);
    const v = { ...makeVote({ boardId: BOARD, z: 1, id: "v" }, { x: 200, y: 200 }, { options }) };
    const h = voteHeight(options, v.w);
    const show = (height: number) =>
      act(() =>
        useWorkspaceStore.setState({
          whiteboardObjects: [
            { ...v, question, h: height, revealed: true, votes: { a: options[0], b: "B" } },
          ],
        })
      );
    show(h);
    useCanvasStore.setState({ tool: "select" });
    render(<WhiteboardCanvas boardId={BOARD} />);
    const asked = () => screen.getByTitle(question.trim(), { exact: false });
    expect(asked()).toHaveStyle({ WebkitLineClamp: "2" });
    // The whole of an option is read out, and shown on its button's title.
    const option = screen.getByRole("button", { name: `Vote ${options[0]} (1 vote)` });
    expect(option).toHaveAttribute("title", options[0]);
    expect(within(option).getByText(options[0])).toHaveClass("line-clamp-2");
    expect(screen.getByText(/^2 votes · Tie: /)).toHaveClass("line-clamp-2");
    // A taller vote has room for more of the question.
    show(h + 48);
    expect(asked()).toHaveStyle({ WebkitLineClamp: "5" });
  });
});

describe("lib/vote-kinds", () => {
  it("reads the kind from the options", () => {
    for (const k of VOTE_KINDS) expect(voteKindOf(k.options)).toBe(k.id);
    expect(voteKindOf(["XS", "S", "M", "L", "XL"])).toBe("estimate");
    expect(voteKindOf(["+1", "+2", "+3"])).toBe("estimate");
    expect(voteKindOf(["yes", "No", "Abstain"])).toBe("yesNo");
    expect(voteKindOf(["Yes", "No", "Next sprint"])).toBe("choice");
  });

  it("keeps a question somebody wrote, and starts the next round", () => {
    const v = makeVote({ boardId: BOARD, z: 1 }, { x: 0, y: 0 }, { question: "Ship on Friday?" });
    const voted = { ...v, votes: { a: "5" }, revealed: true, round: 2 };
    const patch = voteKindPatch(voted, "yesNo")!;
    expect(patch).toMatchObject({ options: ["Yes", "No"], votes: {}, revealed: false, round: 3 });
    expect(patch).not.toHaveProperty("question");
    expect(voteKindPatch(voted, "estimate")).toBeNull();
  });

  it("only ever grows for longer options", () => {
    const v = makeVote({ boardId: BOARD, z: 1 }, { x: 0, y: 0 });
    expect(voteOptionsPatch({ ...v, h: 600 }, ["One here", "Two here"])).not.toHaveProperty("h");
    expect(
      voteOptionsPatch(
        v,
        Array.from({ length: 9 }, (_, i) => `Option ${i}`)
      ).h
    ).toBe(92 + 9 * 44);
  });

  it("reads one option a line", () => {
    expect(parseVoteOptions(" a, b \r\n\nc\na, b", "line")).toEqual(["a, b", "c"]);
  });
});
