/**
 * The board's drawers as board sheets (PR 6 of the mobile-first Canvas
 * plan): the comment thread, the AI insights, Activity and the card's
 * details are the chrome store's one sheet, so they open one at a time and
 * one Escape closes just the one open. They stay the board's (its state,
 * its handlers) but render into the board's portal host, out of the board
 * viewport's stacking context. On a phone the thread and Activity are half
 * sheets (modal, a scrim), the AI a half sheet that isn't modal, so the
 * board under it stays in use; wider screens keep the right-hand panel.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { cardFixture, stickyFixture } from "./object-fixtures";
import { stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { ActivityStream } from "@/app/(tools)/canvas/components/activity-stream";
import { CommentDrawer } from "@/app/(tools)/canvas/components/comment-drawer";
import { DIALOG_MAX_H, HEADER_END } from "@/app/(tools)/canvas/components/board-dialog-frame";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { PANEL_EDGES } from "@/app/(tools)/canvas/components/canvas-sheet";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { COMPACT_BOARD_MEDIA } from "@/lib/layout/breakpoints";

const BOARD = "board-1";
const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 1 });
const c1 = cardFixture({ id: "c1", boardId: BOARD, x: 300, y: 100, z: 2 });
const thread = {
  id: "t1",
  boardId: BOARD,
  x: 50,
  y: 50,
  comments: [{ id: "c1", author: "Sam", text: "Why?", at: "2026-01-01T09:00:00Z" }],
};

const realMatchMedia = window.matchMedia;
function compactBoard() {
  window.matchMedia = ((query: string) => ({
    matches: query === COMPACT_BOARD_MEDIA,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

const chrome = () => useBoardChromeStore.getState();
const commentSheet = () => screen.queryByRole("dialog", { name: /comment thread/i });
const aiSheet = () => screen.queryByRole("dialog", { name: /AI Insights/ });

let restoreLayout: () => void;
let frames: ReturnType<typeof stubFrames>;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  frames = stubFrames();
  useWorkspaceStore.setState({
    whiteboardObjects: [s1, c1],
    whiteboardCommentThreads: [thread],
  });
  useCanvasStore.setState({
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    marquee: null,
    presentationFrameIndex: null,
    showAIPanel: false,
  });
  useBoardChromeStore.setState({
    sheet: null,
    sheetFocus: true,
    commentThreadId: null,
    cardDetailId: null,
    selectMore: false,
    findOpen: false,
  });
});

afterEach(() => {
  cleanup();
  window.matchMedia = realMatchMedia;
  frames.restore();
  restoreLayout();
  useCanvasStore.setState({ showAIPanel: false });
});

describe("the board's drawers, one at a time", () => {
  it("opens a comment thread as the board's sheet, and a card's details in its place", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => chrome().openCommentThread("t1"));
    expect(commentSheet()).toBeInTheDocument();
    act(() => chrome().openCardDetail("c1"));
    expect(commentSheet()).toBeNull();
    expect(screen.getByRole("dialog", { name: "Card details" })).toBeInTheDocument();
    expect(chrome()).toMatchObject({ sheet: "cardDetail", commentThreadId: null });
  });

  it("hides the AI panel under another sheet, its synced flag left on, and brings it back after", () => {
    useCanvasStore.setState({ showAIPanel: true });
    render(<WhiteboardCanvas boardId={BOARD} />);
    expect(aiSheet()).toBeInTheDocument();
    // Restored on load: it opened without taking focus from the board.
    expect(aiSheet()!.contains(document.activeElement)).toBe(false);
    act(() => chrome().openCommentThread("t1"));
    expect(aiSheet()).toBeNull();
    expect(commentSheet()).toBeInTheDocument();
    expect(useCanvasStore.getState().showAIPanel).toBe(true);
    act(() => chrome().openCommentThread(null));
    expect(aiSheet()).toBeInTheDocument();
  });

  it("Escape closes the thread and keeps the selection", () => {
    useCanvasStore.setState({ selection: ["s1"] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => chrome().openCommentThread("t1"));
    const close = screen.getByRole("button", { name: "Close thread" });
    close.focus();
    fireEvent.keyDown(close, { key: "Escape" });
    expect(commentSheet()).toBeNull();
    expect(chrome().sheet).toBeNull();
    expect(useCanvasStore.getState().selection).toEqual(["s1"]);
  });

  it("an Escape in the reply field leaves the thread open", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => chrome().openCommentThread("t1"));
    const reply = screen.getByRole("textbox", { name: "Reply" });
    reply.focus();
    fireEvent.keyDown(reply, { key: "Escape" });
    expect(commentSheet()).toBeInTheDocument();
  });

  it("an Escape in the AI panel's topic field leaves the panel (and its synced flag) on", () => {
    useCanvasStore.setState({ showAIPanel: true });
    render(<WhiteboardCanvas boardId={BOARD} />);
    const topic = within(aiSheet()!).getByRole("textbox", { name: "Brainstorm topic" });
    act(() => topic.focus());
    fireEvent.change(topic, { target: { value: "Q3 retro themes" } });
    fireEvent.keyDown(topic, { key: "Escape" });
    expect(aiSheet()).toBeInTheDocument();
    expect(topic).toHaveValue("Q3 retro themes");
    expect(useCanvasStore.getState().showAIPanel).toBe(true);
  });

  it("with the AI panel open, an Escape on the board is the board's: it clears the selection", () => {
    useCanvasStore.setState({ showAIPanel: true, selection: ["s1"] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    const board = screen.getByRole("application");
    act(() => board.focus());
    fireEvent.keyDown(board, { key: "Escape" });
    expect(useCanvasStore.getState().selection).toEqual([]);
    expect(aiSheet()).toBeInTheDocument();
    expect(useCanvasStore.getState().showAIPanel).toBe(true);
    // From inside the panel it closes the panel.
    const close = within(aiSheet()!).getByRole("button", { name: "Close AI insights" });
    act(() => close.focus());
    fireEvent.keyDown(close, { key: "Escape" });
    expect(aiSheet()).toBeNull();
    expect(useCanvasStore.getState().showAIPanel).toBe(false);
  });

  it("closes the thread and the card's details when the board changes", () => {
    const { rerender } = render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => chrome().openCommentThread("t1"));
    rerender(<WhiteboardCanvas boardId="board-2" />);
    expect(chrome()).toMatchObject({ sheet: null, commentThreadId: null });
  });

  it("keeps the AI panel under the presentation, as it always was", () => {
    useCanvasStore.setState({ showAIPanel: true, presentationFrameIndex: 0 });
    render(<WhiteboardCanvas boardId={BOARD} />);
    expect(aiSheet()).toBeNull();
    act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
    expect(aiSheet()).toBeInTheDocument();
  });
});

describe("the drawers in the board's portal host", () => {
  it("render out of the board viewport, into the host", async () => {
    render(
      <BoardPortalHost>
        <WhiteboardCanvas boardId={BOARD} />
      </BoardPortalHost>
    );
    const host = document.querySelector<HTMLElement>("[data-board-portal-host]")!;
    expect(host).toBeTruthy();
    act(() => chrome().openCommentThread("t1"));
    const sheet = await screen.findByRole("dialog", { name: /comment thread/i });
    expect(host.contains(sheet)).toBe(true);
    expect(screen.getByRole("application").contains(sheet)).toBe(false);

    act(() => chrome().openCardDetail("c1"));
    const card = screen.getByRole("dialog", { name: "Card details" });
    expect(host.contains(card)).toBe(true);
    expect(screen.getByRole("application").contains(card)).toBe(false);
  });

  it("a card's details open below the site's top bar, no taller than the room left", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => chrome().openCardDetail("c1"));
    const card = screen.getByRole("dialog", { name: "Card details" });
    // As the board's other dialogs (BoardDialogFrame): the bar stacks over the
    // backdrop, and in a short window it covered this one's Close.
    expect(card.parentElement!.getAttribute("style")).toContain(`top: ${HEADER_END}`);
    expect(card.getAttribute("style")).toContain(`max-height: ${DIALOG_MAX_H}`);
  });

  it("the board viewport is its own stacking context", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    expect(screen.getByRole("application")).toHaveClass("isolate");
  });
});

describe("the drawers on a wider screen", () => {
  it("keep the right-hand panel, between the board's top bars and the bottom one", () => {
    useCanvasStore.setState({ showAIPanel: true });
    render(<WhiteboardCanvas boardId={BOARD} />);
    const ai = aiSheet()!;
    expect(ai).toHaveAttribute("data-sheet-placement", "panel");
    // Its edges are worked out (canvas-sheet.test) from how tall the bars are.
    expect(ai).toHaveClass(
      "right-3",
      "[--bar-above:4.5rem]",
      "[--bar-below:4.25rem]",
      "pointer-coarse:[--bar-above:5rem]",
      "pointer-coarse:[--bar-below:4.75rem]"
    );
    expect(ai.style.top).toBe(PANEL_EDGES.top);
    expect(ai.style.bottom).toBe(PANEL_EDGES.bottom);
    act(() => chrome().openCommentThread("t1"));
    expect(commentSheet()).toHaveAttribute("data-sheet-placement", "panel");
    expect(screen.queryByTestId("canvas-sheet-scrim")).toBeNull();
    cleanup();

    render(<ActivityStream boardId={BOARD} onClose={() => {}} />);
    const activity = screen.getByRole("dialog", { name: "Board activity" });
    expect(activity).toHaveAttribute("data-sheet-placement", "panel");
    expect(activity).toHaveClass("w-[min(18.75rem,calc(100vw-1.5rem))]");
  });

  it("a new comment in a short window is on to its field, and the buttons that fit", async () => {
    const into = vi.fn(function (this: Element) {});
    const had = Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView");
    Element.prototype.scrollIntoView = into;
    // jsdom has no layout: the panel's scroller is 111 px, and holds this much.
    let holds = 187;
    const isScroller = (el: Element) => el.hasAttribute("data-sheet-scroll");
    const spies = [
      vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (
        this: Element
      ) {
        return isScroller(this) ? 111 : 0;
      }),
      vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function (
        this: Element
      ) {
        return isScroller(this) ? holds : 0;
      }),
    ];
    const open = async () => {
      const thread = { id: "new", boardId: BOARD, x: 0, y: 0, comments: [] };
      render(<CommentDrawer thread={thread} onClose={() => {}} />);
      const field = screen.getByRole("textbox");
      await waitFor(() => expect(field).toHaveFocus());
      return field;
    };
    try {
      const field = await open();
      expect(into.mock.contexts).toEqual([field.closest("[data-sheet-footer]")]);
      expect(into).toHaveBeenCalledWith({ block: "nearest" });
      cleanup();
      // With room for all of it nothing moves.
      into.mockClear();
      holds = 111;
      await open();
      expect(into).not.toHaveBeenCalled();
    } finally {
      for (const spy of spies) spy.mockRestore();
      if (had) Object.defineProperty(Element.prototype, "scrollIntoView", had);
      else delete (Element.prototype as Partial<Element>).scrollIntoView;
    }
  });
});

describe("the comment thread in a narrow or short sheet", () => {
  it("lets the resolved badge go under its title, not over All comments", () => {
    render(<CommentDrawer thread={{ ...thread, resolved: true }} onClose={() => {}} />);
    const title = screen.getByText("resolved").parentElement!;
    expect(title).toHaveTextContent(/^Thread\s*resolved$/);
    expect(title).toHaveClass("flex", "flex-wrap");
    expect(title.closest("h2")).not.toBeNull();
  });

  it("hangs its list of teammates from the sheet's footer, or its foot, never from inside it", () => {
    const had = useWorkspaceStore.getState().teamMembers;
    useWorkspaceStore.setState({ teamMembers: [{ id: "tm_1", name: "Alex Doe" }] as never });
    try {
      render(<CommentDrawer thread={thread} onClose={() => {}} />);
      fireEvent.change(screen.getByRole("textbox", { name: "Reply" }), {
        target: { value: "Over to @al" },
      });
      const list = screen.getByRole("listbox", { name: "Mention a teammate" });
      expect(within(list).getByRole("option", { name: /Alex Doe/ })).toBeInTheDocument();
      expect(list).toHaveClass("absolute");
      // Where the two scroll as one, a box in there would hold it, and cut it off
      // (canvas-sheet.test has the footer's own).
      const between: string[] = [];
      const foot = list.closest("[data-sheet-footer]")!;
      for (let el = list.parentElement!; el !== foot; el = el.parentElement!) {
        between.push(...Array.from(el.classList));
      }
      expect(between).not.toHaveLength(0);
      for (const held of ["relative", "absolute", "fixed", "sticky"]) {
        expect(between).not.toContain(held);
      }
    } finally {
      useWorkspaceStore.setState({ teamMembers: had });
    }
  });
});

describe("the drawers on a phone", () => {
  it("a comment thread is a half sheet with a scrim, its reply pinned under the list", () => {
    compactBoard();
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => chrome().openCommentThread("t1"));
    const sheet = commentSheet()!;
    expect(sheet).toHaveAttribute("data-sheet-placement", "bottom");
    expect(sheet).toHaveAttribute("data-sheet-size", "half");
    expect(screen.getByTestId("canvas-sheet-scrim")).toBeInTheDocument();
    const reply = within(sheet).getByRole("textbox", { name: "Reply" });
    expect(reply.closest("[data-sheet-body]")).toBeNull();
    // Its buttons wrap: in a narrow sheet, or large text, Delete was cut off.
    const buttons = within(sheet).getByRole("button", { name: "Delete" }).parentElement!;
    expect(buttons).toContainElement(within(sheet).getByRole("button", { name: "Resolve" }));
    expect(buttons).toHaveClass("flex-wrap");
    // Armed it is still one word: with two the row wrapped there, and the
    // button moved out from under the finger.
    const del = within(buttons).getByRole("button", { name: "Delete" });
    fireEvent.click(del);
    expect(del).toHaveAccessibleName("Confirm delete");
    expect(del).toHaveTextContent(/^Confirm$/);
    // A tap on the scrim closes it.
    fireEvent.click(screen.getByTestId("canvas-sheet-scrim"));
    expect(chrome().sheet).toBeNull();
  });

  it("the AI is its own half sheet, not modal, and a laptop's synced flag doesn't open it", () => {
    compactBoard();
    useCanvasStore.setState({ showAIPanel: true });
    render(<WhiteboardCanvas boardId={BOARD} />);
    expect(aiSheet()).toBeNull();
    act(() => chrome().openSheet("ai"));
    const ai = aiSheet()!;
    expect(ai).toHaveAttribute("data-sheet-placement", "bottom");
    expect(ai).toHaveAttribute("data-sheet-size", "half");
    expect(screen.queryByTestId("canvas-sheet-scrim")).toBeNull();
    // The flag for the user's other screens is left as it was.
    expect(useCanvasStore.getState().showAIPanel).toBe(true);
  });

  it("Activity is a half sheet with a scrim", () => {
    compactBoard();
    render(<ActivityStream boardId={BOARD} onClose={() => {}} />);
    const activity = screen.getByRole("dialog", { name: "Board activity" });
    expect(activity).toHaveAttribute("data-sheet-placement", "bottom");
    expect(screen.getByTestId("canvas-sheet-scrim")).toBeInTheDocument();
  });
});
