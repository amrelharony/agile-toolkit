import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

/**
 * A board comment says who wrote it and when, in the reader's own time.
 * Every reply used to say "You", for everyone who read it (the name came
 * from a localStorage key nothing wrote), and its time was the ISO
 * string's UTC hours. Now the writer is the board's presence identity
 * (lib/canvas-author), with their room id beside the name.
 */

import { CommentDrawer, commentTime } from "@/app/(tools)/canvas/components/comment-drawer";
import { setCanvasAuthorForTest } from "@/app/(tools)/canvas/lib/canvas-author";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardCommentThread } from "@/lib/stores/workspace-types";

const thread = (comments: WhiteboardCommentThread["comments"] = []): WhiteboardCommentThread => ({
  id: "t1",
  boardId: "b1",
  x: 0,
  y: 0,
  comments,
});

beforeEach(() => {
  useWorkspaceStore.setState({ whiteboardCommentThreads: [thread()] });
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  setCanvasAuthorForTest(null);
});

const live = () =>
  useWorkspaceStore.getState().whiteboardCommentThreads?.find((t) => t.id === "t1");

function reply(text: string) {
  fireEvent.change(screen.getByRole("textbox", { name: /^(Comment|Reply)$/ }), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole("button", { name: /^(Comment|Reply)$/ }));
}

describe("a reply's writer", () => {
  it("is the board's presence name, with their room id", () => {
    setCanvasAuthorForTest({ id: "room-user-1", name: "Mona Lisa" });
    const { rerender } = render(<CommentDrawer thread={thread()} onClose={() => {}} />);
    reply("Looks good");
    const [c] = live()!.comments;
    expect(c).toMatchObject({ author: "Mona Lisa", authorId: "room-user-1", text: "Looks good" });
    // The board hands the drawer the thread as it is now.
    rerender(<CommentDrawer thread={live()!} onClose={() => {}} />);
    expect(within(screen.getByTestId("comment-drawer")).getByText("Mona Lisa")).toBeInTheDocument();
  });

  it("is Anonymous, as presence calls them, with no name of their own", () => {
    setCanvasAuthorForTest({ id: "room-user-2" });
    render(<CommentDrawer thread={thread()} onClose={() => {}} />);
    reply("Hi");
    expect(live()!.comments[0]).toMatchObject({ author: "Anonymous", authorId: "room-user-2" });
    expect(screen.queryByText("You")).toBeNull();
  });

  it("is shown as written for a reply someone else left", () => {
    setCanvasAuthorForTest({ id: "me", name: "Me" });
    const at = "2026-12-13T09:05:00.000Z";
    render(
      <CommentDrawer
        thread={thread([{ id: "c1", author: "Ada", authorId: "ada", text: "First", at }])}
        onClose={() => {}}
      />
    );
    expect(screen.getByText("Ada")).toBeInTheDocument();
    const time = screen.getByText(commentTime(at));
    expect(time.tagName).toBe("TIME");
    expect(time).toHaveAttribute("dateTime", at);
  });
});

describe("commentTime", () => {
  it("gives today's reply its local time, and an older one its date too", () => {
    const at = "2026-12-13T09:05:00.000Z";
    const sameDay = new Date(new Date(at).getTime() + 60_000);
    expect(commentTime(at, sameDay)).toBe(
      new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    );
    const later = new Date(new Date(at).getTime() + 3 * 86_400_000);
    expect(commentTime(at, later)).toBe(
      new Date(at).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    );
  });

  it("is blank for a time it can't read", () => {
    expect(commentTime("not a time")).toBe("");
  });
});
