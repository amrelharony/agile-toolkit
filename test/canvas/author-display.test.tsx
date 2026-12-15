/**
 * Who wrote a sticky (Canvas round 2, PR 13). Before, nothing on the
 * board said. Now, where the board shows authors (the owner's "Show who
 * wrote stickies" in the Board menu, the board session's setting, on
 * unless a retro template made the board, and never in private writing):
 *
 * - with a mouse (1440 x 900), resting on a sticky for about 600 ms shows
 *   ONE tag over it, "by Sam", in screen space (just inside it where the
 *   toolbar is over its top edge); a press takes it away, and a finger
 *   never brings it;
 * - on a touch screen (a phone, 375 x 812, or a tablet), the selection's
 *   status reads "1 selected · by Sam";
 * - the selection's announcement says it ("…, by Sam, selected").
 *
 * The name is the one the sticky carries, else the room's name for its
 * maker; one's own sticky (made under one's room id) says "by you" on all
 * three, never a local visitor's "by Anonymous" (PR 17). Only the owner
 * sees the toggle.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { pointerAt, stubBoardLayout } from "./touch-harness";
import { stickyFixture } from "./object-fixtures";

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
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn() }),
}));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { ToolbarTop } from "@/app/(tools)/canvas/components/toolbar-top";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { AUTHOR_HOVER_MS } from "@/app/(tools)/canvas/components/author-tag";
import {
  applyTemplateDefaults,
  setShowAuthors,
} from "@/app/(tools)/canvas/hooks/use-board-session";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useBoardPeopleStore } from "@/app/(tools)/canvas/lib/board-people";
import { dismissBoardNote } from "@/app/(tools)/canvas/lib/board-note";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { defaultSession } from "@/lib/whiteboard/session";
import {
  changeBoardSession,
  closeBoardSession,
  openBoardSession,
  receiveBoardSession,
  useBoardSessionStore,
} from "@/lib/whiteboard/session-store";
import { RETRO_TEMPLATES } from "@/lib/whiteboard/template-pack";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";

const BOARD = "board-authors";

const bySam = stickyFixture({
  id: "sam-note",
  boardId: BOARD,
  x: 100,
  y: 100,
  w: 200,
  h: 160,
  createdBy: "sam-room",
  createdByName: "Sam",
}) as WhiteboardObject;
/** Made by Ana, with no name stamped on it: the room names her. */
const byAna = stickyFixture({
  id: "ana-note",
  boardId: BOARD,
  x: 400,
  y: 100,
  w: 200,
  h: 160,
  createdBy: "ana-room",
}) as WhiteboardObject;

/**
 * This person's own sticky (PR 17), made under their room id with no name
 * stamped: a local visitor's, whose presence name is "Anonymous".
 */
const mineAs = (me: string) =>
  stickyFixture({
    id: "my-note",
    boardId: BOARD,
    x: 650,
    y: 300,
    w: 120,
    h: 120,
    createdBy: me,
  }) as WhiteboardObject;

/** Puts this person's own sticky on the board, made under their room id. */
const addMine = () => {
  const me = useBoardSessionStore.getState().selfId;
  expect(me).toBeTruthy();
  act(() => useWorkspaceStore.setState({ whiteboardObjects: [bySam, byAna, mineAs(me!)] }));
};

let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  dismissBoardNote();
  useBoardChromeStore.setState({ sheet: null, selectMore: false });
  useWorkspaceStore.setState({
    whiteboardObjects: [bySam, byAna],
    whiteboards: [{ id: BOARD, name: "Board", createdAt: "2026-12-01", updatedAt: "2026-12-01" }],
  });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    presentationFrameIndex: null,
  });
});

afterEach(() => {
  cleanup();
  closeBoardSession(BOARD);
  restoreLayout();
  localStorage.clear();
  document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
  useCanvasStore.setState({ activeBoardId: null });
});

const renderBoard = () =>
  render(
    <BoardPortalHost>
      <WhiteboardCanvas boardId={BOARD} />
    </BoardPortalHost>
  );

