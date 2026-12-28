/**
 * Duplicating a board: everything on it in the same places on a board of its
 * own, joined up with itself and not with the original; what belongs to the
 * original (its comments, its votes, its session) stays there.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";

const h = vi.hoisted(() => ({ log: vi.fn(), success: vi.fn() }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: h.log }),
}));
vi.mock("@/lib/utils/toast", () => ({ toast: { success: h.success } }));

import { BoardsSheet } from "@/app/(tools)/canvas/components/boards-sheet";
import { useBoardManagement } from "@/app/(tools)/canvas/hooks/use-board-management";
import { copyName, copyOfBoard } from "@/app/(tools)/canvas/lib/duplicate-board";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Whiteboard, WhiteboardObject } from "@/lib/stores/workspace-types";

const NOW = "2026-12-22T00:00:00.000Z";
const LATER = "2026-12-23T00:00:00.000Z";
const board = (id: string, name: string, extra: Partial<Whiteboard> = {}): Whiteboard => ({
  id,
  name,
  createdAt: NOW,
  updatedAt: NOW,
  ...extra,
});
const thing = (o: Record<string, unknown>): WhiteboardObject =>
  ({
    boardId: "wb_a",
    x: 0,
    y: 0,
    w: 100,
    h: 80,
    z: 1,
    version: 3,
    createdAt: NOW,
    updatedAt: NOW,
    ...o,
  }) as unknown as WhiteboardObject;
const sticky = (id: string, o: Record<string, unknown> = {}) =>
  thing({ id, type: "sticky", content: id, color: "#fde68a", ...o });

const copy = (objects: WhiteboardObject[], author = { id: "me" }) =>
  copyOfBoard(board("wb_a", "Retro"), objects, {
    id: "wb_new",
    name: "Retro copy",
    now: LATER,
    author,
  });

describe("a board's copy", () => {
  it("has the same things in the same places, in frames and arrows of its own", () => {
    const { board: made, objects } = copy([
      thing({ id: "f", type: "frame", label: "Wins", x: 40, y: 60, w: 600, h: 400, order: 2 }),
      sticky("s1", { x: 80, y: 90, frameId: "f", dotVotes: 4, createdBy: "bo" }),
      sticky("s2", { x: 300, y: 90, frameId: "f" }),
      thing({ id: "c", type: "connector", fromId: "s1", toId: "s2", stroke: "#fff" }),
      thing({ id: "gone", type: "connector", fromId: "s1", toId: "deleted", stroke: "#fff" }),
    ]);
    expect(made).toMatchObject({ id: "wb_new", name: "Retro copy", createdAt: LATER });
    expect(objects).toHaveLength(4);
    const [f, s1, s2, c] = objects;
    expect(f).toMatchObject({ type: "frame", x: 40, y: 60, order: 2, boardId: "wb_new" });
    expect(f.id).not.toBe("f");
    expect(s1).toMatchObject({ x: 80, y: 90, frameId: f.id, createdBy: "me" });
    expect(s1).not.toHaveProperty("dotVotes");
    expect(s2.frameId).toBe(f.id);
    expect(c).toMatchObject({ fromId: s1.id, toId: s2.id });
  });

  it("asks its votes again, and leaves the original's as they are", () => {
    const vote = thing({
      id: "v",
      type: "voting",
      question: "Where to next?",
      options: ["Cairo", "Aswan"],
      votes: { bo: "Cairo", me: "Aswan" },
      revealed: true,
      round: 3,
    });
    const [made] = copy([vote]).objects;
    expect(made).toMatchObject({
      question: "Where to next?",
      options: ["Cairo", "Aswan"],
      votes: {},
      revealed: false,
    });
    // A new vote's first round, not the original's fourth.
    expect(made).not.toHaveProperty("round");
    expect(vote).toMatchObject({ votes: { bo: "Cairo", me: "Aswan" }, revealed: true, round: 3 });
  });

  it("leaves the session and teammates' private notes on the original", () => {
    const made = copyOfBoard(
      board("wb_a", "Retro", { template: "retro", session: { owner: "bo" } as never }),
      [sticky("theirs", { privateBy: "bo" }), sticky("mine", { privateBy: "me" })],
      { id: "wb_new", name: "Retro copy", now: LATER, author: { id: "me" } }
    );
    expect(made.board).not.toHaveProperty("session");
    expect(made.board.template).toBe("retro");
    expect(made.objects.map((o) => (o as { content: string }).content)).toEqual(["mine"]);
  });

  it("lets a live board on the copy build its own cards, arrows to them included", () => {
    const { objects } = copy([
      thing({
        id: "live",
        type: "kanban",
        label: "Sprint 4",
        columns: ["To do"],
        sourceRef: { tool: "sprint", entityId: "sp4" },
      }),
      thing({ id: "live__st1", type: "card", title: "Pay by card" }),
      sticky("note"),
      thing({ id: "c", type: "connector", fromId: "note", toId: "live__st1", stroke: "#fff" }),
    ]);
    expect(objects.map((o) => o.type)).toEqual(["kanban", "sticky", "connector"]);
    const [live, note, c] = objects;
    expect(c).toMatchObject({ fromId: note.id, toId: `${live.id}__st1` });
  });

  it("is named after the original, and never like another board", () => {
    expect(copyName("Retro", ["Retro"])).toBe("Retro copy");
    expect(copyName("Retro", ["Retro", "Retro copy"])).toBe("Retro copy 2");
    expect(copyName("Retro copy", ["Retro", "Retro copy"])).toBe("Retro copy 2");
    expect(copyName("Retro copy 2", ["Retro copy 2"])).toBe("Retro copy");
  });
});

describe("the boards", () => {
  const before = useWorkspaceStore.getState();
  beforeEach(() => {
    h.log.mockClear();
    h.success.mockClear();
    useWorkspaceStore.setState({
      whiteboards: [board("wb_a", "Retro"), board("wb_b", "Planning")],
      whiteboardObjects: [sticky("s1"), sticky("s2", { x: 200 })],
      whiteboardCommentThreads: [{ id: "t", boardId: "wb_a", x: 0, y: 0, comments: [] }],
    });
    useCanvasStore.getState().setActiveBoard("wb_a");
  });
  afterEach(() => {
    cleanup();
    useWorkspaceStore.setState(before);
    useCanvasStore.getState().setActiveBoard(null);
  });

  it("Duplicate opens the copy, leaves the original as it was, and says so", () => {
    const { result } = renderHook(() => useBoardManagement());
    act(() => result.current.duplicateBoard());
    const s = useWorkspaceStore.getState();
    const id = useCanvasStore.getState().activeBoardId!;
    expect(result.current.board).toMatchObject({ id, name: "Retro copy" });
    expect(s.whiteboardObjects!.filter((o) => o.boardId === id)).toHaveLength(2);
    expect(s.whiteboardObjects!.filter((o) => o.boardId === "wb_a").map((o) => o.id)).toEqual([
      "s1",
      "s2",
    ]);
    expect(s.whiteboardCommentThreads).toHaveLength(1);
    expect(h.success).toHaveBeenCalledWith("You’re on Retro copy", {
      description: "The comments stay on the original.",
    });
  });

  it("are listed with a picture and how much is on each", () => {
    const onClose = vi.fn();
    render(<BoardsSheet open onClose={onClose} />);
    const list = screen.getByRole("list", { name: "Your boards" });
    const [retro, planning] = within(list).getAllByRole("button");
    expect(retro).toHaveTextContent("Retro2 objects");
    expect(retro).toHaveAttribute("aria-current", "true");
    expect(retro.querySelectorAll("[data-template-thumbnail] svg > *")).toHaveLength(2);
    expect(planning).toHaveTextContent("PlanningEmpty");
    fireEvent.click(planning);
    expect(useCanvasStore.getState().activeBoardId).toBe("wb_b");
    expect(onClose).toHaveBeenCalled();
  });
});
