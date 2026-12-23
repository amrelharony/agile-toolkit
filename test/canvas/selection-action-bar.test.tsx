/**
 * A compact board's selection bar (PR 9 of the mobile-first Canvas plan).
 * While an editor has something selected with the Select tool, it takes
 * the thumb dock's slot on the bottom row: [Style] [Edit] [Duplicate]
 * [More], set apart [Delete]; a mind-map node has Add child where
 * Duplicate goes, and several objects have no Edit. Its slots run the
 * board's own handlers. Focus moves across the swap both ways, never to
 * <body>. Commenters and viewers never get it. Its More sheet has the
 * rest, grouped by what the selection is.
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
import {
  cardFixture,
  embedFixture,
  frameFixture,
  imageFixture,
  mindMapNodeFixture,
  shapeFixture,
  stickyFixture,
} from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));
// The More sheet with Export as PNG starts fetching the image library (lib/whiteboard/export).
const h = vi.hoisted(() => ({ preload: vi.fn() }));
vi.mock("@/lib/whiteboard/export", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/whiteboard/export")>()),
  preloadImageExport: h.preload,
}));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { BoardBottomRow } from "@/app/(tools)/canvas/components/thumb-dock";
import {
  BottomRowBar,
  SELECTION_MIDDLE_REM,
  SELECTION_SHOW_FROM,
  SELECTION_SLOT_SHOW,
  canEditSelection,
  selectionBarSlots,
} from "@/app/(tools)/canvas/components/selection-action-bar";
import { DOCK_EDGE_REM } from "@/app/(tools)/canvas/lib/thumb-dock-layout";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import type { ExportBoard } from "@/app/(tools)/canvas/hooks/use-board-export";
import { useOpenCanvasActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { DOCK_ROW_HIDDEN_ATTR } from "@/app/(tools)/canvas/hooks/use-board-bottom-row";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { ROVING_TOOLBAR_ATTR } from "@/lib/whiteboard/keyboard";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";

const BOARD = "board-bar";
const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100 });
const r1 = shapeFixture("rect", { id: "r1", boardId: BOARD, x: 400, y: 100, w: 100, h: 100 });
const img = imageFixture({ id: "img", boardId: BOARD, x: 100, y: 400 });
const root = mindMapNodeFixture({ id: "m1", boardId: BOARD, x: 500, y: 400, mindMapId: "m1" });
const frame = frameFixture({ id: "f1", boardId: BOARD, x: 900, y: 100 });
const card = cardFixture({ id: "c1", boardId: BOARD, x: 900, y: 500 });

let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
  useBoardChromeStore.setState({
    selectMore: false,
    keepToolLocked: false,
    keepProportions: null,
    boardPointer: null,
    sheet: null,
    frameAloneId: null,
  });
  useWorkspaceStore.setState({ whiteboardObjects: [s1, r1, img, root, frame, card] });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    resize: null,
    rotation: null,
    marquee: null,
    drawing: null,
    presentationFrameIndex: null,
    frameBookmarks: {},
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
  useBoardChromeStore.setState({ sheet: null });
  restoreLayout();
});

/** The page's compact bottom row, as canvas-client lays it out. */
function Row({ role }: { role: "editor" | "commenter" | "viewer" }) {
  const styleOpen = useBoardChromeStore((s) => s.sheet === "style");
  return (
    <BoardBottomRow hidden={styleOpen}>
      <BottomRowBar role={role} />
    </BoardBottomRow>
  );
}

function renderBoard(role: "editor" | "commenter" | "viewer" = "editor", onExport?: ExportBoard) {
  return render(
    <BoardPortalHost>
      <div data-testid="stage">
        <WhiteboardCanvas
          boardId={BOARD}
          readOnly={role !== "editor"}
          canComment={role === "commenter"}
          onExport={onExport}
        />
        <Row role={role} />
      </div>
    </BoardPortalHost>
  );
}

const select = (...ids: string[]) => act(() => useCanvasStore.getState().setSelection(ids));
const bar = () => screen.getByRole("toolbar", { name: "Selection" });
const queryBar = () => screen.queryByRole("toolbar", { name: "Selection" });
const barRow = () => bar().closest<HTMLElement>("[data-board-dock-row]")!;
const dock = () => screen.queryByRole("toolbar", { name: "Board tools" });
const slotNames = () =>
  within(bar())
    .getAllByRole("button")
    .map((b) => b.getAttribute("aria-label"));
