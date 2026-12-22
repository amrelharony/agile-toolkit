import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const h = vi.hoisted(() => ({ fitRect: vi.fn(), me: { id: "u-me", name: "Amina" } }));
vi.mock("@/app/(tools)/canvas/hooks/use-canvas-shortcuts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(tools)/canvas/hooks/use-canvas-shortcuts")>()),
  useBoardViewApi: () => ({ fitRect: h.fitRect }),
}));
vi.mock("@/app/(tools)/canvas/lib/canvas-author", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(tools)/canvas/lib/canvas-author")>()),
  useCanvasAuthor: () => h.me,
}));

import { CommentsPanel } from "@/app/(tools)/canvas/components/comments-panel";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { pinnedThreads } from "@/app/(tools)/canvas/lib/comment-list";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardCommentThread } from "@/lib/stores/workspace-types";
import { stickyFixture } from "./object-fixtures";

const BOARD = "board-comments";
const said = (id: string, author: string, text: string, day: number, authorId?: string) => ({
  id,
  author,
  authorId,
  text,
  at: `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`,
});
const thread = (
  id: string,
  comments: WhiteboardCommentThread["comments"],
  extra: Partial<WhiteboardCommentThread> = {}
): WhiteboardCommentThread => ({ id, boardId: BOARD, x: 900, y: 900, comments, ...extra });

const demo = thread("t1", [said("a", "Sam", "Move the demo", 1)], { objectId: "s1" });
const budget = thread("t2", [
  said("b", "Lee", "Check the budget", 2),
  said("c", "Amina", "On it", 5, "u-me"),
]);
const done = thread("t3", [said("d", "Sam", "Fix the title", 3)], { resolved: true });
const empty = thread("t4", []);
const threads = [demo, budget, done, empty];
const sticky = stickyFixture({
  id: "s1",
  boardId: BOARD,
  x: 0,
  y: 0,
  w: 104,
  h: 104,
  content: "Demo",
});

const onClose = vi.fn();
const panel = (list = threads, canComment = true) =>
  render(
    <CommentsPanel threads={list} objects={[sticky]} canComment={canComment} onClose={onClose} />
  );
const rows = (name: string) =>
  within(screen.getByRole("list", { name }))
    .getAllByRole("listitem")
    .map((li) => li.textContent);

beforeEach(() => {
  h.fitRect.mockClear();
  onClose.mockClear();
  useWorkspaceStore.setState({ whiteboardCommentThreads: threads });
  useBoardChromeStore.setState({ commentFilter: "open", sheet: null, commentThreadId: null });
  useCanvasStore.setState({ tool: "select" });
});
afterEach(cleanup);

describe("the Comments panel", () => {
  it("lists the open threads, the last said first, with what they are on", () => {
    panel();
    const [first, second, ...rest] = rows("Open comments");
    expect(first).toContain("Check the budget");
    expect(first).toContain("1 reply");
    expect(second).toContain("Move the demo");
    expect(second).toContain("Sticky note: Demo");
    // A pin with nothing said in it yet isn't a comment.
    expect(rest).toEqual([]);
    expect(screen.getByRole("radio", { name: "Open 2" })).toBeChecked();
  });

  it("goes to the pin, on its object where that is now, and opens the thread", () => {
    panel();
    fireEvent.click(screen.getByRole("button", { name: /^Sam.*Move the demo/ }));
    expect(h.fitRect).toHaveBeenCalledWith({ x: -220, y: -140, w: 640, h: 480 }, 0, 1);
    expect(useBoardChromeStore.getState()).toMatchObject({
      sheet: "comments",
      commentThreadId: "t1",
    });
  });

  it("resolves a thread by name, keeping a reply that came in since", () => {
    panel();
    const late = { ...demo, comments: [...demo.comments, said("z", "Lee", "Done", 9)] };
    useWorkspaceStore.setState({ whiteboardCommentThreads: [late, budget, done] });
    fireEvent.click(screen.getByRole("button", { name: "Resolve: Move the demo" }));
    const now = useWorkspaceStore.getState().whiteboardCommentThreads!.find((t) => t.id === "t1")!;
    expect(now.resolved).toBe(true);
    expect(now.comments).toHaveLength(2);
  });

  it("lists the resolved ones, to reopen", () => {
    panel();
    fireEvent.click(screen.getByRole("radio", { name: "Resolved 1" }));
    expect(rows("Resolved comments")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Reopen: Fix the title" }));
    const now = useWorkspaceStore.getState().whiteboardCommentThreads!.find((t) => t.id === "t3")!;
    expect(now.resolved).toBe(false);
  });

  it("keeps the threads I have written in", () => {
    panel();
    fireEvent.click(screen.getByRole("button", { name: "I’m in" }));
    expect(rows("Open comments")).toHaveLength(1);
    expect(rows("Open comments")[0]).toContain("Check the budget");
  });

  it("a viewer reads; with no comments, someone who can is offered to add one", () => {
    panel(threads, false);
    expect(screen.queryByRole("button", { name: /^Resolve/ })).toBeNull();
    cleanup();
    panel([]);
    fireEvent.click(screen.getByRole("button", { name: "Add a comment" }));
    expect(useCanvasStore.getState().tool).toBe("comment");
  });
});

describe("the pins on the board", () => {
  it("leave out resolved threads, but the one being read, until the panel lists them", () => {
    const ids = (active: string | null, resolvedToo: boolean) =>
      pinnedThreads(threads, new Map([["s1", sticky]]), active, resolvedToo).map((t) => t.id);
    expect(ids(null, false)).toEqual(["t1", "t2", "t4"]);
    expect(ids("t3", false)).toEqual(["t1", "t2", "t3", "t4"]);
    expect(ids(null, true)).toEqual(["t1", "t2", "t3", "t4"]);
  });

  it("leave out those on something deleted, which the panel keeps with the resolved", () => {
    expect(pinnedThreads(threads, new Map(), null, false).map((t) => t.id)).toEqual(["t2", "t4"]);
    useBoardChromeStore.setState({ commentFilter: "resolved" });
    render(<CommentsPanel threads={threads} objects={[]} canComment onClose={onClose} />);
    expect(rows("Resolved comments")).toHaveLength(2);
    expect(rows("Resolved comments")[1]).toContain("On something deleted");
  });
});
