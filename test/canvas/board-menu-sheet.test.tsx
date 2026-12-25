import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Activity, Crosshair, FileInput, LayoutTemplate, Search, Share2 } from "lucide-react";

/**
 * A compact board's Board menu (mobile-first Canvas PR 7): everything the
 * page layout spreads over the action bar, the board toolbar, the tag row
 * and the page, in one sheet of 44 px rows.
 */

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn() }),
}));
// The Page section's own controls are tested where they live.
vi.mock("@/components/tool-frame/favorite-button", () => ({ FavoriteButton: () => null }));
vi.mock("@/components/presentation/presentation-mode", () => ({ PresentButton: () => null }));
vi.mock("@/components/data/saved-chip", () => ({ SavedChip: () => null }));
vi.mock("@/components/history/tool-history-drawer", () => ({ ToolHistoryDrawer: () => null }));
vi.mock("@/app/(tools)/canvas/components/board-about", () => ({
  BoardAbout: () => <p>About the canvas</p>,
}));
// Opening Export starts fetching the image library (lib/whiteboard/export).
const preload = vi.hoisted(() => vi.fn());
vi.mock("@/lib/whiteboard/export", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/whiteboard/export")>()),
  preloadImageExport: preload,
}));
const edit = vi.hoisted(() => ({ importImages: vi.fn() }));
vi.mock("@/app/(tools)/canvas/hooks/use-canvas-shortcuts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(tools)/canvas/hooks/use-canvas-shortcuts")>()),
  // The open board's edit API (published by WhiteboardCanvas).
  useOpenCanvasActions: () => edit,
}));

import { BoardMenuSheet } from "@/app/(tools)/canvas/components/board-menu-sheet";
import { BOARD_EXPORT_FORMATS } from "@/app/(tools)/canvas/lib/export-formats";
import type { BoardAction, BoardActionId } from "@/app/(tools)/canvas/hooks/use-board-actions";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  closeBoardSession,
  openBoardSession,
  useBoardSessionStore,
} from "@/lib/whiteboard/session-store";

const A = "wb_menu_a";
const B = "wb_menu_b";

function actionsFor(): Record<BoardActionId, BoardAction> {
  const make = (id: BoardActionId, label: string, icon: BoardAction["icon"]): BoardAction => ({
    id,
    label,
    name: label,
    hint: label,
    icon,
    disabled: false,
    run: vi.fn(),
  });
  return {
    templates: make("templates", "Templates", LayoutTemplate),
    import: make("import", "Import", FileInput),
    share: make("share", "Share", Share2),
    activity: make("activity", "Activity", Activity),
    fit: make("fit", "Fit", Crosshair),
    find: make("find", "Find", Search),
  };
}

function sheet(
  mode: "editor" | "commenter" | "viewer",
  extra: { objects?: WhiteboardObject[]; onClose?: () => void; onExport?: () => void } = {}
) {
  const actions = actionsFor();
  const onClose = extra.onClose ?? vi.fn();
  const onExport = extra.onExport ?? vi.fn();
  render(
    <BoardMenuSheet
      open
      onClose={onClose}
      mode={mode}
      actions={actions}
      onExport={onExport}
      objects={extra.objects ?? []}
      comments={[]}
      insights={[]}
      toolId="canvas"
      toolName="Canvas"
    />
  );
  return { actions, onClose, onExport };
}

beforeEach(() => {
  const now = new Date().toISOString();
  const ws = useWorkspaceStore.getState();
  ws.upsertWhiteboard({ id: A, name: "Retro", createdAt: now, updatedAt: now });
  ws.upsertWhiteboard({ id: B, name: "Planning", createdAt: now, updatedAt: now });
  useCanvasStore.getState().setActiveBoard(A);
});
afterEach(() => {
  useWorkspaceStore.getState().removeWhiteboard(A);
  useWorkspaceStore.getState().removeWhiteboard(B);
  useCanvasStore.getState().setActiveBoard(null);
});

function exportLabels() {
  const group = screen.getByRole("group", { name: "Export formats" });
  return within(group)
    .getAllByRole("button")
    .map((b) => b.textContent);
}