const ids = () => (useWorkspaceStore.getState().whiteboardObjects ?? []).map((o) => o.id);

describe("selectionBarSlots", () => {
  it("gives one object Style, Edit, Duplicate, More and Delete", () => {
    expect(selectionBarSlots([s1])).toEqual(["style", "edit", "duplicate", "more", "delete"]);
  });
  it("puts Add child in Duplicate's place for a mind-map node", () => {
    expect(selectionBarSlots([root])).toEqual(["style", "edit", "addChild", "more", "delete"]);
  });
  it("has no Edit for several objects", () => {
    expect(selectionBarSlots([s1, r1])).toEqual(["style", "duplicate", "more", "delete"]);
  });
  it("lets Edit open only one unlocked object with text", () => {
    expect(canEditSelection([s1])).toBe(true);
    expect(canEditSelection([img])).toBe(false);
    expect(canEditSelection([{ ...s1, locked: true }])).toBe(false);
    expect(canEditSelection([s1, r1])).toBe(false);
  });
});

describe("which of the bar's slots fit", () => {
  /** The slots that can go, showing in the row of a board `w` px wide at a `remPx` root. */
  const shown = (w: number, remPx = 16) => {
    const rem = w / remPx - 2 * DOCK_EDGE_REM;
    return {
      edit: rem >= SELECTION_SHOW_FROM.edit,
      middle: rem >= SELECTION_SHOW_FROM.middle,
      middleNoEdit: rem >= SELECTION_SHOW_FROM.middleNoEdit,
    };
  };

  it("counts the middle slot's wider box and the gap before Delete, as the classes say", () => {
    // Four 44 px slots, Delete's 4 px gap; then a 60 px Duplicate. With no
    // Edit (several objects), Style, a 60 px Duplicate, More and Delete.
    expect(SELECTION_SHOW_FROM).toEqual({ edit: 12.25, middle: 16.125, middleNoEdit: 13.25 });
    expect(SELECTION_MIDDLE_REM).toBe(3.75);
    expect(SELECTION_SLOT_SHOW.edit).toBe(`hidden @[${SELECTION_SHOW_FROM.edit}rem]:flex`);
    expect(SELECTION_SLOT_SHOW.middle).toBe(`hidden @[${SELECTION_SHOW_FROM.middle}rem]:flex`);
    expect(SELECTION_SLOT_SHOW.middleNoEdit).toBe(
      `hidden @[${SELECTION_SHOW_FROM.middleNoEdit}rem]:flex`
    );
  });

  it("keeps all five on any phone, and Style, More and Delete at 200% text", () => {
    for (const w of [320, 360, 375, 390]) {
      expect(shown(w)).toEqual({ edit: true, middle: true, middleNoEdit: true });
      // 358 px at 390 is 11.2rem, short of Edit's 12.25 (the three left
      // take 9.375).
      expect(shown(w, 32)).toEqual({ edit: false, middle: false, middleNoEdit: false });
    }
  });

  it("gives Duplicate and Add child the wide slot, their names inside it", () => {
    render(
      <BoardPortalHost>
        <WhiteboardCanvas boardId={BOARD} />
        <Row role="editor" />
      </BoardPortalHost>
    );
    select("s1");
    expect(within(bar()).getByRole("button", { name: "Duplicate" })).toHaveClass("w-[3.75rem]");
    expect(within(bar()).getByRole("button", { name: "Duplicate" })).not.toHaveClass("w-11");
    select("m1");
    expect(within(bar()).getByRole("button", { name: "Add child" })).toHaveClass("w-[3.75rem]");
    for (const name of ["Style", "Edit", "More", "Delete"]) {
      expect(within(bar()).getByRole("button", { name })).toHaveClass("w-11");
    }
  });
});