const stickyEl = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-object-id="${id}"]`)!;

const rest = () => act(() => new Promise((r) => setTimeout(r, AUTHOR_HOVER_MS + 50)));

describe("with a mouse (1440 x 900)", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 900 });
  });

  it("resting on a sticky shows one tag over it, by its writer, after about 600 ms", async () => {
    renderBoard();
    fireEvent(stickyEl("sam-note"), pointerAt("pointermove", "mouse", 150, 150));
    await act(() => new Promise((r) => setTimeout(r, AUTHOR_HOVER_MS - 200)));
    expect(screen.queryByTestId("author-tag")).toBeNull();
    await rest();
    const tags = screen.getAllByTestId("author-tag");
    expect(tags).toHaveLength(1);
    expect(tags[0]).toHaveTextContent("by Sam");
    // Over the sticky's top edge, in screen space, and never in the way.
    expect(tags[0]).toHaveClass("pointer-events-none", "absolute", "-translate-y-full");
    expect(tags[0]).toHaveAttribute("data-place", "above");
    expect(tags[0]).toHaveStyle({ left: "100px", top: "96px" });
    // A press takes it away.
    fireEvent(stickyEl("sam-note"), pointerAt("pointerdown", "mouse", 150, 150, { buttons: 1 }));
    expect(screen.queryByTestId("author-tag")).toBeNull();
  });

  it("keeps clear of the toolbar and the tool rail: under them, it goes just inside the sticky", async () => {
    // The board's top bar (to 120 px) and its tool rail (to 60 px), as
    // the canvas page has them over the board.
    const chrome = (edge: string, rect: Partial<DOMRect>) => {
      const el = document.createElement("div");
      el.setAttribute("data-board-chrome", edge);
      el.dataset.rect = JSON.stringify(rect);
      document.body.appendChild(el);
      return el;
    };
    const bar = chrome("top", {
      left: 0,
      top: 0,
      right: 800,
      bottom: 120,
      width: 800,
      height: 120,
    });
    const rail = chrome("left", {
      left: 0,
      top: 0,
      right: 60,
      bottom: 600,
      width: 60,
      height: 600,
    });
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(function (
      this: HTMLElement
    ) {
      const own = this.dataset.rect ? (JSON.parse(this.dataset.rect) as Partial<DOMRect>) : {};
      return {
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 800,
        bottom: 600,
        width: 800,
        height: 600,
        ...own,
      } as DOMRect;
    });
    // Sam's sticky at (20, 100) on screen: its top edge under the bar,
    // its left under the rail.
    useCanvasStore.setState({ camera: { x: 80, y: 0, zoom: 1 } });
    renderBoard();
    fireEvent(stickyEl("sam-note"), pointerAt("pointermove", "mouse", 150, 150));
    await rest();
    // Measured as the tag came: gone now, so no later test meets them.
    bar.remove();
    rail.remove();
    const tag = screen.getByTestId("author-tag");
    expect(tag).toHaveAttribute("data-place", "inside");
    expect(tag).not.toHaveClass("-translate-y-full");
    expect(tag).toHaveStyle({ left: "64px", top: "124px" });
  });

  it("names a writer the sticky has no name for as the room knows them", async () => {
    useBoardPeopleStore.setState({
      key: "test",
      people: new Map([
        ["ana-p", { id: "ana-p", name: "Ana", color: "#a78bfa", roomId: "ana-room" }],
      ]),
      byRoomId: new Map([
        ["ana-room", { id: "ana-p", name: "Ana", color: "#a78bfa", roomId: "ana-room" }],
      ]),
    });
    renderBoard();
    // The board publishes its own people as it mounts: Ana joins them.
    act(() =>
      useBoardPeopleStore.setState({
        byRoomId: new Map([
          ["ana-room", { id: "ana-p", name: "Ana", color: "#a78bfa", roomId: "ana-room" }],
        ]),
      })
    );
    fireEvent(stickyEl("ana-note"), pointerAt("pointermove", "mouse", 450, 150));
    await rest();
    expect(screen.getByTestId("author-tag")).toHaveTextContent("by Ana");
  });

  it("never comes for a finger", async () => {
    renderBoard();
    fireEvent(stickyEl("sam-note"), pointerAt("pointermove", "touch", 150, 150));
    await rest();
    expect(screen.queryByTestId("author-tag")).toBeNull();
  });

  it("is off where the owner turned authors off, and in private writing", async () => {
    renderBoard();
    act(() => void setShowAuthors(false));
    fireEvent(stickyEl("sam-note"), pointerAt("pointermove", "mouse", 150, 150));
    await rest();
    expect(screen.queryByTestId("author-tag")).toBeNull();
    // On again, but private writing on (PR 16's slot): still nobody named.
    act(
      () =>
        void changeBoardSession({
          settings: { showAuthors: true },
          privateWriting: { id: "w1", startedBy: "owner" },
        })
    );
    fireEvent(stickyEl("ana-note"), pointerAt("pointermove", "mouse", 450, 150));
    fireEvent(stickyEl("sam-note"), pointerAt("pointermove", "mouse", 150, 150));
    await rest();
    expect(screen.queryByTestId("author-tag")).toBeNull();
  });

  it("the selection's announcement says who wrote the one sticky selected (Tab, a screen reader)", () => {
    renderBoard();
    const said = () =>
      screen.getByRole("application").querySelector('[role="status"][aria-live="polite"]');
    act(() => useCanvasStore.getState().setSelection(["sam-note"]));
    expect(said()).toHaveTextContent(/, by Sam, selected$/);
    act(() => void setShowAuthors(false));
    expect(said()).toHaveTextContent(/selected$/);
    expect(said()).not.toHaveTextContent("by Sam");
  });

  it("says 'by you' over one's own sticky and in its announcement, never a nameless 'by Anonymous' (PR 17)", async () => {
    renderBoard();
    addMine();
    fireEvent(stickyEl("my-note"), pointerAt("pointermove", "mouse", 700, 350));
    await rest();
    expect(screen.getByTestId("author-tag")).toHaveTextContent(/^by you$/);
    const said = () =>
      screen.getByRole("application").querySelector('[role="status"][aria-live="polite"]');
    act(() => useCanvasStore.getState().setSelection(["my-note"]));
    expect(said()).toHaveTextContent(/, by you, selected$/);
    // A teammate's keeps their name.
    act(() => useCanvasStore.getState().setSelection(["sam-note"]));
    expect(said()).toHaveTextContent(/, by Sam, selected$/);
  });

  it("the owner's Board menu has Show who wrote stickies; a guest's board none", () => {
    openBoardSession({ boardId: BOARD, selfId: "me", anchorOwnerId: "me" });
    render(<ToolbarTop />);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Board" }), {
      button: 0,
      pointerType: "mouse",
    });
    const item = screen.getByRole("menuitemcheckbox", { name: "Show who wrote stickies" });
    expect(item).toHaveAttribute("aria-checked", "true");
    act(() => {
      fireEvent.click(item);
    });
    expect(useBoardSessionStore.getState().session?.settings.showAuthors).toBe(false);
    cleanup();
    closeBoardSession(BOARD);

    openBoardSession({ boardId: BOARD, selfId: "gus", anchorOwnerId: "me" });
    receiveBoardSession(defaultSession(BOARD, "me"), "me");
    render(<ToolbarTop />);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Board" }), {
      button: 0,
      pointerType: "mouse",
    });
    expect(screen.queryByRole("menuitemcheckbox", { name: "Show who wrote stickies" })).toBeNull();
  });
});

describe("on a phone (375 x 812)", () => {
  beforeEach(() => {
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 812 });
  });

  const slot = () => screen.getByTestId("board-status-slot");

  it("the selection's status says who wrote the one sticky selected", () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["sam-note"]));
    expect(slot()).toHaveAttribute("data-status", "selection");
    expect(slot().firstElementChild).toHaveTextContent(/^1 selected · by Sam$/);
    act(() => useCanvasStore.getState().setSelection(["sam-note", "ana-note"]));
    expect(slot().firstElementChild).toHaveTextContent(/^2 selected$/);
  });

  it("the selection's status says 'by you' for one's own sticky (PR 17)", () => {
    renderBoard();
    addMine();
    act(() => useCanvasStore.getState().setSelection(["my-note"]));
    expect(slot()).toHaveAttribute("data-status", "selection");
    expect(slot().firstElementChild).toHaveTextContent(/^1 selected · by you$/);
  });

  it("says only the count where the board hides authors", () => {
    renderBoard();
    act(() => void setShowAuthors(false));
    act(() => useCanvasStore.getState().setSelection(["sam-note"]));
    expect(slot().firstElementChild).toHaveTextContent(/^1 selected$/);
  });
});

describe("on a tablet (768 x 1024, a touch screen, not compact)", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 768 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 1024 });
    // (pointer: coarse) alone: the compact board's media want a low height too.
    vi.spyOn(window, "matchMedia").mockImplementation(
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
  });
  afterEach(() => vi.restoreAllMocks());

  it("a finger has no hover: the selection's status says who wrote the one sticky selected", () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["sam-note"]));
    const slot = screen.getByTestId("board-status-slot");
    expect(slot).toHaveAttribute("data-status", "selection");
    expect(slot.firstElementChild).toHaveTextContent(/^1 selected · by Sam$/);
    // Two selected: nothing of the compact board's count, as before.
    act(() => useCanvasStore.getState().setSelection(["sam-note", "ana-note"]));
    expect(screen.queryByTestId("board-status-slot")).toBeNull();
  });
});

describe("the setting's start", () => {
  it("is off on a board a retro template made, and never over the owner's own choice", () => {
    const retro = RETRO_TEMPLATES[0];
    expect(retro.defaults?.showAuthors).toBe(false);
    openBoardSession({ boardId: BOARD, selfId: "me", anchorOwnerId: "me" });
    expect(applyTemplateDefaults(BOARD, retro.defaults)).toBe(true);
    expect(useBoardSessionStore.getState().session?.settings.showAuthors).toBe(false);
    closeBoardSession(BOARD);
    openBoardSession({ boardId: BOARD, selfId: "me", anchorOwnerId: "me" });
    setShowAuthors(true);
    expect(applyTemplateDefaults(BOARD, retro.defaults)).toBe(false);
    expect(useBoardSessionStore.getState().session?.settings.showAuthors).toBe(true);
    // Another board's template, or one with no settings: nothing.
    expect(applyTemplateDefaults("another", retro.defaults)).toBe(false);
    expect(applyTemplateDefaults(BOARD, undefined)).toBe(false);
  });
});