describe("BoardMenuSheet", () => {
  it("lists the keyboard shortcuts for a mouse or a trackpad, not for a finger", () => {
    const realMatchMedia = window.matchMedia;
    const media = (fine: boolean) =>
      ((query: string) => ({
        matches: fine && query === "(pointer: fine)",
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })) as typeof window.matchMedia;
    try {
      window.matchMedia = media(false);
      const { unmount } = render(
        <BoardMenuSheet
          open
          onClose={vi.fn()}
          mode="viewer"
          actions={actionsFor()}
          onExport={vi.fn()}
          objects={[]}
          comments={[]}
          insights={[]}
          toolId="canvas"
          toolName="Canvas"
        />
      );
      expect(screen.queryByRole("button", { name: "Keyboard shortcuts" })).toBeNull();
      unmount();
      window.matchMedia = media(true);
      const { onClose } = sheet("viewer");
      fireEvent.click(screen.getByRole("button", { name: "Keyboard shortcuts" }));
      expect(onClose).toHaveBeenCalled();
      expect(useBoardChromeStore.getState().sheet).toBe("shortcuts");
    } finally {
      window.matchMedia = realMatchMedia;
      useBoardChromeStore.setState({ sheet: null });
    }
  });

  it("starts fetching the image library as Export opens, like the desktop menu", async () => {
    preload.mockClear();
    sheet("editor");
    expect(preload).not.toHaveBeenCalled();
    const summary = screen
      .getAllByText("Export", { selector: "summary span" })[0]
      .closest("summary");
    fireEvent.click(summary!);
    await waitFor(() => expect(preload).toHaveBeenCalledTimes(1));
  });

  it("offers exactly the desktop Export menu's formats", () => {
    const { onExport, onClose } = sheet("editor");
    expect(exportLabels()).toEqual(BOARD_EXPORT_FORMATS.map((f) => f.label));
    const first = BOARD_EXPORT_FORMATS[0];
    fireEvent.click(screen.getByRole("button", { name: first.label }));
    expect(onExport).toHaveBeenCalledWith(first.id);
    // The sheet closes first, so the export captures the board, not it.
    expect(onClose).toHaveBeenCalled();
  });

  it("gives an editor the board's actions as tiles and 44 px rows", () => {
    const { actions, onClose } = sheet("editor");
    const board = screen.getByRole("region", { name: "Board" });
    for (const name of [
      "Rename…",
      "New board",
      "Duplicate board",
      "Delete board…",
      "Import",
      "Activity",
    ]) {
      expect(within(board).getByRole("button", { name })).toHaveClass("min-h-11");
    }
    // What's used most is a tile at the top, in a thumb's reach.
    const quick = screen.getByRole("group", { name: "Quick actions" });
    expect(
      within(quick)
        .getAllByRole("button")
        .map((b) => b.textContent)
    ).toEqual([
      "AI insights",
      "Templates",
      "Photo",
      "Share",
      "Find",
      "Frames",
      "Comments",
      "Present",
    ]);
    fireEvent.click(within(quick).getByRole("button", { name: "Share" }));
    expect(onClose).toHaveBeenCalled();
    expect(actions.share.run).toHaveBeenCalled();
  });

  it("toggles snapping and the grid from View", () => {
    sheet("editor");
    const view = screen.getByRole("region", { name: "View" });
    const grid = within(view).getByRole("button", { name: "Show grid" });
    const was = useCanvasStore.getState().showGrid;
    expect(grid).toHaveAttribute("aria-pressed", String(was));
    fireEvent.click(grid);
    expect(useCanvasStore.getState().showGrid).toBe(!was);
    act(() => useCanvasStore.getState().setShowGrid(was));
    for (const name of ["Snap to grid", "Snap to objects"]) {
      expect(within(view).getByRole("button", { name })).toHaveAttribute("aria-pressed");
    }
  });

  it("offers Present frames only once the board has a frame", () => {
    sheet("editor");
    // Its name starts with what it says (WCAG 2.5.3), so "tap Present" works.
    expect(screen.getByRole("button", { name: /^Present/ })).toBeDisabled();
  });

  it("has no mini-map toggle: the map doesn't show on a compact board", () => {
    // The dock has the board's bottom edge there.
    sheet("viewer");
    const view = screen.getByRole("region", { name: "View" });
    expect(within(view).queryByRole("button", { name: "Mini-map" })).toBeNull();
  });

  it("opens the board's frames and comments, saying how many are open", () => {
    const thread = (id: string, resolved: boolean) => ({ id, boardId: A, x: 0, y: 0, resolved });
    const onClose = vi.fn();
    render(
      <BoardMenuSheet
        open
        onClose={onClose}
        mode="commenter"
        actions={actionsFor()}
        onExport={vi.fn()}
        objects={[]}
        comments={[thread("t1", false), thread("t2", true)] as never}
        insights={[]}
        toolId="canvas"
        toolName="Canvas"
      />
    );
    for (const [row, id] of [
      ["Frames", "frames"],
      ["Comments (1)", "commentList"],
    ]) {
      fireEvent.click(screen.getByRole("button", { name: row }));
      expect(useBoardChromeStore.getState().sheet).toBe(id);
      act(() => useBoardChromeStore.getState().closeSheet());
    }
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it.each(["viewer", "commenter"] as const)(
    "gives a %s View, Find, Export and the site's own, but nothing that edits",
    (mode) => {
      const { actions } = sheet(mode);
      expect(screen.queryByRole("region", { name: "Board" })).toBeNull();
      const view = screen.getByRole("region", { name: "View" });
      expect(within(view).queryByRole("button", { name: "Snap to grid" })).toBeNull();
      expect(within(view).getByRole("button", { name: "Show grid" })).toBeInTheDocument();
      const quick = screen.getByRole("group", { name: "Quick actions" });
      expect(
        within(quick)
          .getAllByRole("button")
          .map((b) => b.textContent)
      ).toEqual(["Find", "Frames", "Comments", "Present"]);
      fireEvent.click(within(quick).getByRole("button", { name: "Find" }));
      expect(actions.find.run).toHaveBeenCalled();
      // The same export list as an editor's.
      expect(exportLabels()).toEqual(BOARD_EXPORT_FORMATS.map((f) => f.label));
      expect(screen.getByRole("region", { name: "Agile Toolkit" })).toBeInTheDocument();
    }
  );

  it("hands focus back to Rename… as renaming ends, not to the page behind", () => {
    sheet("editor");
    const rename = () => screen.getByRole("button", { name: "Rename…" });
    const field = () => screen.getByRole("textbox", { name: "Board name" });
    // Enter saves.
    fireEvent.click(rename());
    expect(field()).toHaveFocus();
    fireEvent.change(field(), { target: { value: "Retro 2" } });
    // The key ends there: left to go on, it pressed Rename… and opened the field again.
    expect(fireEvent.keyDown(field(), { key: "Enter" })).toBe(false);
    expect(rename()).toHaveFocus();
    expect(useWorkspaceStore.getState().whiteboards!.find((b) => b.id === A)!.name).toBe("Retro 2");
    // Escape, Save and Cancel too.
    fireEvent.click(rename());
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(rename()).toHaveFocus();
    fireEvent.click(rename());
    const save = screen.getByRole("button", { name: "Save the name" });
    save.focus();
    fireEvent.click(save);
    expect(rename()).toHaveFocus();
    fireEvent.click(rename());
    const cancel = screen.getByRole("button", { name: "Cancel renaming" });
    cancel.focus();
    fireEvent.click(cancel);
    expect(rename()).toHaveFocus();
  });

  it("asks before deleting the board", async () => {
    const { onClose } = sheet("editor");
    fireEvent.click(screen.getByRole("button", { name: "Delete board…" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent('Delete "Retro"?');
    const ids = () => (useWorkspaceStore.getState().whiteboards ?? []).map((b) => b.id);
    expect(ids()).toContain(A);
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete board" }));
    await waitFor(() => expect(ids()).not.toContain(A));
    expect(onClose).toHaveBeenCalled();
  });

  it("adds a photo or image from the device to the board", () => {
    const { onClose } = sheet("editor");
    const input = screen.getByTestId("board-menu-image-input") as HTMLInputElement;
    expect(input).toHaveAttribute("accept", "image/*");
    const photo = new File(["x"], "whiteboard.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [photo] } });
    expect(onClose).toHaveBeenCalled();
    expect(edit.importImages).toHaveBeenCalledWith([photo]);
  });

  it("lists the board's tags to filter by", () => {
    const now = new Date().toISOString();
    const objects = [
      {
        id: "s1",
        type: "sticky",
        x: 0,
        y: 0,
        w: 100,
        h: 100,
        text: "Idea",
        color: "yellow",
        tags: ["risk"],
        createdAt: now,
        updatedAt: now,
      },
    ] as unknown as WhiteboardObject[];
    sheet("editor", { objects });
    const group = screen.getByRole("group", { name: "Filter by tag" });
    const chip = within(group).getByRole("button", { name: /risk/ });
    expect(chip).toHaveClass("min-h-11");
    fireEvent.click(chip);
    expect(useCanvasStore.getState().tagFilter).toContain("risk");
    act(() => useCanvasStore.getState().setTagFilter([]));
  });
});

describe("BoardMenuSheet's Show who wrote stickies (PR 13)", () => {
  afterEach(() => {
    cleanup();
    closeBoardSession(A);
  });

  it("is the owner's: a 44 px toggle in Board, the board session's setting", () => {
    openBoardSession({ boardId: A, selfId: "me", anchorOwnerId: "me" });
    sheet("editor");
    const row = screen.getByRole("button", { name: "Show who wrote stickies" });
    expect(row).toHaveClass("min-h-11");
    expect(row).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(row);
    expect(useBoardSessionStore.getState().session?.settings.showAuthors).toBe(false);
    expect(row).toHaveAttribute("aria-pressed", "false");
  });

  it("isn't on anyone else's board", () => {
    openBoardSession({ boardId: A, selfId: "gus", anchorOwnerId: "me" });
    sheet("editor");
    expect(screen.queryByRole("button", { name: "Show who wrote stickies" })).toBeNull();
  });
});

describe("BoardMenuSheet's Session timer (PR 14)", () => {
  afterEach(() => {
    cleanup();
    closeBoardSession(A);
    useBoardChromeStore.setState({ sheet: null });
  });

  it("is a 44 px row in Board for a facilitator, opening the timer's sheet in the menu's place", () => {
    openBoardSession({ boardId: A, selfId: "me", anchorOwnerId: "me" });
    const { onClose } = sheet("editor");
    const row = screen.getByRole("button", { name: "Session timer…" });
    expect(row).toHaveClass("min-h-11");
    fireEvent.click(row);
    expect(onClose).toHaveBeenCalled();
    expect(useBoardChromeStore.getState().sheet).toBe("sessionTimer");
  });

  it("isn't on the board of someone who doesn't run it", () => {
    openBoardSession({ boardId: A, selfId: "gus", anchorOwnerId: "me" });
    sheet("editor");
    expect(screen.queryByRole("button", { name: "Session timer…" })).toBeNull();
  });
});

describe("BoardMenuSheet's Private writing (PR 16)", () => {
  afterEach(() => {
    cleanup();
    closeBoardSession(A);
    useBoardChromeStore.setState({ sheet: null });
  });

  it("is a 44 px row in Board for a facilitator, opening its sheet in the menu's place", () => {
    openBoardSession({ boardId: A, selfId: "me", anchorOwnerId: "me" });
    const { onClose } = sheet("editor");
    const row = screen.getByRole("button", { name: "Private writing…" });
    expect(row).toHaveClass("min-h-11");
    fireEvent.click(row);
    expect(onClose).toHaveBeenCalled();
    expect(useBoardChromeStore.getState().sheet).toBe("privateWriting");
  });

  it("isn't on the board of someone who doesn't run it", () => {
    openBoardSession({ boardId: A, selfId: "gus", anchorOwnerId: "me" });
    sheet("editor");
    expect(screen.queryByRole("button", { name: "Private writing…" })).toBeNull();
  });
});