describe("the selection bar on a compact board", () => {
  it("takes the dock's slot while something is selected, and gives it back", () => {
    renderBoard();
    expect(dock()).not.toBeNull();
    expect(queryBar()).toBeNull();
    select("s1");
    expect(dock()).toBeNull();
    const b = bar();
    // The dock's place in the row, as a roving toolbar, its room counted.
    expect(barRow()).toContainElement(b);
    expect(b).toHaveAttribute(ROVING_TOOLBAR_ATTR);
    expect(b).toHaveAttribute("data-board-chrome", "bottom");
    expect(slotNames()).toEqual(["Style", "Edit", "Duplicate", "More", "Delete"]);
    // 44 px slots (Duplicate's wider, for its name) with their names under
    // the icons.
    for (const slot of within(b).getAllByRole("button")) {
      const name = slot.getAttribute("aria-label")!;
      expect(slot).toHaveClass(name === "Duplicate" ? "w-[3.75rem]" : "w-11", "h-12");
      expect(slot).toHaveTextContent(name);
    }
    // Delete is set apart, in the danger colour.
    expect(within(b).getByRole("button", { name: "Delete" })).toHaveClass("ml-1", "text-danger");
    // It stands for the one selected: no line over it says so again.
    expect(screen.queryByTestId("board-status-slot")).toBeNull();
    select();
    expect(queryBar()).toBeNull();
    expect(dock()).not.toBeNull();
  });

  it("has a note's colours over it, a tap each, and none over a shape", () => {
    renderBoard();
    select("s1");
    const strip = within(barRow()).getByTestId("selection-strip");
    fireEvent.click(within(strip).getByRole("button", { name: "Sticky colour Pink" }));
    const now = useWorkspaceStore.getState().whiteboardObjects!.find((o) => o.id === "s1");
    expect(now).toMatchObject({ color: "#fbcfe8" });
    // It stays selected, to try another.
    expect(useCanvasStore.getState().selection).toEqual(["s1"]);
    select("r1");
    expect(screen.queryByTestId("selection-strip")).toBeNull();
  });

  it("drops Edit, then Duplicate, as the row narrows, as the dock drops its slots", () => {
    renderBoard();
    select("s1");
    expect(within(bar()).getByRole("button", { name: "Edit" })).toHaveClass(
      ...SELECTION_SLOT_SHOW.edit.split(" ")
    );
    expect(within(bar()).getByRole("button", { name: "Duplicate" })).toHaveClass(
      ...SELECTION_SLOT_SHOW.middle.split(" ")
    );
    for (const name of ["Style", "More", "Delete"]) {
      expect(within(bar()).getByRole("button", { name })).toHaveClass("flex");
    }
  });

  it("shows a frame's Delete as Delete, in its 44 px slot, and names what stays", () => {
    // "Delete frame" is wider than the slot: it would run into More's name.
    renderBoard();
    select("f1");
    const del = within(bar()).getByRole("button", { name: "Delete frame, its contents stay" });
    expect(del).toHaveClass("w-11");
    expect(del).toHaveTextContent(/^Delete$/);
    expect(del).toHaveAttribute("title", "Delete frame, its contents stay");
    const frame2 = frameFixture({ id: "f2", boardId: BOARD, x: 1400, y: 100 });
    act(() =>
      useWorkspaceStore.setState({ whiteboardObjects: [s1, r1, img, root, frame, card, frame2] })
    );
    select("f1", "f2");
    expect(
      within(bar()).getByRole("button", { name: "Delete frames, their contents stay" })
    ).toHaveTextContent(/^Delete$/);
  });

  it("has Add child for a mind-map node, and it adds one", () => {
    renderBoard();
    select("m1");
    expect(slotNames()).toEqual(["Style", "Edit", "Add child", "More", "Delete"]);
    const before = ids().length;
    fireEvent.click(within(bar()).getByRole("button", { name: "Add child" }));
    expect(ids().length).toBe(before + 1);
  });

  it("has no Edit for several objects, and Duplicate copies them", () => {
    renderBoard();
    select("s1", "r1");
    expect(slotNames()).toEqual(["Style", "Duplicate", "More", "Delete"]);
    expect(screen.getByTestId("board-status-slot")).toHaveTextContent("2 selected");
    // With no Edit beside it, Duplicate fits a narrower row than with.
    const duplicate = within(bar()).getByRole("button", { name: "Duplicate" });
    expect(duplicate).toHaveClass(...SELECTION_SLOT_SHOW.middleNoEdit.split(" "));
    expect(duplicate).not.toHaveClass(SELECTION_SLOT_SHOW.middle.split(" ")[1]);
    const before = ids().length;
    fireEvent.click(within(bar()).getByRole("button", { name: "Duplicate" }));
    expect(ids().length).toBe(before + 2);
  });

  it("crops a picture where Edit goes, disables Edit for an object with no text, and opens the editor for one with text", () => {
    const video = embedFixture({ id: "e1", boardId: BOARD, x: 100, y: 700 });
    useWorkspaceStore.setState((s) => ({
      whiteboardObjects: [...(s.whiteboardObjects ?? []), video],
    }));
    renderBoard();
    select("img");
    expect(within(bar()).queryByRole("button", { name: "Edit" })).toBeNull();
    fireEvent.click(within(bar()).getByRole("button", { name: "Crop" }));
    expect(screen.getByRole("group", { name: /^Crop the picture/ })).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    select("e1");
    expect(within(bar()).getByRole("button", { name: "Edit" })).toBeDisabled();
    select("s1");
    fireEvent.click(within(bar()).getByRole("button", { name: "Edit" }));
    expect(useCanvasStore.getState().editingObjectId).toBe("s1");
  });

  it("opens the Style peek and the More sheet, saying so", () => {
    renderBoard();
    select("s1");
    const style = within(bar()).getByRole("button", { name: "Style" });
    expect(style).toHaveAttribute("aria-haspopup", "dialog");
    expect(style).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(style);
    expect(useBoardChromeStore.getState().sheet).toBe("style");
    // The peek takes the row's place, marked so its room is measured
    // again as it comes back.
    expect(barRow()).toHaveClass("hidden");
    expect(barRow()).not.toHaveClass("flex");
    expect(barRow()).toHaveAttribute(DOCK_ROW_HIDDEN_ATTR);
    act(() => useBoardChromeStore.getState().closeSheet());
    expect(barRow()).not.toHaveAttribute(DOCK_ROW_HIDDEN_ATTR);
    fireEvent.click(within(bar()).getByRole("button", { name: "More" }));
    expect(useBoardChromeStore.getState().sheet).toBe("more");
    expect(screen.getByRole("dialog", { name: "More actions" })).toBeInTheDocument();
  });

  it("Delete runs the board's delete, and focus moves to the dock that comes back", () => {
    renderBoard();
    select("s1");
    const del = within(bar()).getByRole("button", { name: "Delete" });
    del.focus();
    fireEvent.click(del);
    expect(ids()).not.toContain("s1");
    expect(queryBar()).toBeNull();
    // The dock's first slot, not <body>.
    expect(document.activeElement).toBe(within(dock()!).getByRole("button", { name: "Select" }));
  });

  it("Delete is off for what its user locked, which it would pass by, and says why", () => {
    const map = frameFixture({
      id: "map",
      boardId: BOARD,
      x: 100,
      y: 700,
      w: 600,
      h: 300,
      sourceRef: { tool: "story-mapper", entityId: "story-map" },
    });
    const mapCard = cardFixture({ id: "map__c1", boardId: BOARD, x: 120, y: 760, locked: true });
    const note = { ...s1, id: "s9", locked: true };
    useWorkspaceStore.setState({ whiteboardObjects: [s1, map, mapCard, note] });
    renderBoard();
    select("s9");
    const del = () => within(bar()).getByRole("button", { name: "Delete" });
    expect(del()).toBeDisabled();
    expect(del()).toHaveAttribute("title", "Unlock to delete");
    // With an unlocked one, it deletes that.
    select("s9", "s1");
    expect(del()).toBeEnabled();
    // A live board's card stays on: its Delete says where to change it.
    select("map__c1");
    expect(del()).toBeEnabled();
  });

  it("takes focus from the dock as a selection brings it in", () => {
    renderBoard();
    const selectSlot = within(dock()!).getByRole("button", { name: "Select" });
    selectSlot.focus();
    select("s1");
    expect(document.activeElement).toBe(within(bar()).getByRole("button", { name: "Style" }));
  });

  it("leaves focus be when it wasn't in the bar", () => {
    renderBoard();
    select("s1");
    const boardEl = screen.getByRole("application");
    boardEl.focus();
    select();
    expect(document.activeElement).toBe(boardEl);
  });

  it("gives the row back to the dock when its objects go, though their ids stay selected", () => {
    const edit = renderHook(() => useOpenCanvasActions());
    renderBoard();
    select("s1");
    fireEvent.click(within(bar()).getByRole("button", { name: "Duplicate" }));
    // The copy is the selection now; Undo takes it off the board, and
    // Cmd+Z leaves the selection as it is.
    const [copy] = useCanvasStore.getState().selection;
    expect(copy).not.toBe("s1");
    act(() => edit.result.current!.undo());
    expect(ids()).not.toContain(copy);
    expect(useCanvasStore.getState().selection).toEqual([copy]);
    expect(queryBar()).toBeNull();
    expect(dock()).not.toBeNull();
    // Nor does the status slot count what isn't there.
    expect(screen.queryByTestId("board-status-slot")?.textContent ?? "").not.toMatch(/selected/);
  });

  it("closes the Style peek and brings the row back when a collaborator deletes its object", () => {
    renderBoard();
    select("s1");
    fireEvent.click(within(bar()).getByRole("button", { name: "Style" }));
    expect(document.querySelector("[data-board-dock-row]")).toHaveClass("hidden");
    act(() => useWorkspaceStore.getState().removeWhiteboardObjects(["s1"]));
    expect(useBoardChromeStore.getState().sheet).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Style" })).toBeNull();
    expect(document.querySelector("[data-board-dock-row]")).toHaveClass("flex");
    expect(dock()).not.toBeNull();
  });

  it("isn't there for another tool", () => {
    renderBoard();
    select("s1");
    act(() => useCanvasStore.getState().setTool("hand"));
    expect(queryBar()).toBeNull();
    expect(dock()).not.toBeNull();
  });
});

describe("the selection bar and the other roles", () => {
  it("a commenter keeps their dock: no edit actions", () => {
    renderBoard("commenter");
    select("s1");
    expect(queryBar()).toBeNull();
    expect(screen.getByRole("toolbar", { name: "Commenting" })).toBeInTheDocument();
  });

  it("a viewer has neither", () => {
    renderBoard("viewer");
    select("s1");
    expect(queryBar()).toBeNull();
    expect(dock()).toBeNull();
    expect(screen.queryByRole("toolbar", { name: "Commenting" })).toBeNull();
  });

  const propertyBar = () => screen.getByRole("toolbar", { name: "Object properties" });

  it("a commenter or a viewer keeps the property bar, and a card's Details with it", () => {
    for (const role of ["commenter", "viewer"] as const) {
      renderBoard(role);
      select("c1");
      expect(propertyBar()).not.toHaveClass("compact-board:!hidden");
      fireEvent.click(within(propertyBar()).getByRole("button", { name: "Details" }));
      expect(useBoardChromeStore.getState()).toMatchObject({
        sheet: "cardDetail",
        cardDetailId: "c1",
      });
      act(() => useBoardChromeStore.getState().closeSheet());
      select();
      cleanup();
    }
  });

  it("a commenter or a viewer gets no style controls: ⋯ alone for a sticky, Details for a card", () => {
    const names = () =>
      within(propertyBar())
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label") ?? b.textContent);
    for (const role of ["commenter", "viewer"] as const) {
      renderBoard(role);
      select("s1");
      // ⋯ has the rows that change nothing (Copy, Zoom to selection).
      expect(names()).toEqual(["More options"]);
      select("c1");
      expect(propertyBar().querySelector("[data-swatch-dot]")).toBeNull();
      expect(names()).toEqual(["Details", "More options"]);
      select();
      cleanup();
    }
  });

  it("an editor gets no Unlock for a live board's card, whose board sets its lock", () => {
    const map = frameFixture({
      id: "map",
      boardId: BOARD,
      x: 100,
      y: 700,
      w: 600,
      h: 300,
      sourceRef: { tool: "story-mapper", entityId: "story-map" },
    });
    const mapCard = cardFixture({ id: "map__c1", boardId: BOARD, x: 120, y: 760, locked: true });
    const note = { ...s1, id: "s9", locked: true };
    useWorkspaceStore.setState({ whiteboardObjects: [map, mapCard, note] });
    renderBoard();
    select("map__c1");
    const locked = within(propertyBar()).getByRole("group", { name: "Locked" });
    expect(locked).toHaveTextContent("Live board");
    expect(within(locked).queryByRole("button", { name: "Unlock" })).toBeNull();
    // A note the user locked keeps its Unlock.
    select("s9");
    expect(
      within(within(propertyBar()).getByRole("group", { name: "Locked" })).getByRole("button", {
        name: "Unlock",
      })
    ).toBeInTheDocument();
  });

  it("an editor's property bar steps aside for the selection bar", () => {
    renderBoard();
    select("c1");
    expect(propertyBar()).toHaveClass("compact-board:!hidden");
  });
});

describe("the More sheet", () => {
  const openMore = () => fireEvent.click(within(bar()).getByRole("button", { name: "More" }));
  const sheet = () => screen.getByTestId("more-sheet");
  const groups = () =>
    within(sheet())
      .getAllByRole("region")
      .map((g) => g.getAttribute("aria-label"));
  const tile = (name: string) => within(sheet()).getByRole("button", { name });
  const find = (id: string) =>
    (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);

  it("groups one object's actions, Duplicate among them, with Keep proportions", () => {
    renderBoard();
    select("s1");
    openMore();
    expect(screen.getByRole("dialog", { name: "More actions" })).toBeInTheDocument();
    expect(groups()).toEqual(["Stamp", "Select", "Arrange", "Clipboard", "View", "Send", "AI"]);
    expect(tile("Duplicate")).toBeInTheDocument();
    expect(tile("Cut")).toBeInTheDocument();
    // One step forward or back, as well as all the way.
    expect(tile("Bring forward")).toBeInTheDocument();
    expect(tile("Send backward")).toBeInTheDocument();
    expect(tile("Zoom to selection")).toBeInTheDocument();
    // Paste style waits for a copied style.
    expect(tile("Paste style")).toBeDisabled();
    fireEvent.click(tile("Copy style"));
    openMore();
    expect(tile("Paste style")).toBeEnabled();
    // No link on a sticky: no Open link.
    expect(within(sheet()).queryByRole("button", { name: "Open link" })).toBeNull();
    expect(within(sheet()).getByRole("switch", { name: /Keep proportions/ })).toHaveAttribute(
      "aria-checked",
      "false"
    );
    // Near the top: what's selected is what the rest of it acts on.
    expect(tile("Select more")).toHaveAttribute("aria-pressed", "false");
    expect(tile("Select all")).toBeInTheDocument();
  });

  it("starts fetching the image library as it opens with Export as PNG, not without", () => {
    h.preload.mockClear();
    renderBoard();
    select("s1");
    openMore();
    expect(within(sheet()).queryByRole("button", { name: "Export as PNG" })).toBeNull();
    expect(h.preload).not.toHaveBeenCalled();
    cleanup();
    act(() => useBoardChromeStore.getState().closeSheet());
    const onExport = vi.fn();
    renderBoard("editor", onExport);
    select("s1");
    expect(h.preload).not.toHaveBeenCalled();
    openMore();
    expect(h.preload).toHaveBeenCalledTimes(1);
    fireEvent.click(tile("Export as PNG"));
    expect(onExport).toHaveBeenCalledWith("png", { kind: "objects", ids: ["s1"] });
  });

  it("puts a stamp on the object, and shows it on the next time", () => {
    renderBoard();
    select("s1");
    openMore();
    fireEvent.click(tile("Stamp heart"));
    expect(Object.values(find("s1")!.stamps ?? {}).map((s) => s.e)).toEqual([["❤️"]]);
    openMore();
    expect(tile("Stamp heart")).toHaveAttribute("aria-pressed", "true");
  });

  it("aligns two objects or more, and spaces three, closing as it runs", () => {
    renderBoard();
    select("s1", "img");
    openMore();
    expect(screen.getByRole("dialog", { name: "More actions, 2 selected" })).toBeInTheDocument();
    expect(groups()).toEqual([
      "Stamp",
      "Select",
      "Arrange",
      "Clipboard",
      "View",
      "Group",
      "Align",
      "Send",
      "AI",
    ]);
    fireEvent.click(tile("Align top"));
    expect(find("img")).toMatchObject({ y: 100 });
    expect(useBoardChromeStore.getState().sheet).toBeNull();
    select("s1", "r1", "img");
    openMore();
    expect(groups()).toContain("Distribute");
    expect(tile("Space across")).toBeInTheDocument();
  });

  it("tidies two objects or more up from the Align group, closing as it runs", () => {
    renderBoard();
    select("s1", "r1", "img");
    const before = ["s1", "r1", "img"].map((id) => ({ ...find(id)! }));
    openMore();
    fireEvent.click(tile("Tidy up"));
    expect(useBoardChromeStore.getState().sheet).toBeNull();
    // Laid out in reading order as a grid: something moved, and the
    // reading order's first one stayed at the pile's top-left.
    const after = ["s1", "r1", "img"].map((id) => find(id)!);
    expect(after.some((o, i) => o.x !== before[i].x || o.y !== before[i].y)).toBe(true);
    const left = Math.min(...before.map((o) => o.x));
    const top = Math.min(...before.map((o) => o.y));
    expect(Math.min(...after.map((o) => o.x))).toBe(left);
    expect(Math.min(...after.map((o) => o.y))).toBe(top);
  });

  it("has a frame's bookmark, a card's details and a mind-map node's moves", () => {
    renderBoard();
    select("f1");
    openMore();
    expect(tile("Bookmark")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(tile("Bookmark"));
    expect(useCanvasStore.getState().frameBookmarks[BOARD]).toEqual(["f1"]);

    select("c1");
    openMore();
    fireEvent.click(tile("Card details"));
    expect(useBoardChromeStore.getState()).toMatchObject({
      sheet: "cardDetail",
      cardDetailId: "c1",
    });
    act(() => useBoardChromeStore.getState().closeSheet());

    // A root has no sibling to add, nor a parent to go up to.
    select("m1");
    openMore();
    expect(tile("Add child")).toBeEnabled();
    expect(tile("Add sibling")).toBeDisabled();
    expect(tile("Promote")).toBeDisabled();
  });

  it("has a frame's Move frame alone, its contents' rows and its new stickies' colour", () => {
    // A sticky inside the frame, for its contents' rows (Canvas round 2, PR 10).
    const inside = stickyFixture({ id: "in", boardId: BOARD, x: 950, y: 150, w: 60, h: 60, z: 2 });
    useWorkspaceStore.setState({ whiteboardObjects: [s1, r1, img, root, frame, card, inside] });
    renderBoard();
    select("f1");
    openMore();
    // The sticky tool's colour, the frame's until it's given one: named as
    // the menu names it, and ticked, not only ringed (gone in high contrast).
    const toolColour = () => tile("New sticky colour: Sticky tool's colour");
    expect(toolColour()).toHaveAttribute("aria-pressed", "true");
    expect(toolColour()).toHaveAttribute("title", "Sticky tool's colour");
    expect(within(toolColour()).getByTestId("sticky-tool-colour-check")).toBeInTheDocument();
    // A colour is a choice: the sheet stays open on it.
    fireEvent.click(tile("New sticky colour: Lime"));
    expect(find("f1")).toMatchObject({ stickyColor: "#bef264" });
    expect(tile("New sticky colour: Lime")).toHaveAttribute("aria-pressed", "true");
    expect(toolColour()).toHaveAttribute("aria-pressed", "false");
    expect(within(toolColour()).queryByTestId("sticky-tool-colour-check")).toBeNull();

    fireEvent.click(tile("Move frame alone"));
    expect(useBoardChromeStore.getState()).toMatchObject({ frameAloneId: "f1", sheet: null });
    expect(screen.getByTestId("board-status-slot")).toHaveTextContent("Frame moves alone");
    fireEvent.click(
      screen.getByRole("button", { name: "Cancel, the frame moves with its contents" })
    );
    expect(useBoardChromeStore.getState().frameAloneId).toBeNull();
    // A toggle: pressed, it turns it off again.
    openMore();
    fireEvent.click(tile("Move frame alone"));
    openMore();
    expect(tile("Move frame alone")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(tile("Move frame alone"));
    expect(useBoardChromeStore.getState().frameAloneId).toBeNull();

    openMore();
    fireEvent.click(tile("Select contents"));
    expect(useCanvasStore.getState().selection).toEqual(["in"]);
    select("f1");
    openMore();
    // A bulk delete: last of the Frame tiles, in the danger colour.
    const frameTiles = within(within(sheet()).getByRole("region", { name: "Frame" }))
      .getAllByRole("button")
      .filter((b) => !b.getAttribute("aria-label")?.startsWith("New sticky colour"));
    expect(frameTiles.at(-1)).toHaveTextContent("Delete with contents");
    expect(tile("Delete with contents")).toHaveClass("text-danger", "hover:bg-danger/10");
    expect(tile("Select contents")).not.toHaveClass("text-danger");
    fireEvent.click(tile("Delete with contents"));
    expect(find("f1")).toBeUndefined();
    expect(find("in")).toBeUndefined();
  });

  it("keeps a locked frame's new stickies' colour, and its Move frame alone", () => {
    const locked = { ...frame, locked: true };
    useWorkspaceStore.setState({ whiteboardObjects: [s1, r1, img, root, locked, card] });
    renderBoard();
    select("f1");
    openMore();
    for (const name of ["New sticky colour: Lime", "New sticky colour: Sticky tool's colour"]) {
      expect(tile(name)).toBeDisabled();
    }
    expect(tile("Move frame alone")).toBeDisabled();
    expect(tile("Delete with contents")).toBeDisabled();
  });

  it("switches Keep proportions, staying open", () => {
    renderBoard();
    select("s1");
    openMore();
    fireEvent.click(within(sheet()).getByRole("switch", { name: /Keep proportions/ }));
    expect(useBoardChromeStore.getState()).toMatchObject({ keepProportions: true, sheet: "more" });
  });

  it("goes back to the board to select more, or all of it", () => {
    renderBoard();
    select("s1");
    openMore();
    fireEvent.click(tile("Select more"));
    expect(useBoardChromeStore.getState()).toMatchObject({ selectMore: true, sheet: null });
    expect(useCanvasStore.getState().selection).toEqual(["s1"]);
    openMore();
    expect(tile("Select more")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(tile("Select all"));
    expect(useCanvasStore.getState().selection).toHaveLength(ids().length);
    expect(useBoardChromeStore.getState().sheet).toBeNull();
  });

  it("shows Keep proportions on for a photo on a touch screen, until it's switched off", () => {
    const realMatchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === "(pointer: coarse)",
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      renderBoard();
      select("img");
      openMore();
      const keep = () => within(sheet()).getByRole("switch", { name: /Keep proportions/ });
      // Untouched, it shows what a finger's resize does: a photo keeps its shape.
      expect(useBoardChromeStore.getState().keepProportions).toBeNull();
      expect(keep()).toHaveAttribute("aria-checked", "true");
      expect(keep()).toHaveAccessibleName(/Photos and embeds keep theirs unless this is off/);
      fireEvent.click(keep());
      expect(useBoardChromeStore.getState().keepProportions).toBe(false);
      expect(keep()).toHaveAttribute("aria-checked", "false");
    } finally {
      window.matchMedia = realMatchMedia;
    }
  });

  it("shows Keep proportions as the pointer working the board resizes, not the screen's", () => {
    // A touch laptop in a narrow window: a fine primary pointer
    // (setup's matchMedia matches nothing) on a compact board.
    renderBoard();
    select("img");
    const keep = () => within(sheet()).getByRole("switch", { name: /Keep proportions/ });
    const photo = document.querySelector('[data-canvas-object-id="img"]')!;
    const board = screen.getByRole("application");
    const tapPhoto = (type: string) => {
      fireEvent(photo, pointerAt("pointerdown", type, 150, 450));
      fireEvent(board, pointerAt("pointerup", type, 150, 450));
    };
    // Its mouse stretches a photo: off.
    tapPhoto("mouse");
    openMore();
    expect(keep()).toHaveAttribute("aria-checked", "false");
    act(() => useBoardChromeStore.getState().closeSheet("more"));
    // Its finger keeps the photo's shape: on, as the finger's resize goes.
    tapPhoto("touch");
    openMore();
    expect(keep()).toHaveAttribute("aria-checked", "true");
    expect(keep()).toHaveAccessibleName(/Photos and embeds keep theirs unless this is off/);
    expect(useBoardChromeStore.getState().keepProportions).toBeNull();
  });

  it("leaves the AI insights off the guest board", () => {
    render(
      <BoardPortalHost>
        <WhiteboardCanvas boardId={BOARD} isGuest />
        <Row role="editor" />
      </BoardPortalHost>
    );
    select("s1");
    openMore();
    expect(groups()).not.toContain("AI");
  });
});

describe("Keep proportions", () => {
  // The sticky's bottom-right corner handle, at (300, 260).
  const corner = () =>
    document.querySelectorAll('[style*="cursor: nwse-resize"]')[1] as HTMLElement;
  const board = () => screen.getByRole("application");
  function dragCorner(type: string) {
    fireEvent(corner(), pointerAt("pointerdown", type, 300, 260));
    fireEvent(board(), pointerAt("pointermove", type, 350, 265));
    fireEvent(board(), pointerAt("pointermove", type, 400, 270));
    fireEvent(board(), pointerAt("pointerup", type, 400, 270));
  }
  const size = () => {
    const o = (useWorkspaceStore.getState().whiteboardObjects ?? []).find((x) => x.id === "s1")!;
    return { w: o.w, h: o.h };
  };

  it("keeps a corner resize's shape on a compact board, as Shift does", () => {
    renderBoard();
    select("s1");
    act(() => useBoardChromeStore.getState().setKeepProportions(true));
    dragCorner("touch");
    expect(size()).toEqual({ w: 300, h: 240 });
  });

  it("is off by default for a sticky", () => {
    renderBoard();
    select("s1");
    dragCorner("touch");
    expect(size()).toEqual({ w: 300, h: 170 });
  });

  it("does nothing off a compact board, where Shift does it", () => {
    localStorage.removeItem(FORCE_COMPACT_STORAGE_KEY);
    renderBoard();
    select("s1");
    act(() => useBoardChromeStore.getState().setKeepProportions(true));
    dragCorner("mouse");
    expect(size()).toEqual({ w: 300, h: 170 });
  });
});
